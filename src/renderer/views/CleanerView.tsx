import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Copy,
  FolderOpen,
  ShieldPlus,
  Loader2,
  Trash2,
  PlayCircle,
  CheckSquare,
  Square,
  ShieldAlert,
  Search,
  Square as StopIcon,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  CleanupResult,
  CleanupTargetInput,
  DriveInfo,
  DuplicateScanResult,
  ScanItem,
  SmartScanResult,
} from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDisplayPath, formatDriveDisplayLabel, formatRelativeDays } from '@shared/format';
import { RiskBadge } from '@renderer/components/RiskBadge';

type ZoneTab = 'safe' | 'caution' | 'duplicates' | 'protected';

interface CleanerViewProps {
  t: Dictionary;
  language: AppLanguage;
  drives: DriveInfo[];
  selectedDrives: string[];
  scanResult: SmartScanResult | null;
  duplicateResult: DuplicateScanResult | null;
  lastCleanupResult: CleanupResult | null;
  scanning: boolean;
  scanningDuplicates: boolean;
  dryRunActive: boolean;
  sandboxMode: boolean;
  isElevated: boolean;
  cleanupEpoch: number;
  onToggleDrive: (letter: string) => void;
  onRunScan: () => void;
  onCancelScan: (taskKey?: string) => void;
  onScanDuplicates: () => void;
  onRequestCleanup: (items: CleanupTargetInput[]) => void;
  onDismissCleanupResult: () => void;
  onRequestElevation: () => void;
  onReveal: (targetPath: string) => void;
  onAddWhitelist: (targetPath: string) => void;
}

