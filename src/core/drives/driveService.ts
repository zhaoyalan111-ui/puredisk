import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DriveInfo, StorageSegment } from '@shared/types';
import { loadOrCreateSandbox } from '@core/sandbox/mockSandbox';
import { getWindowsPowerShellPath } from '@core/system/powershell';

const execFileAsync = promisify(execFile);

interface RawWinDisk {
  DeviceID: string;
  VolumeName: string | null;
  FileSystem: string | null;
  DriveType: number;
  Size: number | null;
  FreeSpace: number | null;
}

function computeHealth(usedPercent: number): DriveInfo['health'] {
  if (usedPercent >= 88) return 'critical';
  if (usedPercent >= 75) return 'warning';
  return 'healthy';
}

function mapDriveType(winType: number): DriveInfo['driveType'] {
  if (winType === 2) return 'removable';
  if (winType === 4) return 'network';
  return 'fixed';
}

function buildHonestUsageBreakdown(usedBytes: number, isSystem: boolean): StorageSegment[] {
  if (usedBytes <= 0) return [];
  return [
    {
      key: 'used',
      labelZh: isSystem ? '已用空间（系统与应用）' : '已用空间',
      labelEn: isSystem ? 'Used Space (OS & Data)' : 'Used Space',
      bytes: usedBytes,
      color: isSystem ? '#0071E3' : '#5E5CE6',
    },
  ];
}

function measureDirSizeSync(dirPath: string): number {
  let total = 0;
  if (!fs.existsSync(dirPath)) return 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          total += fs.statSync(full).size;
        } catch {
          // skip unreadable
        }
      }
    }
  }
  return total;
}

export async function getDrives(options?: {
  sandboxMode?: boolean;
  sandboxRoot?: string;
}): Promise<DriveInfo[]> {
  if (options?.sandboxMode) {
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    return manifest.drives.map((d) => {
      const actualSandboxBytes = measureDirSizeSync(d.rootPath);
      // Combine realistic virtual disk telemetry with real live sandbox file changes so cleanup visibly frees space
      const usedBytes = Math.min(d.virtualTotalBytes, d.virtualUsedOffsetBytes + actualSandboxBytes * 512);
      const freeBytes = Math.max(0, d.virtualTotalBytes - usedBytes);
      const usedPercent = Number(((usedBytes / d.virtualTotalBytes) * 100).toFixed(1));
      return {
        id: d.id,
        letter: d.letter,
        rootPath: d.rootPath,
        label: d.label,
        fileSystem: 'NTFS (Sandbox)',
        driveType: 'sandbox',
        totalBytes: d.virtualTotalBytes,
        usedBytes,
        freeBytes,
        usedPercent,
        health: computeHealth(usedPercent),
        isSystemDrive: d.isSystemDrive,
        breakdown: buildHonestUsageBreakdown(usedBytes, d.isSystemDrive),
      };
    });
  }

  const systemDrive = (process.env.SystemDrive ?? 'C:').toUpperCase();
  const psScript = `
    $disks = Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DriveType=2 OR DriveType=3" |
      Select-Object DeviceID, VolumeName, FileSystem, DriveType, Size, FreeSpace
    if ($null -eq $disks) { '[]' } else { @($disks) | ConvertTo-Json -Compress }
  `;

  try {
    const { stdout } = await execFileAsync(
      getWindowsPowerShellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { windowsHide: true, timeout: 10000, maxBuffer: 2 * 1024 * 1024 }
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed) as RawWinDisk | RawWinDisk[];
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list
      .filter((d) => d.DeviceID && typeof d.Size === 'number' && d.Size > 0)
      .map((d) => {
        const letter = d.DeviceID.toUpperCase();
        const totalBytes = Number(d.Size ?? 0);
        const freeBytes = Number(d.FreeSpace ?? 0);
        const usedBytes = Math.max(0, totalBytes - freeBytes);
        const usedPercent = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;
        const isSystem = letter === systemDrive;
        return {
          id: letter,
          letter,
          rootPath: `${letter}\\`,
          label: d.VolumeName?.trim() || (isSystem ? 'Local Disk (System)' : 'Local Disk'),
          fileSystem: d.FileSystem || 'NTFS',
          driveType: mapDriveType(d.DriveType),
          totalBytes,
          usedBytes,
          freeBytes,
          usedPercent,
          health: computeHealth(usedPercent),
          isSystemDrive: isSystem,
          breakdown: buildHonestUsageBreakdown(usedBytes, isSystem),
        };
      })
      .sort((a, b) => a.letter.localeCompare(b.letter));
  } catch {
    return [];
  }
}
