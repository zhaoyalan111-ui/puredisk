import React, { useEffect, useRef } from 'react';
import { Play, Lock, X } from 'lucide-react';
import type { AppLanguage, InstalledApp } from '@shared/types';
import { formatDisplayPath } from '@shared/format';

interface ConfirmUninstallModalProps {
  app: InstalledApp | null;
  language: AppLanguage;
  sandboxMode: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (app: InstalledApp) => void;
}

export const ConfirmUninstallModal: React.FC<ConfirmUninstallModalProps> = ({
  app,
  language,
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
    const prevFocused = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocused?.focus?.();
    };
  }, [app, busy]);

  if (!app) return null;

  const isZh = language === 'zh-CN';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: 'rgba(0, 0, 0, 0.36)', backdropFilter: 'blur(8px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-uninstall-title"
    >
      <div
        className="w-full max-w-[500px] rounded-2xl p-6 animate-view-in"
        style={{ background: 'var(--bg-surface)', boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="confirm-uninstall-title" className="text-[17px] font-semibold">
              {isZh ? '确认启动官方卸载程序' : 'Launch Official Uninstaller'}
            </h2>
            <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
              {isZh
                ? `即将调用「${app.name}」自带的官方卸载向导，PureDisk 不会修改 Windows 注册表。`
                : `PureDisk will launch the official uninstaller for "${app.name}" without editing the Windows Registry.`}
            </p>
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
            <span style={{ color: 'var(--text-secondary)' }}>{isZh ? '发行商：' : 'Publisher: '}</span>
            <span className="font-medium">{app.publisher}</span>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>{isZh ? '安装路径：' : 'Install Path: '}</span>
            <span className="font-mono text-[11px] break-all">
              {formatDisplayPath(app.installLocation || '—', sandboxMode)}
            </span>
          </div>
          <div>
            <span style={{ color: 'var(--text-secondary)' }}>{isZh ? '卸载命令：' : 'Command: '}</span>
            <span className="font-mono text-[11px] break-all">
              {formatDisplayPath(app.uninstallString || '—', sandboxMode)}
            </span>
          </div>
        </div>

        <div
          className="mt-3 rounded-xl px-3 py-2 flex items-center gap-2 text-[11.5px]"
          style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
        >
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isZh
              ? '卸载完成后，可点击「扫描文件残留」安全清理 AppData 残留文件夹。'
              : 'After uninstalling, use "Scan File Leftovers" to safely recycle AppData remnants.'}
          </span>
        </div>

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
            <Play className="w-3.5 h-3.5" />
            <span>{isZh ? '确认启动' : 'Launch Uninstaller'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
