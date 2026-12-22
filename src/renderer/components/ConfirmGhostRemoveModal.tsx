import React, { useEffect, useRef } from 'react';
import { Ghost, ShieldCheck, ShieldAlert, PlayCircle, X } from 'lucide-react';
import type { AppLanguage, InstalledApp } from '@shared/types';

interface ConfirmGhostRemoveModalProps {
  app: InstalledApp | null;
  language: AppLanguage;
  dryRunActive: boolean;
  isElevated: boolean;
  sandboxMode: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (app: InstalledApp) => void;
}

export const ConfirmGhostRemoveModal: React.FC<ConfirmGhostRemoveModalProps> = ({
  app,
  language,
  dryRunActive,
  isElevated,
  sandboxMode,
  busy,
  onCancel,
  onConfirm,
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!app) return;
    const prev = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancelRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prev?.focus?.();
    };
  }, [app, busy]);

  if (!app) return null;

  const isZh = language === 'zh-CN';
  const isMachineHive =
    !sandboxMode &&
    Boolean(app.registryKeyPath && /^(?:HKLM|HKEY_LOCAL_MACHINE)\\/i.test(app.registryKeyPath));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: 'rgba(0, 0, 0, 0.36)', backdropFilter: 'blur(8px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-ghost-remove-title"
    >
      <div
        className="w-full max-w-[520px] rounded-2xl p-6 animate-view-in"
        style={{ background: 'var(--bg-surface)', boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: dryRunActive ? 'var(--caution-bg)' : 'var(--protected-bg)',
                color: dryRunActive ? 'var(--caution-fg)' : 'var(--protected-fg)',
              }}
            >
              {dryRunActive ? <PlayCircle className="w-5 h-5" /> : <Ghost className="w-5 h-5" />}
            </div>
            <div>
              <h2 id="confirm-ghost-remove-title" className="text-[17px] font-semibold">
                {dryRunActive
                  ? isZh
                    ? '确认演练移除幽灵条目（零改动）'
                    : 'Simulate Ghost Entry Removal (Dry-Run)'
                  : isZh
                    ? '确认移除失效幽灵软件条目'
                    : 'Remove Orphaned Ghost Entry'}
              </h2>
              <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                {isZh
                  ? `即将仅移除「${app.name}」在 Windows 软件列表中的失效 Uninstall 子键，不会影响任何其他系统配置。`
                  : `PureDisk will remove only the single orphaned Uninstall registry entry for "${app.name}".`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={isZh ? '关闭对话框' : 'Close dialog'}
            className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-tertiary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="mt-4 rounded-xl p-3.5 space-y-2 text-[12px]"
          style={{ background: 'var(--bg-surface-subtle)' }}
        >
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>
              {isZh ? '目标幽灵软件：' : 'Ghost Entry: '}
            </span>
            <span className="font-semibold">{app.name}</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>
              {isZh ? '仅移除单条子键：' : 'Single Subkey: '}
            </span>
            <div className="font-mono text-[11px] break-all mt-0.5 opacity-90">
              {app.registryKeyPath || '—'}
            </div>
          </div>
        </div>

        <div
          className="mt-3 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-[12px]"
          style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {isZh
              ? '强制安全备份：移除前将自动导出该键的完整 .reg 备份文件（备份失败则自动中止），随时可在「日志与恢复」中一键还原。'
              : 'Mandatory backup: a full .reg backup is exported first (aborts if export fails) and can be restored with one click from Audit & Restore.'}
          </span>
        </div>

        {isMachineHive && !isElevated && !dryRunActive && (
          <div
            className="mt-2.5 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-[12px]"
            style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {isZh
                ? '提示：该条目位于系统级注册表 (HKLM)，当前为标准权限；若移除时提示拒绝访问，可点击右上角「标准权限」一键 UAC 提权后重试。'
                : 'Note: this key is in HKLM and requires Administrator elevation. Use on-demand UAC in the title bar if access is denied.'}
            </span>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="apple-btn-secondary px-4 py-2 text-[13px]"
          >
            {isZh ? '取消' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(app)}
            disabled={busy}
            className="apple-btn-primary px-4 py-2 text-[13px] inline-flex items-center gap-1.5"
          >
            <Ghost className="w-4 h-4" />
            <span>
              {dryRunActive
                ? isZh
                  ? '执行演练模拟'
                  : 'Run Dry-Run'
                : isZh
                  ? '备份并移除此幽灵条目'
                  : 'Backup & Remove Entry'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
