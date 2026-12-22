import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type {
  AppLeftoverItem,
  AppSettings,
  AuditLogEntry,
  CleanupResult,
  CleanupTargetInput,
  DeleteMode,
  DriveInfo,
  DuplicateScanResult,
  InstalledApp,
  ScanProgressEvent,
  SmartScanResult,
  SpaceNode,
  SystemStatus,
} from '@shared/types';
import { getPureDiskApi } from '@renderer/api/client';
import { LOCALES } from '@renderer/i18n/locales';
import { TitleBar } from '@renderer/components/TitleBar';
import { Sidebar, type NavTab } from '@renderer/components/Sidebar';
import { ConfirmCleanModal } from '@renderer/components/ConfirmCleanModal';
import { ConfirmUninstallModal } from '@renderer/components/ConfirmUninstallModal';
import { ConfirmGhostRemoveModal } from '@renderer/components/ConfirmGhostRemoveModal';
import { Toast, type ToastMessage } from '@renderer/components/Toast';
import { DashboardView } from '@renderer/views/DashboardView';
import { CleanerView } from '@renderer/views/CleanerView';
import { SpaceLensView } from '@renderer/views/SpaceLensView';
import { UninstallerView } from '@renderer/views/UninstallerView';
import { AuditLogView } from '@renderer/views/AuditLogView';
import { SettingsView } from '@renderer/views/SettingsView';
import { formatBytes, formatDisplayPath } from '@shared/format';

const FALLBACK_SETTINGS: AppSettings = {
  theme: 'light',
  language: 'zh-CN',
  deleteMode: 'recycle_bin',
  dryRunDefault: false,
  sandboxMode: false,
  sandboxRoot: '',
  whitelist: [],
  largeFileThresholdMb: 100,
  dormantNodeModulesDays: 30,
};

const VALID_TABS: NavTab[] = ['dashboard', 'cleaner', 'space', 'uninstaller', 'audit', 'settings'];

function getInitialTab(): NavTab {
  const param = new URLSearchParams(window.location.search).get('tab') as NavTab | null;
  return param && VALID_TABS.includes(param) ? param : 'dashboard';
}

function getInitialSettings(): AppSettings {
  const params = new URLSearchParams(window.location.search);
  const pTheme = params.get('theme');
  const pLang = params.get('lang');
  const theme = pTheme === 'dark' || pTheme === 'light' ? pTheme : FALLBACK_SETTINGS.theme;
  const language = pLang === 'en-US' || pLang === 'zh-CN' ? pLang : FALLBACK_SETTINGS.language;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.lang = language;
  return { ...FALLBACK_SETTINGS, theme, language };
}

