import React from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  FlaskConical,
  PlayCircle,
  Sun,
  Moon,
  Languages,
  Minus,
  Square,
  X,
  Lock,
} from 'lucide-react';
import type { AppLanguage, SystemStatus, ThemeMode } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';

interface TitleBarProps {
  t: Dictionary;
  status: SystemStatus | null;
  theme: ThemeMode;
  language: AppLanguage;
  dryRunActive: boolean;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onRequestElevation: () => void;
  onWindowAction: (action: 'minimize' | 'maximize' | 'close') => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  t,
  status,
  theme,
  language,
  dryRunActive,
  onToggleTheme,
  onToggleLanguage,
  onRequestElevation,
  onWindowAction,
}) => {
  return (
    <header
      className="titlebar-drag h-11 shrink-0 flex items-center justify-between px-4 select-none"
      style={{
        background: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-hairline)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
          style={{
            background: 'linear-gradient(145deg, #1E2436, #0F172A)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
          }}
          aria-hidden="true"
        >
          <span
            className="w-2.5 h-2.5 rounded-full border-2"
            style={{ borderColor: '#38BDF8 #30D158 #FFB314 #0A84FF' }}
          />
        </div>
        <span className="text-[13px] font-semibold tracking-tight">PureDisk</span>
        <span
          className="text-[11px] px-1.5 py-0.5 rounded-md tabular-nums"
          style={{
            background: 'var(--bg-surface-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          v{status?.appVersion ?? '1.0.0'}
        </span>

        <div className="titlebar-no-drag flex items-center gap-1.5 ml-2">
          {status?.sandboxMode && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
              style={{
                background: 'var(--accent-blue-soft)',
                color: 'var(--accent-blue)',
              }}
            >
              <FlaskConical className="w-3 h-3" aria-hidden="true" />
              {t.badges.sandbox}
            </span>
          )}

          {dryRunActive && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
              style={{
                background: 'var(--caution-bg)',
                color: 'var(--caution-fg)',
              }}
            >
              <PlayCircle className="w-3 h-3" aria-hidden="true" />
              {t.badges.dryRun}
            </span>
          )}

          <span
            className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full"
            style={{
              background: 'var(--bg-surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Lock className="w-3 h-3" aria-hidden="true" />
            {t.badges.noRegistryEdit}
          </span>
        </div>
      </div>

      <div className="titlebar-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={status?.isElevated ? undefined : onRequestElevation}
          disabled={Boolean(status?.isElevated)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg cursor-pointer transition-colors"
          style={{
            background: status?.isElevated ? 'var(--safe-bg)' : 'var(--bg-surface-subtle)',
            color: status?.isElevated ? 'var(--safe-fg)' : 'var(--text-secondary)',
          }}
          title={status?.isElevated ? t.settings.uacAlreadyElevated : t.settings.uacElevateBtn}
        >
          {status?.isElevated ? (
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{status?.isElevated ? t.badges.elevated : t.badges.standardUser}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          aria-label="Toggle language"
          className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg cursor-pointer transition-colors"
          style={{
            background: 'var(--bg-surface-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <Languages className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{language === 'zh-CN' ? 'EN' : '中文'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle light or dark theme"
          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
          style={{
            background: 'var(--bg-surface-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        <div
          className="w-px h-4 mx-1"
          style={{ background: 'var(--border-hairline)' }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={() => onWindowAction('minimize')}
          aria-label="Minimize window"
          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onWindowAction('maximize')}
          aria-label="Maximize or restore window"
          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Square className="w-3 h-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onWindowAction('close')}
          aria-label="Close window"
          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer hover:bg-red-500/15 hover:text-red-500 transition-colors"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
