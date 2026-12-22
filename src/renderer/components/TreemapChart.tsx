import React, { useMemo } from 'react';
import { Lock } from 'lucide-react';
import type { AppLanguage, SpaceNode, SpaceNodeCategory } from '@shared/types';
import { formatBytes } from '@shared/format';

interface TreemapChartProps {
  nodes: SpaceNode[];
  parentSizeBytes: number;
  language?: AppLanguage;
  hoveredPath?: string | null;
  onHoverNode?: (node: SpaceNode | null) => void;
  onSelectNode: (node: SpaceNode) => void;
}

interface LayoutTile {
  node: SpaceNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

const CATEGORY_COLORS: Record<SpaceNodeCategory, { fill: string; text: string }> = {
  system: { fill: '#475569', text: '#FFFFFF' },
  apps: { fill: '#0071E3', text: '#FFFFFF' },
  dev: { fill: '#1D8A4E', text: '#FFFFFF' },
  media: { fill: '#E11D48', text: '#FFFFFF' },
  archives: { fill: '#C27803', text: '#FFFFFF' },
  documents: { fill: '#4F46E5', text: '#FFFFFF' },
  cache: { fill: '#0284C7', text: '#FFFFFF' },
  other: { fill: '#7C3AED', text: '#FFFFFF' },
};

/**
 * Clean binary-slice recursive treemap layout (zero heavy chart dependency, crisp aspect ratios).
 */
function layoutTiles(
  items: SpaceNode[],
  x: number,
  y: number,
  w: number,
  h: number
): LayoutTile[] {
  if (items.length === 0 || w <= 0 || h <= 0) return [];
  if (items.length === 1) {
    return [{ node: items[0], x, y, w, h }];
  }

  const total = items.reduce((sum, n) => sum + Math.max(1, n.sizeBytes), 0);
  let half = 0;
  let splitIdx = 1;
  for (let i = 0; i < items.length - 1; i++) {
    half += Math.max(1, items[i].sizeBytes);
    splitIdx = i + 1;
    if (half >= total / 2) break;
  }

  const leftItems = items.slice(0, splitIdx);
  const rightItems = items.slice(splitIdx);
  const leftWeight = leftItems.reduce((s, n) => s + Math.max(1, n.sizeBytes), 0);
  const ratio = leftWeight / total;

  if (w >= h) {
    const leftW = w * ratio;
    return [
      ...layoutTiles(leftItems, x, y, leftW, h),
      ...layoutTiles(rightItems, x + leftW, y, w - leftW, h),
    ];
  } else {
    const topH = h * ratio;
    return [
      ...layoutTiles(leftItems, x, y, w, topH),
      ...layoutTiles(rightItems, x, y + topH, w, h - topH),
    ];
  }
}

export const TreemapChart: React.FC<TreemapChartProps> = ({
  nodes,
  parentSizeBytes,
  language = 'zh-CN',
  hoveredPath = null,
  onHoverNode,
  onSelectNode,
}) => {
  const topNodes = useMemo(
    () => nodes.filter((n) => n.sizeBytes > 0).slice(0, 18),
    [nodes]
  );

  const tiles = useMemo(() => layoutTiles(topNodes, 0, 0, 100, 100), [topNodes]);

  if (tiles.length === 0) {
    return (
      <div
        className="h-[228px] rounded-2xl flex items-center justify-center text-[13px]"
        style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
      >
        {language === 'zh-CN' ? '当前目录暂无可统计体积的文件' : 'No measurable files in this folder'}
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-[228px] rounded-2xl overflow-hidden"
      style={{ background: 'var(--bg-surface-subtle)' }}
    >
      {tiles.map((tile) => {
        const palette = CATEGORY_COLORS[tile.node.category] ?? CATEGORY_COLORS.other;
        const pct =
          parentSizeBytes > 0
            ? ((tile.node.sizeBytes / parentSizeBytes) * 100).toFixed(1)
            : '0.0';
        const showLabel = tile.w >= 10 && tile.h >= 14;
        const showSub = tile.w >= 13 && tile.h >= 24;

        const isHighlighted = hoveredPath === tile.node.path;
        return (
          <button
            key={tile.node.path}
            type="button"
            onClick={() => onSelectNode(tile.node)}
            onMouseEnter={() => onHoverNode?.(tile.node)}
            onMouseLeave={() => onHoverNode?.(null)}
            onFocus={() => onHoverNode?.(tile.node)}
            onBlur={() => onHoverNode?.(null)}
            data-highlighted={isHighlighted ? 'true' : undefined}
            title={`${tile.node.name} — ${formatBytes(tile.node.sizeBytes)} (${pct}%)`}
            className="apple-treemap-tile absolute p-2.5 flex flex-col justify-start items-start text-left overflow-hidden cursor-pointer focus-visible:z-20"
            style={{
              left: `${tile.x}%`,
              top: `${tile.y}%`,
              width: `${tile.w}%`,
              height: `${tile.h}%`,
              background: palette.fill,
              color: palette.text,
              border: isHighlighted ? '2px solid #FFFFFF' : '2px solid var(--bg-surface)',
              borderRadius: '8px',
            }}
          >
            {showLabel && (
              <div className="flex items-center gap-1 text-[12px] font-semibold leading-tight truncate">
                {tile.node.isProtected && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                <span className="truncate">{tile.node.name}</span>
              </div>
            )}
            {showSub && (
              <div className="text-[11px] opacity-85 mt-0.5 tabular-nums truncate">
                {formatBytes(tile.node.sizeBytes)} · {pct}%
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
};
