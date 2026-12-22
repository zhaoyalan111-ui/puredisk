import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  ExternalLink,
  Ghost,
  FolderSearch,
  Trash2,
  FolderOpen,
  Lock,
  Loader2,
  CheckSquare,
  Square,
  Play,
} from 'lucide-react';
import type {
  AppLanguage,
  AppLeftoverItem,
  CleanupTargetInput,
  InstalledApp,
} from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDisplayPath } from '@shared/format';
import { AppHealthBadge } from '@renderer/components/RiskBadge';

type AppFilter = 'all' | 'ghost' | 'broken' | 'large' | 'store' | 'orphans';

interface UninstallerViewProps {
  t: Dictionary;
  language: AppLanguage;
  apps: InstalledApp[];
  loading: boolean;
  orphans: AppLeftoverItem[];
  loadingOrphans: boolean;
  sandboxMode: boolean;
  cleanupEpoch: number;
  onRefresh: () => void;
  onScanOrphans: () => void;
  onScanAppLeftovers: (app: InstalledApp) => Promise<AppLeftoverItem[]>;
  onLaunchUninstaller: (app: InstalledApp) => void;
  onRemoveGhostEntry: (app: InstalledApp) => void;
  onRecycleLeftovers: (items: CleanupTargetInput[]) => void;
  onExportReport: () => void;
  onOpenWinSettings: () => void;
  onReveal: (targetPath: string) => void;
}

