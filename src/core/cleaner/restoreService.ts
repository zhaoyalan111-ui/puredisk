import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { RestoreResult } from '@shared/types';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { getWindowsPowerShellPath } from '@core/system/powershell';
import { restoreGhostRegistryBackup } from '@core/uninstaller/ghostEntryManager';

const execFileAsync = promisify(execFile);

function restoreVaultMove(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      fs.cpSync(src, dest, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
      fs.rmSync(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

function isInsideAnyDir(candidate: string, allowedRoots: string[]): boolean {
  const normCandidate = path.resolve(candidate).toLowerCase();
  return allowedRoots.some((root) => {
    const normRoot = path.resolve(root).toLowerCase();
    return normCandidate.startsWith(`${normRoot}${path.sep}`);
  });
}

/**
 * Restores a specific item from the Windows Recycle Bin back to its original directory
 * using Shell.Application COM NameSpace(10). Handles Windows "Hide known file extensions"
 * by checking both full display name and base stem, creates parent dir safely in Node,
 * avoids FOF_NOCONFIRMATION, and polls for completion before returning.
 */
async function restoreFromWindowsRecycleBin(originalPath: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const origDir = path.dirname(originalPath);
  const origName = path.basename(originalPath);
  const origStem = path.basename(originalPath, path.extname(originalPath));

  // Create target directory safely in Node (avoids PowerShell [ ] wildcard bugs)
  fs.mkdirSync(origDir, { recursive: true });

  const psScript = `
    $targetDir = $env:PUREDISK_RESTORE_DIR
    $targetName = $env:PUREDISK_RESTORE_NAME
    $targetStem = $env:PUREDISK_RESTORE_STEM
    $targetFull = $env:PUREDISK_RESTORE_FULL
    $shell = New-Object -ComObject Shell.Application
    $bin = $shell.NameSpace(10)
    $matched = $null
    foreach ($item in $bin.Items()) {
      $itemOrigDir = $bin.GetDetailsOf($item, 1)
      $itemOrigName = $bin.GetDetailsOf($item, 0)
      $extName = $null
      try { $extName = [string]$item.ExtendedProperty('System.FileName') } catch {}
      $nameMatch = ($itemOrigName -ieq $targetName) -or ($item.Name -ieq $targetName) -or ($extName -ieq $targetName) -or ($itemOrigName -ieq $targetStem) -or ($item.Name -ieq $targetStem)
      if ($itemOrigDir -ieq $targetDir -and $nameMatch) {
        $matched = $item
        break
      }
    }
    if ($null -eq $matched) {
      Write-Output "NOT_FOUND"
      exit 0
    }
    $destFolder = $shell.NameSpace($targetDir)
    if ($null -eq $destFolder) {
      Write-Output "DEST_UNAVAILABLE"
      exit 0
    }
    $destFolder.MoveHere($matched, 0)
    for ($i = 0; $i -lt 50; $i++) {
      if (Test-Path -LiteralPath $targetFull) {
        Write-Output "RESTORED"
        exit 0
      }
      Start-Sleep -Milliseconds 100
    }
    Write-Output "TIMEOUT"
  `;

  const { stdout } = await execFileAsync(
    getWindowsPowerShellPath(),
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      windowsHide: true,
      timeout: 25000,
      env: {
        ...process.env,
        PUREDISK_RESTORE_DIR: origDir,
        PUREDISK_RESTORE_NAME: origName,
        PUREDISK_RESTORE_STEM: origStem,
        PUREDISK_RESTORE_FULL: originalPath,
      },
    }
  );
  return stdout.trim().endsWith('RESTORED');
}

export interface RestoreServiceOptions {
  auditLogger: AuditLogger;
  guard?: PathSafetyGuard;
  allowedVaultDirs?: string[];
  sandboxMode?: boolean;
  sandboxRoot?: string;
}

export class RestoreService {
  private readonly auditLogger: AuditLogger;
  private readonly guard?: PathSafetyGuard;
  private readonly allowedVaultDirs: string[];
  private readonly sandboxMode: boolean;
  private readonly sandboxRoot?: string;

  constructor(options: AuditLogger | RestoreServiceOptions) {
    if (options instanceof AuditLogger) {
      this.auditLogger = options;
      this.allowedVaultDirs = [];
      this.sandboxMode = false;
    } else {
      this.auditLogger = options.auditLogger;
      this.guard = options.guard;
      this.allowedVaultDirs = options.allowedVaultDirs ?? [];
      this.sandboxMode = Boolean(options.sandboxMode);
      this.sandboxRoot = options.sandboxRoot;
    }
  }

  public async restoreByRecordId(recordId: string): Promise<RestoreResult> {
    const record = this.auditLogger.findById(recordId);
    if (!record) {
      return { recordId, success: false, error: 'Audit record not found.' };
    }
    if (!record.restorable || record.status !== 'completed') {
      return { recordId, success: false, error: 'This item is not restorable or was already restored.' };
    }

    // Handle Ghost Uninstall Registry Entry restore from mandatory .reg backup
    if (record.action === 'ghost_remove') {
      if (!record.quarantinePath) {
        return { recordId, success: false, error: 'Missing .reg backup file reference.' };
      }
      if (
        this.allowedVaultDirs.length > 0 &&
        !isInsideAnyDir(record.quarantinePath, this.allowedVaultDirs)
      ) {
        return {
          recordId,
          success: false,
          error: 'Backup .reg file is outside PureDisk vault directories; restore refused.',
        };
      }
      const regRestore = await restoreGhostRegistryBackup(record.quarantinePath, {
        sandboxMode: this.sandboxMode,
        sandboxRoot: this.sandboxRoot,
      });
      if (!regRestore.success) {
        return { recordId, success: false, error: regRestore.error };
      }
      this.auditLogger.markRestored(record.id, record.path);
      this.auditLogger.append({
        id: `rec-restore-${crypto.randomBytes(5).toString('hex')}`,
        batchId: record.batchId,
        timestamp: Date.now(),
        action: 'restore',
        path: record.path,
        name: record.name,
        sizeBytes: 0,
        riskLevel: record.riskLevel,
        category: record.category,
        mode: record.mode,
        status: 'completed',
        restorable: false,
        detail: `Restored Ghost Uninstall entry from .reg backup (${path.basename(record.quarantinePath)})`,
      });
      return { recordId, success: true, restoredPath: record.path };
    }

    // Re-validate restore target with PathSafetyGuard (prevents symlink/sandbox escapes)
    if (this.guard) {
      const verdict = this.guard.evaluate(record.path);
      if (!verdict.allowed) {
        return {
          recordId,
          success: false,
          error: `Restore destination blocked by safety guard (${verdict.reasonCode}): ${verdict.reasonEn}`,
        };
      }
    }

    // Never silently overwrite a newer file that already exists at the original path
    if (fs.existsSync(record.path)) {
      return {
        recordId,
        success: false,
        error: `A file or folder already exists at "${record.path}". Move or rename it first to avoid overwriting.`,
      };
    }

    try {
      if (record.quarantinePath) {
        // Covers both Quarantine Vault and Isolated Sandbox Recycle Bin items
        if (
          this.allowedVaultDirs.length > 0 &&
          !isInsideAnyDir(record.quarantinePath, this.allowedVaultDirs)
        ) {
          return {
            recordId,
            success: false,
            error: 'Backup payload path is outside PureDisk vault directories; restore refused.',
          };
        }
        if (!fs.existsSync(record.quarantinePath)) {
          return {
            recordId,
            success: false,
            error: 'Backup payload is no longer present on disk.',
          };
        }
        restoreVaultMove(record.quarantinePath, record.path);
      } else if (record.mode === 'recycle_bin') {
        const restored = await restoreFromWindowsRecycleBin(record.path);
        if (!restored || !fs.existsSync(record.path)) {
          return {
            recordId,
            success: false,
            error: 'Item could not be located in Windows Recycle Bin (it may have been emptied or already restored).',
          };
        }
      } else {
        return { recordId, success: false, error: 'Dry-run entries cannot be restored.' };
      }

      this.auditLogger.markRestored(record.id, record.path);
      this.auditLogger.append({
        id: `rec-restore-${crypto.randomBytes(5).toString('hex')}`,
        batchId: record.batchId,
        timestamp: Date.now(),
        action: 'restore',
        path: record.path,
        name: record.name,
        sizeBytes: record.sizeBytes,
        riskLevel: record.riskLevel,
        category: record.category,
        mode: record.mode,
        status: 'completed',
        restorable: false,
        detail: `Restored from ${record.mode} (original record ${record.id})`,
      });

      return {
        recordId,
        success: true,
        restoredPath: record.path,
      };
    } catch (err) {
      return {
        recordId,
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
