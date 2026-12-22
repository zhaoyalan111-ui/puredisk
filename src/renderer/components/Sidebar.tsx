import React from 'react';
import {
  LayoutGrid,
  Sparkles,
  PieChart,
  PackageX,
  History,
  Settings,
  HardDrive,
} from 'lucide-react';
import type { AppLanguage, DriveInfo } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDriveDisplayLabel } from '@shared/format';

export type NavTab = 'dashboard' | 'cleaner' | 'space' | 'uninstaller' | 'audit' | 'settings';

interface SidebarProps {
  t: Dictionary;
  language: AppLanguage;
  activeTab: NavTab;
  drives: DriveInfo[];
  ghostCount: number;
  safeReclaimBytes: number;
  restorableCount: number;
  onSelectTab: (tab: NavTab) => void;
  onQuickInspectDrive: (drive: DriveInfo) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  t,
  language,
  activeTab,
  drives,
  ghostCount,
  safeReclaimBytes,
  restorableCount,
  onSelectTab,
  onQuickInspectDrive,
}) => {
  const items: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeTone?: 'blue' | 'green' | 'amber' | 'red';
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
    {
      id: 'cleaner',
      label: t.nav.cleaner,
      icon: Sparkles,
      badge: safeReclaimBytes > 0 ? formatBytes(safeReclaimBytes, 0) : undefined,
      badgeTone: 'green',
    },
    { id: 'space', label: t.nav.space, icon: PieChart },
    {
      id: 'uninstaller',
      label: t.nav.uninstaller,
      icon: PackageX,
      badge: ghostCount > 0 ? `${ghostCount}` : undefined,
      badgeTone: 'red',
    },
    {
      id: 'audit',
      label: t.nav.audit,
      icon: History,
      badge: restorableCount > 0 ? `${restorableCount}` : undefined,
      badgeTone: 'blue',
    },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const badgeStyle = (tone?: 'blue' | 'green' | 'amber' | 'red'): React.CSSProperties => {
    if (tone === 'green') return { background: 'var(--safe-bg)', color: 'var(--safe-fg)' };
    if (tone === 'red') return { background: 'var(--protected-bg)', color: 'var(--protected-fg)' };
    if (tone === 'amber') return { background: 'var(--caution-bg)', color: 'var(--caution-fg)' };
    return { background: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' };
  };

  return (
    <aside className="apple-sidebar w-[232px] shrink-0 flex flex-col justify-between p-3 select-none">
      <div>
        <div className="px-2.5 pt-2 pb-4">
          <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>
            {t.appTagline}
          </div>
        </div>

        <nav className="space-y-1" aria-label="Main navigation">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="apple-nav-item w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium cursor-pointer"
                style={{
                  background: isActive ? 'var(--accent-blue)' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-primary)',
                }}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums shrink-0"
                    style={
                      isActive
                        ? { background: 'rgba(255,255,255,0.22)', color: '#FFFFFF' }
                        : badgeStyle(item.badgeTone)
                    }
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Quick Mounted Volumes Widget */}
      <div
        className="mt-4 pt-3 space-y-2"
        style={{ borderTop: '1px solid var(--border-hairline)' }}
      >
        <div
          className="px-2 text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.dashboard.drivesHeading}</span>
        </div>
        <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5">
          {drives.map((drive) => {
            const barColor =
              drive.health === 'critical'
                ? '#FF453A'
                : drive.health === 'warning'
                  ? '#FF9F0A'
                  : '#0A84FF';
            return (
              <button
                key={drive.id}
                type="button"
                onClick={() => onQuickInspectDrive(drive)}
                className="apple-drive-pill w-full text-left px-2.5 py-2 rounded-xl cursor-pointer"
                style={{ background: 'var(--bg-surface)' }}
              >
                <div className="flex items-center justify-between text-[12px] mb-1">
                  <span className="font-semibold truncate">
                    {drive.letter}{' '}
                    <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>
                      {formatDriveDisplayLabel(drive.label, language)}
                    </span>
                  </span>
                  <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {drive.usedPercent}%
                  </span>
                </div>
                <div
                  className="h-1.5 rounded-full overflow-hidden"
                  style={{ background: 'var(--bg-surface-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(2, drive.usedPercent))}%`,
                      background: barColor,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
