export type RiskLevel = 'safe' | 'caution' | 'protected';

export type DeleteMode = 'recycle_bin' | 'quarantine' | 'dry_run';

export type AppLanguage = 'zh-CN' | 'en-US';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface StorageSegment {
  key: string;
  labelZh: string;
  labelEn: string;
  bytes: number;
  color: string;
}

export interface DriveInfo {
  id: string;
  letter: string;
  rootPath: string;
  label: string;
  fileSystem: string;
  driveType: 'fixed' | 'removable' | 'network' | 'sandbox';
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usedPercent: number;
  health: 'healthy' | 'warning' | 'critical';
  isSystemDrive: boolean;
  breakdown?: StorageSegment[];
}

export type ScanCategory =
  | 'system_temp'
  | 'update_cache'
  | 'shader_cache'
  | 'browser_cache'
  | 'app_cache'
  | 'crash_dumps'
  | 'dev_junk'
  | 'large_files'
  | 'duplicates'
  | 'protected_system'
  | 'protected_personal'
  | 'app_leftover';

export type LargeFileTag =
  | 'installer'
  | 'video'
  | 'archive'
  | 'disk_image'
  | 'model_data'
  | 'document'
  | 'other';

export type SmartVerdict = 'recommend_clean' | 'review_optional' | 'recommend_keep' | 'locked';

export interface ScanItem {
  id: string;
  name: string;
  nameZh?: string;
  nameEn?: string;
  path: string;
  drive: string;
  sizeBytes: number;
  fileCount: number;
  modifiedAt: number;
  riskLevel: RiskLevel;
  verdict?: SmartVerdict;
  impactZh?: string;
  impactEn?: string;
  category: ScanCategory;
  ruleId: string;
  reasonZh: string;
  reasonEn: string;
  requiresElevation?: boolean;
  fileTypeTag?: LargeFileTag;
  isDirectory: boolean;
  selectedByDefault: boolean;
}

export interface SmartScanResult {
  scannedAt: number;
  durationMs: number;
  drives: string[];
  sandboxMode: boolean;
  safeItems: ScanItem[];
  cautionItems: ScanItem[];
  protectedItems: ScanItem[];
  totals: {
    safeBytes: number;
    cautionBytes: number;
    protectedBytes: number;
    safeCount: number;
    cautionCount: number;
    protectedCount: number;
  };
}

export interface DuplicateFileEntry {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedAt: number;
  drive: string;
  recommendedKeep: boolean;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  wastedBytes: number;
  files: DuplicateFileEntry[];
}

export interface DuplicateScanResult {
  scannedAt: number;
  durationMs: number;
  scannedFiles: number;
  totalGroups: number;
  totalDuplicateFiles: number;
  totalWastedBytes: number;
  groups: DuplicateGroup[];
}

export type SpaceNodeCategory =
  | 'system'
  | 'apps'
  | 'dev'
  | 'media'
  | 'archives'
  | 'documents'
  | 'cache'
  | 'other';

export interface SpaceNode {
  name: string;
  path: string;
  sizeBytes: number;
  fileCount: number;
  isDirectory: boolean;
  category: SpaceNodeCategory;
  isProtected: boolean;
  truncated?: boolean;
  children?: SpaceNode[];
}

export type AppHealthStatus = 'healthy' | 'ghost' | 'broken_uninstaller';

export type AppSourceType =
  | 'win32_hklm'
  | 'win32_wow64'
  | 'win32_hkcu'
  | 'store_appx'
  | 'sandbox_mock';

export interface InstalledApp {
  id: string;
  name: string;
  publisher: string;
  version: string;
  installDate: string;
  installLocation: string;
  drive: string;
  uninstallString: string;
  quietUninstallString?: string;
  displayIcon?: string;
  sizeBytes: number;
  sizeSource: 'computed' | 'estimated' | 'unknown';
  source: AppSourceType;
  health: AppHealthStatus;
  healthEvidenceZh: string;
  healthEvidenceEn: string;
  registryKeyPath?: string;
  packageFullName?: string;
}

export interface AppLeftoverItem {
  id: string;
  appName: string;
  path: string;
  sizeBytes: number;
  fileCount: number;
  locationKind:
    | 'appdata_local'
    | 'appdata_roaming'
    | 'appdata_locallow'
    | 'programdata'
    | 'start_menu'
    | 'sandbox';
  confidence: 'high' | 'medium';
  reasonZh: string;
  reasonEn: string;
}

export interface CleanupTargetInput {
  path: string;
  sizeBytes: number;
  riskLevel: RiskLevel;
  category: ScanCategory;
  name: string;
}

