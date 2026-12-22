import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const iconColor =
    toast.tone === 'success'
      ? 'var(--safe-fg)'
      : toast.tone === 'error'
        ? 'var(--protected-fg)'
        : 'var(--accent-blue)';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-14 right-5 z-50 max-w-[440px] rounded-2xl px-4 py-3 flex items-center gap-3 animate-view-in"
      style={{
        background: 'var(--bg-surface)',
        boxShadow: 'var(--shadow-modal)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <span style={{ color: iconColor }} aria-hidden="true">
        {toast.tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4" />
        ) : toast.tone === 'error' ? (
          <AlertCircle className="w-4 h-4" />
        ) : (
          <Info className="w-4 h-4" />
        )}
      </span>
      <span className="text-[13px] leading-snug flex-1 min-w-0 break-words [overflow-wrap:anywhere] max-h-[120px] overflow-y-auto">
        {toast.text}
      </span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={toast.onAction}
          className="text-[12px] font-semibold px-2.5 py-1 rounded-lg cursor-pointer shrink-0"
          style={{
            background: 'var(--accent-blue-soft)',
            color: 'var(--accent-blue)',
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-6 h-6 rounded-md flex items-center justify-center cursor-pointer shrink-0"
        style={{ color: 'var(--text-tertiary)' }}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
