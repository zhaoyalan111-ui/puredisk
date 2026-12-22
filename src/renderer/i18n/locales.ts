import type { AppLanguage } from '@shared/types';

export interface Dictionary {
  appTagline: string;
  nav: {
    dashboard: string;
    cleaner: string;
    space: string;
    uninstaller: string;
    audit: string;
    settings: string;
  };
  badges: {
    sandbox: string;
    dryRun: string;
    elevated: string;
    standardUser: string;
    safe: string;
    caution: string;
    protected: string;
    ghost: string;
    broken: string;
    healthy: string;
    noRegistryEdit: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    scanAllBtn: string;
    scanning: string;
    totalStorage: string;
    freeSpace: string;
    reclaimableSafe: string;
    reclaimableCaution: string;
    drivesHeading: string;
    analyzeDrive: string;
    cleanDrive: string;
    healthHealthy: string;
    healthWarning: string;
    healthCritical: string;
    safetyPromiseTitle: string;
    safetyPromiseDesc: string;
    sandboxBannerTitle: string;
    sandboxBannerDesc: string;
    resetSandbox: string;
  };
  cleaner: {
    title: string;
    subtitle: string;
    startScan: string;
    rescan: string;
    selectDrives: string;
    tabSafe: string;
    tabCaution: string;
    tabDuplicates: string;
    tabProtected: string;
    safeDesc: string;
    cautionDesc: string;
    protectedDesc: string;
    duplicatesDesc: string;
    selectedSummary: string;
    cleanSelected: string;
    simulateSelected: string;
    selectAllSafe: string;
    clearSelection: string;
    scanDuplicates: string;
    selectDuplicateCopies: string;
    keepOriginalBadge: string;
    emptyNotScanned: string;
    emptyClean: string;
    requiresUac: string;
    lockedReadOnly: string;
    revealFolder: string;
    addWhitelist: string;
  };
  space: {
    title: string;
    subtitle: string;
    pickDrive: string;
    pickCustomFolder: string;
    analyzing: string;
    rootBreadcrumb: string;
    upOneLevel: string;
    itemsCount: string;
    shareOfParent: string;
    treemapTitle: string;
    tableTitle: string;
    recycleItem: string;
    protectedHint: string;
  };
  uninstaller: {
    title: string;
    subtitle: string;
    refresh: string;
    exportReport: string;
    openWinSettings: string;
    scanOrphans: string;
    searchPlaceholder: string;
    filterAll: string;
    filterGhost: string;
    filterBroken: string;
    filterLarge: string;
    filterStore: string;
    filterOrphans: string;
    noRegistryNotice: string;
    ghostBanner: string;
    launchUninstaller: string;
    scanLeftovers: string;
    leftoversTitle: string;
    noLeftovers: string;
    recycleLeftovers: string;
    installLocation: string;
    registrySourceReadOnly: string;
    publisher: string;
    version: string;
    driveLabel: string;
    healthEvidence: string;
    confidenceHigh: string;
    confidenceMedium: string;
  };
  audit: {
    title: string;
    subtitle: string;
    exportLog: string;
    refresh: string;
    totalReclaimed: string;
    totalOperations: string;
    restorableItems: string;
    restoreBtn: string;
    restoredBadge: string;
    blockedBadge: string;
    simulatedBadge: string;
    emptyLog: string;
    modeRecycle: string;
    modeQuarantine: string;
    modeDryRun: string;
  };
  settings: {
    title: string;
    subtitle: string;
    appearance: string;
    themeLight: string;
    themeDark: string;
    languageLabel: string;
    cleanupSafety: string;
    deleteModeLabel: string;
    deleteModeRecycle: string;
    deleteModeRecycleDesc: string;
    deleteModeQuarantine: string;
    deleteModeQuarantineDesc: string;
    dryRunLabel: string;
    dryRunDesc: string;
    sandboxTitle: string;
    sandboxDesc: string;
    sandboxEnable: string;
    sandboxReset: string;
    uacTitle: string;
    uacDesc: string;
    uacElevateBtn: string;
    uacAlreadyElevated: string;
    whitelistTitle: string;
    whitelistDesc: string;
    whitelistAdd: string;
    whitelistEmpty: string;
    remove: string;
    registryPolicyTitle: string;
    registryPolicyDesc: string;
  };
  confirmModal: {
    title: string;
    titleDryRun: string;
    subtitle: string;
    subtitleDryRun: string;
    itemsCount: string;
    totalSize: string;
    deleteMethod: string;
    cancel: string;
    confirmClean: string;
    confirmDryRun: string;
    cautionNotice: string;
  };
}

