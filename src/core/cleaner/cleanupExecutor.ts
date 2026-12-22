import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  AuditLogEntry,
  CleanupItemOutcome,
  CleanupRequest,
  CleanupResult,
  DeleteMode,
} from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { getWindowsPowerShellPath } from '@core/system/powershell';

const execFileAsync = promisify(execFile);

export type TrashHandler = (targetPath: string) => Promise<void>;

export interface CleanupExecutorOptions {
  guard: PathSafetyGuard;
  auditLogger: AuditLogger;
  quarantineDir: string;
  /**
   * Optional isolated sandbox bin directory: when set (Sandbox Mode), even `recycle_bin`
   * deletions stay 100% inside the sandbox and NEVER pollute the host user's Windows Recycle Bin.
   */
  sandboxBinDir?: string;
  /** Injected Recycle Bin handler (Electron passes shell.trashItem; Node fallback uses Windows Shell API) */
  trashHandler?: TrashHandler;
}

const VALID_MODES = new Set<DeleteMode>(['recycle_bin', 'quarantine', 'dry_run']);

/**
 * Safe Windows Recycle Bin fallback using Shell.Application COM (silent, zero dialog hang, zero command injection).
 */
export async function defaultWindowsRecycleBin(targetPath: string): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Windows Recycle Bin handler is only supported on Windows.');
  }
  const psScript = `
    Add-Type -AssemblyName Microsoft.VisualBasic
    $p = $env:PUREDISK_TRASH_TARGET
    if (Test-Path -LiteralPath $p -PathType Container) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory(
        $p,
        [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs,
        [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin,
        [Microsoft.VisualBasic.FileIO.UICancelOption]::ThrowException
      )
    } elseif (Test-Path -LiteralPath $p -PathType Leaf) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile(
        $p,
        [Microsoft.VisualBasic.FileIO.UIOption]::OnlyErrorDialogs,
        [Microsoft.VisualBasic.FileIO.RecycleOption]::SendToRecycleBin,
        [Microsoft.VisualBasic.FileIO.UICancelOption]::ThrowException
      )
    } else {
      throw "Path does not exist"
    }
  `;
  await execFileAsync(
    getWindowsPowerShellPath(),
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      windowsHide: true,
      timeout: 30000,
      env: { ...process.env, PUREDISK_TRASH_TARGET: targetPath },
    }
  );
}

function moveToVaultSync(sourcePath: string, destPath: string): void {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  try {
    fs.renameSync(sourcePath, destPath);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      try {
        fs.cpSync(sourcePath, destPath, {
          recursive: true,
          preserveTimestamps: true,
          verbatimSymlinks: true,
        });
        fs.rmSync(sourcePath, { recursive: true, force: true });
      } catch (copyErr) {
        // Clean up partial copy on disk-full or I/O failure
        try {
          if (fs.existsSync(destPath)) fs.rmSync(destPath, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
        throw copyErr;
      }
    } else {
      throw err;
    }
  }
}

function classifyFsError(err: unknown): {
  code: 'LOCKED' | 'ELEVATION_REQUIRED' | 'UNKNOWN';
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err);
  const errCode = (err as NodeJS.ErrnoException)?.code ?? '';
  const lower = message.toLowerCase();
  if (
    errCode === 'EBUSY' ||
    errCode === 'ENOTEMPTY' ||
    lower.includes('being used by another process') ||
    lower.includes('in use') ||
    lower.includes('resource busy') ||
    lower.includes('占用')
  ) {
    return { code: 'LOCKED', message };
  }
  if (
    errCode === 'EPERM' ||
    errCode === 'EACCES' ||
    lower.includes('access is denied') ||
    lower.includes('permission') ||
    lower.includes('unauthorized') ||
    lower.includes('拒绝访问')
  ) {
    return { code: 'ELEVATION_REQUIRED', message };
  }
  return { code: 'UNKNOWN', message };
}

