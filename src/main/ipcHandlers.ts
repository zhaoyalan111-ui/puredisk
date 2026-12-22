import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import type {
  AppSettings,
  CleanupRequest,
  DeleteMode,
  InstalledApp,
  ScanProgressEvent,
} from '@shared/types';
import { APP_VERSION } from '@shared/version';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { createMockSandbox, getDefaultSandboxRoot, loadOrCreateSandbox } from '@core/sandbox/mockSandbox';
import { getDrives } from '@core/drives/driveService';
import { launchOfficialUninstaller } from '@core/uninstaller/appDiscovery';
import { removeGhostUninstallEntry } from '@core/uninstaller/ghostEntryManager';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { CleanupExecutor } from '@core/cleaner/cleanupExecutor';
import { RestoreService } from '@core/cleaner/restoreService';
import { checkIsElevated, relaunchElevated } from '@core/system/elevation';
import { ScanWorkerManager } from './scanWorkerManager';

const ALLOWED_THEMES = new Set(['light', 'dark', 'system']);
const ALLOWED_LANGS = new Set(['zh-CN', 'en-US']);
const ALLOWED_DELETE_MODES = new Set<DeleteMode>(['recycle_bin', 'quarantine', 'dry_run']);

function createDefaultSettings(): AppSettings {
  return {
    theme: 'light',
    language: 'zh-CN',
    deleteMode: 'recycle_bin',
    dryRunDefault: false,
    sandboxMode: false,
    sandboxRoot: getDefaultSandboxRoot(),
    whitelist: [],
    largeFileThresholdMb: 100,
    dormantNodeModulesDays: 30,
  };
}

class SettingsStore {
  private readonly filePath: string;
  private cache: AppSettings;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'puredisk-settings.json');
    this.cache = this.load();
  }

  private load(): AppSettings {
    const defaults = createDefaultSettings();
    if (!fs.existsSync(this.filePath)) return defaults;
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<AppSettings>;
      return { ...defaults, ...raw };
    } catch {
      return defaults;
    }
  }

  public get(): AppSettings {
    return { ...this.cache };
  }

  /**
   * Strict allowlisted preference update for renderer IPC.
   * NEVER permits renderer IPC to mutate `sandboxRoot` or `sandboxMode`.
   */
  public updateUserPreferences(partial: Partial<AppSettings>): AppSettings {
    const next: AppSettings = { ...this.cache };
    if (typeof partial.theme === 'string' && ALLOWED_THEMES.has(partial.theme)) {
      next.theme = partial.theme;
    }
    if (typeof partial.language === 'string' && ALLOWED_LANGS.has(partial.language)) {
      next.language = partial.language;
    }
    if (typeof partial.deleteMode === 'string' && ALLOWED_DELETE_MODES.has(partial.deleteMode)) {
      next.deleteMode = partial.deleteMode;
    }
    if (typeof partial.dryRunDefault === 'boolean') {
      next.dryRunDefault = partial.dryRunDefault;
    }
    if (Array.isArray(partial.whitelist)) {
      next.whitelist = partial.whitelist
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0 && !p.startsWith('\\\\'))
        .slice(0, 200);
    }
    if (typeof partial.largeFileThresholdMb === 'number' && Number.isFinite(partial.largeFileThresholdMb)) {
      next.largeFileThresholdMb = Math.min(10000, Math.max(10, Math.round(partial.largeFileThresholdMb)));
    }
    if (typeof partial.dormantNodeModulesDays === 'number' && Number.isFinite(partial.dormantNodeModulesDays)) {
      next.dormantNodeModulesDays = Math.min(365, Math.max(7, Math.round(partial.dormantNodeModulesDays)));
    }
    this.cache = next;
    fs.writeFileSync(this.filePath, JSON.stringify(next, null, 2), 'utf8');
    return { ...next };
  }

  public setSandboxInternal(sandboxMode: boolean, sandboxRoot: string): AppSettings {
    this.cache = { ...this.cache, sandboxMode, sandboxRoot };
    fs.writeFileSync(this.filePath, JSON.stringify(this.cache, null, 2), 'utf8');
    return { ...this.cache };
  }
}