export const App: React.FC = () => {
  const api = useMemo(() => getPureDiskApi(), []);

  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [settings, setSettings] = useState<AppSettings>(getInitialSettings);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [selectedDrives, setSelectedDrives] = useState<string[]>([]);
  const [cleanupEpoch, setCleanupEpoch] = useState(0);

  const [scanResult, setScanResult] = useState<SmartScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgressEvent | null>(null);

  const [duplicateResult, setDuplicateResult] = useState<DuplicateScanResult | null>(null);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);

  const [spaceNode, setSpaceNode] = useState<SpaceNode | null>(null);
  const [analyzingSpace, setAnalyzingSpace] = useState(false);

  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [orphans, setOrphans] = useState<AppLeftoverItem[]>([]);
  const [loadingOrphans, setLoadingOrphans] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const [pendingCleanup, setPendingCleanup] = useState<CleanupTargetInput[] | null>(null);
  const [cleaningBusy, setCleaningBusy] = useState(false);
  const [lastCleanupResult, setLastCleanupResult] = useState<CleanupResult | null>(null);
  const [pendingUninstallApp, setPendingUninstallApp] = useState<InstalledApp | null>(null);
  const [uninstallingBusy, setUninstallingBusy] = useState(false);
  const [pendingGhostRemoveApp, setPendingGhostRemoveApp] = useState<InstalledApp | null>(null);
  const [removingGhostBusy, setRemovingGhostBusy] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const t = LOCALES[settings.language];

  const pushToast = useCallback(
    (
      tone: ToastMessage['tone'],
      text: string,
      action?: { label: string; onClick: () => void }
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToast({
        id,
        tone,
        text,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Apply theme synchronously before paint (prevents light->dark transition flash) and keep <html lang> synced
  useLayoutEffect(() => {
    const applyTheme = () => {
      const resolved =
        settings.theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : settings.theme;
      document.documentElement.setAttribute('data-theme', resolved);
    };
    applyTheme();
    document.documentElement.lang = settings.language;

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [settings.theme, settings.language]);

  // Subscribe to live scan progress events from main process
  useEffect(() => {
    return api.onScanProgress((ev) => setScanProgress(ev));
  }, [api]);

  const refreshCoreData = useCallback(async () => {
    const [sysStatus, loadedSettings, loadedDrives, logs] = await Promise.all([
      api.getSystemStatus(),
      api.getSettings(),
      api.getDrives(),
      api.getAuditLogs(300),
    ]);
    setStatus(sysStatus);
    setSettings(loadedSettings);
    setDrives(loadedDrives);
    setSelectedDrives((prev) =>
      prev.length > 0
        ? prev.filter((l) => loadedDrives.some((d) => d.letter === l))
        : loadedDrives.map((d) => d.letter)
    );
    setAuditLogs(logs);
    return { sysStatus, loadedSettings, loadedDrives };
  }, [api]);

  const refreshApps = useCallback(async () => {
    setLoadingApps(true);
    try {
      const list = await api.listInstalledApps();
      setApps(list);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingApps(false);
    }
  }, [api, pushToast]);

  // Initial hydration: keep launch instant by loading apps lazily in production mode
  useEffect(() => {
    (window as unknown as { __PUREDISK_READY__?: boolean }).__PUREDISK_READY__ = false;
    const params = new URLSearchParams(window.location.search);

    void (async () => {
      try {
        const { sysStatus, loadedSettings, loadedDrives } = await refreshCoreData();

        if (sysStatus.sandboxMode) {
          await refreshApps();
          const paramTheme = params.get('theme');
          const paramLang = params.get('lang');
          const overrides: Partial<AppSettings> = {};
          if ((paramTheme === 'dark' || paramTheme === 'light') && paramTheme !== loadedSettings.theme) {
            overrides.theme = paramTheme;
          }
          if ((paramLang === 'zh-CN' || paramLang === 'en-US') && paramLang !== loadedSettings.language) {
            overrides.language = paramLang;
          }
          if (Object.keys(overrides).length > 0) {
            const next = await api.updateSettings(overrides);
            setSettings(next);
          }

          if (params.get('autoscan') === '1') {
            const result = await api.runSmartScan({ includeLargeFiles: true, includeDevJunk: true });
            setScanResult(result);
            if (loadedDrives.length > 0) {
              const [dup, space] = await Promise.all([
                api.findDuplicates(loadedDrives.map((d) => d.rootPath)),
                api.analyzeSpace(loadedDrives[0].rootPath, 3),
              ]);
              setDuplicateResult(dup);
              setSpaceNode(space);
            }
          }
        }
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : String(err));
      } finally {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            (window as unknown as { __PUREDISK_READY__?: boolean }).__PUREDISK_READY__ = true;
          });
        });
      }
    })();
  }, [api, refreshCoreData, refreshApps, pushToast]);

  // Lazily load installed apps when switching to Uninstaller tab if not yet loaded
  useEffect(() => {
    if (activeTab === 'uninstaller' && apps.length === 0 && !loadingApps) {
      void refreshApps();
    }
  }, [activeTab, apps.length, loadingApps, refreshApps]);

  const handleCancelScan = useCallback(
    async (taskKey?: string) => {
      try {
        await api.cancelScan(taskKey);
        if (!taskKey || taskKey === 'smart_scan') setScanning(false);
        if (!taskKey || taskKey === 'duplicates') setScanningDuplicates(false);
        if (!taskKey || taskKey === 'space_lens') setAnalyzingSpace(false);
        setScanProgress(null);
        pushToast(
          'info',
          settings.language === 'zh-CN' ? '已停止扫描任务' : 'Scan cancelled.'
        );
      } catch {
        // ignore cancel error
      }
    },
    [api, pushToast, settings.language]
  );

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    try {
      const updated = await api.updateSettings(partial);
      setSettings(updated);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunSmartScan = async (overrideDrives?: string[]) => {
    setScanning(true);
    setScanProgress(null);
    try {
      const targetDrives = overrideDrives ?? (selectedDrives.length > 0 ? selectedDrives : undefined);
      const res = await api.runSmartScan({
        drives: targetDrives,
        includeLargeFiles: true,
        includeDevJunk: true,
      });
      setScanResult(res);
      pushToast(
        'success',
        settings.language === 'zh-CN'
          ? `只读体检完成：发现安全可清 ${formatBytes(res.totals.safeBytes)}，建议确认 ${formatBytes(res.totals.cautionBytes)}`
          : `Read-only scan complete: ${formatBytes(res.totals.safeBytes)} safe, ${formatBytes(res.totals.cautionBytes)} for review`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('SCAN_CANCELLED')) pushToast('error', msg);
    } finally {
      setScanning(false);
      setScanProgress(null);
    }
  };

  const handleScanDuplicates = async () => {
    const roots = drives
      .filter((d) => selectedDrives.length === 0 || selectedDrives.includes(d.letter))
      .map((d) => d.rootPath);
    if (roots.length === 0) return;

    setScanningDuplicates(true);
    try {
      const res = await api.findDuplicates(roots);
      setDuplicateResult(res);
      pushToast(
        'info',
        settings.language === 'zh-CN'
          ? `查重完成：发现 ${res.totalGroups} 组完全重复文件，可省 ${formatBytes(res.totalWastedBytes)}`
          : `Duplicate scan finished: ${res.totalGroups} groups (${formatBytes(res.totalWastedBytes)} reclaimable)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('SCAN_CANCELLED')) pushToast('error', msg);
    } finally {
      setScanningDuplicates(false);
    }
  };

  const handleAnalyzeSpace = async (rootPath: string) => {
    setActiveTab('space');
    setAnalyzingSpace(true);
    try {
      const tree = await api.analyzeSpace(rootPath, 3);
      setSpaceNode(tree);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('SCAN_CANCELLED')) pushToast('error', msg);
    } finally {
      setAnalyzingSpace(false);
    }
  };

  const handlePickSpaceFolder = async () => {
    try {
      const picked = await api.selectFolder();
      if (picked) {
        await handleAnalyzeSpace(picked);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleScanOrphans = async () => {
    setLoadingOrphans(true);
    try {
      const found = await api.scanOrphanedLeftovers();
      setOrphans(found);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingOrphans(false);
    }
  };

  const refreshActiveScanViews = useCallback(async () => {
    const tasks: Promise<unknown>[] = [];
    if (scanResult) {
      tasks.push(
        api
          .runSmartScan({ drives: selectedDrives.length > 0 ? selectedDrives : undefined })
          .then(setScanResult)
      );
    }
    if (duplicateResult) {
      const roots = drives
        .filter((d) => selectedDrives.length === 0 || selectedDrives.includes(d.letter))
        .map((d) => d.rootPath);
      if (roots.length > 0) {
        tasks.push(api.findDuplicates(roots).then(setDuplicateResult));
      }
    }
    if (spaceNode) {
      tasks.push(api.analyzeSpace(spaceNode.path, 3).then(setSpaceNode));
    }
    if (orphans.length > 0) {
      tasks.push(api.scanOrphanedLeftovers().then(setOrphans));
    }
    await Promise.allSettled(tasks);
  }, [api, scanResult, duplicateResult, spaceNode, orphans.length, drives, selectedDrives]);

  const handleCancelCleanup = useCallback(() => setPendingCleanup(null), []);
  const handleCancelUninstall = useCallback(() => setPendingUninstallApp(null), []);
  const handleCancelGhostRemove = useCallback(() => setPendingGhostRemoveApp(null), []);

  const handleConfirmCleanup = async () => {
    if (!pendingCleanup || pendingCleanup.length === 0) return;
    setCleaningBusy(true);
    try {
      const mode: DeleteMode = settings.dryRunDefault ? 'dry_run' : settings.deleteMode;
      const result = await api.executeCleanup({
        items: pendingCleanup,
        mode,
        confirmedByUser: true,
      });
      setLastCleanupResult(result);
      setPendingCleanup(null);
      setCleanupEpoch((n) => n + 1);
      await refreshCoreData();
      await refreshActiveScanViews();

      const hasProblems =
        result.failedCount > 0 || result.blockedCount > 0 || result.elevationNeededCount > 0;
      const msg =
        mode === 'dry_run'
          ? settings.language === 'zh-CN'
            ? `模拟演练完成：校验 ${result.succeededCount} 项（${formatBytes(result.reclaimedBytes)}），拦截 ${result.blockedCount} 项，磁盘零改动`
            : `Dry-Run complete: ${result.succeededCount} simulated (${formatBytes(result.reclaimedBytes)}), ${result.blockedCount} blocked`
          : result.succeededCount === 0 && result.elevationNeededCount > 0
            ? settings.language === 'zh-CN'
              ? `需要管理员权限：${result.elevationNeededCount} 项系统缓存无法在标准权限下删除，请点击「管理员提权」`
              : `Administrator elevation required for ${result.elevationNeededCount} protected cache item(s).`
            : result.succeededCount === 0 && result.lockedCount > 0
              ? settings.language === 'zh-CN'
                ? `文件正被占用：${result.lockedCount} 项正被其他程序使用，请关闭对应程序后重试`
                : `${result.lockedCount} file(s) are currently locked by another running application.`
              : settings.language === 'zh-CN'
                ? `安全清理完成：处理 ${result.succeededCount} 项，释放 ${formatBytes(result.reclaimedBytes)}${result.failedCount > 0 ? `，跳过 ${result.failedCount} 项` : ''}${result.blockedCount > 0 ? `，保护拦截 ${result.blockedCount} 项` : ''}`
                : `Safe cleanup finished: ${result.succeededCount} items (${formatBytes(result.reclaimedBytes)} reclaimed)`;

      pushToast(hasProblems && result.succeededCount === 0 ? 'error' : 'success', msg, {
        label: settings.language === 'zh-CN' ? '查看日志/恢复' : 'Audit & Restore',
        onClick: () => setActiveTab('audit'),
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setCleaningBusy(false);
    }
  };

  const handleRestore = async (recordId: string) => {
    setRestoringId(recordId);
    try {
      const res = await api.restoreAuditItem(recordId);
      if (res.success) {
        setCleanupEpoch((n) => n + 1);
        await refreshCoreData();
        await refreshActiveScanViews();
        if (activeTab === 'audit' || apps.length > 0) {
          await refreshApps();
        }
        const shownPath = formatDisplayPath(res.restoredPath ?? '', settings.sandboxMode);
        pushToast(
          'success',
          settings.language === 'zh-CN'
            ? `已成功恢复至原位置：${shownPath}`
            : `Successfully restored to ${shownPath}`
        );
      } else {
        pushToast(
          'error',
          res.error ?? (settings.language === 'zh-CN' ? '恢复失败' : 'Restore failed')
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setRestoringId(null);
    }
  };

  const handleToggleSandbox = async (enabled: boolean) => {
    try {
      await api.toggleSandboxMode(enabled);
      setScanResult(null);
      setDuplicateResult(null);
      setSpaceNode(null);
      setOrphans([]);
      setCleanupEpoch((n) => n + 1);
      await refreshCoreData();
      await refreshApps();
      pushToast(
        'info',
        enabled
          ? settings.language === 'zh-CN'
            ? '已开启隔离沙盒模拟模式（C/D/E 模拟盘已就绪，绝不触碰真实磁盘）'
            : 'Sandbox Mode enabled with isolated mock C:/D:/E: volumes.'
          : settings.language === 'zh-CN'
            ? '已切回真实磁盘只读模式'
            : 'Switched back to real-disk read-only mode.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetSandbox = async () => {
    try {
      const res = await api.resetSandbox();
      setScanResult(null);
      setDuplicateResult(null);
      setSpaceNode(null);
      setOrphans([]);
      setCleanupEpoch((n) => n + 1);
      await refreshCoreData();
      await refreshApps();
      pushToast(
        'success',
        settings.language === 'zh-CN'
          ? `沙盒模拟盘已重建（生成 ${res.createdFiles} 个测试文件）`
          : `Sandbox recreated (${res.createdFiles} mock files generated).`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleRequestElevation = async () => {
    try {
      const res = await api.requestElevation();
      pushToast(res.launched ? 'success' : 'info', res.message);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddWhitelistPath = async (targetPath?: string) => {
    try {
      const picked = targetPath ?? (await api.selectFolder());
      if (!picked || settings.whitelist.includes(picked)) return;
      await handleUpdateSettings({ whitelist: [...settings.whitelist, picked] });
      setCleanupEpoch((n) => n + 1);
      if (scanResult) {
        const refreshed = await api.runSmartScan({
          drives: selectedDrives.length > 0 ? selectedDrives : undefined,
        });
        setScanResult(refreshed);
      }
      pushToast(
        'success',
        settings.language === 'zh-CN'
          ? `已加入安全白名单：${formatDisplayPath(picked, settings.sandboxMode)}`
          : `Added to safety whitelist: ${formatDisplayPath(picked, settings.sandboxMode)}`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmGhostRemove = async (app: InstalledApp) => {
    setRemovingGhostBusy(true);
    try {
      const res = await api.removeGhostEntry(app, true);
      setPendingGhostRemoveApp(null);
      await refreshCoreData();
      if (res.success) {
        if (!res.simulated) {
          setApps((prev) => prev.filter((a) => a.id !== app.id));
        }
        pushToast('success', res.message, {
          label: settings.language === 'zh-CN' ? '查看备份/恢复' : 'View Backup',
          onClick: () => setActiveTab('audit'),
        });
      } else if (res.needsElevation) {
        pushToast('error', res.message, {
          label: settings.language === 'zh-CN' ? 'UAC 管理员提权' : 'Elevate (UAC)',
          onClick: () => void handleRequestElevation(),
        });
      } else {
        pushToast('error', res.message);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setRemovingGhostBusy(false);
    }
  };
  const handleConfirmUninstall = async (app: InstalledApp) => {
    setUninstallingBusy(true);
    try {
      const res = await api.launchOfficialUninstaller(app, true);
      setPendingUninstallApp(null);
      await refreshCoreData();
      pushToast(res.launched ? 'success' : 'info', res.message);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setUninstallingBusy(false);
    }
  };

  const handleExportAuditLog = async () => {
    try {
      const r = await api.exportAuditLog();
      if (r.saved) {
        pushToast(
          'success',
          settings.language === 'zh-CN' ? `已导出审计日志：${r.path}` : `Saved audit log: ${r.path}`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportAppsReport = async () => {
    try {
      const r = await api.exportAppsReport(apps);
      if (r.saved) {
        pushToast(
          'success',
          settings.language === 'zh-CN' ? `已导出软件诊断报告：${r.path}` : `Saved report: ${r.path}`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const ghostCount = useMemo(() => apps.filter((a) => a.health === 'ghost').length, [apps]);
  const restorableCount = useMemo(
    () => auditLogs.filter((l) => l.restorable && l.status === 'completed').length,
    [auditLogs]
  );

  const effectiveDeleteMode: DeleteMode = settings.dryRunDefault ? 'dry_run' : settings.deleteMode;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <TitleBar
        t={t}
        status={status}
        theme={settings.theme}
        language={settings.language}
        dryRunActive={settings.dryRunDefault}
        onToggleTheme={() =>
          void handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onToggleLanguage={() =>
          void handleUpdateSettings({ language: settings.language === 'zh-CN' ? 'en-US' : 'zh-CN' })
        }
        onRequestElevation={() => void handleRequestElevation()}
        onWindowAction={(act) => void api.windowAction(act)}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          t={t}
          language={settings.language}
          activeTab={activeTab}
          drives={drives}
          ghostCount={ghostCount}
          safeReclaimBytes={scanResult?.totals.safeBytes ?? 0}
          restorableCount={restorableCount}
          onSelectTab={setActiveTab}
          onQuickInspectDrive={(drive) => void handleAnalyzeSpace(drive.rootPath)}
        />

        <main className="flex-1 overflow-y-auto px-7 py-6">
          <div className="max-w-[1160px] mx-auto">
            {scanning && scanProgress && (
              <div
                className="mb-4 px-4 py-2 rounded-xl text-[12px] flex items-center justify-between gap-3"
                style={{ background: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
              >
                <span className="truncate">
                  {settings.language === 'zh-CN' ? scanProgress.messageZh : scanProgress.messageEn}
                </span>
                <span className="font-mono text-[11px] truncate max-w-[360px] opacity-80">
                  {formatDisplayPath(scanProgress.currentPath, settings.sandboxMode)}
                </span>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                t={t}
                language={settings.language}
                drives={drives}
                scanResult={scanResult}
                scanning={scanning}
                sandboxMode={settings.sandboxMode}
                onScanAll={() => void handleRunSmartScan()}
                onCancelScan={(key) => void handleCancelScan(key)}
                onScanSingleDrive={(letter) => {
                  setSelectedDrives([letter]);
                  setActiveTab('cleaner');
                  void handleRunSmartScan([letter]);
                }}
                onInspectDrive={(drive) => void handleAnalyzeSpace(drive.rootPath)}
                onResetSandbox={() => void handleResetSandbox()}
                onNavigateCleaner={() => setActiveTab('cleaner')}
              />
            )}

            {activeTab === 'cleaner' && (
              <CleanerView
                t={t}
                language={settings.language}
                drives={drives}
                selectedDrives={selectedDrives}
                scanResult={scanResult}
                duplicateResult={duplicateResult}
                lastCleanupResult={lastCleanupResult}
                scanning={scanning}
                scanningDuplicates={scanningDuplicates}
                dryRunActive={settings.dryRunDefault}
                sandboxMode={settings.sandboxMode}
                isElevated={Boolean(status?.isElevated)}
                cleanupEpoch={cleanupEpoch}
                onToggleDrive={(letter) =>
                  setSelectedDrives((prev) =>
                    prev.includes(letter) ? prev.filter((l) => l !== letter) : [...prev, letter]
                  )
                }
                onRunScan={() => void handleRunSmartScan()}
                onCancelScan={(key) => void handleCancelScan(key)}
                onScanDuplicates={() => void handleScanDuplicates()}
                onRequestCleanup={(items) => setPendingCleanup(items)}
                onDismissCleanupResult={() => setLastCleanupResult(null)}
                onRequestElevation={() => void handleRequestElevation()}
                onReveal={(p) => void api.revealInExplorer(p)}
                onAddWhitelist={(p) => void handleAddWhitelistPath(p)}
              />
            )}

            {activeTab === 'space' && (
              <SpaceLensView
                t={t}
                language={settings.language}
                drives={drives}
                rootNode={spaceNode}
                analyzing={analyzingSpace}
                onAnalyzePath={(p) => void handleAnalyzeSpace(p)}
                onCancelScan={(key) => void handleCancelScan(key)}
                onPickFolder={() => void handlePickSpaceFolder()}
                onReveal={(p) => void api.revealInExplorer(p)}
                onRequestRecycleNode={(item) => setPendingCleanup([item])}
              />
            )}

            {activeTab === 'uninstaller' && (
              <UninstallerView
                t={t}
                language={settings.language}
                apps={apps}
                loading={loadingApps}
                orphans={orphans}
                loadingOrphans={loadingOrphans}
                sandboxMode={settings.sandboxMode}
                cleanupEpoch={cleanupEpoch}
                onRefresh={() => void refreshApps()}
                onScanOrphans={() => void handleScanOrphans()}
                onScanAppLeftovers={async (app) => {
                  try {
                    const found = await api.scanAppLeftovers(app);
                    pushToast(
                      found.length > 0 ? 'info' : 'success',
                      found.length > 0
                        ? settings.language === 'zh-CN'
                          ? `已找到 ${found.length} 个与「${app.name}」精准匹配的残留文件夹`
                          : `Found ${found.length} matching leftover folder(s) for "${app.name}"`
                        : settings.language === 'zh-CN'
                          ? `扫描完成：硬盘上未发现「${app.name}」的文件残留`
                          : `Scan complete: no leftover files found for "${app.name}"`
                    );
                    return found;
                  } catch (err) {
                    pushToast('error', err instanceof Error ? err.message : String(err));
                    return [];
                  }
                }}
                onLaunchUninstaller={(app) => setPendingUninstallApp(app)}
                onRemoveGhostEntry={(app) => setPendingGhostRemoveApp(app)}
                onRecycleLeftovers={(items) => setPendingCleanup(items)}
                onExportReport={() => void handleExportAppsReport()}
                onOpenWinSettings={() => void api.openWindowsAppsSettings()}
                onReveal={(p) => void api.revealInExplorer(p)}
              />
            )}

            {activeTab === 'audit' && (
              <AuditLogView
                t={t}
                language={settings.language}
                sandboxMode={settings.sandboxMode}
                logs={auditLogs}
                restoringId={restoringId}
                onRefresh={() => void refreshCoreData()}
                onRestore={(id) => void handleRestore(id)}
                onExport={() => void handleExportAuditLog()}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                t={t}
                settings={settings}
                status={status}
                onUpdateSettings={(p) => void handleUpdateSettings(p)}
                onToggleSandbox={(en) => void handleToggleSandbox(en)}
                onResetSandbox={() => void handleResetSandbox()}
                onRequestElevation={() => void handleRequestElevation()}
                onAddWhitelistFolder={() => void handleAddWhitelistPath()}
                onRemoveWhitelist={(pathToRemove) =>
                  void handleUpdateSettings({
                    whitelist: settings.whitelist.filter((w) => w !== pathToRemove),
                  })
                }
              />
            )}
          </div>
        </main>
      </div>

      <ConfirmCleanModal
        open={Boolean(pendingCleanup && pendingCleanup.length > 0)}
        t={t}
        language={settings.language}
        items={pendingCleanup ?? []}
        mode={effectiveDeleteMode}
        sandboxMode={settings.sandboxMode}
        busy={cleaningBusy}
        onCancel={handleCancelCleanup}
        onConfirm={() => void handleConfirmCleanup()}
      />

      <ConfirmUninstallModal
        app={pendingUninstallApp}
        language={settings.language}
        sandboxMode={settings.sandboxMode}
        busy={uninstallingBusy}
        onCancel={handleCancelUninstall}
        onConfirm={(app) => void handleConfirmUninstall(app)}
      />

      <ConfirmGhostRemoveModal
        app={pendingGhostRemoveApp}
        language={settings.language}
        dryRunActive={settings.dryRunDefault}
        isElevated={Boolean(status?.isElevated)}
        sandboxMode={settings.sandboxMode}
        busy={removingGhostBusy}
        onCancel={handleCancelGhostRemove}
        onConfirm={(app) => void handleConfirmGhostRemove(app)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};