export const CleanerView: React.FC<CleanerViewProps> = ({
  t,
  language,
  drives,
  selectedDrives,
  scanResult,
  duplicateResult,
  lastCleanupResult,
  scanning,
  scanningDuplicates,
  dryRunActive,
  sandboxMode,
  isElevated,
  cleanupEpoch,
  onToggleDrive,
  onRunScan,
  onCancelScan,
  onScanDuplicates,
  onRequestCleanup,
  onDismissCleanupResult,
  onRequestElevation,
  onReveal,
  onAddWhitelist,
}) => {
  const [zoneTab, setZoneTab] = useState<ZoneTab>('safe');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'size' | 'recent'>('size');
  const [cautionFilter, setCautionFilter] = useState<'all' | 'recommend_clean'>('all');

  // Clear stale selections whenever a cleanup, restore, whitelist update, or mode switch happens
  useEffect(() => {
    setSelectedPaths(new Set());
  }, [cleanupEpoch]);

  const allSelectableItems = useMemo(() => {
    const map = new Map<string, CleanupTargetInput>();
    if (scanResult) {
      for (const item of [...scanResult.safeItems, ...scanResult.cautionItems]) {
        map.set(item.path, {
          path: item.path,
          sizeBytes: item.sizeBytes,
          riskLevel: item.riskLevel,
          category: item.category,
          name: item.name,
        });
      }
    }
    if (duplicateResult) {
      for (const group of duplicateResult.groups) {
        for (const f of group.files) {
          map.set(f.path, {
            path: f.path,
            sizeBytes: f.sizeBytes,
            riskLevel: 'caution',
            category: 'duplicates',
            name: f.name,
          });
        }
      }
    }
    return map;
  }, [scanResult, duplicateResult]);

  const selectedTargets = useMemo(() => {
    const list: CleanupTargetInput[] = [];
    for (const p of selectedPaths) {
      const target = allSelectableItems.get(p);
      if (target) list.push(target);
    }
    return list;
  }, [selectedPaths, allSelectableItems]);

  const selectedTotalBytes = useMemo(
    () => selectedTargets.reduce((sum, i) => sum + i.sizeBytes, 0),
    [selectedTargets]
  );

  const toggleItem = (itemPath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(itemPath)) next.delete(itemPath);
      else next.add(itemPath);
      return next;
    });
  };

  const selectAllSafe = () => {
    if (!scanResult) return;
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const item of scanResult.safeItems) {
        next.add(item.path);
      }
      return next;
    });
  };

  const selectSmartRecommendedCaution = () => {
    if (!scanResult) return;
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const item of scanResult.cautionItems) {
        if (item.verdict === 'recommend_clean') {
          next.add(item.path);
        }
      }
      return next;
    });
  };

  const recommendedCautionTargets = useMemo<CleanupTargetInput[]>(() => {
    if (!scanResult) return [];
    return scanResult.cautionItems
      .filter((i) => i.verdict === 'recommend_clean')
      .map((i) => ({
        path: i.path,
        sizeBytes: i.sizeBytes,
        riskLevel: i.riskLevel,
        category: i.category,
        name: language === 'en-US' ? (i.nameEn ?? i.name) : (i.nameZh ?? i.name),
      }));
  }, [scanResult, language]);

  const recommendedCautionStats = useMemo(
    () => ({
      count: recommendedCautionTargets.length,
      bytes: recommendedCautionTargets.reduce((s, i) => s + i.sizeBytes, 0),
    }),
    [recommendedCautionTargets]
  );

  const safeCleanTargets = useMemo<CleanupTargetInput[]>(() => {
    if (!scanResult) return [];
    return scanResult.safeItems
      .filter((i) => isElevated || !i.requiresElevation)
      .map((i) => ({
        path: i.path,
        sizeBytes: i.sizeBytes,
        riskLevel: i.riskLevel,
        category: i.category,
        name: language === 'en-US' ? (i.nameEn ?? i.name) : (i.nameZh ?? i.name),
      }));
  }, [scanResult, isElevated, language]);

  const safeCleanStats = useMemo(
    () => ({
      count: safeCleanTargets.length,
      bytes: safeCleanTargets.reduce((s, i) => s + i.sizeBytes, 0),
    }),
    [safeCleanTargets]
  );

  const selectSmartDuplicateCopies = () => {
    if (!duplicateResult) return;
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const group of duplicateResult.groups) {
        for (const file of group.files) {
          if (file.recommendedKeep) next.delete(file.path);
          else next.add(file.path);
        }
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedPaths(new Set());

  const renderItemRow = (item: ScanItem, selectable: boolean) => {
    const isChecked = selectable && selectedPaths.has(item.path);
    const displayName =
      language === 'en-US' ? (item.nameEn ?? item.name) : (item.nameZh ?? item.name);
    const displayPath = formatDisplayPath(item.path, sandboxMode);
    const singleTarget: CleanupTargetInput = {
      path: item.path,
      sizeBytes: item.sizeBytes,
      riskLevel: item.riskLevel,
      category: item.category,
      name: displayName,
    };

    return (
      <div
        key={item.id}
        data-selected={isChecked ? 'true' : undefined}
        onClick={selectable ? () => toggleItem(item.path) : undefined}
        className={`apple-row ${selectable ? 'apple-row-selectable' : 'apple-row-readonly'} px-4 py-3.5 flex items-start justify-between gap-4`}
        style={{
          borderBottom: '1px solid var(--border-hairline)',
          background: isChecked ? 'var(--row-selected-bg)' : 'transparent',
        }}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {selectable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleItem(item.path);
              }}
              aria-label={`Select ${displayName}`}
              aria-pressed={isChecked}
              className="mt-0.5 cursor-pointer shrink-0"
              style={{ color: isChecked ? 'var(--accent-blue)' : 'var(--text-tertiary)' }}
            >
              {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
            </button>
          ) : (
            <span className="mt-0.5 shrink-0" style={{ color: 'var(--protected-fg)' }} aria-hidden="true">
              <Lock className="w-4 h-4" />
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13.5px] font-medium truncate">{displayName}</span>
              <span
                className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums"
                style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
              >
                {item.drive}
              </span>
              {item.riskLevel === 'caution' && item.verdict === 'recommend_clean' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                >
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  {language === 'zh-CN' ? '智能判定：强烈推荐清理' : 'Recommended to Clean'}
                </span>
              )}
              {item.riskLevel === 'caution' && item.verdict === 'review_optional' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
                >
                  {language === 'zh-CN' ? '按需清理' : 'Optional'}
                </span>
              )}
              {item.riskLevel === 'caution' && item.verdict === 'recommend_keep' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
                >
                  {language === 'zh-CN' ? '疑似个人内容 · 建议保留' : 'Personal Media · Keep'}
                </span>
              )}
              {item.requiresElevation && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded-md"
                  style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
                >
                  <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                  {t.cleaner.requiresUac}
                </span>
              )}
              {!selectable && (
                <span
                  className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--protected-bg)', color: 'var(--protected-fg)' }}
                >
                  {t.cleaner.lockedReadOnly}
                </span>
              )}
            </div>

            <p className="text-[12px] mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>
              {language === 'zh-CN' ? item.reasonZh : item.reasonEn}
            </p>
            {(item.impactZh || item.impactEn) && (
              <p
                className="text-[11.5px] mt-0.5 leading-snug font-medium"
                style={{
                  color:
                    item.verdict === 'recommend_clean'
                      ? 'var(--safe-fg)'
                      : item.verdict === 'recommend_keep'
                        ? 'var(--accent-blue)'
                        : 'var(--text-secondary)',
                }}
              >
                {language === 'zh-CN' ? item.impactZh : item.impactEn}
              </p>
            )}
            <div
              className="text-[11px] mt-1 truncate font-mono opacity-80"
              style={{ color: 'var(--text-tertiary)' }}
              title={displayPath}
            >
              {displayPath}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="text-[13.5px] font-semibold tabular-nums">
            {item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : '—'}
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            {item.fileCount} {language === 'zh-CN' ? '个文件' : 'files'} ·{' '}
            {formatRelativeDays(item.modifiedAt, language)}
          </div>
          <div
            className="apple-row-actions flex items-center gap-1.5 mt-0.5"
            onClick={(e) => e.stopPropagation()}
          >
            {selectable && (
              <button
                type="button"
                onClick={() => onRequestCleanup([singleTarget])}
                title={dryRunActive ? t.cleaner.simulateSelected : language === 'zh-CN' ? '直接移入回收站' : 'Move to Recycle Bin'}
                aria-label={`Clean ${displayName}`}
                className="apple-icon-btn apple-icon-btn-danger px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--bg-surface-subtle)', color: 'var(--protected-fg)' }}
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>{language === 'zh-CN' ? '清理' : 'Clean'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onReveal(item.path)}
              title={t.cleaner.revealFolder}
              aria-label={t.cleaner.revealFolder}
              className="apple-icon-btn p-1.5 rounded-lg cursor-pointer"
              style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            {selectable && (
              <button
                type="button"
                onClick={() => onAddWhitelist(item.path)}
                title={t.cleaner.addWhitelist}
                aria-label={t.cleaner.addWhitelist}
                className="apple-icon-btn p-1.5 rounded-lg cursor-pointer"
                style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
              >
                <ShieldPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-20 animate-view-in">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
            {t.cleaner.title}
          </h1>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            {t.cleaner.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {scanning && (
            <button
              type="button"
              onClick={() => onCancelScan('smart_scan')}
              className="apple-btn-secondary px-3.5 py-2.5 text-[13px] inline-flex items-center gap-1.5"
              style={{ color: 'var(--protected-fg)' }}
            >
              <StopIcon className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>{language === 'zh-CN' ? '停止扫描' : 'Stop Scan'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRunScan}
            disabled={scanning}
            className="apple-btn-primary px-4 py-2.5 text-[13px] inline-flex items-center gap-2"
          >
            {scanning ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{scanResult ? t.cleaner.rescan : t.cleaner.startScan}</span>
          </button>
        </div>
      </div>

      {/* Actionable Cleanup Feedback Banner (surfaces locked / UAC-needed / blocked reasons clearly!) */}
      {lastCleanupResult &&
        (lastCleanupResult.failedCount > 0 ||
          lastCleanupResult.lockedCount > 0 ||
          lastCleanupResult.elevationNeededCount > 0 ||
          lastCleanupResult.blockedCount > 0) && (
          <div
            className="apple-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 animate-view-in"
            style={{
              background: 'var(--caution-bg)',
              borderColor: 'rgba(255, 159, 10, 0.35)',
              color: 'var(--caution-fg)',
            }}
          >
            <div className="space-y-0.5 text-[12.5px] min-w-0 flex-1">
              <div className="font-semibold">
                {language === 'zh-CN'
                  ? `上次清理结果：成功 ${lastCleanupResult.succeededCount} 项（释放 ${formatBytes(lastCleanupResult.reclaimedBytes)}）`
                  : `Last Cleanup: ${lastCleanupResult.succeededCount} cleaned (${formatBytes(lastCleanupResult.reclaimedBytes)} reclaimed)`}
              </div>
              <div className="text-[12px] opacity-90">
                {lastCleanupResult.elevationNeededCount > 0 &&
                  (language === 'zh-CN'
                    ? `• ${lastCleanupResult.elevationNeededCount} 项需管理员权限（如 Windows\\Temp、更新缓存），点击右侧按钮按需 UAC 提权即可清理。 `
                    : `• ${lastCleanupResult.elevationNeededCount} item(s) require Administrator UAC privileges. `)}
                {lastCleanupResult.lockedCount > 0 &&
                  (language === 'zh-CN'
                    ? `• ${lastCleanupResult.lockedCount} 项因正被运行中的程序占用已跳过（关闭对应浏览器或软件后重试）。 `
                    : `• ${lastCleanupResult.lockedCount} item(s) are currently in use by running apps and were skipped safely. `)}
                {lastCleanupResult.blockedCount > 0 &&
                  (language === 'zh-CN'
                    ? `• ${lastCleanupResult.blockedCount} 项受底层路径安全护栏保护已自动拦截。`
                    : `• ${lastCleanupResult.blockedCount} item(s) were protected by PathSafetyGuard.`)}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastCleanupResult.elevationNeededCount > 0 && !isElevated && (
                <button
                  type="button"
                  onClick={onRequestElevation}
                  className="apple-btn-primary px-3 py-1.5 text-[12px]"
                >
                  {t.settings.uacElevateBtn}
                </button>
              )}
              <button
                type="button"
                onClick={onDismissCleanupResult}
                aria-label="Dismiss cleanup summary"
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: 'var(--caution-fg)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

      {/* Multi-Drive Selector Pills */}
      <div className="apple-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium mr-1" style={{ color: 'var(--text-secondary)' }}>
            {t.cleaner.selectDrives}:
          </span>
          {drives.map((d) => {
            const active = selectedDrives.includes(d.letter);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onToggleDrive(d.letter)}
                aria-pressed={active}
                className="apple-pill-chip px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer"
                style={{
                  background: active ? 'var(--accent-blue)' : 'var(--bg-surface-subtle)',
                  color: active ? '#FFFFFF' : 'var(--text-primary)',
                }}
              >
                {d.letter} {formatDriveDisplayLabel(d.label, language)}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedTargets.length > 0 && (
            <>
              <button
                type="button"
                onClick={clearSelection}
                className="apple-btn-secondary px-3 py-1.5 text-[12px]"
              >
                {t.cleaner.clearSelection}
              </button>
              <button
                type="button"
                onClick={() => onRequestCleanup(selectedTargets)}
                className="apple-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5"
              >
                {dryRunActive ? (
                  <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {dryRunActive
                    ? language === 'zh-CN'
                      ? `演练已选 (${selectedTargets.length} 项 · ${formatBytes(selectedTotalBytes)})`
                      : `Simulate Selected (${selectedTargets.length} · ${formatBytes(selectedTotalBytes)})`
                    : language === 'zh-CN'
                      ? `一键清理已选 (${selectedTargets.length} 项 · ${formatBytes(selectedTotalBytes)})`
                      : `Clean Selected (${selectedTargets.length} · ${formatBytes(selectedTotalBytes)})`}
                </span>
              </button>
            </>
          )}
          {selectedTargets.length === 0 && zoneTab === 'safe' && safeCleanStats.count > 0 && (
            <>
              <button
                type="button"
                onClick={selectAllSafe}
                className="apple-btn-secondary px-3 py-1.5 text-[12px]"
              >
                {t.cleaner.selectAllSafe}
              </button>
              <button
                type="button"
                onClick={() => onRequestCleanup(safeCleanTargets)}
                className="apple-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {language === 'zh-CN'
                    ? `一键清理安全区 (${safeCleanStats.count} 项 · ${formatBytes(safeCleanStats.bytes)})`
                    : `One-Click Clean Safe (${safeCleanStats.count} · ${formatBytes(safeCleanStats.bytes)})`}
                </span>
              </button>
            </>
          )}
          {selectedTargets.length === 0 && zoneTab === 'caution' && recommendedCautionStats.count > 0 && (
            <>
              <button
                type="button"
                onClick={selectSmartRecommendedCaution}
                className="apple-btn-secondary px-3 py-1.5 text-[12px]"
              >
                {language === 'zh-CN'
                  ? `勾选推荐项 (${recommendedCautionStats.count})`
                  : `Check Recommended (${recommendedCautionStats.count})`}
              </button>
              <button
                type="button"
                onClick={() => onRequestCleanup(recommendedCautionTargets)}
                className="apple-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {language === 'zh-CN'
                    ? `一键清理推荐项 (${recommendedCautionStats.count} 项 · ${formatBytes(recommendedCautionStats.bytes)})`
                    : `One-Click Clean Recommended (${recommendedCautionStats.count} · ${formatBytes(recommendedCautionStats.bytes)})`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Apple Segmented Zone Tabs */}
      <div
        className="p-1 rounded-2xl grid grid-cols-2 lg:grid-cols-4 gap-1"
        style={{ background: 'var(--bg-surface-subtle)' }}
        role="tablist"
      >
        {(
          [
            {
              id: 'safe' as ZoneTab,
              label: t.cleaner.tabSafe,
              icon: ShieldCheck,
              dot: 'var(--safe-dot)',
              stat: scanResult ? formatBytes(scanResult.totals.safeBytes) : '—',
            },
            {
              id: 'caution' as ZoneTab,
              label: t.cleaner.tabCaution,
              icon: AlertTriangle,
              dot: 'var(--caution-dot)',
              stat: scanResult ? formatBytes(scanResult.totals.cautionBytes) : '—',
            },
            {
              id: 'duplicates' as ZoneTab,
              label: t.cleaner.tabDuplicates,
              icon: Copy,
              dot: '#AF52DE',
              stat: duplicateResult ? formatBytes(duplicateResult.totalWastedBytes) : '—',
            },
            {
              id: 'protected' as ZoneTab,
              label: t.cleaner.tabProtected,
              icon: Lock,
              dot: 'var(--protected-dot)',
              stat: scanResult ? `${scanResult.totals.protectedCount}` : '—',
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = zoneTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setZoneTab(tab.id)}
              className="apple-pill-chip px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-[13px] font-medium cursor-pointer"
              style={{
                background: active ? 'var(--bg-surface)' : 'transparent',
                boxShadow: active ? 'var(--shadow-card)' : 'none',
                color: 'var(--text-primary)',
              }}
            >
              <span className="flex items-center gap-2 truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tab.dot }} />
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </span>
              <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {tab.stat}
              </span>
            </button>
          );
        })}
      </div>

      {/* Zone Content Panel */}
      {zoneTab === 'duplicates' ? (
        <div className="apple-card overflow-hidden">
          <div
            className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--border-hairline)' }}
          >
            <p className="text-[12.5px] max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
              {t.cleaner.duplicatesDesc}
            </p>
            <div className="flex items-center gap-2">
              {scanningDuplicates && (
                <button
                  type="button"
                  onClick={() => onCancelScan('duplicates')}
                  className="apple-btn-secondary px-3 py-1.5 text-[12px]"
                  style={{ color: 'var(--protected-fg)' }}
                >
                  {language === 'zh-CN' ? '停止查重' : 'Stop'}
                </button>
              )}
              {duplicateResult && duplicateResult.groups.length > 0 && (
                <button
                  type="button"
                  onClick={selectSmartDuplicateCopies}
                  className="apple-btn-secondary px-3 py-1.5 text-[12px]"
                >
                  {t.cleaner.selectDuplicateCopies}
                </button>
              )}
              <button
                type="button"
                onClick={onScanDuplicates}
                disabled={scanningDuplicates}
                className="apple-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5"
              >
                {scanningDuplicates ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{t.cleaner.scanDuplicates}</span>
              </button>
            </div>
          </div>

          {!duplicateResult ? (
            <div className="p-12 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {t.cleaner.duplicatesDesc}
            </div>
          ) : duplicateResult.groups.length === 0 ? (
            <div className="p-12 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {t.cleaner.emptyClean}
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {duplicateResult.groups.map((group) => (
                <div key={group.hash} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      SHA-256: {group.hash.slice(0, 16)}… · {group.files.length}{' '}
                      {language === 'zh-CN' ? '份完全一致文件' : 'identical copies'}
                    </span>
                    <span className="font-semibold tabular-nums" style={{ color: 'var(--caution-fg)' }}>
                      {language === 'zh-CN' ? '可省 ' : 'Reclaimable '}
                      {formatBytes(group.wastedBytes)}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {group.files.map((file) => {
                      const isChecked = selectedPaths.has(file.path);
                      return (
                        <div
                          key={file.path}
                          data-selected={isChecked ? 'true' : undefined}
                          onClick={() => toggleItem(file.path)}
                          className="apple-row apple-row-selectable px-3 py-2 rounded-xl flex items-center justify-between gap-3"
                          style={{
                            background: isChecked
                              ? 'var(--row-selected-bg)'
                              : 'var(--bg-surface-subtle)',
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleItem(file.path);
                              }}
                              aria-label={`Select duplicate ${file.name}`}
                              className="cursor-pointer shrink-0"
                              style={{
                                color: isChecked ? 'var(--accent-blue)' : 'var(--text-tertiary)',
                              }}
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-medium truncate">{file.name}</span>
                                <span
                                  className="text-[11px] px-1.5 py-0.5 rounded"
                                  style={{ background: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                                >
                                  {file.drive}
                                </span>
                                {file.recommendedKeep && (
                                  <span
                                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                                    style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                                  >
                                    {t.cleaner.keepOriginalBadge}
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-[11px] font-mono truncate"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                {formatDisplayPath(file.path, sandboxMode)}
                              </div>
                            </div>
                          </div>
                          <div
                            className="apple-row-actions flex items-center gap-2 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-[12px] tabular-nums font-medium">
                              {formatBytes(file.sizeBytes)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onRequestCleanup([
                                  {
                                    path: file.path,
                                    name: file.name,
                                    sizeBytes: file.sizeBytes,
                                    riskLevel: 'caution',
                                    category: 'duplicates',
                                  },
                                ])
                              }
                              aria-label={`Clean duplicate ${file.name}`}
                              className="apple-icon-btn apple-icon-btn-danger px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              style={{ background: 'var(--bg-surface)', color: 'var(--protected-fg)' }}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{language === 'zh-CN' ? '清理' : 'Clean'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onReveal(file.path)}
                              aria-label={t.cleaner.revealFolder}
                              className="apple-icon-btn p-1.5 rounded-lg cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="apple-card overflow-hidden">
          <div
            className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--border-hairline)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <RiskBadge risk={zoneTab} t={t} />
              <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                {zoneTab === 'safe'
                  ? t.cleaner.safeDesc
                  : zoneTab === 'caution'
                    ? t.cleaner.cautionDesc
                    : t.cleaner.protectedDesc}
              </p>
            </div>
            {scanResult && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {zoneTab === 'caution' && (
                  <button
                    type="button"
                    onClick={() =>
                      setCautionFilter((f) => (f === 'all' ? 'recommend_clean' : 'all'))
                    }
                    className="apple-pill-chip px-2.5 py-1 text-[11.5px] font-medium rounded-lg cursor-pointer"
                    aria-pressed={cautionFilter === 'recommend_clean'}
                    style={{
                      background:
                        cautionFilter === 'recommend_clean'
                          ? 'var(--safe-bg)'
                          : 'var(--bg-surface-subtle)',
                      color:
                        cautionFilter === 'recommend_clean'
                          ? 'var(--safe-fg)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {cautionFilter === 'recommend_clean'
                      ? language === 'zh-CN'
                        ? `仅看强烈推荐 (${recommendedCautionStats.count})`
                        : `Recommended Only (${recommendedCautionStats.count})`
                      : language === 'zh-CN'
                        ? '只看小白可放心清'
                        : 'Filter: Recommended'}
                  </button>
                )}
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-tertiary)' }}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={language === 'zh-CN' ? '筛选文件名或路径...' : 'Filter items...'}
                    aria-label={language === 'zh-CN' ? '筛选清理项目' : 'Filter scan items'}
                    className="pl-7 pr-2.5 py-1 text-[12px] rounded-lg border w-[170px]"
                    style={{
                      background: 'var(--bg-surface-subtle)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'size' ? 'recent' : 'size'))}
                  className="apple-btn-secondary px-2.5 py-1 text-[11.5px]"
                >
                  {sortBy === 'size'
                    ? language === 'zh-CN'
                      ? '按体积排序'
                      : 'Sort: Size'
                    : language === 'zh-CN'
                      ? '按时间排序'
                      : 'Sort: Recent'}
                </button>
              </div>
            )}
          </div>

          {!scanResult ? (
            <div className="p-14 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {t.cleaner.emptyNotScanned}
            </div>
          ) : (
            (() => {
              const rawItems =
                zoneTab === 'safe'
                  ? scanResult.safeItems
                  : zoneTab === 'caution'
                    ? scanResult.cautionItems
                    : scanResult.protectedItems;

              const q = searchQuery.trim().toLowerCase();
              const verdictOrder = {
                recommend_clean: 0,
                review_optional: 1,
                recommend_keep: 2,
                locked: 3,
              };
              const items = rawItems
                .filter((item) => {
                  if (
                    zoneTab === 'caution' &&
                    cautionFilter === 'recommend_clean' &&
                    item.verdict !== 'recommend_clean'
                  ) {
                    return false;
                  }
                  if (!q) return true;
                  return (
                    item.name.toLowerCase().includes(q) ||
                    (item.nameEn ?? '').toLowerCase().includes(q) ||
                    item.path.toLowerCase().includes(q)
                  );
                })
                .sort((a, b) => {
                  if (zoneTab === 'caution' && sortBy === 'size') {
                    const va = verdictOrder[a.verdict ?? 'review_optional'];
                    const vb = verdictOrder[b.verdict ?? 'review_optional'];
                    if (va !== vb) return va - vb;
                  }
                  return sortBy === 'size' ? b.sizeBytes - a.sizeBytes : b.modifiedAt - a.modifiedAt;
                });

              if (items.length === 0) {
                return (
                  <div
                    className="p-14 text-center text-[13px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t.cleaner.emptyClean}
                  </div>
                );
              }
              return (
                <div>
                  {items.map((item) => renderItemRow(item, zoneTab !== 'protected'))}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* High-Contrast Floating Apple Action Pill when items are selected */}
      {selectedTargets.length > 0 && (
        <div
          className="fixed bottom-5 left-[256px] right-6 z-30 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4 animate-view-in"
          style={{
            background: '#1D1D1F',
            color: '#F5F5F7',
            boxShadow: '0 16px 42px -8px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.14)',
          }}
        >
          <div className="text-[13.5px] font-medium tabular-nums">
            {t.cleaner.selectedSummary
              .replace('{count}', String(selectedTargets.length))
              .replace('{size}', formatBytes(selectedTotalBytes))}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={clearSelection}
              className="px-3.5 py-2 text-[13px] rounded-xl font-medium cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.12)', color: '#F5F5F7' }}
            >
              {t.cleaner.clearSelection}
            </button>
            <button
              type="button"
              onClick={() => onRequestCleanup(selectedTargets)}
              className="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5"
            >
              {dryRunActive ? (
                <PlayCircle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{dryRunActive ? t.cleaner.simulateSelected : t.cleaner.cleanSelected}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