async function recycleDirectoryChildrenResilient(
  dirPath: string,
  guard: PathSafetyGuard,
  trashFn: TrashHandler
): Promise<{ deletedCount: number; skippedCount: number; reclaimedBytes: number; sawElevation: boolean }> {
  let deletedCount = 0;
  let skippedCount = 0;
  let reclaimedBytes = 0;
  let sawElevation = false;

  const stack = [dirPath];
  const maxEntries = 2000;
  let seen = 0;

  while (stack.length > 0 && seen < maxEntries) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch (err) {
      if (classifyFsError(err).code === 'ELEVATION_REQUIRED') sawElevation = true;
      skippedCount += 1;
      continue;
    }

    for (const entry of entries) {
      if (seen >= maxEntries) break;
      if (entry.isSymbolicLink()) continue;
      seen += 1;
      const full = path.join(cur, entry.name);
      const verdict = guard.evaluate(full);
      if (!verdict.allowed) {
        skippedCount += 1;
        continue;
      }

      if (entry.isDirectory()) {
        try {
          await trashFn(verdict.resolvedPath ?? full);
          deletedCount += 1;
        } catch {
          stack.push(full);
        }
      } else {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          // ignore
        }
        try {
          await trashFn(verdict.resolvedPath ?? full);
          deletedCount += 1;
          reclaimedBytes += size;
        } catch (err) {
          if (classifyFsError(err).code === 'ELEVATION_REQUIRED') sawElevation = true;
          skippedCount += 1;
        }
      }
    }
  }

  return { deletedCount, skippedCount, reclaimedBytes, sawElevation };
}

export class CleanupExecutor {
  private readonly guard: PathSafetyGuard;
  private readonly auditLogger: AuditLogger;
  private readonly quarantineDir: string;
  private readonly sandboxBinDir?: string;
  private readonly trashHandler: TrashHandler;

  constructor(options: CleanupExecutorOptions) {
    this.guard = options.guard;
    this.auditLogger = options.auditLogger;
    this.quarantineDir = path.resolve(options.quarantineDir);
    this.sandboxBinDir = options.sandboxBinDir ? path.resolve(options.sandboxBinDir) : undefined;
    this.trashHandler = options.trashHandler ?? defaultWindowsRecycleBin;
  }