export interface CleanupRequest {
  items: CleanupTargetInput[];
  mode: DeleteMode;
  confirmedByUser: boolean;
}

export interface CleanupItemOutcome {
  recordId: string;
  path: string;
  sizeBytes: number;
  status: 'deleted' | 'partial' | 'simulated' | 'blocked' | 'failed';
  error?: string;
  errorCode?: 'LOCKED' | 'ELEVATION_REQUIRED' | 'BLOCKED' | 'NOT_FOUND' | 'UNKNOWN';
  skippedCount?: number;
  quarantinePath?: string;
}

export interface CleanupResult {
  batchId: string;
  mode: DeleteMode;
  timestamp: number;
  totalRequested: number;
  succeededCount: number;
  partialCount: number;
  blockedCount: number;
  failedCount: number;
  elevationNeededCount: number;
  lockedCount: number;
  reclaimedBytes: number;
  outcomes: CleanupItemOutcome[];
}

export interface AuditLogEntry {
  id: string;
  batchId: string;
  timestamp: number;
  action: 'cleanup' | 'restore' | 'uninstall_launch' | 'ghost_remove' | 'dry_run';
  path: string;
  name: string;
  sizeBytes: number;
  riskLevel: RiskLevel;
  category: ScanCategory;
  mode: DeleteMode;
  status: 'completed' | 'restored' | 'blocked' | 'failed';
  quarantinePath?: string;
  restorable: boolean;
  detail?: string;
}

export interface GhostRemoveResult {
  success: boolean;
  recordId?: string;
  backupPath?: string;
  needsElevation?: boolean;
  simulated?: boolean;
  message: string;
}

export interface RestoreResult {
  recordId: string;
  success: boolean;
  restoredPath?: string;
  error?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  language: AppLanguage;
  deleteMode: DeleteMode;
  dryRunDefault: boolean;
  sandboxMode: boolean;
  sandboxRoot: string;
  whitelist: string[];
  largeFileThresholdMb: number;
  dormantNodeModulesDays: number;
}

export interface SystemStatus {
  isElevated: boolean;
  platform: string;
  osRelease: string;
  appVersion: string;
  sandboxMode: boolean;
  sandboxRoot: string;
  registryCleaningDisabled: boolean;
}

export interface ScanProgressEvent {
  phase: 'smart_scan' | 'space_lens' | 'duplicates' | 'uninstaller';
  currentPath: string;
  scannedCount: number;
  messageZh: string;
  messageEn: string;
}

export interface PureDiskApi {
  getSystemStatus: () => Promise<SystemStatus>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  toggleSandboxMode: (enabled: boolean) => Promise<{ enabled: boolean; sandboxRoot: string }>;
  resetSandbox: () => Promise<{ sandboxRoot: string; createdFiles: number }>;
  requestElevation: () => Promise<{ launched: boolean; message: string }>;

  getDrives: () => Promise<DriveInfo[]>;
  runSmartScan: (options: {
    drives?: string[];
    includeLargeFiles?: boolean;
    includeDevJunk?: boolean;
  }) => Promise<SmartScanResult>;
  cancelScan: (taskKey?: string) => Promise<void>;
  analyzeSpace: (rootPath: string, maxDepth?: number) => Promise<SpaceNode>;
  findDuplicates: (rootPaths: string[], minSizeBytes?: number) => Promise<DuplicateScanResult>;

  listInstalledApps: () => Promise<InstalledApp[]>;
  scanAppLeftovers: (app: InstalledApp) => Promise<AppLeftoverItem[]>;
  scanOrphanedLeftovers: () => Promise<AppLeftoverItem[]>;
  launchOfficialUninstaller: (app: InstalledApp, confirmedByUser: boolean) => Promise<{ launched: boolean; message: string }>;
  removeGhostEntry: (app: InstalledApp, confirmedByUser: boolean) => Promise<GhostRemoveResult>;
  openWindowsAppsSettings: () => Promise<void>;

  executeCleanup: (request: CleanupRequest) => Promise<CleanupResult>;
  getAuditLogs: (limit?: number) => Promise<AuditLogEntry[]>;
  restoreAuditItem: (recordId: string) => Promise<RestoreResult>;
  exportAuditLog: () => Promise<{ saved: boolean; path?: string }>;
  exportAppsReport: (apps: InstalledApp[]) => Promise<{ saved: boolean; path?: string }>;

  revealInExplorer: (targetPath: string) => Promise<void>;
  selectFolder: () => Promise<string | null>;
  windowAction: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;

  onScanProgress: (listener: (event: ScanProgressEvent) => void) => () => void;
}
