import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { AppHealthStatus, AppSourceType, InstalledApp } from '@shared/types';
import { extractDriveLabel } from '@shared/format';
import { loadOrCreateSandbox } from '@core/sandbox/mockSandbox';
import { getWindowsPowerShellPath } from '@core/system/powershell';

const execFileAsync = promisify(execFile);

interface RawRegistryApp {
  DisplayName?: string;
  Publisher?: string;
  DisplayVersion?: string;
  InstallDate?: string;
  InstallLocation?: string;
  UninstallString?: string;
  QuietUninstallString?: string;
  DisplayIcon?: string;
  EstimatedSize?: number;
  SystemComponent?: number;
  ParentKeyName?: string;
  PSPath?: string;
  SourceHive?: AppSourceType;
}

interface RawAppxApp {
  Name?: string;
  Publisher?: string;
  Version?: string;
  InstallLocation?: string;
  PackageFullName?: string;
}

const SYSTEM_UNINSTALLER_BASENAMES = new Set([
  'msiexec.exe',
  'rundll32.exe',
  'cmd.exe',
  'powershell.exe',
  'wscript.exe',
  'cscript.exe',
]);

/**
 * Expands Windows %ENV_VAR% placeholders against process.env (case-insensitive on Windows).
 */
export function expandWindowsEnvVars(input: string): string {
  if (!input.includes('%')) return input;
  const envMap = new Map<string, string>();
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') envMap.set(k.toLowerCase(), v);
  }
  return input.replace(/%([^%]+)%/g, (full, name: string) => {
    const val = envMap.get(name.toLowerCase());
    return val !== undefined ? val : full;
  });
}

/**
 * Extracts the executable path from a Windows UninstallString or DisplayIcon value,
 * expanding %ENV% variables and supporting unquoted paths with spaces.
 */
