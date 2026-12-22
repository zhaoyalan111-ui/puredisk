import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  CleanupRequest,
  InstalledApp,
  PureDiskApi,
  ScanProgressEvent,
} from '@shared/types';

const api: PureDiskApi = {
  getSystemStatus: () => ipcRenderer.invoke('puredisk:get-system-status'),
  getSettings: () => ipcRenderer.invoke('puredisk:get-settings'),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('puredisk:update-settings', partial),
  toggleSandboxMode: (enabled: boolean) =>
    ipcRenderer.invoke('puredisk:toggle-sandbox', enabled),
  resetSandbox: () => ipcRenderer.invoke('puredisk:reset-sandbox'),
  requestElevation: () => ipcRenderer.invoke('puredisk:request-elevation'),

  getDrives: () => ipcRenderer.invoke('puredisk:get-drives'),
  runSmartScan: (options) => ipcRenderer.invoke('puredisk:run-smart-scan', options),
  cancelScan: (taskKey?: string) => ipcRenderer.invoke('puredisk:cancel-scan', taskKey),
  analyzeSpace: (rootPath: string, maxDepth?: number) =>
    ipcRenderer.invoke('puredisk:analyze-space', rootPath, maxDepth),
  findDuplicates: (rootPaths: string[], minSizeBytes?: number) =>
    ipcRenderer.invoke('puredisk:find-duplicates', rootPaths, minSizeBytes),

  listInstalledApps: () => ipcRenderer.invoke('puredisk:list-apps'),
  scanAppLeftovers: (app: InstalledApp) =>
    ipcRenderer.invoke('puredisk:scan-app-leftovers', app),
  scanOrphanedLeftovers: () => ipcRenderer.invoke('puredisk:scan-orphaned-leftovers'),
  launchOfficialUninstaller: (app: InstalledApp, confirmedByUser: boolean) =>
    ipcRenderer.invoke('puredisk:launch-uninstaller', app, confirmedByUser),
  removeGhostEntry: (app: InstalledApp, confirmedByUser: boolean) =>
    ipcRenderer.invoke('puredisk:remove-ghost-entry', app, confirmedByUser),
  openWindowsAppsSettings: () => ipcRenderer.invoke('puredisk:open-windows-apps'),

  executeCleanup: (request: CleanupRequest) =>
    ipcRenderer.invoke('puredisk:execute-cleanup', request),
  getAuditLogs: (limit?: number) => ipcRenderer.invoke('puredisk:get-audit-logs', limit),
  restoreAuditItem: (recordId: string) =>
    ipcRenderer.invoke('puredisk:restore-audit-item', recordId),
  exportAuditLog: () => ipcRenderer.invoke('puredisk:export-audit-log'),
  exportAppsReport: (apps: InstalledApp[]) =>
    ipcRenderer.invoke('puredisk:export-apps-report', apps),

  revealInExplorer: (targetPath: string) =>
    ipcRenderer.invoke('puredisk:reveal-in-explorer', targetPath),
  selectFolder: () => ipcRenderer.invoke('puredisk:select-folder'),
  windowAction: (action) => ipcRenderer.invoke('puredisk:window-action', action),

  onScanProgress: (listener: (event: ScanProgressEvent) => void) => {
    const handler = (_ipcEvent: Electron.IpcRendererEvent, data: ScanProgressEvent) => {
      listener(data);
    };
    ipcRenderer.on('puredisk:scan-progress', handler);
    return () => {
      ipcRenderer.removeListener('puredisk:scan-progress', handler);
    };
  },
};

contextBridge.exposeInMainWorld('puredisk', api);
