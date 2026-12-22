import React from 'react';
import { ShieldCheck, AlertTriangle, Lock, Ghost, Wrench, CheckCircle2 } from 'lucide-react';
import type { AppHealthStatus, RiskLevel } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';

export const RiskBadge: React.FC<{ risk: RiskLevel; t: Dictionary }> = ({ risk, t }) => {
  if (risk === 'safe') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
        style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
      >
        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
        {t.badges.safe}
      </span>
    );
  }
  if (risk === 'caution') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
        style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
      >
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        {t.badges.caution}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: 'var(--protected-bg)', color: 'var(--protected-fg)' }}
    >
      <Lock className="w-3 h-3" aria-hidden="true" />
      {t.badges.protected}
    </span>
  );
};

export const AppHealthBadge: React.FC<{ health: AppHealthStatus; t: Dictionary }> = ({
  health,
  t,
}) => {
  if (health === 'ghost') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
        style={{ background: 'var(--protected-bg)', color: 'var(--protected-fg)' }}
      >
        <Ghost className="w-3 h-3" aria-hidden="true" />
        {t.badges.ghost}
      </span>
    );
  }
  if (health === 'broken_uninstaller') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
        style={{ background: 'var(--caution-bg)', color: 'var(--caution-fg)' }}
      >
        <Wrench className="w-3 h-3" aria-hidden="true" />
        {t.badges.broken}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
    >
      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      {t.badges.healthy}
    </span>
  );
};