export function parseExecutablePath(commandOrIcon?: string): string | null {
  if (!commandOrIcon || typeof commandOrIcon !== 'string') return null;
  const trimmed = expandWindowsEnvVars(commandOrIcon.trim());
  if (!trimmed) return null;

  // Handle quoted executable: "C:\Program Files\App\unins000.exe" /S
  if (trimmed.startsWith('"')) {
    const closeIdx = trimmed.indexOf('"', 1);
    if (closeIdx > 1) {
      return stripIconIndex(trimmed.slice(1, closeIdx));
    }
  }

  // Handle DisplayIcon with ",0" suffix or unquoted path with spaces ending in .exe/.bat/.cmd/.msi/.ico
  const stripped = stripIconIndex(trimmed);
  const exeMatch = /^([A-Za-z]:\\[^"]*?\.(?:exe|bat|cmd|msi|ico))(?:\s|$)/i.exec(stripped);
  if (exeMatch) return exeMatch[1];

  const firstToken = stripped.split(/\s+/)[0];
  if (firstToken && /^[A-Za-z]:\\/.test(firstToken)) {
    return firstToken;
  }
  return null;
}

function stripIconIndex(raw: string): string {
  return raw.replace(/,-?\d+$/, '').trim();
}

export function isSystemUninstallerBinary(exePath: string | null): boolean {
  if (!exePath) return false;
  return SYSTEM_UNINSTALLER_BASENAMES.has(path.win32.basename(exePath).toLowerCase());
}

export function formatRegistryInstallDate(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (/^\d{8}$/.test(cleaned)) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}-${cleaned.slice(6, 8)}`;
  }
  return cleaned;
}

export interface EvaluatedHealth {
  health: AppHealthStatus;
  evidenceZh: string;
  evidenceEn: string;
  resolvedInstallDir: string;
}

/**
 * Pure health & Ghost Entry evaluator: inspects install directory, uninstaller executable,
 * and icon binary on disk (read-only) to flag orphaned ghost entries and broken uninstallers.
 */
export function evaluateAppHealth(input: {
  installLocation?: string;
  uninstallString?: string;
  displayIcon?: string;
  source: AppSourceType;
}): EvaluatedHealth {
  const installLoc = expandWindowsEnvVars(
    (input.installLocation ?? '').trim().replace(/^"|"$/g, '')
  );
  const uninstallExe = parseExecutablePath(input.uninstallString);
  const iconExe = parseExecutablePath(input.displayIcon);

  const installDirExists = Boolean(installLoc && fs.existsSync(installLoc));
  const uninstallIsSystem = isSystemUninstallerBinary(uninstallExe);
  const uninstallExeExists = Boolean(uninstallExe && !uninstallIsSystem && fs.existsSync(uninstallExe));
  const iconExists = Boolean(iconExe && !isSystemUninstallerBinary(iconExe) && fs.existsSync(iconExe));

  // Derive install dir fallback from existing uninstall or icon path when InstallLocation is blank
  let resolvedInstallDir = installLoc;
  if (!resolvedInstallDir && uninstallExeExists && uninstallExe) {
    resolvedInstallDir = path.dirname(uninstallExe);
  } else if (!resolvedInstallDir && iconExists && iconExe) {
    resolvedInstallDir = path.dirname(iconExe);
  }

  // Case 1: Explicit non-system uninstaller path exists in registry, yet neither dir nor uninstaller nor icon exists
  const hasExplicitInstallLoc = installLoc.length > 0;
  const hasExplicitNonSysUninstaller = Boolean(uninstallExe && !uninstallIsSystem);

  if (
    !installDirExists &&
    !uninstallExeExists &&
    !iconExists &&
    (hasExplicitInstallLoc || hasExplicitNonSysUninstaller)
  ) {
    const missingRef = installLoc || uninstallExe || 'unknown path';
    return {
      health: 'ghost',
      evidenceZh: `幽灵条目：磁盘上已找不到安装目录或卸载程序 (${missingRef})，但 Windows 应用列表仍残留该项`,
      evidenceEn: `Ghost entry: neither install directory nor uninstaller exists on disk (${missingRef}), yet Windows still lists it`,
      resolvedInstallDir: installLoc,
    };
  }

  // Case 2: Install folder exists, but the dedicated uninstaller binary is gone
  if (installDirExists && hasExplicitNonSysUninstaller && !uninstallExeExists) {
    return {
      health: 'broken_uninstaller',
      evidenceZh: `卸载程序缺失：安装目录仍存在，但卸载程序 (${path.basename(uninstallExe!)}) 已丢失`,
      evidenceEn: `Broken uninstaller: install directory exists, but uninstaller (${path.basename(uninstallExe!)}) is missing`,
      resolvedInstallDir,
    };
  }

  return {
    health: 'healthy',
    evidenceZh: resolvedInstallDir
      ? `安装目录已校验存在 (${extractDriveLabel(resolvedInstallDir)})`
      : '系统已登记应用（只读校验正常）',
    evidenceEn: resolvedInstallDir
      ? `Install directory verified on disk (${extractDriveLabel(resolvedInstallDir)})`
      : 'Registered application verified (read-only)',
    resolvedInstallDir,
  };
}

function quickDirSize(dirPath: string, maxFiles = 2500): number {
  if (!dirPath || !fs.existsSync(dirPath)) return 0;
  let total = 0;
  let count = 0;
  const stack = [dirPath];
  while (stack.length > 0 && count < maxFiles) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (count >= maxFiles) break;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          total += fs.statSync(full).size;
          count += 1;
        } catch {
          // ignore
        }
      }
    }
  }
  return total;
}

/**
 * Discovers installed Win32 & Microsoft Store (AppX) applications in strictly READ-ONLY mode.
 * Never writes or deletes any Windows Registry keys.
 */
export async function listInstalledApps(options?: {
  sandboxMode?: boolean;
  sandboxRoot?: string;
}): Promise<InstalledApp[]> {
  if (options?.sandboxMode) {
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    return manifest.mockApps.map((app) => ({ ...app }));
  }

  if (process.platform !== 'win32') return [];

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $hives = @(
      @{ Path = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; Source = 'win32_hklm' },
      @{ Path = 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; Source = 'win32_wow64' },
      @{ Path = 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; Source = 'win32_hkcu' }
    )
    $win32 = @()
    foreach ($h in $hives) {
      $items = Get-ItemProperty -Path $h.Path | Where-Object {
        $_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName
      }
      foreach ($it in $items) {
        $win32 += [PSCustomObject]@{
          DisplayName = [string]$it.DisplayName
          Publisher = [string]$it.Publisher
          DisplayVersion = [string]$it.DisplayVersion
          InstallDate = [string]$it.InstallDate
          InstallLocation = [string]$it.InstallLocation
          UninstallString = [string]$it.UninstallString
          QuietUninstallString = [string]$it.QuietUninstallString
          DisplayIcon = [string]$it.DisplayIcon
          EstimatedSize = if ($it.EstimatedSize) { [int64]$it.EstimatedSize } else { 0 }
          PSPath = [string]$it.PSPath
          SourceHive = $h.Source
        }
      }
    }
    $appx = @(Get-AppxPackage | Where-Object {
      -not $_.IsFramework -and $_.SignatureKind -ne 'System' -and $_.InstallLocation
    } | Select-Object Name, Publisher, Version, InstallLocation, PackageFullName)

    [PSCustomObject]@{ win32 = $win32; appx = $appx } | ConvertTo-Json -Depth 4 -Compress
  `;

  try {
    const { stdout } = await execFileAsync(
      getWindowsPowerShellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { windowsHide: true, timeout: 25000, maxBuffer: 12 * 1024 * 1024 }
    );
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed) as {
      win32?: RawRegistryApp[] | RawRegistryApp;
      appx?: RawAppxApp[] | RawAppxApp;
    };

    const rawWin32 = Array.isArray(parsed.win32)
      ? parsed.win32
      : parsed.win32
        ? [parsed.win32]
        : [];
    const rawAppx = Array.isArray(parsed.appx)
      ? parsed.appx
      : parsed.appx
        ? [parsed.appx]
        : [];

    const dedup = new Map<string, InstalledApp>();

    for (const item of rawWin32) {
      const name = (item.DisplayName ?? '').trim();
      if (!name) continue;
      const source: AppSourceType = item.SourceHive ?? 'win32_hklm';
      const evalResult = evaluateAppHealth({
        installLocation: item.InstallLocation,
        uninstallString: item.UninstallString,
        displayIcon: item.DisplayIcon,
        source,
      });

      const estimatedBytes = typeof item.EstimatedSize === 'number' && item.EstimatedSize > 0
        ? item.EstimatedSize * 1024
        : 0;
      let sizeBytes = estimatedBytes;
      let sizeSource: InstalledApp['sizeSource'] = estimatedBytes > 0 ? 'estimated' : 'unknown';

      // Compute quick directory size estimate when registry EstimatedSize is missing (strictly bounded for speed)
      if (sizeBytes === 0 && evalResult.resolvedInstallDir && fs.existsSync(evalResult.resolvedInstallDir)) {
        const computed = quickDirSize(evalResult.resolvedInstallDir, 220);
        if (computed > 0) {
          sizeBytes = computed;
          sizeSource = 'computed';
        }
      }

      const id = `app-${crypto
        .createHash('sha1')
        .update(`${source}|${name}|${item.DisplayVersion ?? ''}|${item.PSPath ?? ''}`)
        .digest('hex')
        .slice(0, 12)}`;

      const regDisplay = (item.PSPath ?? '').replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, '');
      const key = `${source}::${name.toLowerCase()}::${(item.DisplayVersion ?? '').toLowerCase()}`;
      if (!dedup.has(key)) {
        dedup.set(key, {
          id,
          name,
          publisher: (item.Publisher ?? '').trim() || 'Unknown Publisher',
          version: (item.DisplayVersion ?? '').trim() || '-',
          installDate: formatRegistryInstallDate(item.InstallDate),
          installLocation: evalResult.resolvedInstallDir || (item.InstallLocation ?? '').trim(),
          drive: extractDriveLabel(evalResult.resolvedInstallDir || item.UninstallString || 'C:\\'),
          uninstallString: (item.UninstallString ?? '').trim(),
          quietUninstallString: (item.QuietUninstallString ?? '').trim() || undefined,
          displayIcon: (item.DisplayIcon ?? '').trim() || undefined,
          sizeBytes,
          sizeSource,
          source,
          health: evalResult.health,
          healthEvidenceZh: evalResult.evidenceZh,
          healthEvidenceEn: evalResult.evidenceEn,
          registryKeyPath: regDisplay || undefined,
        });
      }
    }

    for (const pkg of rawAppx) {
      const rawName = (pkg.Name ?? '').trim();
      if (!rawName || rawName.startsWith('Microsoft.NET') || rawName.startsWith('Microsoft.VCLibs')) {
        continue;
      }
      const friendlyName = rawName.split('.').slice(-1)[0] || rawName;
      const installLoc = (pkg.InstallLocation ?? '').trim();
      const exists = Boolean(installLoc && fs.existsSync(installLoc));
      const sizeBytes = exists ? quickDirSize(installLoc, 200) : 0;

      const id = `appx-${crypto.createHash('sha1').update(pkg.PackageFullName ?? rawName).digest('hex').slice(0, 12)}`;
      const key = `appx::${rawName.toLowerCase()}`;
      if (!dedup.has(key)) {
        dedup.set(key, {
          id,
          name: friendlyName === rawName ? rawName : `${friendlyName} (${rawName})`,
          publisher: (pkg.Publisher ?? '').replace(/^CN=/, '').split(',')[0] || 'Microsoft Store',
          version: (pkg.Version ?? '').trim() || '-',
          installDate: '',
          installLocation: installLoc,
          drive: extractDriveLabel(installLoc || 'C:\\'),
          uninstallString: '',
          sizeBytes,
          sizeSource: sizeBytes > 0 ? 'computed' : 'unknown',
          source: 'store_appx',
          health: exists ? 'healthy' : 'ghost',
          healthEvidenceZh: exists
            ? 'Microsoft Store 应用包校验正常'
            : 'Store 应用安装目录缺失，可能为残留应用包',
          healthEvidenceEn: exists
            ? 'Microsoft Store AppX package verified'
            : 'Store package install directory is missing',
          packageFullName: pkg.PackageFullName,
        });
      }
    }

    const result = Array.from(dedup.values());
    // Surface Ghost & Broken entries first, then largest apps
    const priority: Record<AppHealthStatus, number> = {
      ghost: 0,
      broken_uninstaller: 1,
      healthy: 2,
    };
    result.sort((a, b) => {
      if (priority[a.health] !== priority[b.health]) {
        return priority[a.health] - priority[b.health];
      }
      return b.sizeBytes - a.sizeBytes;
    });
    return result;
  } catch {
    return [];
  }
}

