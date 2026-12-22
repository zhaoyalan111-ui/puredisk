import React, { useMemo, useState } from 'react';
import {
  Folder,
  File,
  ArrowUp,
  FolderOpen,
  Trash2,
  Lock,
  Loader2,
  FolderSearch,
  ChevronRight,
} from 'lucide-react';
import type { AppLanguage, CleanupTargetInput, DriveInfo, SpaceNode } from '@shared/types';
import type { Dictionary } from '@renderer/i18n/locales';
import { formatBytes, formatDriveDisplayLabel } from '@shared/format';
import { TreemapChart } from '@renderer/components/TreemapChart';

interface SpaceLensViewProps {
  t: Dictionary;
  language: AppLanguage;
  drives: DriveInfo[];
  rootNode: SpaceNode | null;
  analyzing: boolean;
  onAnalyzePath: (targetPath: string) => void;
  onCancelScan: (taskKey?: string) => void;
  onPickFolder: () => void;
  onReveal: (targetPath: string) => void;
  onRequestRecycleNode: (item: CleanupTargetInput) => void;
}

export const SpaceLensView: React.FC<SpaceLensViewProps> = ({
  t,
  language,
  drives,
  rootNode,
  analyzing,
  onAnalyzePath,
  onCancelScan,
  onPickFolder,
  onReveal,
  onRequestRecycleNode,
}) => {
  const [trail, setTrail] = useState<SpaceNode[]>([]);
  const [parentHistory, setParentHistory] = useState<SpaceNode[]>([]);
  const [hoveredNode, setHoveredNode] = useState<SpaceNode | null>(null);

  const activeNode = useMemo(() => {
    if (!rootNode) return null;
    if (trail.length === 0) return rootNode;
    const head = trail[0];
    if (head.path !== rootNode.path) return rootNode;
    return trail[trail.length - 1];
  }, [rootNode, trail]);

  const effectiveTrail = useMemo(() => {
    if (!rootNode) return [];
    const currentChain =
      trail.length === 0 || trail[0].path !== rootNode.path ? [rootNode] : trail;
    // Preserve parent ancestors when drilling deeper than initial maxDepth
    const filteredParents = parentHistory.filter(
      (p) => !currentChain.some((c) => c.path === p.path)
    );
    return [...filteredParents, ...currentChain];
  }, [rootNode, trail, parentHistory]);

  const handleDrill = (node: SpaceNode) => {
    if (!node.isDirectory) return;
    if (node.children && node.children.length > 0) {
      const currentChain =
        trail.length === 0 || trail[0].path !== rootNode?.path
          ? rootNode
            ? [rootNode]
            : []
          : trail;
      setTrail([...currentChain, node]);
    } else {
      // Deeper than initial depth — keep parent breadcrumb history and live re-scan!
      setParentHistory(effectiveTrail);
      setTrail([]);
      onAnalyzePath(node.path);
    }
  };

  const handleBreadcrumb = (index: number) => {
    const target = effectiveTrail[index];
    if (!target) return;
    const inCurrentRoot =
      rootNode &&
      (target.path === rootNode.path ||
        trail.some((n) => n.path === target.path));
    if (inCurrentRoot) {
      const rootIdx = effectiveTrail.findIndex((n) => n.path === rootNode.path);
      if (index >= rootIdx) {
        setTrail(effectiveTrail.slice(rootIdx, index + 1));
        return;
      }
    }
    setParentHistory(effectiveTrail.slice(0, index));
    setTrail([]);
    onAnalyzePath(target.path);
  };

  const children = activeNode?.children ?? [];

  return (
    <div className="space-y-5 animate-view-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight leading-tight">
            {t.space.title}
          </h1>
          <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
            {t.space.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onPickFolder}
          className="apple-btn-secondary px-3.5 py-2 text-[13px] inline-flex items-center gap-2"
        >
          <FolderSearch className="w-4 h-4" aria-hidden="true" />
          <span>{t.space.pickCustomFolder}</span>
        </button>
      </div>

      {/* Drive Picker */}
      <div className="apple-card px-4 py-3 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium mr-1" style={{ color: 'var(--text-secondary)' }}>
          {t.space.pickDrive}:
        </span>
        {drives.map((d) => {
          const isSelected = rootNode?.path.toLowerCase() === d.rootPath.replace(/\\+$/, '').toLowerCase() ||
            rootNode?.path.toLowerCase() === d.rootPath.toLowerCase();
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                setParentHistory([]);
                setTrail([]);
                onAnalyzePath(d.rootPath);
              }}
              className="apple-pill-chip px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer"
              aria-pressed={isSelected}
              style={{
                background: isSelected ? 'var(--accent-blue)' : 'var(--bg-surface-subtle)',
                color: isSelected ? '#FFFFFF' : 'var(--text-primary)',
              }}
            >
              {d.letter} {formatDriveDisplayLabel(d.label, language)}
            </button>
          );
        })}
      </div>

      {analyzing ? (
        <div className="apple-card p-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--accent-blue)' }} />
          <div className="text-[13.5px] font-medium">{t.space.analyzing}</div>
          <button
            type="button"
            onClick={() => onCancelScan('space_lens')}
            className="apple-btn-secondary px-3.5 py-1.5 text-[12px] mt-1"
            style={{ color: 'var(--protected-fg)' }}
          >
            {language === 'zh-CN' ? '停止分析' : 'Stop Analysis'}
          </button>
        </div>
      ) : !activeNode ? (
        <div className="apple-card p-14 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          {t.space.subtitle}
        </div>
      ) : (
        <>
          {/* Breadcrumbs & Summary */}
          <div className="apple-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <nav className="flex flex-wrap items-center gap-1 text-[12.5px]" aria-label="Folder breadcrumbs">
                {effectiveTrail.map((crumb, idx) => (
                  <React.Fragment key={crumb.path}>
                    {idx > 0 && (
                      <ChevronRight
                        className="w-3.5 h-3.5"
                        style={{ color: 'var(--text-tertiary)' }}
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumb(idx)}
                      className="px-2 py-1 rounded-lg font-medium cursor-pointer hover:opacity-80"
                      style={{
                        background:
                          idx === effectiveTrail.length - 1
                            ? 'var(--accent-blue-soft)'
                            : 'transparent',
                        color:
                          idx === effectiveTrail.length - 1
                            ? 'var(--accent-blue)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </nav>

              <div className="flex items-center gap-3">
                <span className="text-[12.5px] font-semibold tabular-nums">
                  {formatBytes(activeNode.sizeBytes)} · {children.length} {t.space.itemsCount}
                </span>
                {effectiveTrail.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleBreadcrumb(effectiveTrail.length - 2)}
                    className="apple-btn-secondary px-2.5 py-1 text-[12px] inline-flex items-center gap-1"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>{t.space.upOneLevel}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-[12px] min-h-[20px]">
              <span style={{ color: 'var(--text-secondary)' }}>
                {hoveredNode ? (
                  <>
                    <strong style={{ color: 'var(--text-primary)' }}>{hoveredNode.name}</strong> ·{' '}
                    <span className="tabular-nums">{formatBytes(hoveredNode.sizeBytes)}</span>
                    {activeNode.sizeBytes > 0 && (
                      <span className="tabular-nums">
                        {' '}
                        ({((hoveredNode.sizeBytes / activeNode.sizeBytes) * 100).toFixed(1)}%)
                      </span>
                    )}
                    {hoveredNode.isDirectory && (
                      <span className="ml-2" style={{ color: 'var(--accent-blue)' }}>
                        {language === 'zh-CN' ? '· 点击进入下级目录' : '· Click to drill down'}
                      </span>
                    )}
                  </>
                ) : (
                  t.space.treemapTitle
                )}
              </span>
            </div>

            <TreemapChart
              nodes={children}
              parentSizeBytes={activeNode.sizeBytes}
              language={language}
              hoveredPath={hoveredNode?.path ?? null}
              onHoverNode={setHoveredNode}
              onSelectNode={handleDrill}
            />
          </div>

          {/* Accessible Directory Breakdown Table */}
          <div className="apple-card overflow-hidden">
            <div
              className="px-4 py-3 text-[13px] font-semibold"
              style={{ borderBottom: '1px solid var(--border-hairline)' }}
            >
              {t.space.tableTitle}
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {children.map((node) => {
                const pct =
                  activeNode.sizeBytes > 0
                    ? Math.min(100, (node.sizeBytes / activeNode.sizeBytes) * 100)
                    : 0;
                const isHovered = hoveredNode?.path === node.path;
                return (
                  <div
                    key={node.path}
                    data-highlighted={isHovered ? 'true' : undefined}
                    onMouseEnter={() => setHoveredNode(node)}
                    onMouseLeave={() => setHoveredNode((prev) => (prev?.path === node.path ? null : prev))}
                    className="apple-row apple-row-selectable px-4 py-3 flex items-center justify-between gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => (node.isDirectory ? handleDrill(node) : onReveal(node.path))}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {node.isDirectory ? (
                        <Folder
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--accent-blue)' }}
                          aria-hidden="true"
                        />
                      ) : (
                        <File
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--text-secondary)' }}
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium truncate">{node.name}</span>
                          {node.isProtected && (
                            <span
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full"
                              style={{
                                background: 'var(--protected-bg)',
                                color: 'var(--protected-fg)',
                              }}
                            >
                              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                              {t.space.protectedHint}
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-1.5 h-1.5 w-full max-w-[280px] rounded-full overflow-hidden"
                          style={{ background: 'var(--bg-surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(1.5, pct)}%`,
                              background: node.isProtected ? '#64748B' : 'var(--accent-blue)',
                            }}
                          />
                        </div>
                      </div>
                    </button>

                    <div className="apple-row-actions flex items-center gap-2.5 shrink-0">
                      <div className="text-right tabular-nums mr-1">
                        <div className="text-[13px] font-semibold">
                          {formatBytes(node.sizeBytes)}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                          {pct.toFixed(1)}% {t.space.shareOfParent}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onReveal(node.path)}
                        aria-label={t.cleaner.revealFolder}
                        className="apple-icon-btn p-1.5 rounded-lg cursor-pointer"
                        style={{
                          background: 'var(--bg-surface-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={node.isProtected}
                        onClick={() =>
                          onRequestRecycleNode({
                            path: node.path,
                            name: node.name,
                            sizeBytes: node.sizeBytes,
                            riskLevel: node.isProtected ? 'protected' : 'caution',
                            category: 'large_files',
                          })
                        }
                        title={node.isProtected ? t.space.protectedHint : t.space.recycleItem}
                        aria-label={t.space.recycleItem}
                        className="apple-icon-btn apple-icon-btn-danger px-2 py-1 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        style={{
                          background: 'var(--bg-surface-subtle)',
                          color: node.isProtected ? 'var(--text-tertiary)' : 'var(--protected-fg)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{language === 'zh-CN' ? '清理' : 'Clean'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
