import React from 'react';
import {
  RotateCcw,
  Download,
  RefreshCw,
  CheckCircle2,
  ShieldAlert,
  PlayCircle,
  Trash2,
} from 'lucide-react';
import type { AppLanguage, AuditLogEntry } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDateTime, formatDisplayPath } from '@shared/format';
import { RiskBadge } from '@renderer/components/RiskBadge';

interface AuditLogViewProps {
  t: Dictionary;
  language: AppLanguage;
  sandboxMode: boolean;
  logs: AuditLogEntry[];
  restoringId: string | null;
  onRefresh: () => void;
  onRestore: (recordId: string) => void;
  onExport: () => void;
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({
  t,
  language,
  sandboxMode,
  logs,
  restoringId,
  onRefresh,
  onRestore,
  onExport,
}) => {
  const totalReclaimed = logs
    .filter((l) => l.action === 'cleanup' && l.status === 'completed')
    .reduce((sum, l) => sum + l.sizeBytes, 0);

  const restorableCount = logs.filter((l) => l.restorable && l.status === 'completed').length;

  const modeLabel = (mode: AuditLogEntry['mode']) => {
    if (mode === 'dry_run') return t.audit.modeDryRun;
    if (mode === 'quarantine') return t.audit.modeQuarantine;
    return t.audit.modeRecycle;
  };

  return (
    <div className="space-y-5 animate-view-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
            {t.audit.title}
          </h1>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            {t.audit.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExport}
            className="apple-btn-secondary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.audit.exportLog}</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="apple-btn-secondary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.audit.refresh}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="apple-card p-4">
          <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            {t.audit.totalReclaimed}
          </div>
          <div className="text-[24px] font-semibold mt-1 tabular-nums">
            {formatBytes(totalReclaimed)}
          </div>
        </div>
        <div className="apple-card p-4">
          <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            {t.audit.totalOperations}
          </div>
          <div className="text-[24px] font-semibold mt-1 tabular-nums">{logs.length}</div>
        </div>
        <div className="apple-card p-4">
          <div className="text-[12px]" style={{ color: 'var(--accent-blue)' }}>
            {t.audit.restorableItems}
          </div>
          <div className="text-[24px] font-semibold mt-1 tabular-nums">{restorableCount}</div>
        </div>
      </div>

      {/* Audit Timeline */}
      <div className="apple-card overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-14 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {t.audit.emptyLog}
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="apple-row apple-row-readonly px-4 py-3.5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.action === 'dry_run' ? (
                      <PlayCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--caution-fg)' }} />
                    ) : entry.status === 'blocked' ? (
                      <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--protected-fg)' }} />
                    ) : entry.action === 'restore' || entry.status === 'restored' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--safe-fg)' }} />
                    ) : (
                      <Trash2 className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-blue)' }} />
                    )}

                    <span className="text-[13.5px] font-medium truncate">{entry.name}</span>
                    <RiskBadge risk={entry.riskLevel} t={t} />

                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full"
                      style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
                    >
                      {modeLabel(entry.mode)}
                    </span>

                    {entry.status === 'restored' && (
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                      >
                        {t.audit.restoredBadge}
                      </span>
                    )}
                    {entry.status === 'blocked' && (
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: 'var(--protected-bg)', color: 'var(--protected-fg)' }}
                      >
                        {t.audit.blockedBadge}
                      </span>
                    )}
                    {entry.action === 'dry_run' && (
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
                      >
                        {t.audit.simulatedBadge}
                      </span>
                    )}
                  </div>

                  <div className="text-[11.5px] font-mono truncate" style={{ color: 'var(--text-tertiary)' }}>
                    {formatDisplayPath(entry.path, sandboxMode)}
                  </div>
                  {entry.detail && (
                    <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {entry.detail} · {formatDateTime(entry.timestamp, language)}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[13px] font-semibold tabular-nums">
                    {formatBytes(entry.sizeBytes)}
                  </span>
                  {entry.restorable && entry.status === 'completed' && (
                    <button
                      type="button"
                      disabled={restoringId === entry.id}
                      onClick={() => onRestore(entry.id)}
                      className="apple-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5"
                    >
                      <RotateCcw
                        className={`w-3.5 h-3.5 ${restoringId === entry.id ? 'animate-spin' : ''}`}
                      />
                      <span>{t.audit.restoreBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