/**
 * Parses a Windows command line into [executable, args] without invoking cmd.exe shell interpolation.
 * Properly handles both quoted paths and unquoted Windows paths containing spaces (e.g. C:\Program Files\...).
 */
export function splitCommandArgs(commandLine: string): { exe: string; args: string[] } | null {
  const expanded = expandWindowsEnvVars(commandLine.trim());
  if (!expanded) return null;

  // Handle unquoted drive path with spaces cleanly via parseExecutablePath
  if (!expanded.startsWith('"')) {
    const parsedExe = parseExecutablePath(expanded);
    if (parsedExe && expanded.toLowerCase().startsWith(parsedExe.toLowerCase())) {
      const remainder = expanded.slice(parsedExe.length).trim();
      const args = remainder ? tokenizeArgs(remainder) : [];
      return { exe: parsedExe, args };
    }
  }

  const tokens = tokenizeArgs(expanded);
  if (tokens.length === 0) return null;
  return { exe: tokens[0], args: tokens.slice(1) };
}

function tokenizeArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (/\s/.test(ch) && !inQuotes) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Safely launches an application's official uninstaller after explicit user confirmation.
 * Attaches spawn error handling so missing/elevation-required binaries never crash Electron.
 * Never modifies the Windows Registry directly.
 */
