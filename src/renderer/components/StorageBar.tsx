import React from 'react';
import type { AppLanguage, StorageSegment } from '@shared/types';
import { formatBytes } from '@shared/format';

interface StorageBarProps {
  segments: StorageSegment[];
  totalBytes: number;
  freeBytes: number;
  language: AppLanguage;
  compact?: boolean;
}

export const StorageBar: React.FC<StorageBarProps> = ({
  segments,
  totalBytes,
  freeBytes,
  language,
  compact = false,
}) => {
  const safeTotal = Math.max(1, totalBytes);
  return (
    <div className="space-y-2.5">
      <div
        className="w-full h-3 rounded-full overflow-hidden flex gap-[2px] p-[2px]"
        style={{ background: 'var(--bg-surface-subtle)' }}
        role="img"
        aria-label={`Storage usage bar, ${formatBytes(freeBytes)} free of ${formatBytes(totalBytes)}`}
      >
        {segments.map((seg) => {
          const pct = (seg.bytes / safeTotal) * 100;
          if (pct < 0.4) return null;
          return (
            <div
              key={seg.key}
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${pct}%`,
                background: seg.color,
              }}
              title={`${language === 'zh-CN' ? seg.labelZh : seg.labelEn}: ${formatBytes(seg.bytes)}`}
            />
          );
        })}
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
          {segments.map((seg) => (
            <div key={seg.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: seg.color }}
                aria-hidden="true"
              />
              <span style={{ color: 'var(--text-secondary)' }}>
                {language === 'zh-CN' ? seg.labelZh : seg.labelEn}
              </span>
              <span className="font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {formatBytes(seg.bytes, 1)}
              </span>
            </div>
          ))}
          <div className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ background: 'var(--border-strong)' }}
              aria-hidden="true"
            />
            <span style={{ color: 'var(--text-secondary)' }}>
              {language === 'zh-CN' ? '可用空间' : 'Available'}
            </span>
            <span className="font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {formatBytes(freeBytes, 1)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
