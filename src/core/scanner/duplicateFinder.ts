import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DuplicateFileEntry, DuplicateGroup, DuplicateScanResult } from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { extractDriveLabel } from '@shared/format';

export interface DuplicateScanOptions {
  minSizeBytes?: number;
  maxFiles?: number;
  guard?: PathSafetyGuard;
}

const SKIP_DIRS = new Set([
  'windows',
  '$recycle.bin',
  'system volume information',
  '.git',
  'node_modules',
  'program files',
  'program files (x86)',
]);

const PARTIAL_CHUNK_BYTES = 8192;

function computePartialHash(filePath: string, sizeBytes: number): string | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const hash = crypto.createHash('sha256');
    const headLen = Math.min(PARTIAL_CHUNK_BYTES, sizeBytes);
    const headBuf = Buffer.alloc(headLen);
    const headRead = fs.readSync(fd, headBuf, 0, headLen, 0);
    hash.update(headBuf.subarray(0, headRead));

    if (sizeBytes > PARTIAL_CHUNK_BYTES) {
      const tailLen = Math.min(PARTIAL_CHUNK_BYTES, sizeBytes - PARTIAL_CHUNK_BYTES);
      const tailBuf = Buffer.alloc(tailLen);
      const tailRead = fs.readSync(fd, tailBuf, 0, tailLen, sizeBytes - tailLen);
      hash.update(tailBuf.subarray(0, tailRead));
    }
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

function computeFullSha256(filePath: string): Promise<string | null> {
  return new Promise((resolve) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', () => resolve(null));
  });
}

/**
 * Czkawka-inspired 3-stage exact duplicate file finder:
 * Stage 1: Exact file size bucketing (0 file reads)
 * Stage 2: Partial 8KB head + 8KB tail SHA-256 fingerprint
 * Stage 3: Full streaming SHA-256 verification
 */
export async function findDuplicateFiles(
  rootPaths: string[],
  options: DuplicateScanOptions = {}
): Promise<DuplicateScanResult> {
  const startedAt = Date.now();
  const minSizeBytes = options.minSizeBytes ?? 64 * 1024;
  const maxFiles = options.maxFiles ?? 40000;
  const guard = options.guard ?? new PathSafetyGuard();

  // Stage 1: Group by exact byte size (deduplicating overlapping roots & hard links)
  const bySize = new Map<number, Array<{ path: string; name: string; sizeBytes: number; modifiedAt: number }>>();
  const seenPaths = new Set<string>();
  const seenInodes = new Set<string>();
  let scannedFiles = 0;

  for (const root of rootPaths) {
    if (!fs.existsSync(root)) continue;
    const stack = [path.resolve(root)];

    while (stack.length > 0 && scannedFiles < maxFiles) {
      const dir = stack.pop()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (scannedFiles >= maxFiles) break;
        if (entry.isSymbolicLink()) continue;

        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
          stack.push(full);
          continue;
        }

        try {
          const st = fs.statSync(full);
          if (st.size < minSizeBytes) continue;
          const verdict = guard.evaluate(full);
          if (!verdict.allowed) continue;

          // Prevent self-duplicates from overlapping roots and skip hard links sharing an inode
          if (seenPaths.has(verdict.normalizedPath)) continue;
          seenPaths.add(verdict.normalizedPath);

          if (st.ino > 0) {
            const inodeKey = `${st.dev}:${st.ino}`;
            if (seenInodes.has(inodeKey)) continue;
            seenInodes.add(inodeKey);
          }

          scannedFiles += 1;
          const bucket = bySize.get(st.size) ?? [];
          bucket.push({
            path: full,
            name: entry.name,
            sizeBytes: st.size,
            modifiedAt: st.mtimeMs,
          });
          bySize.set(st.size, bucket);
        } catch {
          // ignore unreadable
        }
      }
    }
  }

  // Stage 2: Partial head+tail fingerprint for size buckets with >=2 files
  const byPartial = new Map<string, Array<{ path: string; name: string; sizeBytes: number; modifiedAt: number }>>();
  for (const [size, files] of bySize.entries()) {
    if (files.length < 2) continue;
    for (const file of files) {
      const partial = computePartialHash(file.path, size);
      if (!partial) continue;
      const key = `${size}:${partial}`;
      const bucket = byPartial.get(key) ?? [];
      bucket.push(file);
      byPartial.set(key, bucket);
    }
  }

  // Stage 3: Full SHA-256 verification
  const byFull = new Map<string, Array<{ path: string; name: string; sizeBytes: number; modifiedAt: number }>>();
  for (const candidates of byPartial.values()) {
    if (candidates.length < 2) continue;
    for (const file of candidates) {
      const fullHash = await computeFullSha256(file.path);
      if (!fullHash) continue;
      const bucket = byFull.get(fullHash) ?? [];
      bucket.push(file);
      byFull.set(fullHash, bucket);
    }
  }

  const groups: DuplicateGroup[] = [];
  let totalDuplicateFiles = 0;
  let totalWastedBytes = 0;

  for (const [hash, files] of byFull.entries()) {
    if (files.length < 2) continue;

    // Keep oldest or shortest-path copy as the recommended original so user never deletes all copies
    const sorted = [...files].sort((a, b) => {
      if (a.modifiedAt !== b.modifiedAt) return a.modifiedAt - b.modifiedAt;
      return a.path.length - b.path.length;
    });

    const mapped: DuplicateFileEntry[] = sorted.map((f, idx) => ({
      path: f.path,
      name: f.name,
      sizeBytes: f.sizeBytes,
      modifiedAt: f.modifiedAt,
      drive: extractDriveLabel(f.path),
      recommendedKeep: idx === 0,
    }));

    const sizeBytes = sorted[0].sizeBytes;
    const wastedBytes = sizeBytes * (sorted.length - 1);
    totalDuplicateFiles += sorted.length - 1;
    totalWastedBytes += wastedBytes;

    groups.push({
      hash,
      sizeBytes,
      wastedBytes,
      files: mapped,
    });
  }

  groups.sort((a, b) => b.wastedBytes - a.wastedBytes);

  return {
    scannedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    scannedFiles,
    totalGroups: groups.length,
    totalDuplicateFiles,
    totalWastedBytes,
    groups,
  };
}