export async function launchOfficialUninstaller(
  app: InstalledApp,
  options: { confirmedByUser: boolean; sandboxMode?: boolean }
): Promise<{ launched: boolean; message: string }> {
  if (!options.confirmedByUser) {
    return { launched: false, message: 'User confirmation is required before launching an uninstaller.' };
  }

  if (options.sandboxMode || app.source === 'sandbox_mock') {
    if (app.health === 'ghost') {
      return {
        launched: false,
        message:
          'This is a Ghost entry whose uninstaller no longer exists. PureDisk v1 does not edit the Registry directly — scan file leftovers or use Windows Settings.',
      };
    }
    if (app.health === 'broken_uninstaller') {
      return {
        launched: false,
        message: 'Official uninstaller binary is missing. You can inspect and safely recycle leftover files instead.',
      };
    }
    return {
      launched: true,
      message: `[Sandbox Simulation] Simulated launching official uninstaller for "${app.name}". Zero host changes performed.`,
    };
  }

  if (app.health === 'ghost' || !app.uninstallString) {
    return {
      launched: false,
      message: 'No valid official uninstaller is available for this entry. Registry modification is disabled in v1 for safety.',
    };
  }

  const parsed = splitCommandArgs(app.uninstallString);
  if (!parsed) {
    return { launched: false, message: 'Could not parse official uninstaller command safely.' };
  }

  // Only permit either an existing absolute Windows executable or known system msiexec.exe
  const isMsiExec = /^msiexec(?:\.exe)?$/i.test(path.win32.basename(parsed.exe));
  if (!isMsiExec) {
    if (!/^[A-Za-z]:\\/.test(parsed.exe) || !fs.existsSync(parsed.exe)) {
      return { launched: false, message: `Uninstaller executable not found: ${parsed.exe}` };
    }
  }

  return new Promise((resolve) => {
    try {
      const child = spawn(parsed.exe, parsed.args, {
        detached: true,
        stdio: 'ignore',
        shell: false,
        windowsHide: false,
      });

      let settled = false;
      child.once('error', (err: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        const hint =
          err.code === 'EACCES'
            ? 'Uninstaller requires Administrator elevation. Use on-demand UAC elevation in PureDisk first.'
            : `Failed to launch uninstaller: ${err.message}`;
        resolve({ launched: false, message: hint });
      });

      child.once('spawn', () => {
        if (settled) return;
        settled = true;
        child.unref();
        resolve({ launched: true, message: `Launched official uninstaller for ${app.name}.` });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      resolve({ launched: false, message: `Failed to launch uninstaller: ${msg}` });
    }
  });
}