export const UninstallerView: React.FC<UninstallerViewProps> = ({
  t,
  language,
  apps,
  loading,
  orphans,
  loadingOrphans,
  sandboxMode,
  cleanupEpoch,
  onRefresh,
  onScanOrphans,
  onScanAppLeftovers,
  onLaunchUninstaller,
  onRemoveGhostEntry,
  onRecycleLeftovers,
  onExportReport,
  onOpenWinSettings,
  onReveal,
}) => {
  const [filter, setFilter] = useState<AppFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [appLeftovers, setAppLeftovers] = useState<AppLeftoverItem[]>([]);
  const [leftoversScannedAppId, setLeftoversScannedAppId] = useState<string | null>(null);
  const [scanningLeftovers, setScanningLeftovers] = useState(false);
  const [checkedOrphans, setCheckedOrphans] = useState<Set<string>>(new Set());
  const [checkedAppLeftovers, setCheckedAppLeftovers] = useState<Set<string>>(new Set());

  useEffect(() => {
    setCheckedOrphans(new Set());
    setCheckedAppLeftovers(new Set());
    setAppLeftovers([]);
    setLeftoversScannedAppId(null);
  }, [cleanupEpoch]);

  const ghostCount = useMemo(() => apps.filter((a) => a.health === 'ghost').length, [apps]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (filter === 'ghost' && app.health !== 'ghost') return false;
      if (filter === 'broken' && app.health !== 'broken_uninstaller') return false;
      if (filter === 'large' && app.sizeBytes < 200 * 1024 * 1024) return false;
      if (filter === 'store' && app.source !== 'store_appx') return false;
      if (
        q &&
        !app.name.toLowerCase().includes(q) &&
        !app.publisher.toLowerCase().includes(q) &&
        !app.drive.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [apps, filter, query]);

  const selectedApp = useMemo(
    () => filteredApps.find((a) => a.id === selectedAppId) ?? filteredApps[0] ?? null,
    [filteredApps, selectedAppId]
  );

  const handleSelectApp = (app: InstalledApp) => {
    setSelectedAppId(app.id);
    setAppLeftovers([]);
    setLeftoversScannedAppId(null);
    setCheckedAppLeftovers(new Set());
  };

  const handleScanSelectedLeftovers = async () => {
    if (!selectedApp) return;
    setScanningLeftovers(true);
    try {
      const found = await onScanAppLeftovers(selectedApp);
      setAppLeftovers(found);
      setLeftoversScannedAppId(selectedApp.id);
      setCheckedAppLeftovers(
        new Set(found.filter((f) => f.confidence === 'high').map((f) => f.path))
      );
    } finally {
      setScanningLeftovers(false);
    }
  };

  const toggleOrphan = (p: string) => {
    setCheckedOrphans((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const toggleAppLeftover = (p: string) => {
    setCheckedAppLeftovers((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const recycleChecked = (list: AppLeftoverItem[], selectedSet: Set<string>) => {
    const targets: CleanupTargetInput[] = list
      .filter((item) => selectedSet.has(item.path))
      .map((item) => ({
        path: item.path,
        name: `${item.appName} (${item.locationKind})`,
        sizeBytes: item.sizeBytes,
        riskLevel: 'caution',
        category: 'app_leftover',
      }));
    if (targets.length > 0) onRecycleLeftovers(targets);
  };

  return (
    <div className="space-y-4 animate-view-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
            {t.uninstaller.title}
          </h1>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            {t.uninstaller.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenWinSettings}
            className="apple-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t.uninstaller.openWinSettings}</span>
          </button>
          <button
            type="button"
            onClick={onExportReport}
            className="apple-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.uninstaller.exportReport}</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="apple-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.uninstaller.refresh}</span>
          </button>
        </div>
      </div>

      {/* Zero-Registry Safety Notice + Ghost Alert */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div
          className="apple-card px-4 py-3 flex items-center gap-2.5 text-[12px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--safe-fg)' }} aria-hidden="true" />
          <span>{t.uninstaller.noRegistryNotice}</span>
        </div>

        {ghostCount > 0 && (
          <button
            type="button"
            onClick={() => setFilter('ghost')}
            className="apple-card px-4 py-3 flex items-center justify-between gap-2.5 text-left text-[12.5px] font-medium cursor-pointer"
            style={{
              background: 'var(--protected-bg)',
              color: 'var(--protected-fg)',
              borderColor: 'rgba(255, 69, 58, 0.25)',
            }}
          >
            <span className="flex items-center gap-2">
              <Ghost className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.uninstaller.ghostBanner.replace('{count}', String(ghostCount))}</span>
            </span>
            <span className="underline text-[11.5px] shrink-0">
              {t.uninstaller.filterGhost} →
            </span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="apple-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'all' as AppFilter, label: `${t.uninstaller.filterAll} (${apps.length})` },
              { id: 'ghost' as AppFilter, label: `${t.uninstaller.filterGhost} (${ghostCount})` },
              { id: 'broken' as AppFilter, label: t.uninstaller.filterBroken },
              { id: 'large' as AppFilter, label: t.uninstaller.filterLarge },
              { id: 'store' as AppFilter, label: t.uninstaller.filterStore },
              { id: 'orphans' as AppFilter, label: `${t.uninstaller.filterOrphans} (${orphans.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                if (f.id === 'orphans' && orphans.length === 0) onScanOrphans();
              }}
              className="apple-pill-chip px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer"
              aria-pressed={filter === f.id}
              style={{
                background: filter === f.id ? 'var(--accent-blue)' : 'var(--bg-surface-subtle)',
                color: filter === f.id ? '#FFFFFF' : 'var(--text-primary)',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filter !== 'orphans' && (
          <div className="relative min-w-[220px] flex-1 max-w-[300px]">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-tertiary)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.uninstaller.searchPlaceholder}
              aria-label={t.uninstaller.searchPlaceholder}
              className="w-full pl-8 pr-3 py-1.5 text-[12.5px] rounded-xl border"
              style={{
                background: 'var(--bg-surface-subtle)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        )}
      </div>

      {/* Orphaned Leftover Folders View */}
      {filter === 'orphans' ? (
        <div className="apple-card overflow-hidden">
          <div
            className="px-4 py-3 flex items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--border-hairline)' }}
          >
            <div className="text-[13px] font-semibold">{t.uninstaller.leftoversTitle}</div>
            <div className="flex items-center gap-2">
              {checkedOrphans.size > 0 && (
                <button
                  type="button"
                  onClick={() => recycleChecked(orphans, checkedOrphans)}
                  className="apple-btn-primary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.uninstaller.recycleLeftovers}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onScanOrphans}
                disabled={loadingOrphans}
                className="apple-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
              >
                {loadingOrphans ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderSearch className="w-3.5 h-3.5" />
                )}
                <span>{t.uninstaller.scanOrphans}</span>
              </button>
            </div>
          </div>

          {orphans.length === 0 ? (
            <div className="p-12 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {t.uninstaller.noLeftovers}
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {orphans.map((item) => {
                const isChecked = checkedOrphans.has(item.path);
                return (
                  <div
                    key={item.id}
                    data-selected={isChecked ? 'true' : undefined}
                    onClick={() => toggleOrphan(item.path)}
                    className="apple-row apple-row-selectable px-4 py-3 flex items-center justify-between gap-4"
                    style={{ background: isChecked ? 'var(--row-selected-bg)' : 'transparent' }}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleOrphan(item.path);
                        }}
                        aria-label={`Select orphan folder ${item.appName}`}
                        aria-pressed={isChecked}
                        className="mt-0.5 cursor-pointer"
                        style={{ color: isChecked ? 'var(--accent-blue)' : 'var(--text-tertiary)' }}
                      >
                        {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold">{item.appName}</span>
                          <span
                            className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                            style={
                              item.confidence === 'high'
                                ? { background: 'var(--protected-bg)', color: 'var(--protected-fg)' }
                                : { background: 'var(--caution-bg)', color: 'var(--caution-fg)' }
                            }
                          >
                            {item.confidence === 'high'
                              ? t.uninstaller.confidenceHigh
                              : t.uninstaller.confidenceMedium}
                          </span>
                        </div>
                        <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {language === 'zh-CN' ? item.reasonZh : item.reasonEn}
                        </p>
                        <div className="text-[11px] font-mono truncate" style={{ color: 'var(--text-tertiary)' }}>
                          {formatDisplayPath(item.path, sandboxMode)}
                        </div>
                      </div>
                    </div>
                    <div
                      className="apple-row-actions flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[13px] font-semibold tabular-nums">
                        {formatBytes(item.sizeBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onRecycleLeftovers([
                            {
                              path: item.path,
                              name: `${item.appName} (${item.locationKind})`,
                              sizeBytes: item.sizeBytes,
                              riskLevel: 'caution',
                              category: 'app_leftover',
                            },
                          ])
                        }
                        className="apple-icon-btn apple-icon-btn-danger px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        style={{ background: 'var(--bg-surface-subtle)', color: 'var(--protected-fg)' }}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{language === 'zh-CN' ? '清理' : 'Clean'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onReveal(item.path)}
                        aria-label={t.cleaner.revealFolder}
                        className="apple-icon-btn p-1.5 rounded-lg cursor-pointer"
                        style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Master-Detail Split View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 apple-card overflow-hidden max-h-[540px] overflow-y-auto divide-y">
            {loading ? (
              <div className="p-12 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--accent-blue)' }} />
              </div>
            ) : filteredApps.length === 0 ? (
              <div className="p-12 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                {language === 'zh-CN' ? '未找到匹配的应用程序。' : 'No matching applications found.'}
              </div>
            ) : (
              filteredApps.map((app) => {
                const isSelected = selectedApp?.id === app.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    data-selected={isSelected ? 'true' : undefined}
                    onClick={() => handleSelectApp(app)}
                    className="apple-row apple-row-selectable w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    style={{
                      background: isSelected ? 'var(--row-selected-bg)' : 'transparent',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] font-semibold truncate">{app.name}</span>
                        <AppHealthBadge health={app.health} t={t} />
                      </div>
                      <div
                        className="text-[11.5px] mt-0.5 truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {app.publisher} · v{app.version} · {app.drive}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-[13px] font-semibold">
                        {app.sizeBytes > 0 ? formatBytes(app.sizeBytes) : '—'}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                        {app.installDate || app.source}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Detail Inspector */}
          <div className="lg:col-span-5 apple-card p-5 space-y-4 self-start">
            {!selectedApp ? (
              <div className="py-12 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                {language === 'zh-CN' ? '点击左侧应用查看详情。' : 'Select an application to inspect.'}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-[17px] font-semibold leading-snug">{selectedApp.name}</h2>
                    <AppHealthBadge health={selectedApp.health} t={t} />
                  </div>
                  <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {selectedApp.publisher} · {t.uninstaller.version} {selectedApp.version} ·{' '}
                    {t.uninstaller.driveLabel} {selectedApp.drive}
                  </div>
                </div>

                {/* Health Evidence Box */}
                <div
                  className="rounded-xl p-3 text-[12px] leading-relaxed"
                  style={{
                    background:
                      selectedApp.health === 'ghost'
                        ? 'var(--protected-bg)'
                        : selectedApp.health === 'broken_uninstaller'
                          ? 'var(--caution-bg)'
                          : 'var(--safe-bg)',
                    color:
                      selectedApp.health === 'ghost'
                        ? 'var(--protected-fg)'
                        : selectedApp.health === 'broken_uninstaller'
                          ? 'var(--caution-fg)'
                          : 'var(--safe-fg)',
                  }}
                >
                  <div className="font-semibold mb-0.5">{t.uninstaller.healthEvidence}</div>
                  <div>
                    {language === 'zh-CN'
                      ? selectedApp.healthEvidenceZh
                      : selectedApp.healthEvidenceEn}
                  </div>
                </div>

                <div className="space-y-2 text-[12px]">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {t.uninstaller.installLocation}
                    </div>
                    <div className="font-mono text-[11px] break-all mt-0.5">
                      {formatDisplayPath(selectedApp.installLocation || '—', sandboxMode)}
                    </div>
                  </div>
                  {selectedApp.registryKeyPath && (
                    <div>
                      <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {t.uninstaller.registrySourceReadOnly}
                      </div>
                      <div
                        className="font-mono text-[11px] break-all mt-0.5"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {selectedApp.registryKeyPath}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedApp.health === 'ghost' && selectedApp.source !== 'store_appx' ? (
                    <button
                      type="button"
                      onClick={() => onRemoveGhostEntry(selectedApp)}
                      className="apple-btn-primary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {language === 'zh-CN' ? '移除此幽灵条目 (自动备份)' : 'Remove Ghost Entry (.reg Backup)'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedApp.health === 'ghost' || !selectedApp.uninstallString}
                      onClick={() => onLaunchUninstaller(selectedApp)}
                      className="apple-btn-primary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t.uninstaller.launchUninstaller}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleScanSelectedLeftovers}
                    disabled={scanningLeftovers}
                    className="apple-btn-secondary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
                  >
                    {scanningLeftovers ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderSearch className="w-3.5 h-3.5" />
                    )}
                    <span>{t.uninstaller.scanLeftovers}</span>
                  </button>
                </div>

                {/* App File Leftovers Panel — ALWAYS shows explicit result after clicking Scan (even when 0 found!) */}
                {leftoversScannedAppId === selectedApp.id && appLeftovers.length === 0 && (
                  <div
                    className="pt-3"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    <div
                      className="rounded-xl p-3.5 text-[12px] space-y-2"
                      style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                    >
                      <div className="font-semibold">
                        {language === 'zh-CN'
                          ? `扫描完成：硬盘上未发现「${selectedApp.name}」的残留文件夹`
                          : `Scan Complete: No disk leftovers found for "${selectedApp.name}"`}
                      </div>
                      <p className="opacity-90 leading-relaxed">
                        {selectedApp.health === 'ghost'
                          ? language === 'zh-CN'
                            ? '好消息：硬盘上已彻底没有该软件的文件，仅剩 Windows 卸载列表里的失效注册表项。点击下方即可自动导出 .reg 备份并彻底移除此幽灵条目。'
                            : 'Good news: all disk files are already gone. Only the stale Uninstall entry remains — click below to export a .reg backup and remove it cleanly.'
                          : language === 'zh-CN'
                            ? '已精准排查 AppData 与 ProgramData（已自动过滤同名/相似的其他游戏与软件目录），未发现残留文件。'
                            : 'Checked AppData and ProgramData with cross-app collision filtering; no residual folders found.'}
                      </p>
                      {selectedApp.health === 'ghost' && selectedApp.source !== 'store_appx' && (
                        <button
                          type="button"
                          onClick={() => onRemoveGhostEntry(selectedApp)}
                          className="apple-btn-primary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 mt-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>
                            {language === 'zh-CN' ? '立即备份并移除幽灵条目' : 'Backup & Remove Ghost Entry'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {appLeftovers.length > 0 && (
                  <div
                    className="pt-3 space-y-2.5"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    <div className="text-[12.5px] font-semibold">{t.uninstaller.leftoversTitle}</div>
                    <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                      {appLeftovers.map((lf) => {
                        const checked = checkedAppLeftovers.has(lf.path);
                        return (
                          <div
                            key={lf.id}
                            data-selected={checked ? 'true' : undefined}
                            onClick={() => toggleAppLeftover(lf.path)}
                            className="apple-row apple-row-selectable p-2.5 rounded-xl flex items-start justify-between gap-2 text-[12px]"
                            style={{ background: checked ? 'var(--row-selected-bg)' : 'var(--bg-surface-subtle)' }}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleAppLeftover(lf.path);
                                }}
                                aria-label={`Select leftover ${lf.appName}`}
                                aria-pressed={checked}
                                className="mt-0.5 cursor-pointer"
                                style={{ color: checked ? 'var(--accent-blue)' : 'var(--text-tertiary)' }}
                              >
                                {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              </button>
                              <div className="min-w-0">
                                <div className="font-mono text-[11px] break-all">
                                  {formatDisplayPath(lf.path, sandboxMode)}
                                </div>
                                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                                  {formatBytes(lf.sizeBytes)} ·{' '}
                                  {lf.confidence === 'high'
                                    ? t.uninstaller.confidenceHigh
                                    : t.uninstaller.confidenceMedium}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onReveal(lf.path)}
                              aria-label={t.cleaner.revealFolder}
                              className="p-1 rounded cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={checkedAppLeftovers.size === 0}
                      onClick={() => recycleChecked(appLeftovers, checkedAppLeftovers)}
                      className="apple-btn-primary w-full py-2 text-[12.5px] inline-flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.uninstaller.recycleLeftovers}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