function isPathInsideRoot(candidatePath: string, rootDir: string): boolean {
  const c = path.resolve(candidatePath).toLowerCase();
  const r = path.resolve(rootDir).toLowerCase();
  return c === r || c.startsWith(`${r}${path.sep}`);
}

export function registerIpcHandlers(getMainWindow: () => BrowserWindow | null): void {
  const userDataDir = app.getPath('userData');
  const settingsStore = new SettingsStore(userDataDir);
  const workerManager = new ScanWorkerManager();

  // Protect PureDisk's own runtime/portable unpack directory, resources, and userData from ever being scanned or deleted!
  const selfProtectedPaths = Array.from(
    new Set(
      [
        path.dirname(process.execPath),
        process.resourcesPath,
        userDataDir,
        process.env.PORTABLE_EXECUTABLE_FILE,
      ].filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    )
  );

  // Trusted main-process app registry cache (prevents renderer from supplying arbitrary uninstallString)
  const discoveredAppsById = new Map<string, InstalledApp>();

  // Honor --sandbox flag while preserving an already-configured sandboxRoot (e.g., dedicated screenshot sandbox)
  if (process.argv.includes('--sandbox')) {
    const existingRoot = settingsStore.get().sandboxRoot || getDefaultSandboxRoot();
    const sandbox = loadOrCreateSandbox(existingRoot);
    settingsStore.setSandboxInternal(true, sandbox.rootDir);
  }

  const assertTrustedSender = (event: IpcMainInvokeEvent) => {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || event.sender.id !== win.webContents.id) {
      throw new Error('Unauthorized IPC sender.');
    }
    const url = event.senderFrame?.url ?? '';
    const okDev = !app.isPackaged && url.startsWith('http://localhost:5173');
    const okProd = url.startsWith('file://');
    if (!okDev && !okProd) {
      throw new Error('Rejected IPC call from untrusted frame origin.');
    }
  };

  const getRuntimePaths = () => {
    const settings = settingsStore.get();
    if (settings.sandboxMode) {
      const manifest = loadOrCreateSandbox(settings.sandboxRoot);
      const quarantineDir = path.join(manifest.rootDir, '.puredisk-quarantine');
      const sandboxBinDir = path.join(manifest.rootDir, '.puredisk-sandbox-bin');
      const regBackupDir = path.join(manifest.rootDir, '.puredisk-reg-backups');
      return {
        auditDir: path.join(manifest.rootDir, '.puredisk-audit'),
        quarantineDir,
        sandboxBinDir,
        regBackupDir,
        allowedVaultDirs: [quarantineDir, sandboxBinDir, regBackupDir],
        sandboxRoot: manifest.rootDir,
        guard: new PathSafetyGuard({
          whitelist: settings.whitelist,
          sandboxRoots: [manifest.rootDir],
          userProfileDir: path.join(manifest.drives[0].rootPath, 'Users', 'Demo'),
          systemDriveRoot: manifest.drives[0].rootPath,
        }),
      };
    }
    const quarantineDir = path.join(userDataDir, 'quarantine');
    const regBackupDir = path.join(userDataDir, 'reg-backups');
    return {
      auditDir: path.join(userDataDir, 'audit'),
      quarantineDir,
      sandboxBinDir: undefined,
      regBackupDir,
      allowedVaultDirs: [quarantineDir, regBackupDir],
      sandboxRoot: undefined,
      guard: new PathSafetyGuard({
        whitelist: settings.whitelist,
        protectedRuntimePaths: selfProtectedPaths,
      }),
    };
  };

  const emitProgress = (event: ScanProgressEvent) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('puredisk:scan-progress', event);
    }
  };

  ipcMain.handle('puredisk:get-system-status', async (event) => {
    assertTrustedSender(event);
    const settings = settingsStore.get();
    const isElevated = await checkIsElevated();
    return {
      isElevated,
      platform: process.platform,
      osRelease: os.release(),
      appVersion: APP_VERSION,
      sandboxMode: settings.sandboxMode,
      sandboxRoot: settings.sandboxRoot,
      registryCleaningDisabled: false,
    };
  });

  ipcMain.handle('puredisk:get-settings', (event) => {
    assertTrustedSender(event);
    return settingsStore.get();
  });

  ipcMain.handle('puredisk:update-settings', (event, partial: Partial<AppSettings>) => {
    assertTrustedSender(event);
    if (!partial || typeof partial !== 'object') {
      throw new Error('Invalid settings payload.');
    }
    return settingsStore.updateUserPreferences(partial);
  });

  ipcMain.handle('puredisk:toggle-sandbox', (event, enabled: boolean) => {
    assertTrustedSender(event);
    const isEnabled = Boolean(enabled);
    let sandboxRoot = settingsStore.get().sandboxRoot || getDefaultSandboxRoot();
    if (isEnabled) {
      const manifest = loadOrCreateSandbox(sandboxRoot);
      sandboxRoot = manifest.rootDir;
    }
    settingsStore.setSandboxInternal(isEnabled, sandboxRoot);
    discoveredAppsById.clear();
    return { enabled: isEnabled, sandboxRoot };
  });

  ipcMain.handle('puredisk:reset-sandbox', (event) => {
    assertTrustedSender(event);
    const currentRoot = settingsStore.get().sandboxRoot || getDefaultSandboxRoot();
    const manifest = createMockSandbox(currentRoot);
    settingsStore.setSandboxInternal(true, manifest.rootDir);
    discoveredAppsById.clear();
    return { sandboxRoot: manifest.rootDir, createdFiles: manifest.createdFiles };
  });

  ipcMain.handle('puredisk:request-elevation', async (event) => {
    assertTrustedSender(event);
    const settings = settingsStore.get();
    const result = await relaunchElevated(process.execPath, {
      appPath: app.isPackaged ? undefined : app.getAppPath(),
      rawArgs: settings.sandboxMode ? ['--sandbox'] : [],
      workingDirectory: app.isPackaged ? undefined : process.cwd(),
    });
    if (result.launched) {
      // Quit promptly after elevated process PID is confirmed so portable temp dir cleanup
      // only affects the exiting standard instance while the new elevated wrapper starts fresh.
      setTimeout(() => app.quit(), 200);
    }
    return result;
  });

  ipcMain.handle('puredisk:get-drives', async (event) => {
    assertTrustedSender(event);
    const settings = settingsStore.get();
    return getDrives({
      sandboxMode: settings.sandboxMode,
      sandboxRoot: settings.sandboxRoot,
    });
  });

  ipcMain.handle('puredisk:cancel-scan', (event, taskKey?: string) => {
    assertTrustedSender(event);
    workerManager.cancel(typeof taskKey === 'string' && taskKey.length > 0 ? taskKey : undefined);
  });

  ipcMain.handle(
    'puredisk:run-smart-scan',
    async (
      event,
      opts: { drives?: string[]; includeLargeFiles?: boolean; includeDevJunk?: boolean } = {}
    ) => {
      assertTrustedSender(event);
      const settings = settingsStore.get();
      return workerManager.run(
        'smart_scan',
        {
          type: 'smart_scan',
          payload: {
            drives: Array.isArray(opts?.drives)
              ? opts.drives.filter((d) => typeof d === 'string')
              : undefined,
            sandboxMode: settings.sandboxMode,
            sandboxRoot: settings.sandboxRoot,
            whitelist: settings.whitelist,
            protectedRuntimePaths: settings.sandboxMode ? undefined : selfProtectedPaths,
            includeLargeFiles: opts?.includeLargeFiles ?? true,
            includeDevJunk: opts?.includeDevJunk ?? true,
            largeFileThresholdBytes: settings.sandboxMode
              ? 500 * 1024
              : Math.max(10, settings.largeFileThresholdMb) * 1024 * 1024,
            dormantNodeModulesDays: settings.dormantNodeModulesDays,
          },
        },
        emitProgress
      );
    }
  );

  ipcMain.handle('puredisk:analyze-space', async (event, rootPath: string, maxDepth = 3) => {
    assertTrustedSender(event);
    if (!rootPath || typeof rootPath !== 'string' || rootPath.startsWith('\\\\')) {
      throw new Error('Invalid rootPath for space analysis.');
    }
    const settings = settingsStore.get();
    const { sandboxRoot } = getRuntimePaths();
    if (sandboxRoot && !isPathInsideRoot(rootPath, sandboxRoot)) {
      throw new Error('Sandbox lock active: space analysis is restricted inside the sandbox root.');
    }
    const manifest = settings.sandboxMode ? loadOrCreateSandbox(settings.sandboxRoot) : null;
    return workerManager.run(
      'space_lens',
      {
        type: 'space_lens',
        payload: {
          rootPath,
          maxDepth: Math.min(Math.max(1, Number(maxDepth) || 3), 5),
          whitelist: settings.whitelist,
          protectedRuntimePaths: settings.sandboxMode ? undefined : selfProtectedPaths,
          sandboxRoots: manifest ? [manifest.rootDir] : undefined,
          userProfileDir: manifest ? path.join(manifest.drives[0].rootPath, 'Users', 'Demo') : undefined,
          systemDriveRoot: manifest ? manifest.drives[0].rootPath : undefined,
        },
      },
      emitProgress
    );
  });

  ipcMain.handle(
    'puredisk:find-duplicates',
    async (event, rootPaths: string[], minSizeBytes?: number) => {
      assertTrustedSender(event);
      const settings = settingsStore.get();
      const { sandboxRoot } = getRuntimePaths();
      const targets = Array.isArray(rootPaths)
        ? rootPaths.filter((p): p is string => typeof p === 'string' && !p.startsWith('\\\\'))
        : [];
      if (sandboxRoot) {
        for (const t of targets) {
          if (!isPathInsideRoot(t, sandboxRoot)) {
            throw new Error('Sandbox lock active: duplicate scan is restricted inside the sandbox root.');
          }
        }
      }
      const minSize =
        typeof minSizeBytes === 'number' && minSizeBytes >= 1024
          ? minSizeBytes
          : settings.sandboxMode
            ? 64 * 1024
            : 1024 * 1024;
      const manifest = settings.sandboxMode ? loadOrCreateSandbox(settings.sandboxRoot) : null;
      return workerManager.run(
        'duplicates',
        {
          type: 'duplicates',
          payload: {
            rootPaths: targets,
            minSizeBytes: minSize,
            whitelist: settings.whitelist,
            protectedRuntimePaths: settings.sandboxMode ? undefined : selfProtectedPaths,
            sandboxRoots: manifest ? [manifest.rootDir] : undefined,
            userProfileDir: manifest ? path.join(manifest.drives[0].rootPath, 'Users', 'Demo') : undefined,
            systemDriveRoot: manifest ? manifest.drives[0].rootPath : undefined,
          },
        },
        emitProgress
      );
    }
  );

  ipcMain.handle('puredisk:list-apps', async (event) => {
    assertTrustedSender(event);
    const settings = settingsStore.get();
    const list = await workerManager.run<InstalledApp[]>('list_apps', {
      type: 'list_apps',
      payload: {
        sandboxMode: settings.sandboxMode,
        sandboxRoot: settings.sandboxRoot,
      },
    });
    discoveredAppsById.clear();
    for (const item of list) {
      discoveredAppsById.set(item.id, item);
    }
    return list;
  });

  ipcMain.handle('puredisk:scan-app-leftovers', async (event, targetApp: InstalledApp) => {
    assertTrustedSender(event);
    const trusted = targetApp?.id ? discoveredAppsById.get(targetApp.id) : undefined;
    if (!trusted) {
      throw new Error('Unknown application ID. Refresh the installed applications list first.');
    }
    const settings = settingsStore.get();
    return workerManager.run('app_leftovers', {
      type: 'app_leftovers',
      payload: {
        app: trusted,
        allInstalledApps: Array.from(discoveredAppsById.values()),
        sandboxMode: settings.sandboxMode,
        sandboxRoot: settings.sandboxRoot,
        whitelist: settings.whitelist,
      },
    });
  });

  ipcMain.handle('puredisk:scan-orphaned-leftovers', async (event) => {
    assertTrustedSender(event);
    const settings = settingsStore.get();
    const apps =
      discoveredAppsById.size > 0
        ? Array.from(discoveredAppsById.values())
        : await workerManager.run<InstalledApp[]>('list_apps', {
            type: 'list_apps',
            payload: {
              sandboxMode: settings.sandboxMode,
              sandboxRoot: settings.sandboxRoot,
            },
          });
    discoveredAppsById.clear();
    for (const item of apps) discoveredAppsById.set(item.id, item);
    return workerManager.run('orphaned_leftovers', {
      type: 'orphaned_leftovers',
      payload: {
        apps,
        sandboxMode: settings.sandboxMode,
        sandboxRoot: settings.sandboxRoot,
        whitelist: settings.whitelist,
      },
    });
  });

  ipcMain.handle(
    'puredisk:launch-uninstaller',
    async (event, targetApp: InstalledApp, confirmedByUser: boolean) => {
      assertTrustedSender(event);
      if (confirmedByUser !== true) {
        return { launched: false, message: 'User confirmation is required.' };
      }
      // Look up trusted main-process app metadata by ID — NEVER execute renderer-supplied command strings
      const trustedApp = targetApp?.id ? discoveredAppsById.get(targetApp.id) : undefined;
      if (!trustedApp) {
        return {
          launched: false,
          message: 'Application record not found in trusted main-process cache. Refresh the app list first.',
        };
      }

      const settings = settingsStore.get();
      const { auditDir } = getRuntimePaths();
      const auditLogger = new AuditLogger(auditDir);
      const outcome = await launchOfficialUninstaller(trustedApp, {
        confirmedByUser: true,
        sandboxMode: settings.sandboxMode,
      });
      const recId = `rec-uninst-${crypto.randomBytes(6).toString('hex')}`;
      auditLogger.append({
        id: recId,
        batchId: `uninst-${Date.now()}`,
        timestamp: Date.now(),
        action: 'uninstall_launch',
        path: trustedApp.installLocation || trustedApp.name,
        name: trustedApp.name,
        sizeBytes: trustedApp.sizeBytes,
        riskLevel: 'caution',
        category: 'app_leftover',
        mode: settings.dryRunDefault ? 'dry_run' : settings.deleteMode,
        status: outcome.launched ? 'completed' : 'failed',
        restorable: false,
        detail: outcome.message,
      });
      return outcome;
    }
  );

  ipcMain.handle(
    'puredisk:remove-ghost-entry',
    async (event, targetApp: InstalledApp, confirmedByUser: boolean) => {
      assertTrustedSender(event);
      if (confirmedByUser !== true) {
        return { success: false, message: 'User confirmation is required.' };
      }
      const trustedApp = targetApp?.id ? discoveredAppsById.get(targetApp.id) : undefined;
      if (!trustedApp) {
        return {
          success: false,
          message: 'Application record not found in trusted cache. Refresh the app list first.',
        };
      }
      const settings = settingsStore.get();
      const { auditDir, regBackupDir } = getRuntimePaths();
      const auditLogger = new AuditLogger(auditDir);
      const res = await removeGhostUninstallEntry(trustedApp, {
        confirmedByUser: true,
        dryRun: settings.dryRunDefault,
        sandboxMode: settings.sandboxMode,
        sandboxRoot: settings.sandboxRoot,
        regBackupDir,
        auditLogger,
      });
      if (res.success && !res.simulated) {
        discoveredAppsById.delete(trustedApp.id);
      }
      return res;
    }
  );

  ipcMain.handle('puredisk:open-windows-apps', async (event) => {
    assertTrustedSender(event);
    await shell.openExternal('ms-settings:appsfeatures');
  });

  ipcMain.handle('puredisk:execute-cleanup', async (event, request: CleanupRequest) => {
    assertTrustedSender(event);
    if (!request || !Array.isArray(request.items) || !ALLOWED_DELETE_MODES.has(request.mode)) {
      throw new Error('Invalid cleanup request payload.');
    }
    const { auditDir, quarantineDir, sandboxBinDir, guard } = getRuntimePaths();
    const auditLogger = new AuditLogger(auditDir);

    const executor = new CleanupExecutor({
      guard,
      auditLogger,
      quarantineDir,
      sandboxBinDir,
      trashHandler: (targetPath: string) => shell.trashItem(targetPath),
    });

    return executor.execute(request);
  });

  ipcMain.handle('puredisk:get-audit-logs', (event, limit = 300) => {
    assertTrustedSender(event);
    const { auditDir } = getRuntimePaths();
    const auditLogger = new AuditLogger(auditDir);
    return auditLogger.list(Math.min(Math.max(1, Number(limit) || 300), 2000));
  });

  ipcMain.handle('puredisk:restore-audit-item', async (event, recordId: string) => {
    assertTrustedSender(event);
    if (!recordId || typeof recordId !== 'string') {
      return { recordId: '', success: false, error: 'Invalid record ID.' };
    }
    const settings = settingsStore.get();
    const { auditDir, guard, allowedVaultDirs } = getRuntimePaths();
    const auditLogger = new AuditLogger(auditDir);
    const restoreService = new RestoreService({
      auditLogger,
      guard,
      allowedVaultDirs,
      sandboxMode: settings.sandboxMode,
      sandboxRoot: settings.sandboxRoot,
    });
    return restoreService.restoreByRecordId(recordId);
  });

  ipcMain.handle('puredisk:export-audit-log', async (event) => {
    assertTrustedSender(event);
    const win = getMainWindow();
    const { auditDir } = getRuntimePaths();
    const auditLogger = new AuditLogger(auditDir);
    const logs = auditLogger.list(2000);
    const opts = {
      title: 'Export PureDisk Audit Log',
      defaultPath: `puredisk-audit-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    };
    const result = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, JSON.stringify(logs, null, 2), 'utf8');
    return { saved: true, path: result.filePath };
  });

  ipcMain.handle('puredisk:export-apps-report', async (event, apps: InstalledApp[]) => {
    assertTrustedSender(event);
    const win = getMainWindow();
    const payload = discoveredAppsById.size > 0 ? Array.from(discoveredAppsById.values()) : apps;
    const opts = {
      title: 'Export Installed & Ghost Apps Diagnostic Report',
      defaultPath: `puredisk-apps-report-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    };
    const result = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { saved: true, path: result.filePath };
  });

  ipcMain.handle('puredisk:reveal-in-explorer', async (event, targetPath: string) => {
    assertTrustedSender(event);
    if (!targetPath || typeof targetPath !== 'string' || targetPath.startsWith('\\\\')) return;
    const { sandboxRoot } = getRuntimePaths();
    if (sandboxRoot && !isPathInsideRoot(targetPath, sandboxRoot)) return;
    if (fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
    }
  });

  ipcMain.handle('puredisk:select-folder', async (event) => {
    assertTrustedSender(event);
    const win = getMainWindow();
    const { sandboxRoot } = getRuntimePaths();
    const opts: Electron.OpenDialogOptions = {
      properties: ['openDirectory'],
      defaultPath: sandboxRoot,
    };
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    const chosen = result.filePaths[0];
    if (sandboxRoot && !isPathInsideRoot(chosen, sandboxRoot)) {
      throw new Error('Sandbox lock active: please choose a folder inside the sandbox root.');
    }
    return chosen;
  });

  ipcMain.handle('puredisk:window-action', (event, action: 'minimize' | 'maximize' | 'close') => {
    assertTrustedSender(event);
    const win = getMainWindow();
    if (!win || win.isDestroyed()) return;
    if (action === 'minimize') win.minimize();
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === 'close') {
      win.close();
    }
  });
}
