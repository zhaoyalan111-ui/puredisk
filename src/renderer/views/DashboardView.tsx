import React from 'react';
import {
  HardDrive,
  Sparkles,
  PieChart,
  ShieldCheck,
  AlertTriangle,
  FlaskConical,
  RotateCcw,
  Loader2,
  Lock,
} from 'lucide-react';
import type { AppLanguage, DriveInfo, SmartScanResult } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDriveDisplayLabel } from '@shared/format';
import { StorageBar } from '@renderer/components/StorageBar';

interface DashboardViewProps {
  t: Dictionary;
  language: AppLanguage;
  drives: DriveInfo[];
  scanResult: SmartScanResult | null;
  scanning: boolean;
  sandboxMode: boolean;
  onScanAll: () => void;
  onCancelScan: (taskKey?: string) => void;
  onScanSingleDrive: (driveLetter: string) => void;
  onInspectDrive: (drive: DriveInfo) => void;
  onResetSandbox: () => void;
  onNavigateCleaner: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  t,
  language,
  drives,
  scanResult,
  scanning,
  sandboxMode,
  onScanAll,
  onCancelScan,
  onScanSingleDrive,
  onInspectDrive,
  onResetSandbox,
  onNavigateCleaner,
}) => {
  const totalBytes = drives.reduce((s, d) => s + d.totalBytes, 0);
  const freeBytes = drives.reduce((s, d) => s + d.freeBytes, 0);

  return (
    <div className="space-y-6 animate-view-in">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
            {t.dashboard.title}
          </h1>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            {t.dashboard.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {scanning && (
            <button
              type="button"
              onClick={() => onCancelScan('smart_scan')}
              className="apple-btn-secondary px-3.5 py-2.5 text-[13px]"
              style={{ color: 'var(--protected-fg)' }}
            >
              {language === 'zh-CN' ? '停止扫描' : 'Stop Scan'}
            </button>
          )}
          <button
            type="button"
            onClick={onScanAll}
            disabled={scanning}
            className="apple-btn-primary px-4 py-2.5 text-[13px] inline-flex items-center gap-2"
          >
            {scanning ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{scanning ? t.dashboard.scanning : t.dashboard.scanAllBtn}</span>
          </button>
        </div>
      </div>

      {/* Sandbox Banner */}
      {sandboxMode && (
        <div
          className="apple-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
          style={{
            background: 'var(--accent-blue-soft)',
            borderColor: 'rgba(0, 113, 227, 0.25)',
          }}
        >
          <div className="flex items-start gap-3">
            <FlaskConical
              className="w-5 h-5 shrink-0 mt-0.5"
              style={{ color: 'var(--accent-blue)' }}
              aria-hidden="true"
            />
            <div>
              <div className="text-[13px] font-semibold" style={{ color: 'var(--accent-blue)' }}>
                {t.dashboard.sandboxBannerTitle}
              </div>
              <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t.dashboard.sandboxBannerDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetSandbox}
            className="apple-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.dashboard.resetSandbox}</span>
          </button>
        </div>
      )}

      {/* Bento KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="apple-card p-4">
          <div className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.dashboard.totalStorage}
          </div>
          <div className="text-[24px] font-semibold tracking-tight mt-1 tabular-nums">
            {formatBytes(totalBytes, 1)}
          </div>
          <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            {drives.length} {language === 'zh-CN' ? '个已挂载分区' : 'mounted volumes'}
          </div>
        </div>

        <div className="apple-card p-4">
          <div className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
            {t.dashboard.freeSpace}
          </div>
          <div className="text-[24px] font-semibold tracking-tight mt-1 tabular-nums">
            {formatBytes(freeBytes, 1)}
          </div>
          <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            {totalBytes > 0 ? `${((freeBytes / totalBytes) * 100).toFixed(1)}%` : '0%'}{' '}
            {language === 'zh-CN' ? '剩余可用' : 'remaining'}
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateCleaner}
          className="apple-card apple-card-interactive p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium" style={{ color: 'var(--safe-fg)' }}>
              {t.dashboard.reclaimableSafe}
            </span>
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--safe-fg)' }} aria-hidden="true" />
          </div>
          <div className="text-[24px] font-semibold tracking-tight mt-1 tabular-nums">
            {scanResult ? formatBytes(scanResult.totals.safeBytes) : '—'}
          </div>
          <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            {scanResult
              ? `${scanResult.totals.safeCount} ${language === 'zh-CN' ? '项安全缓存' : 'safe items'}`
              : language === 'zh-CN'
                ? '点击上方按钮体检'
                : 'Run scan to evaluate'}
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateCleaner}
          className="apple-card apple-card-interactive p-4 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium" style={{ color: 'var(--caution-fg)' }}>
              {t.dashboard.reclaimableCaution}
            </span>
            <AlertTriangle
              className="w-4 h-4"
              style={{ color: 'var(--caution-fg)' }}
              aria-hidden="true"
            />
          </div>
          <div className="text-[24px] font-semibold tracking-tight mt-1 tabular-nums">
            {scanResult ? formatBytes(scanResult.totals.cautionBytes) : '—'}
          </div>
          <div className="text-[11px] mt-1 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            {scanResult
              ? `${scanResult.totals.cautionCount} ${language === 'zh-CN' ? '项大文件/开发垃圾' : 'review items'}`
              : language === 'zh-CN'
                ? '按需人工确认'
                : 'Manual review required'}
          </div>
        </button>
      </div>

      {/* Mounted Drives Bento Grid */}
      <section className="space-y-3">
        <h2 className="text-[15px] font-semibold tracking-tight">{t.dashboard.drivesHeading}</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {drives.map((drive) => {
            const healthLabel =
              drive.health === 'critical'
                ? t.dashboard.healthCritical
                : drive.health === 'warning'
                  ? t.dashboard.healthWarning
                  : t.dashboard.healthHealthy;
            const healthStyle =
              drive.health === 'critical'
                ? { background: 'var(--protected-bg)', color: 'var(--protected-fg)' }
                : drive.health === 'warning'
                  ? { background: 'var(--caution-bg)', color: 'var(--caution-fg)' }
                  : { background: 'var(--safe-bg)', color: 'var(--safe-fg)' };

            return (
              <div key={drive.id} className="apple-card apple-card-interactive p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 font-semibold text-[15px]"
                      style={{
                        background: drive.isSystemDrive
                          ? 'var(--accent-blue-soft)'
                          : 'var(--bg-surface-subtle)',
                        color: drive.isSystemDrive ? 'var(--accent-blue)' : 'var(--text-primary)',
                      }}
                    >
                      <HardDrive className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[16px] font-semibold tracking-tight">
                          {drive.letter}
                        </span>
                        <span className="text-[14px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          {formatDriveDisplayLabel(drive.label, language)}
                        </span>
                      </div>
                      <div
                        className="text-[12px] tabular-nums mt-0.5"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {drive.fileSystem} · {formatBytes(drive.usedBytes, 1)} /{' '}
                        {formatBytes(drive.totalBytes, 1)}
                      </div>
                    </div>
                  </div>
                  <span
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0"
                    style={healthStyle}
                  >
                    {healthLabel} · {drive.usedPercent}%
                  </span>
                </div>

                {drive.breakdown && (
                  <StorageBar
                    segments={drive.breakdown}
                    totalBytes={drive.totalBytes}
                    freeBytes={drive.freeBytes}
                    language={language}
                  />
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onInspectDrive(drive)}
                    className="apple-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
                  >
                    <PieChart className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.dashboard.analyzeDrive}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onScanSingleDrive(drive.letter)}
                    className="apple-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.dashboard.cleanDrive}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Safety Architecture Promise Card */}
      <div className="apple-card p-5 flex items-start gap-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
        >
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-[14px] font-semibold">{t.dashboard.safetyPromiseTitle}</h3>
          <p className="text-[12.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {t.dashboard.safetyPromiseDesc}
          </p>
        </div>
      </div>
    </div>
  );
};
