import fs from 'node:fs';
import path from 'node:path';
import type { SpaceNode, SpaceNodeCategory } from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';

function inferCategory(entryPath: string, scanRoot: string, isDir: boolean): SpaceNodeCategory {
  const rel = path.relative(scanRoot, entryPath).replace(/\//g, '\\').toLowerCase();
  const base = path.basename(rel || entryPath).toLowerCase();

  if (
    rel.startsWith('windows\\') ||
    rel === 'windows' ||
    base === 'system32' ||
    base === 'winsxs' ||
    base === 'pagefile.sys'
  ) {
    return 'system';
  }
  if (
    base === 'node_modules' ||
    base === '__pycache__' ||
    base === 'target' ||
    base === '.gradle' ||
    rel.startsWith('projects\\') ||
    rel === 'projects'
  ) {
    return 'dev';
  }
  if (
    rel.includes('\\temp') ||
    rel.includes('\\cache') ||
    rel.includes('d3dscache') ||
    rel.includes('crashdumps') ||
    base === 'temp' ||
    base.endsWith('.tmp') ||
    base.endsWith('.dmp')
  ) {
    return 'cache';
  }
  if (
    rel.startsWith('program files') ||
    rel.startsWith('programdata') ||
    rel.startsWith('apps\\') ||
    rel === 'apps' ||
    base.endsWith('.exe') ||
    base.endsWith('.msi')
  ) {
    return 'apps';
  }
  if (!isDir) {
    const ext = path.extname(base);
    if (['.mp4', '.mkv', '.mov', '.avi', '.mp3', '.wav', '.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      return 'media';
    }
    if (['.zip', '.rar', '.7z', '.tar', '.gz', '.iso', '.img', '.vhdx', '.gguf'].includes(ext)) {
      return 'archives';
    }
    if (['.pdf', '.docx', '.xlsx', '.pptx', '.md', '.txt'].includes(ext)) {
      return 'documents';
    }
  }
  if (rel.includes('videos') || rel.includes('pictures') || rel.includes('music')) {
    return 'media';
  }
  if (rel.startsWith('users') || rel.includes('documents') || rel.includes('desktop') || rel.includes('exports')) {
    return 'documents';
  }
  if (rel.includes('isos') || rel.includes('backups') || rel.includes('archive') || rel.includes('ai_models')) {
    return 'archives';
  }
  return 'other';
}

export interface AnalyzeSpaceOptions {
  maxDepth?: number;
  maxChildrenPerNode?: number;
  maxVisitedEntries?: number;
  guard?: PathSafetyGuard;
}

/**
 * Pure read-only hierarchical disk space analyzer powering the interactive Treemap & drill-down view.
 */
export async function analyzeSpace(
  rootPath: string,
  options: AnalyzeSpaceOptions = {}
): Promise<SpaceNode> {
  const maxDepth = options.maxDepth ?? 3;
  const maxChildren = options.maxChildrenPerNode ?? 36;
  const maxVisited = options.maxVisitedEntries ?? 35000;
  const guard = options.guard ?? new PathSafetyGuard();

  const resolvedRoot = path.resolve(rootPath);
  let visited = 0;

  function scanDir(dirPath: string, depth: number): SpaceNode {
    const rawName = path.basename(dirPath) || dirPath;
    const mockRootMatch = /^([CDE])_Mock$/i.exec(rawName);
    const name = mockRootMatch ? `${mockRootMatch[1].toUpperCase()}:\\` : rawName;
    const isProtected = guard.isProtectedPath(dirPath);
    const category = inferCategory(dirPath, resolvedRoot, true);

    if (visited >= maxVisited) {
      return {
        name,
        path: dirPath,
        sizeBytes: 0,
        fileCount: 0,
        isDirectory: true,
        category,
        isProtected,
        children: [],
      };
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return {
        name,
        path: dirPath,
        sizeBytes: 0,
        fileCount: 0,
        isDirectory: true,
        category,
        isProtected,
        children: [],
      };
    }

    let totalSize = 0;
    let totalFiles = 0;
    const children: SpaceNode[] = [];

    for (const entry of entries) {
      if (visited >= maxVisited) break;
      if (entry.isSymbolicLink()) continue;
      visited += 1;

      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) {
          const sub = scanDir(full, depth + 1);
          totalSize += sub.sizeBytes;
          totalFiles += sub.fileCount;
          if (sub.sizeBytes > 0 || (sub.children && sub.children.length > 0)) {
            children.push(sub);
          }
        } else {
          // Flat roll-up below maxDepth so parent folder size stays accurate
          const roll = rollupDir(full);
          totalSize += roll.sizeBytes;
          totalFiles += roll.fileCount;
          if (roll.sizeBytes > 0) {
            children.push({
              name: entry.name,
              path: full,
              sizeBytes: roll.sizeBytes,
              fileCount: roll.fileCount,
              isDirectory: true,
              category: inferCategory(full, resolvedRoot, true),
              isProtected: guard.isProtectedPath(full),
            });
          }
        }
      } else {
        try {
          const st = fs.statSync(full);
          totalSize += st.size;
          totalFiles += 1;
          if (st.size > 0) {
            children.push({
              name: entry.name,
              path: full,
              sizeBytes: st.size,
              fileCount: 1,
              isDirectory: false,
              category: inferCategory(full, resolvedRoot, false),
              isProtected: guard.isProtectedPath(full),
            });
          }
        } catch {
          // ignore inaccessible files
        }
      }
    }

    children.sort((a, b) => b.sizeBytes - a.sizeBytes);
    let trimmedChildren = children.slice(0, maxChildren);
    const overflow = children.slice(maxChildren);
    if (overflow.length > 0) {
      const overflowSize = overflow.reduce((s, c) => s + c.sizeBytes, 0);
      const overflowFiles = overflow.reduce((s, c) => s + c.fileCount, 0);
      if (overflowSize > 0) {
        trimmedChildren = [
          ...trimmedChildren,
          {
            name: `Other (${overflow.length} items)`,
            path: `${dirPath}\\__puredisk_other__`,
            sizeBytes: overflowSize,
            fileCount: overflowFiles,
            isDirectory: false,
            category: 'other',
            isProtected: true,
          },
        ];
      }
    }

    return {
      name,
      path: dirPath,
      sizeBytes: totalSize,
      fileCount: totalFiles,
      isDirectory: true,
      category,
      isProtected,
      truncated: visited >= maxVisited,
      children: trimmedChildren,
    };
  }

  function rollupDir(dirPath: string): { sizeBytes: number; fileCount: number } {
    let sizeBytes = 0;
    let fileCount = 0;
    const stack = [dirPath];
    let localBudget = 2500;
    while (stack.length > 0 && localBudget > 0 && visited < maxVisited) {
      const cur = stack.pop()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(cur, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (localBudget <= 0 || visited >= maxVisited) break;
        if (entry.isSymbolicLink()) continue;
        localBudget -= 1;
        visited += 1;
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else {
          try {
            sizeBytes += fs.statSync(full).size;
            fileCount += 1;
          } catch {
            // skip
          }
        }
      }
    }
    return { sizeBytes, fileCount };
  }

  return scanDir(resolvedRoot, 0);
}
