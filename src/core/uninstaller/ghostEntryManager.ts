import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GhostRemoveResult, InstalledApp } from '@shared/types';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { evaluateAppHealth } from '@core/uninstaller/appDiscovery';
import { loadOrCreateSandbox } from '@core/sandbox/mockSandbox';

const execFileAsync = promisify(execFile);

const ALLOWED_UNINSTALL_PREFIXES = [
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\',
  'HKEY_CURRENT_USER\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\',
];

function getRegExePath(): string {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return path.win32.join(sysRoot, 'System32', 'reg.exe');
}

export interface ValidatedGhostKey {
  valid: boolean;
  canonicalKey?: string;
  isMachineHive?: boolean;
  error?: string;
}

/**
 * Strictly validates that a registry key is a SINGLE direct child subkey under one of the
 * 3 standard Windows Uninstall hives. Blocks root keys, nested subkeys, HKLM\SYSTEM, wildcards, etc.
 */
export function validateGhostUninstallKey(rawKey?: string): ValidatedGhostKey {
  if (!rawKey || typeof rawKey !== 'string') {
    return { valid: false, error: 'Missing registry key path.' };
  }

  let normalized = rawKey
    .trim()
    .replace(/^Microsoft\.PowerShell\.Core\\Registry::/i, '')
    .replace(/\s*\(Mock Read-Only\)\s*$/i, '')
    .replace(/\//g, '\\')
    .replace(/\\+$/, '');

  // Expand short hive prefixes to canonical reg.exe root names
  if (/^HKLM\\/i.test(normalized)) {
    normalized = `HKEY_LOCAL_MACHINE\\${normalized.slice(5)}`;
  } else if (/^HKCU\\/i.test(normalized)) {
    normalized = `HKEY_CURRENT_USER\\${normalized.slice(5)}`;
  }

  if (/[\x00-\x1f*?"]/.test(normalized)) {
    return { valid: false, error: 'Registry key contains forbidden control or wildcard characters.' };
  }

  const lower = normalized.toLowerCase();
  const matchedPrefix = ALLOWED_UNINSTALL_PREFIXES.find((prefix) =>
    lower.startsWith(prefix.toLowerCase())
  );
  if (!matchedPrefix) {
    return {
      valid: false,
      error:
        'Refused: only direct child subkeys under Windows Uninstall hives (HKLM/WOW6432Node/HKCU) are permitted.',
    };
  }

  const subkeyName = normalized.slice(matchedPrefix.length);
  if (!subkeyName || subkeyName.includes('\\') || subkeyName === '.' || subkeyName === '..') {
    return {
      valid: false,
      error: 'Refused: target must be a single direct Uninstall subkey (not the Uninstall root or nested key).',
    };
  }

  const canonicalKey = `${matchedPrefix}${subkeyName}`;
  const isMachineHive = canonicalKey.startsWith('HKEY_LOCAL_MACHINE\\');

  return { valid: true, canonicalKey, isMachineHive };
}

export interface RemoveGhostOptions {
  confirmedByUser: boolean;
  dryRun?: boolean;
  sandboxMode?: boolean;
  sandboxRoot?: string;
  regBackupDir: string;
  auditLogger: AuditLogger;
  /** Injectable reg.exe runner for deterministic unit tests */
  regRunner?: (args: string[]) => Promise<{ stdout: string; stderr: string }>;
}

async function defaultRegRunner(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(getRegExePath(), args, {
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 2 * 1024 * 1024,
  });
}

/**
 * Surgically removes a single verified Ghost Uninstall registry entry AFTER exporting a mandatory
 * `.reg` backup file so the entry can be restored with one click from PureDisk's Audit Log.
 */
export async function removeGhostUninstallEntry(
  app: InstalledApp,
  options: RemoveGhostOptions
): Promise<GhostRemoveResult> {
  if (options.confirmedByUser !== true) {
    return { success: false, message: 'Explicit user confirmation is required.' };
  }

  if (app.health !== 'ghost') {
    return {
      success: false,
      message: 'Refused: only verified Ghost entries (missing install folder & uninstaller) can be removed.',
    };
  }

  if (app.source === 'store_appx') {
    return {
      success: false,
      message: 'Microsoft Store AppX entries are not registry Uninstall keys; manage them via Windows Settings.',
    };
  }

  const keyCheck = validateGhostUninstallKey(app.registryKeyPath);
  if (!keyCheck.valid || !keyCheck.canonicalKey) {
    return { success: false, message: keyCheck.error ?? 'Invalid Uninstall registry key.' };
  }

  // Re-verify on disk right before deletion to make sure the app wasn't just reinstalled
  if (!options.sandboxMode) {
    const liveCheck = evaluateAppHealth({
      installLocation: app.installLocation,
      uninstallString: app.uninstallString,
      displayIcon: app.displayIcon,
      source: app.source,
    });
    if (liveCheck.health !== 'ghost') {
      return {
        success: false,
        message: 'Refused: live disk verification indicates this application still exists on disk.',
      };
    }
  }

  const timestamp = Date.now();
  const recordId = `rec-ghost-${crypto.randomBytes(6).toString('hex')}`;
  const batchId = `ghost-${timestamp}`;

  // Dry-Run simulation
  if (options.dryRun) {
    options.auditLogger.append({
      id: recordId,
      batchId,
      timestamp,
      action: 'dry_run',
      path: keyCheck.canonicalKey,
      name: `${app.name} (Ghost Uninstall Entry)`,
      sizeBytes: 0,
      riskLevel: 'caution',
      category: 'app_leftover',
      mode: 'dry_run',
      status: 'completed',
      restorable: false,
      detail: 'Dry-Run simulation: validated Ghost Uninstall key without modifying Registry',
    });
    return {
      success: true,
      recordId,
      simulated: true,
      message: `[Dry-Run] Verified Ghost entry "${app.name}". Zero registry changes performed.`,
    };
  }

  fs.mkdirSync(options.regBackupDir, { recursive: true });
  const safeName = app.name.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_').slice(0, 48) || 'ghost';
  const backupPath = path.join(options.regBackupDir, `${recordId}__${safeName}.reg`);

  // Isolated Sandbox Mode: NEVER touch host Windows Registry — simulate full backup & manifest removal
  if (options.sandboxMode || app.source === 'sandbox_mock') {
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    const backupContent = [
      'Windows Registry Editor Version 5.00',
      '',
      `; PureDisk Sandbox Ghost Entry Backup (${app.name})`,
      `; PUREDISK_SANDBOX_APP_JSON=${JSON.stringify(app)}`,
      `[${keyCheck.canonicalKey}]`,
      `"DisplayName"=${JSON.stringify(app.name)}`,
      `"Publisher"=${JSON.stringify(app.publisher)}`,
      `"DisplayVersion"=${JSON.stringify(app.version)}`,
      '',
    ].join('\r\n');
    fs.writeFileSync(backupPath, backupContent, 'utf8');

    manifest.mockApps = manifest.mockApps.filter((a) => a.id !== app.id);
    fs.writeFileSync(
      path.join(manifest.rootDir, 'sandbox-manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );

    options.auditLogger.append({
      id: recordId,
      batchId,
      timestamp,
      action: 'ghost_remove',
      path: keyCheck.canonicalKey,
      name: `${app.name} (Ghost Uninstall Entry)`,
      sizeBytes: 0,
      riskLevel: 'caution',
      category: 'app_leftover',
      mode: 'quarantine',
      status: 'completed',
      quarantinePath: backupPath,
      restorable: true,
      detail: 'Removed mock Ghost entry in Sandbox (with .reg backup; host Registry untouched)',
    });

    return {
      success: true,
      recordId,
      backupPath,
      message: `已移除沙盒幽灵条目「${app.name}」，并已自动生成 .reg 备份（可在日志中心一键恢复）。`,
    };
  }

  // Real Windows Production Mode: Step 1 = mandatory reg.exe export backup; Step 2 = reg.exe delete
  const runReg = options.regRunner ?? defaultRegRunner;

  try {
    await runReg(['export', keyCheck.canonicalKey, backupPath, '/y']);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `已中止删除：导出 .reg 安全备份失败 (${rawMsg})，注册表未被修改。`,
    };
  }

  // Verify backup file is non-empty before proceeding with delete
  if (!fs.existsSync(backupPath) || fs.statSync(backupPath).size === 0) {
    return {
      success: false,
      message: '已中止删除：未能生成有效的 .reg 备份文件，注册表未被修改。',
    };
  }

  try {
    await runReg(['delete', keyCheck.canonicalKey, '/f']);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const lower = rawMsg.toLowerCase();
    const needsElevation =
      keyCheck.isMachineHive ||
      lower.includes('access is denied') ||
      lower.includes('拒绝访问') ||
      lower.includes('denied');

    options.auditLogger.append({
      id: recordId,
      batchId,
      timestamp,
      action: 'ghost_remove',
      path: keyCheck.canonicalKey,
      name: `${app.name} (Ghost Uninstall Entry)`,
      sizeBytes: 0,
      riskLevel: 'caution',
      category: 'app_leftover',
      mode: 'quarantine',
      status: 'failed',
      quarantinePath: backupPath,
      restorable: false,
      detail: needsElevation
        ? 'ELEVATION_REQUIRED: HKLM Uninstall key requires Administrator UAC elevation'
        : rawMsg,
    });

    return {
      success: false,
      recordId,
      backupPath,
      needsElevation,
      message: needsElevation
        ? '该幽灵条目位于系统级注册表 (HKLM)，需要管理员权限才能移除。请点击「以管理员身份按需重启 (UAC)」后重试。'
        : `移除幽灵条目失败：${rawMsg}`,
    };
  }

  options.auditLogger.append({
    id: recordId,
    batchId,
    timestamp,
    action: 'ghost_remove',
    path: keyCheck.canonicalKey,
    name: `${app.name} (Ghost Uninstall Entry)`,
    sizeBytes: 0,
    riskLevel: 'caution',
    category: 'app_leftover',
    mode: 'quarantine',
    status: 'completed',
    quarantinePath: backupPath,
    restorable: true,
    detail: `Removed Ghost Uninstall key with mandatory .reg backup (${path.basename(backupPath)})`,
  });

  return {
    success: true,
    recordId,
    backupPath,
    message: `已彻底移除幽灵条目「${app.name}」，并在备份库保存了可一键还原的 .reg 备份。`,
  };
}

/**
 * Restores a previously backed-up Ghost Uninstall `.reg` file back into Sandbox or Windows Registry.
 */
export async function restoreGhostRegistryBackup(
  backupPath: string,
  options: {
    sandboxMode?: boolean;
    sandboxRoot?: string;
    regRunner?: (args: string[]) => Promise<{ stdout: string; stderr: string }>;
  } = {}
): Promise<{ success: boolean; error?: string }> {
  if (!fs.existsSync(backupPath)) {
    return { success: false, error: 'Registry backup (.reg) file is no longer present on disk.' };
  }

  if (options.sandboxMode) {
    const content = fs.readFileSync(backupPath, 'utf8');
    const marker = /; PUREDISK_SANDBOX_APP_JSON=(.+)$/m.exec(content);
    if (!marker) {
      return { success: false, error: 'Invalid sandbox .reg backup format.' };
    }
    const restoredApp = JSON.parse(marker[1].trim()) as InstalledApp;
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    if (!manifest.mockApps.some((a) => a.id === restoredApp.id)) {
      manifest.mockApps.push(restoredApp);
      fs.writeFileSync(
        path.join(manifest.rootDir, 'sandbox-manifest.json'),
        JSON.stringify(manifest, null, 2),
        'utf8'
      );
    }
    return { success: true };
  }

  const runReg = options.regRunner ?? defaultRegRunner;
  try {
    await runReg(['import', backupPath]);
    return { success: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: `Failed to import .reg backup (may require UAC Administrator elevation): ${msg}`,
    };
  }
}
