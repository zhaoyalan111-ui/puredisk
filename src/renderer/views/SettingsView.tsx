import React from 'react';
import {
  Sun,
  Moon,
  ShieldCheck,
  ShieldAlert,
  FlaskConical,
  RotateCcw,
  Plus,
  Trash2,
  Lock,
  PlayCircle,
  HardDrive,
} from 'lucide-react';
import type { AppLanguage, AppSettings, DeleteMode, SystemStatus, ThemeMode } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatDisplayPath } from '@shared/format';

interface SettingsViewProps {
  t: Dictionary;
  settings: AppSettings;
  status: SystemStatus | null;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onToggleSandbox: (enabled: boolean) => void;
  onResetSandbox: () => void;
  onRequestElevation: () => void;
  onAddWhitelistFolder: () => void;
  onRemoveWhitelist: (pathToRemove: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  t,
  settings,
  status,
  onUpdateSettings,
  onToggleSandbox,
  onResetSandbox,
  onRequestElevation,
  onAddWhitelistFolder,
  onRemoveWhitelist,
}) => {
  return (
    <div className="space-y-5 max-w-4xl animate-view-in">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
          {t.settings.title}
        </h1>
        <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
          {t.settings.subtitle}
        </p>
      </div>

      {/* Appearance & Language */}
      <section className="apple-card p-5 space-y-4">
        <h2 className="text-[15px] font-semibold">{t.settings.appearance}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {settings.language === 'zh-CN' ? '外观主题' : 'Theme'}
            </div>
            <div className="flex gap-2">
              {(
                [
                  { id: 'light' as ThemeMode, label: t.settings.themeLight, icon: Sun },
                  { id: 'dark' as ThemeMode, label: t.settings.themeDark, icon: Moon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = settings.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: opt.id })}
                    className="flex-1 px-3.5 py-2.5 rounded-xl text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer transition-all"
                    style={{
                      background: active ? 'var(--accent-blue)' : 'var(--bg-surface-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t.settings.languageLabel}
            </div>
            <div className="flex gap-2">
              {(
                [
                  { id: 'zh-CN' as AppLanguage, label: '简体中文' },
                  { id: 'en-US' as AppLanguage, label: 'English' },
                ] as const
              ).map((lang) => {
                const active = settings.language === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onUpdateSettings({ language: lang.id })}
                    className="flex-1 px-3.5 py-2.5 rounded-xl text-[13px] font-medium cursor-pointer transition-all"
                    style={{
                      background: active ? 'var(--accent-blue)' : 'var(--bg-surface-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Cleanup Safety & Recovery Policy */}
      <section className="apple-card p-5 space-y-4">
        <h2 className="text-[15px] font-semibold">{t.settings.cleanupSafety}</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(
            [
              {
                mode: 'recycle_bin' as DeleteMode,
                title: t.settings.deleteModeRecycle,
                desc: t.settings.deleteModeRecycleDesc,
              },
              {
                mode: 'quarantine' as DeleteMode,
                title: t.settings.deleteModeQuarantine,
                desc: t.settings.deleteModeQuarantineDesc,
              },
            ] as const
          ).map((opt) => {
            const active = settings.deleteMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => onUpdateSettings({ deleteMode: opt.mode })}
                className="text-left p-4 rounded-xl border cursor-pointer transition-all"
                style={{
                  background: active ? 'var(--accent-blue-soft)' : 'var(--bg-surface-subtle)',
                  borderColor: active ? 'var(--accent-blue)' : 'var(--border-hairline)',
                }}
              >
                <div className="text-[13.5px] font-semibold">{opt.title}</div>
                <p className="text-[12px] mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Dry-Run Toggle */}
        <div
          className="p-4 rounded-xl flex items-center justify-between gap-4"
          style={{ background: 'var(--bg-surface-subtle)' }}
        >
          <div className="flex items-start gap-3">
            <PlayCircle
              className="w-5 h-5 shrink-0 mt-0.5"
              style={{ color: 'var(--caution-fg)' }}
            />
            <div>
              <div className="text-[13.5px] font-semibold">{t.settings.dryRunLabel}</div>
              <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {t.settings.dryRunDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label={t.settings.dryRunLabel}
            aria-checked={settings.dryRunDefault}
            onClick={() => onUpdateSettings({ dryRunDefault: !settings.dryRunDefault })}
            className="w-11 h-6 rounded-full p-0.5 cursor-pointer transition-colors shrink-0"
            style={{
              background: settings.dryRunDefault ? 'var(--accent-blue)' : 'var(--border-strong)',
            }}
          >
            <span
              className="block w-5 h-5 rounded-full bg-white shadow transition-transform"
              style={{
                transform: settings.dryRunDefault ? 'translateX(20px)' : 'translateX(0)',
              }}
            />
          </button>
        </div>
      </section>

      {/* Isolated Sandbox Demo Mode */}
      <section className="apple-card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <FlaskConical
              className="w-5 h-5 shrink-0 mt-0.5"
              style={{ color: 'var(--accent-blue)' }}
            />
            <div>
              <h2 className="text-[15px] font-semibold">{t.settings.sandboxTitle}</h2>
              <p className="text-[12.5px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                {t.settings.sandboxDesc}
              </p>
              {settings.sandboxRoot && (
                <div
                  className="text-[11px] font-mono mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded"
                  style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-tertiary)' }}
                >
                  <HardDrive className="w-3 h-3" />
                  <span>{formatDisplayPath(settings.sandboxRoot, settings.sandboxMode)}</span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-label={t.settings.sandboxEnable}
            aria-checked={settings.sandboxMode}
            onClick={() => onToggleSandbox(!settings.sandboxMode)}
            className="w-11 h-6 rounded-full p-0.5 cursor-pointer transition-colors shrink-0"
            style={{
              background: settings.sandboxMode ? 'var(--accent-blue)' : 'var(--border-strong)',
            }}
          >
            <span
              className="block w-5 h-5 rounded-full bg-white shadow transition-transform"
              style={{
                transform: settings.sandboxMode ? 'translateX(20px)' : 'translateX(0)',
              }}
            />
          </button>
        </div>

        {settings.sandboxMode && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onResetSandbox}
              className="apple-btn-secondary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.settings.sandboxReset}</span>
            </button>
          </div>
        )}
      </section>

      {/* UAC On-Demand Elevation */}
      <section className="apple-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {status?.isElevated ? (
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--safe-fg)' }} />
          ) : (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--caution-fg)' }} />
          )}
          <div>
            <h2 className="text-[15px] font-semibold">{t.settings.uacTitle}</h2>
            <p className="text-[12.5px] mt-0.5 max-w-xl" style={{ color: 'var(--text-secondary)' }}>
              {t.settings.uacDesc}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={Boolean(status?.isElevated)}
          onClick={onRequestElevation}
          className="apple-btn-primary px-4 py-2 text-[12.5px]"
        >
          {status?.isElevated ? t.settings.uacAlreadyElevated : t.settings.uacElevateBtn}
        </button>
      </section>

      {/* Custom Whitelist */}
      <section className="apple-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">{t.settings.whitelistTitle}</h2>
            <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {t.settings.whitelistDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onAddWhitelistFolder}
            className="apple-btn-secondary px-3.5 py-2 text-[12.5px] inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.settings.whitelistAdd}</span>
          </button>
        </div>

        {settings.whitelist.length === 0 ? (
          <div
            className="p-4 rounded-xl text-[12.5px]"
            style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
          >
            {t.settings.whitelistEmpty}
          </div>
        ) : (
          <div className="space-y-1.5">
            {settings.whitelist.map((entry) => (
              <div
                key={entry}
                className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3"
                style={{ background: 'var(--bg-surface-subtle)' }}
              >
                <span className="font-mono text-[12px] truncate">{entry}</span>
                <button
                  type="button"
                  onClick={() => onRemoveWhitelist(entry)}
                  className="text-[12px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  style={{ color: 'var(--protected-fg)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.settings.remove}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registry Policy Transparency Card */}
      <section className="apple-card p-5 flex items-start gap-3">
        <Lock className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--safe-fg)' }} />
        <div>
          <h2 className="text-[14px] font-semibold">{t.settings.registryPolicyTitle}</h2>
          <p className="text-[12.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {t.settings.registryPolicyDesc}
          </p>
        </div>
      </section>
    </div>
  );
};