export const LOCALES: Record<AppLanguage, Dictionary> = {
  'zh-CN': {
    appTagline: '安全 · 通透 · 全盘掌控',
    nav: {
      dashboard: '全盘总览',
      cleaner: '分区智清',
      space: '空间透视',
      uninstaller: '软件卸载',
      audit: '日志与恢复',
      settings: '安全设置',
    },
    badges: {
      sandbox: '沙盒模拟盘',
      dryRun: '演练模式',
      elevated: '管理员权限',
      standardUser: '标准权限',
      safe: '安全清理区',
      caution: '建议确认区',
      protected: '系统保护区',
      ghost: '幽灵条目',
      broken: '卸载器缺失',
      healthy: '正常安装',
      noRegistryEdit: '拒绝全盘注册表清理 · 幽灵移除带备份',
    },
    dashboard: {
      title: '存储空间总览',
      subtitle: '实时洞察 C / D / E 全部分区健康度，所有扫描均为严格只读，绝不擅自删除任何文件。',
      scanAllBtn: '全盘只读体检',
      scanning: '正在只读扫描...',
      totalStorage: '总容量',
      freeSpace: '可用空间',
      reclaimableSafe: '安全可释放',
      reclaimableCaution: '待确认大文件 / 开发缓存',
      drivesHeading: '本地磁盘分区',
      analyzeDrive: '空间透视',
      cleanDrive: '扫描此分区',
      healthHealthy: '空间充裕',
      healthWarning: '建议关注',
      healthCritical: '空间告急',
      safetyPromiseTitle: '默认只读扫描 · 回收站安全删除 · 幽灵移除自动备份 .reg',
      safetyPromiseDesc:
        'PureDisk 内置底层路径安全护栏（PathSafetyGuard），自动拦截系统内核、个人文档与凭据目录；所有清理均需人工确认，并可在日志中心一键恢复。',
      sandboxBannerTitle: '当前处于隔离沙盒模拟模式（100% 不触碰真实硬盘）',
      sandboxBannerDesc: '所有扫描、清理与恢复操作均限定在独立模拟目录内运行，放心体验全流程。',
      resetSandbox: '重置模拟盘',
    },
    cleaner: {
      title: '三色安全分区智清',
      subtitle: '自动按风险等级清晰划分「啥该删、啥需确认、啥绝不能删」，支持多盘符与开发者缓存专项。',
      startScan: '开始只读扫描',
      rescan: '重新扫描',
      selectDrives: '扫描分区',
      tabSafe: '安全清理区',
      tabCaution: '建议确认区',
      tabDuplicates: '重复文件',
      tabProtected: '系统保护区',
      safeDesc: '系统与浏览器静态缓存、临时文件及崩溃转储。已绕过密码、书签与个人文档，可放心移入回收站。',
      cautionDesc: '包含大体积安装包/视频/镜像与休眠开发构建产物（node_modules、__pycache__、target）。请核对后手动勾选。',
      protectedDesc: '以下为 Windows 核心系统目录与个人敏感数据位置，PureDisk 底层引擎永久只读锁定，禁止任何删除操作。',
      duplicatesDesc: '采用三阶段算法（文件大小 → 局部首尾指纹 → 完整 SHA-256 哈希）精准识别跨盘完全重复文件，自动保留原始副本。',
      selectedSummary: '已勾选 {count} 项，预计释放 {size}',
      cleanSelected: '安全清理已选项目',
      simulateSelected: '执行演练模拟',
      selectAllSafe: '全选安全区',
      clearSelection: '取消全选',
      scanDuplicates: '跨盘精准查重',
      selectDuplicateCopies: '智能勾选冗余副本（保留原件）',
      keepOriginalBadge: '建议保留原件',
      emptyNotScanned: '点击右上角「开始只读扫描」，PureDisk 将按三色安全分区为你归类分析。',
      emptyClean: '该分区目前非常干净，未发现需要清理的项目。',
      requiresUac: '需管理员提权',
      lockedReadOnly: '引擎锁定 · 禁止删除',
      revealFolder: '打开所在目录',
      addWhitelist: '加入白名单',
    },
    space: {
      title: '交互式空间透视',
      subtitle: '点击任意矩形块或目录即可逐层下钻，直观定位 C / D / E 盘的空间占用元凶。',
      pickDrive: '选择分区',
      pickCustomFolder: '选择任意目录',
      analyzing: '正在分析目录树...',
      rootBreadcrumb: '根目录',
      upOneLevel: '返回上一级',
      itemsCount: '个子项',
      shareOfParent: '占当前目录',
      treemapTitle: '空间占比矩形树图（点击下钻）',
      tableTitle: '目录与文件明细（按体积排序）',
      recycleItem: '移入回收站',
      protectedHint: '受系统护栏保护',
    },
    uninstaller: {
      title: '次世代软件卸载器',
      subtitle: '自动揪出「电脑里已不存在却赖在系统列表」的幽灵软件，并深度追踪 AppData 孤立文件残留。',
      refresh: '刷新列表',
      exportReport: '导出诊断报告',
      openWinSettings: '打开系统应用设置',
      scanOrphans: '扫描孤立目录残留',
      searchPlaceholder: '搜索软件名称、发行商或盘符...',
      filterAll: '全部软件',
      filterGhost: '幽灵条目',
      filterBroken: '卸载器缺失',
      filterLarge: '大体积应用',
      filterStore: 'Store 应用',
      filterOrphans: '孤立残留目录',
      noRegistryNotice:
        '安全原则：拒绝高危的全盘注册表垃圾清理；仅对已核实硬盘文件不存在的幽灵条目支持单条 Uninstall 子键移除，且强制自动导出 .reg 备份支持一键恢复。',
      ghostBanner: '已自动检测到 {count} 个幽灵软件条目（文件已消失但系统列表仍有残影）',
      launchUninstaller: '启动官方卸载程序',
      scanLeftovers: '扫描文件残留',
      leftoversTitle: '检测到的文件系统残留（仅文件，不动注册表）',
      noLeftovers: '未在 AppData / ProgramData 中检测到该软件的孤立残留目录。',
      recycleLeftovers: '将已选残留移入回收站',
      installLocation: '安装路径',
      registrySourceReadOnly: '只读来源键值',
      publisher: '发行商',
      version: '版本',
      driveLabel: '所在分区',
      healthEvidence: '健康校验结论',
      confidenceHigh: '高置信度',
      confidenceMedium: '建议核实',
    },
    audit: {
      title: '操作审计日志与一键恢复',
      subtitle: '每次清理、演练与恢复均持久化留痕；通过回收站或隔离区清理的文件可随时恢复原位。',
      exportLog: '导出 JSON 日志',
      refresh: '刷新日志',
      totalReclaimed: '累计清理体积',
      totalOperations: '审计记录条数',
      restorableItems: '当前可恢复项',
      restoreBtn: '一键恢复',
      restoredBadge: '已恢复原位',
      blockedBadge: '安全护栏已拦截',
      simulatedBadge: '演练模拟',
      emptyLog: '暂无操作记录。执行只读扫描并在确认后清理项目，日志将自动记录于此。',
      modeRecycle: 'Windows 回收站',
      modeQuarantine: 'PureDisk 隔离区',
      modeDryRun: '演练模拟 (零改动)',
    },
    settings: {
      title: '安全与偏好设置',
      subtitle: '精细控制权限边界、删除恢复策略、自定义白名单与安全沙盒模式。',
      appearance: '外观与语言',
      themeLight: 'Apple 浅色磨砂',
      themeDark: '深空灰暗黑',
      languageLabel: '界面语言',
      cleanupSafety: '清理安全与恢复策略',
      deleteModeLabel: '默认安全删除方式',
      deleteModeRecycle: 'Windows 回收站（默认推荐）',
      deleteModeRecycleDesc: '移入系统回收站，可在系统回收站或 PureDisk 日志中恢复。',
      deleteModeQuarantine: 'PureDisk 隔离区（原子秒级还原）',
      deleteModeQuarantineDesc: '移入应用专属隔离保险库，支持跨盘原位无损一键还原。',
      dryRunLabel: '全局模拟演练模式（Dry-Run）',
      dryRunDesc: '开启后，所有清理按钮仅做完整演练与日志模拟，绝不改动任何真实磁盘文件。',
      sandboxTitle: '隔离沙盒模拟盘（测试与作品演示推荐）',
      sandboxDesc: '自动创建独立的 C/D/E 模拟盘与幽灵软件样本，所有路径护栏硬锁定在沙盒内，零风险演示全部功能。',
      sandboxEnable: '开启沙盒模拟模式',
      sandboxReset: '重建沙盒测试数据',
      uacTitle: 'Windows UAC 按需提权',
      uacDesc: 'PureDisk 默认以标准用户权限运行，仅当你需清理 Windows 系统临时目录或更新缓存时按需触发 UAC 提权。',
      uacElevateBtn: '以管理员身份按需重启 (UAC)',
      uacAlreadyElevated: '当前已获得管理员权限',
      whitelistTitle: '自定义安全白名单',
      whitelistDesc: '加入白名单的文件夹或文件将从扫描与清理中永久排除，底层护栏自动跳过。',
      whitelistAdd: '添加保护目录',
      whitelistEmpty: '尚未添加自定义白名单目录。',
      remove: '移除',
      registryPolicyTitle: '注册表安全策略（拒绝全盘清理 · 幽灵单条可逆）',
      registryPolicyDesc:
        'PureDisk 坚决不做高危的全盘注册表垃圾扫描/优化。仅当你手动确认移除已核实的「幽灵卸载条目」时，才允许删除白名单内的单条 Uninstall 子键，并强制先导出 .reg 备份文件支持一键还原。',
    },
    confirmModal: {
      title: '确认安全清理',
      titleDryRun: '确认执行模拟演练（不会删除文件）',
      subtitle: '请最后核对以下待清理清单。PureDisk 默认将文件安全移入可恢复位置，绝不直接永久粉碎。',
      subtitleDryRun: '演练模式已启用：本次操作仅检验路径护栏并写入审计日志，不会修改磁盘上的任何文件。',
      itemsCount: '待处理项目',
      totalSize: '预计释放空间',
      deleteMethod: '安全方式',
      cancel: '取消返回',
      confirmClean: '确认安全清理',
      confirmDryRun: '开始模拟演练',
      cautionNotice: '本次勾选包含「建议确认区」项目，请确认无需再保留这些大文件或开发缓存。',
    },
  },
  'en-US': {
    appTagline: 'Safe · Multi-Drive Cleaner',
    nav: {
      dashboard: 'Overview',
      cleaner: 'Smart Cleaner',
      space: 'Space Lens',
      uninstaller: 'Uninstaller',
      audit: 'Audit & Restore',
      settings: 'Safety & Settings',
    },
    badges: {
      sandbox: 'Sandbox Mode',
      dryRun: 'Dry-Run',
      elevated: 'Administrator',
      standardUser: 'Standard User',
      safe: 'Safe Zone',
      caution: 'Review Zone',
      protected: 'Protected Zone',
      ghost: 'Ghost Entry',
      broken: 'Broken Uninstaller',
      healthy: 'Healthy',
      noRegistryEdit: 'No Bulk Registry Edits · .reg Backups',
    },
    dashboard: {
      title: 'Storage Overview',
      subtitle: 'Inspect C:, D:, E: and all mounted drives at a glance. Every scan is strictly read-only until you confirm.',
      scanAllBtn: 'Read-Only Smart Scan',
      scanning: 'Scanning read-only...',
      totalStorage: 'Total Capacity',
      freeSpace: 'Available Space',
      reclaimableSafe: 'Safe to Reclaim',
      reclaimableCaution: 'Review / Dev Artifacts',
      drivesHeading: 'Mounted Volumes',
      analyzeDrive: 'Space Lens',
      cleanDrive: 'Scan Drive',
      healthHealthy: 'Healthy',
      healthWarning: 'Getting Full',
      healthCritical: 'Low Space',
      safetyPromiseTitle: 'Read-Only Scans · Recycle Bin Default · Backed-Up Ghost Removal',
      safetyPromiseDesc:
        'Protected by an immutable PathSafetyGuard that blocks OS kernels, personal documents, and credentials. Every cleanup requires explicit confirmation and supports one-click restore.',
      sandboxBannerTitle: 'Isolated Sandbox Mode Active (Zero Host Disk Mutations)',
      sandboxBannerDesc: 'All scans, cleanups, and restorations are locked strictly inside the mock C/D/E sandbox.',
      resetSandbox: 'Reset Sandbox',
    },
    cleaner: {
      title: 'Tri-Zone Smart Cleaner',
      subtitle: 'Separates safe caches, reviewable large/dev items, and permanently locked system zones across all drives.',
      startScan: 'Run Read-Only Scan',
      rescan: 'Rescan',
      selectDrives: 'Target Drives',
      tabSafe: 'Safe to Clean',
      tabCaution: 'Review Needed',
      tabDuplicates: 'Duplicates',
      tabProtected: 'Protected Zone',
      safeDesc: 'OS & browser static caches, temp files, and crash dumps. Passwords, bookmarks, and personal files are strictly excluded.',
      cautionDesc: 'Large installers, videos, ISOs, and dormant dev artifacts (node_modules, __pycache__, target). Manually review before selecting.',
      protectedDesc: 'Critical Windows directories and sensitive user data permanently locked by PathSafetyGuard (read-only showcase).',
      duplicatesDesc: '3-stage algorithm (Exact Size -> 8KB Head/Tail Fingerprint -> Full SHA-256) with smart original preservation.',
      selectedSummary: '{count} selected · {size} estimated',
      cleanSelected: 'Clean Selected Safely',
      simulateSelected: 'Run Dry-Run Simulation',
      selectAllSafe: 'Select Safe Zone',
      clearSelection: 'Clear Selection',
      scanDuplicates: 'Scan Exact Duplicates',
      selectDuplicateCopies: 'Select Redundant Copies (Keep Original)',
      keepOriginalBadge: 'Keep Original',
      emptyNotScanned: 'Click "Run Read-Only Scan" to classify items into Safe, Review, and Protected zones.',
      emptyClean: 'This zone looks completely clean — no items found.',
      requiresUac: 'UAC Required',
      lockedReadOnly: 'Engine Locked · Read-Only',
      revealFolder: 'Reveal in Explorer',
      addWhitelist: 'Add to Whitelist',
    },
    space: {
      title: 'Interactive Space Lens',
      subtitle: 'Click any treemap tile or folder row to drill down and pinpoint space hogs across any drive.',
      pickDrive: 'Select Drive',
      pickCustomFolder: 'Choose Folder',
      analyzing: 'Analyzing directory tree...',
      rootBreadcrumb: 'Root',
      upOneLevel: 'Up One Level',
      itemsCount: 'items',
      shareOfParent: 'of folder',
      treemapTitle: 'Proportional Treemap (Click to Drill Down)',
      tableTitle: 'Folders & Files by Size',
      recycleItem: 'Move to Recycle Bin',
      protectedHint: 'Locked by PathSafetyGuard',
    },
    uninstaller: {
      title: 'Next-Gen App Uninstaller',
      subtitle: 'Detects Ghost entries left behind by already-deleted apps and hunts orphaned AppData file leftovers.',
      refresh: 'Refresh Apps',
      exportReport: 'Export Report',
      openWinSettings: 'Open Windows Apps',
      scanOrphans: 'Scan Orphaned Folders',
      searchPlaceholder: 'Filter by app name, publisher, or drive...',
      filterAll: 'All Apps',
      filterGhost: 'Ghost Entries',
      filterBroken: 'Broken Uninstaller',
      filterLarge: 'Large Apps',
      filterStore: 'Store Apps',
      filterOrphans: 'Orphaned Leftovers',
      noRegistryNotice:
        'Safety policy: Zero bulk registry cleaning. Only verified orphaned Ghost Uninstall subkeys can be removed after exporting a mandatory restorable .reg backup.',
      ghostBanner: 'Detected {count} ghost software entries whose files no longer exist on disk',
      launchUninstaller: 'Launch Official Uninstaller',
      scanLeftovers: 'Scan File Leftovers',
      leftoversTitle: 'File-System Leftovers Found (Registry Untouched)',
      noLeftovers: 'No residual AppData or ProgramData folders matched this app.',
      recycleLeftovers: 'Recycle Selected Leftovers',
      installLocation: 'Install Path',
      registrySourceReadOnly: 'Read-Only Source Key',
      publisher: 'Publisher',
      version: 'Version',
      driveLabel: 'Drive',
      healthEvidence: 'Health Diagnostic',
      confidenceHigh: 'High Confidence',
      confidenceMedium: 'Review Needed',
    },
    audit: {
      title: 'Audit Log & Recovery Center',
      subtitle: 'Every cleanup, dry-run, and restore is logged locally. Recover recycled or quarantined items with one click.',
      exportLog: 'Export JSON Log',
      refresh: 'Refresh',
      totalReclaimed: 'Total Reclaimed',
      totalOperations: 'Logged Actions',
      restorableItems: 'Restorable Items',
      restoreBtn: 'Restore',
      restoredBadge: 'Restored',
      blockedBadge: 'Blocked by Guard',
      simulatedBadge: 'Dry-Run',
      emptyLog: 'No audit events yet. Confirmed cleanups and simulations will appear here.',
      modeRecycle: 'Windows Recycle Bin',
      modeQuarantine: 'PureDisk Quarantine',
      modeDryRun: 'Dry-Run (No Disk Writes)',
    },
    settings: {
      title: 'Safety & Preferences',
      subtitle: 'Configure deletion recovery mode, dry-run guard, whitelist exclusions, UAC elevation, and Sandbox Demo.',
      appearance: 'Appearance & Language',
      themeLight: 'Apple Light',
      themeDark: 'Space Gray Dark',
      languageLabel: 'Display Language',
      cleanupSafety: 'Cleanup & Recovery Policy',
      deleteModeLabel: 'Default Safe Deletion Mode',
      deleteModeRecycle: 'Windows Recycle Bin (Default)',
      deleteModeRecycleDesc: 'Moves items to the system Recycle Bin for native or in-app restoration.',
      deleteModeQuarantine: 'PureDisk Quarantine Vault (Instant Restore)',
      deleteModeQuarantineDesc: 'Moves items to a dedicated local vault for atomic cross-drive one-click restoration.',
      dryRunLabel: 'Global Dry-Run Simulation Mode',
      dryRunDesc: 'When enabled, all cleanup actions simulate PathGuard checks and log results without modifying any files.',
      sandboxTitle: 'Isolated Sandbox Mock Drives (Recommended for Testing & Demos)',
      sandboxDesc: 'Generates isolated mock C:/D:/E: drives with safe junk, duplicates, and ghost apps. Host drives cannot be touched.',
      sandboxEnable: 'Enable Sandbox Mode',
      sandboxReset: 'Rebuild Sandbox Fixtures',
      uacTitle: 'Windows UAC On-Demand Elevation',
      uacDesc: 'Runs as a standard user by default. Elevate via UAC only when cleaning protected system caches.',
      uacElevateBtn: 'Restart as Administrator (UAC)',
      uacAlreadyElevated: 'Running with Administrator privileges',
      whitelistTitle: 'Custom Safety Whitelist',
      whitelistDesc: 'Whitelisted files and folders are permanently excluded from all scans and blocked from deletion.',
      whitelistAdd: 'Add Protected Folder',
      whitelistEmpty: 'No custom whitelisted folders yet.',
      remove: 'Remove',
      registryPolicyTitle: 'Registry Safety Policy (No Bulk Cleaner · Reversible Ghost Removal)',
      registryPolicyDesc:
        'PureDisk never runs risky system-wide registry cleaners. Only individual verified Ghost Uninstall subkeys under strict allowlisted prefixes can be removed after an automatic .reg backup is exported for one-click restore.',
    },
    confirmModal: {
      title: 'Confirm Safe Cleanup',
      titleDryRun: 'Confirm Dry-Run Simulation (No Files Modified)',
      subtitle: 'Review the items below before proceeding. Files are moved safely for recovery rather than shredded.',
      subtitleDryRun: 'Dry-Run is active: PureDisk will validate safety rules and write audit logs without touching disk files.',
      itemsCount: 'Items Selected',
      totalSize: 'Estimated Space',
      deleteMethod: 'Safety Mode',
      cancel: 'Cancel',
      confirmClean: 'Confirm Cleanup',
      confirmDryRun: 'Run Simulation',
      cautionNotice: 'Your selection includes Review Zone items (large files or dev caches). Verify you no longer need them.',
    },
  },
};