  public async execute(request: CleanupRequest): Promise<CleanupResult> {
    const timestamp = Date.now();
    const batchId = `batch-${timestamp}-${crypto.randomBytes(3).toString('hex')}`;

    if (request.confirmedByUser !== true) {
      throw new Error('Cleanup refused: explicit user confirmation is required before modifying any files.');
    }
    if (!VALID_MODES.has(request.mode)) {
      throw new Error(`Cleanup refused: unsupported deletion mode "${String(request.mode)}".`);
    }

    const outcomes: CleanupItemOutcome[] = [];
    const logEntries: AuditLogEntry[] = [];

    let succeededCount = 0;
    let partialCount = 0;
    let blockedCount = 0;
    let failedCount = 0;
    let elevationNeededCount = 0;
    let lockedCount = 0;
    let reclaimedBytes = 0;

    for (const item of request.items) {
      const recordId = `rec-${crypto.randomBytes(6).toString('hex')}`;
      const safeSizeBytes =
        typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0
          ? item.sizeBytes
          : 0;

      // Hard block any item labeled protected
      if (item.riskLevel === 'protected') {
        blockedCount += 1;
        outcomes.push({
          recordId,
          path: item.path,
          sizeBytes: safeSizeBytes,
          status: 'blocked',
          errorCode: 'BLOCKED',
          error: 'Protected zone items are read-only and permanently blocked.',
        });
        logEntries.push({
          id: recordId,
          batchId,
          timestamp,
          action: request.mode === 'dry_run' ? 'dry_run' : 'cleanup',
          path: item.path,
          name: item.name,
          sizeBytes: safeSizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          mode: request.mode,
          status: 'blocked',
          restorable: false,
          detail: 'Blocked: protected risk tier',
        });
        continue;
      }

      // Independent main-process PathSafetyGuard evaluation (never trusts renderer category or riskLevel)
      const verdict = this.guard.evaluate(item.path);

      if (!verdict.allowed) {
        blockedCount += 1;
        outcomes.push({
          recordId,
          path: item.path,
          sizeBytes: safeSizeBytes,
          status: 'blocked',
          errorCode: 'BLOCKED',
          error: `${verdict.reasonCode}: ${verdict.reasonEn}`,
        });
        logEntries.push({
          id: recordId,
          batchId,
          timestamp,
          action: request.mode === 'dry_run' ? 'dry_run' : 'cleanup',
          path: item.path,
          name: item.name,
          sizeBytes: safeSizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          mode: request.mode,
          status: 'blocked',
          restorable: false,
          detail: `${verdict.reasonCode}: ${verdict.reasonEn}`,
        });
        continue;
      }

      const verifiedPath = verdict.resolvedPath ?? verdict.normalizedPath;

      // Dry-Run mode: simulate without touching the filesystem
      if (request.mode === 'dry_run') {
        succeededCount += 1;
        reclaimedBytes += safeSizeBytes;
        outcomes.push({
          recordId,
          path: verifiedPath,
          sizeBytes: safeSizeBytes,
          status: 'simulated',
        });
        logEntries.push({
          id: recordId,
          batchId,
          timestamp,
          action: 'dry_run',
          path: verifiedPath,
          name: item.name,
          sizeBytes: safeSizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          mode: 'dry_run',
          status: 'completed',
          restorable: false,
          detail: 'Dry-Run simulation (zero disk changes)',
        });
        continue;
      }

      if (!fs.existsSync(verifiedPath)) {
        failedCount += 1;
        outcomes.push({
          recordId,
          path: verifiedPath,
          sizeBytes: safeSizeBytes,
          status: 'failed',
          errorCode: 'NOT_FOUND',
          error: 'Target no longer exists on disk.',
        });
        logEntries.push({
          id: recordId,
          batchId,
          timestamp,
          action: 'cleanup',
          path: verifiedPath,
          name: item.name,
          sizeBytes: safeSizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          mode: request.mode,
          status: 'failed',
          restorable: false,
          detail: 'Target missing at execution time',
        });
        continue;
      }

      try {
        const safeBaseName = path.basename(verifiedPath).replace(/[<>:"/\\|?*]/g, '_');

        if (request.mode === 'quarantine') {
          const quarantinePath = path.join(this.quarantineDir, batchId, `${recordId}__${safeBaseName}`);
          moveToVaultSync(verifiedPath, quarantinePath);

          succeededCount += 1;
          reclaimedBytes += safeSizeBytes;
          outcomes.push({
            recordId,
            path: verifiedPath,
            sizeBytes: safeSizeBytes,
            status: 'deleted',
            quarantinePath,
          });
          logEntries.push({
            id: recordId,
            batchId,
            timestamp,
            action: 'cleanup',
            path: verifiedPath,
            name: item.name,
            sizeBytes: safeSizeBytes,
            riskLevel: item.riskLevel,
            category: item.category,
            mode: 'quarantine',
            status: 'completed',
            quarantinePath,
            restorable: true,
            detail: 'Moved safely to PureDisk Quarantine Vault',
          });
        } else if (this.sandboxBinDir) {
          // Isolated Sandbox Recycle Bin: never pollutes real host Recycle Bin
          const sandboxTrashPath = path.join(this.sandboxBinDir, batchId, `${recordId}__${safeBaseName}`);
          moveToVaultSync(verifiedPath, sandboxTrashPath);

          succeededCount += 1;
          reclaimedBytes += safeSizeBytes;
          outcomes.push({
            recordId,
            path: verifiedPath,
            sizeBytes: safeSizeBytes,
            status: 'deleted',
            quarantinePath: sandboxTrashPath,
          });
          logEntries.push({
            id: recordId,
            batchId,
            timestamp,
            action: 'cleanup',
            path: verifiedPath,
            name: item.name,
            sizeBytes: safeSizeBytes,
            riskLevel: item.riskLevel,
            category: item.category,
            mode: 'recycle_bin',
            status: 'completed',
            quarantinePath: sandboxTrashPath,
            restorable: true,
            detail: 'Moved safely to Sandbox Recycle Bin (host untouched)',
          });
        } else {
          // Real Production Mode: Windows Recycle Bin safe deletion (with resilient partial folder fallback for locked files)
          try {
            await this.trashHandler(verifiedPath);

            succeededCount += 1;
            reclaimedBytes += safeSizeBytes;
            outcomes.push({
              recordId,
              path: verifiedPath,
              sizeBytes: safeSizeBytes,
              status: 'deleted',
            });
            logEntries.push({
              id: recordId,
              batchId,
              timestamp,
              action: 'cleanup',
              path: verifiedPath,
              name: item.name,
              sizeBytes: safeSizeBytes,
              riskLevel: item.riskLevel,
              category: item.category,
              mode: 'recycle_bin',
              status: 'completed',
              restorable: true,
              detail: 'Moved safely to Windows Recycle Bin',
            });
          } catch (trashErr) {
            const isDir = (() => {
              try {
                return fs.lstatSync(verifiedPath).isDirectory();
              } catch {
                return false;
              }
            })();

            if (isDir) {
              const partial = await recycleDirectoryChildrenResilient(
                verifiedPath,
                this.guard,
                this.trashHandler
              );
              if (partial.deletedCount > 0) {
                partialCount += 1;
                succeededCount += 1;
                if (partial.skippedCount > 0) lockedCount += 1;
                if (partial.sawElevation) elevationNeededCount += 1;
                reclaimedBytes += partial.reclaimedBytes;
                outcomes.push({
                  recordId,
                  path: verifiedPath,
                  sizeBytes: partial.reclaimedBytes,
                  status: 'partial',
                  errorCode: partial.sawElevation ? 'ELEVATION_REQUIRED' : 'LOCKED',
                  skippedCount: partial.skippedCount,
                  error: `Recycled ${partial.deletedCount} unlocked items; skipped ${partial.skippedCount} locked/protected items`,
                });
                logEntries.push({
                  id: recordId,
                  batchId,
                  timestamp,
                  action: 'cleanup',
                  path: verifiedPath,
                  name: item.name,
                  sizeBytes: partial.reclaimedBytes,
                  riskLevel: item.riskLevel,
                  category: item.category,
                  mode: 'recycle_bin',
                  status: 'completed',
                  restorable: false,
                  detail: `Partial recycle: ${partial.deletedCount} items recycled, ${partial.skippedCount} locked skipped`,
                });
                continue;
              }
            }
            throw trashErr;
          }
        }
      } catch (err) {
        failedCount += 1;
        const classified = classifyFsError(err);
        if (classified.code === 'LOCKED') lockedCount += 1;
        if (classified.code === 'ELEVATION_REQUIRED') elevationNeededCount += 1;
        outcomes.push({
          recordId,
          path: verifiedPath,
          sizeBytes: safeSizeBytes,
          status: 'failed',
          errorCode: classified.code,
          error: classified.message,
        });
        logEntries.push({
          id: recordId,
          batchId,
          timestamp,
          action: 'cleanup',
          path: verifiedPath,
          name: item.name,
          sizeBytes: safeSizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          mode: request.mode,
          status: 'failed',
          restorable: false,
          detail: `${classified.code}: ${classified.message}`,
        });
      }
    }

    this.auditLogger.appendMany(logEntries);

    return {
      batchId,
      mode: request.mode,
      timestamp,
      totalRequested: request.items.length,
      succeededCount,
      partialCount,
      blockedCount,
      failedCount,
      elevationNeededCount,
      lockedCount,
      reclaimedBytes,
      outcomes,
    };
  }
}
