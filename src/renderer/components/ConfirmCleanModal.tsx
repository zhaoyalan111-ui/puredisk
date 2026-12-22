import React, { useEffect, useRef } from 'react';
import { ShieldCheck, AlertTriangle, Trash2, PlayCircle, X } from 'lucide-react';
import type { AppLanguage, CleanupTargetInput, DeleteMode } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDisplayPath } from '@shared/format';

interface ConfirmCleanModalProps {
  open: boolean;
  t: Dictionary;
  language?: AppLanguage;
  items: CleanupTargetInput[];
  mode: DeleteMode;
  sandboxMode?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmCleanModal: React.FC<ConfirmCleanModalProps> = ({
  open,
  t,
  language = 'zh-CN',
  items,
  mode,
  sandboxMode = false,
  busy,
  onCancel,
  onConfirm,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancelRef.current();
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, busy]);

  if (!open) return null;

  const totalBytes = items.reduce((sum, i) => sum + i.sizeBytes, 0);
  const hasCaution = items.some((i) => i.riskLevel === 'caution');
  const isDryRun = mode === 'dry_run';

  const modeLabel =
    mode === 'dry_run'
      ? t.audit.modeDryRun
      : mode === 'quarantine'
        ? t.audit.modeQuarantine
        : t.audit.modeRecycle;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: 'rgba(0, 0, 0, 0.36)', backdropFilter: 'blur(8px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-clean-title"
    >
      <div
        ref={modalRef}
        className="w-full max-w-[540px] rounded-2xl p-6 animate-view-in"
        style={{
          background: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: isDryRun ? 'var(--caution-bg)' : 'var(--accent-blue-soft)',
                color: isDryRun ? 'var(--caution-fg)' : 'var(--accent-blue)',
              }}
            >
              {isDryRun ? (
                <PlayCircle className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 id="confirm-clean-title" className="text-[17px] font-semibold tracking-tight">
                {isDryRun ? t.confirmModal.titleDryRun : t.confirmModal.title}
              </h2>
              <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {isDryRun ? t.confirmModal.subtitleDryRun : t.confirmModal.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-tertiary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {t.confirmModal.itemsCount}
            </div>
            <div className="text-[16px] font-semibold mt-0.5 tabular-nums">{items.length}</div>
          </div>
          <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {t.confirmModal.totalSize}
            </div>
            <div className="text-[16px] font-semibold mt-0.5 tabular-nums">
              {formatBytes(totalBytes)}
            </div>
          </div>
          <div className="rounded-xl p-3" style={{ background: 'var(--bg-surface-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {t.confirmModal.deleteMethod}
            </div>
            <div className="text-[12px] font-semibold mt-1 truncate">{modeLabel}</div>
          </div>
        </div>

        {hasCaution && !isDryRun && (
          <div
            className="mt-4 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-[12px]"
            style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.confirmModal.cautionNotice}</span>
          </div>
        )}

        <div
          className="mt-4 max-h-[190px] overflow-y-auto rounded-xl divide-y"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {items.slice(0, 40).map((item) => (
            <div
              key={item.path}
              className="px-3.5 py-2 flex items-center justify-between gap-3 text-[12px]"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">{item.name}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>
                  {formatDisplayPath(item.path, sandboxMode)}
                </div>
              </div>
              <span className="tabular-nums font-medium shrink-0">
                {formatBytes(item.sizeBytes)}
              </span>
            </div>
          ))}
          {items.length > 40 && (
            <div className="px-3.5 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {language === 'zh-CN'
                ? `另有 ${items.length - 40} 项已勾选...`
                : `+ ${items.length - 40} more items selected...`}
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="apple-btn-secondary px-4 py-2 text-[13px]"
          >
            {t.confirmModal.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5"
          >
            {isDryRun ? (
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isDryRun ? t.confirmModal.confirmDryRun : t.confirmModal.confirmClean}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
