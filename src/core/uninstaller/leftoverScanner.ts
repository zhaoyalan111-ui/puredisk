import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import type { AppLeftoverItem, InstalledApp } from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { loadOrCreateSandbox } from '@core/sandbox/mockSandbox';

// Shared vendor & OS folder names that must NEVER be falsely attributed as a single app's leftover
const PROTECTED_SHARED_FOLDER_NAMES = new Set([
  'microsoft',
  'windows',
  'windowsapps',
  'google',
  'bravesoftware',
  'opera software',
  'vivaldi',
  'arc',
  'chromium',
  'mozilla',
  'apple',
  'apple computer',
  'common',
  'common files',
  'temp',
  'tmp',
  'cache',
  'caches',
  'crashdumps',
  'd3dscache',
  'packages',
  'programs',
  'pip',
  'npm-cache',
  'npm',
  'yarn',
  'pnpm',
  'node',
  'python',
  'intel',
  'nvidia',
  'nvidia corporation',
  'amd',
  'realtek',
  'adobe',
  'jetbrains',
  'code',
  'vscode',
  'discord',
  'slack',
  'telegram desktop',
  'tencent',
  'wechat',
  'obsidian',
  'notion',
  '1password',
  'bitwarden',
  'keepass',
  'gnupg',
  'openssh',
  'docker',
  'steam',
  'epic games',
  'valve',
  'package cache',
  'application data',
  'desktop',
  'documents',
  'downloads',
  'start menu',
  'startup',
  'identities',
  'connecteddevicesplatform',
  'comms',
  'publishers',
  'squirreltemp',
  'elevateddiagnostics',
  'virtualstore',
  'low',
  'systemcertificates',
  'puredisk',
]);

// Generic directory basenames from InstallLocation that must never be used as an app identity token
const GENERIC_INSTALL_DIR_NAMES = new Set([
  'program files',
  'program files (x86)',
  'common',
  'steamapps',
  'games',
  'apps',
  'bin',
  'client',
  'launcher',
  'release',
  'win64',
  'x64',
  'x86',
  'app',
  'data',
  'program',
  'software',
]);

// Common connector & noise words ignored when comparing multi-word app vs folder identities
const STOP_WORDS = new Set([
  'the',
  'of',
  'from',
  'and',
  'for',
  'in',
  'on',
  'to',
  'a',
  'an',
  'at',
  'by',
  'with',
  'inc',
  'corp',
  'corporation',
  'ltd',
  'llc',
  'co',
  'pro',
  'plus',
  'free',
  'setup',
  'installer',
  'edition',
  'version',
  'x64',
  'x86',
  'win64',
  'win32',
  '64bit',
  '32bit',
  'bit',
  'windows',
]);

const SENSITIVE_SUBFILE_NAMES = new Set([
  'login data',
  'local state',
  'cookies',
  'cookies.sqlite',
  'key4.db',
  'logins.json',
  '.git',
  '.ssh',
]);

function containsSensitiveBrowserOrVaultData(dirPath: string, depth = 0): boolean {
  if (depth > 2) return false;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    if (SENSITIVE_SUBFILE_NAMES.has(lower) || lower.endsWith('.kdbx') || lower.endsWith('.wallet')) {
      return true;
    }
    if (entry.isDirectory() && !entry.isSymbolicLink() && depth < 2) {
      if (containsSensitiveBrowserOrVaultData(path.join(dirPath, entry.name), depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Splits CamelCase, snake_case, kebab-case, and whitespace titles into clean lowercase distinctive words.
 * Example: "EscapeTheBackrooms" -> ["escape", "backrooms"]; "Escape from Tarkov" -> ["escape", "tarkov"]
 */
export function extractDistinctiveWords(raw: string): string[] {
  if (!raw) return [];
  // Insert space on CamelCase transitions: EscapeTheBackrooms -> Escape The Backrooms
  const spaced = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/\bv?\d+(?:\.\d+)+\b/gi, ' ');

  const rawWords = spaced
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff]+/g)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  return Array.from(new Set(rawWords));
}

function normalizeFullToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(inc|corp|corporation|ltd|llc|pro|plus|free|setup|installer|edition|20\d{2}|x64|x86|64-bit|32-bit)\b/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '')
    .trim();
}

export interface FolderMatchScore {
  confidence: 'high' | 'medium';
  score: number;
}

/**
 * High-precision identity matcher between an application and a candidate AppData/ProgramData folder.
 * Defeats false positives like matching "Escape from Tarkov" to "EscapeTheBackrooms" by requiring
 * either exact full-name / install-dir match OR high bidirectional distinctive-word overlap (zero
 * conflicting distinctive words for single-shared-word collisions).
 */
export function matchFolderToApp(
  folderName: string,
  app: Pick<InstalledApp, 'name' | 'installLocation'>
): FolderMatchScore | null {
  const folderFull = normalizeFullToken(folderName);
  if (folderFull.length < 4) return null;

  const appFull = normalizeFullToken(app.name);
  const rawInstallBase = app.installLocation ? path.basename(app.installLocation) : '';
  const installDirToken =
    rawInstallBase && !GENERIC_INSTALL_DIR_NAMES.has(rawInstallBase.toLowerCase())
      ? normalizeFullToken(rawInstallBase)
      : '';

  // 1. Exact full app name or exact install directory basename match -> High confidence
  if (appFull.length >= 4 && folderFull === appFull) {
    return { confidence: 'high', score: 100 };
  }
  if (installDirToken.length >= 4 && folderFull === installDirToken) {
    return { confidence: 'high', score: 98 };
  }

  // 2. Distinctive word-set comparison (splits CamelCase so EscapeTheBackrooms != Escape from Tarkov)
  const appWords = extractDistinctiveWords(app.name);
  const installWords =
    rawInstallBase && !GENERIC_INSTALL_DIR_NAMES.has(rawInstallBase.toLowerCase())
      ? extractDistinctiveWords(rawInstallBase)
      : [];
  const folderWords = extractDistinctiveWords(folderName);

  if (folderWords.length === 0) return null;

  const evaluateWordSets = (targetWords: string[]): FolderMatchScore | null => {
    if (targetWords.length === 0) return null;
    const targetSet = new Set(targetWords);
    const folderSet = new Set(folderWords);
    const shared = folderWords.filter((w) => targetSet.has(w));
    if (shared.length === 0) return null;

    // Exact same distinctive word set (e.g., "Escape from Tarkov" <-> "EscapeFromTarkov") -> High confidence
    if (shared.length === targetSet.size && shared.length === folderSet.size) {
      return { confidence: 'high', score: 95 };
    }

    // If either side has multiple distinctive words, NEVER match on just 1 shared word if the other side
    // introduces different distinctive words (blocks "Escape from Tarkov" vs "EscapeTheBackrooms"!)
    const unionSize = new Set([...targetWords, ...folderWords]).size;
    const jaccard = shared.length / unionSize;

    // Require ALL folder words to be a subset of app words (e.g. "PhantomStudio" inside "PhantomStudio Video Pro"),
    // AND the matched single token must be specific (>= 7 chars) OR >= 2 words shared with >= 65% Jaccard
    const folderSubsetOfApp = shared.length === folderSet.size;
    const appSubsetOfFolder = shared.length === targetSet.size;

    if (folderSubsetOfApp && (shared.length >= 2 || (shared.length === 1 && shared[0].length >= 8))) {
      return { confidence: 'medium', score: Math.round(70 + jaccard * 20) };
    }
    if (appSubsetOfFolder && shared.length >= 2 && jaccard >= 0.65) {
      return { confidence: 'medium', score: Math.round(68 + jaccard * 20) };
    }
    if (shared.length >= 2 && jaccard >= 0.7) {
      return { confidence: 'medium', score: Math.round(65 + jaccard * 20) };
    }
    return null;
  };

  return evaluateWordSets(appWords) ?? evaluateWordSets(installWords);
}

function measureFolder(dirPath: string, maxFiles = 2000): { sizeBytes: number; fileCount: number } {
  let sizeBytes = 0;
  let fileCount = 0;
  const stack = [dirPath];
  while (stack.length > 0 && fileCount < maxFiles) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (fileCount >= maxFiles) break;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          sizeBytes += fs.statSync(full).size;
          fileCount += 1;
        } catch {
          // ignore
        }
      }
    }
  }
  return { sizeBytes, fileCount };
}

interface SearchRoot {
  dir: string;
  kind: AppLeftoverItem['locationKind'];
}

function getSearchRoots(options: {
  sandboxMode?: boolean;
  sandboxRoot?: string;
  whitelist?: string[];
}): {
  roots: SearchRoot[];
  guard: PathSafetyGuard;
} {
  if (options.sandboxMode) {
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    const cRoot = manifest.drives[0].rootPath;
    const userHome = path.join(cRoot, 'Users', 'Demo');
    return {
      roots: [
        { dir: path.join(userHome, 'AppData', 'Local'), kind: 'appdata_local' },
        { dir: path.join(userHome, 'AppData', 'Roaming'), kind: 'appdata_roaming' },
        { dir: path.join(cRoot, 'ProgramData'), kind: 'programdata' },
      ],
      guard: new PathSafetyGuard({
        whitelist: options.whitelist,
        sandboxRoots: [manifest.rootDir],
        userProfileDir: userHome,
        systemDriveRoot: cRoot,
      }),
    };
  }

  const userHome = os.homedir();
  const sysDrive = process.env.SystemDrive ?? 'C:';
  return {
    roots: [
      { dir: path.join(userHome, 'AppData', 'Local'), kind: 'appdata_local' },
      { dir: path.join(userHome, 'AppData', 'LocalLow'), kind: 'appdata_locallow' },
      { dir: path.join(userHome, 'AppData', 'Roaming'), kind: 'appdata_roaming' },
      { dir: path.join(sysDrive, 'ProgramData'), kind: 'programdata' },
    ],
    guard: new PathSafetyGuard({
      whitelist: options.whitelist,
      userProfileDir: userHome,
      systemDriveRoot: sysDrive,
    }),
  };
}

/**
 * Scans strictly the FILE SYSTEM (AppData & ProgramData) for residual directories associated
 * with a specific application. Uses strict CamelCase word-set matching AND optional cross-app
 * collision guard so folders belonging to another installed app are NEVER falsely matched.
 * Zero registry scanning/mutation occurs here.
 */
export async function scanAppFileLeftovers(
  app: InstalledApp,
  options: {
    sandboxMode?: boolean;
    sandboxRoot?: string;
    whitelist?: string[];
    allInstalledApps?: InstalledApp[];
  } = {}
): Promise<AppLeftoverItem[]> {
  const { roots, guard } = getSearchRoots(options);
  const otherHealthyApps = (options.allInstalledApps ?? []).filter(
    (other) => other.id !== app.id && other.health === 'healthy'
  );

  const results: AppLeftoverItem[] = [];

  for (const root of roots) {
    if (!fs.existsSync(root.dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const lower = entry.name.toLowerCase();
      if (PROTECTED_SHARED_FOLDER_NAMES.has(lower)) continue;

      const match = matchFolderToApp(entry.name, app);
      if (!match) continue;

      // Cross-app collision protection: if this folder matches a DIFFERENT healthy installed app
      // equally well or better, skip it immediately!
      const belongsToAnotherApp = otherHealthyApps.some((other) => {
        const otherMatch = matchFolderToApp(entry.name, other);
        return Boolean(otherMatch && otherMatch.score >= match.score);
      });
      if (belongsToAnotherApp) continue;

      const fullPath = path.join(root.dir, entry.name);
      const verdict = guard.evaluate(fullPath);
      if (!verdict.allowed) continue;
      if (containsSensitiveBrowserOrVaultData(fullPath)) continue;

      const stats = measureFolder(fullPath);
      if (stats.sizeBytes <= 0) continue;

      results.push({
        id: `leftover-${crypto.createHash('sha1').update(fullPath.toLowerCase()).digest('hex').slice(0, 12)}`,
        appName: app.name,
        path: fullPath,
        sizeBytes: stats.sizeBytes,
        fileCount: stats.fileCount,
        locationKind: root.kind,
        confidence: match.confidence,
        reasonZh:
          match.confidence === 'high'
            ? `与「${app.name}」精准匹配的目录残留（仅清理文件，不修改注册表）`
            : `疑似与「${app.name}」关联的目录残留，清理前请打开目录核实内容`,
        reasonEn:
          match.confidence === 'high'
            ? `Exact folder identity match for "${app.name}" (file-only cleanup; registry untouched)`
            : `Probable leftover folder related to "${app.name}"; inspect before removing`,
      });
    }
  }

  // If app has a broken uninstaller and its install folder still exists inside an allowed path, surface it too
  if (
    app.health === 'broken_uninstaller' &&
    app.installLocation &&
    fs.existsSync(app.installLocation)
  ) {
    const verdict = guard.evaluate(app.installLocation);
    if (verdict.allowed) {
      const stats = measureFolder(app.installLocation);
      if (stats.sizeBytes > 0) {
        results.push({
          id: `leftover-inst-${crypto.createHash('sha1').update(app.installLocation.toLowerCase()).digest('hex').slice(0, 12)}`,
          appName: app.name,
          path: app.installLocation,
          sizeBytes: stats.sizeBytes,
          fileCount: stats.fileCount,
          locationKind: options.sandboxMode ? 'sandbox' : 'programdata',
          confidence: 'high',
          reasonZh: '卸载程序已损坏的残留安装目录，可安全移入回收站',
          reasonEn: 'Remaining install directory whose uninstaller binary is missing',
        });
      }
    }
  }

  return results.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * Scans AppData & ProgramData for orphaned application folders that do NOT match any healthy installed app.
 */
export async function scanOrphanedLeftovers(
  installedApps: InstalledApp[],
  options: { sandboxMode?: boolean; sandboxRoot?: string; whitelist?: string[] } = {}
): Promise<AppLeftoverItem[]> {
  const { roots, guard } = getSearchRoots(options);
  const healthyApps = installedApps.filter((a) => a.health === 'healthy');
  const ghostApps = installedApps.filter((a) => a.health !== 'healthy');

  const healthyPublishers = new Set<string>();
  for (const app of healthyApps) {
    const pub = normalizeFullToken(app.publisher);
    if (pub.length >= 4) healthyPublishers.add(pub);
  }

  const orphans: AppLeftoverItem[] = [];

  for (const root of roots) {
    if (!fs.existsSync(root.dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const lower = entry.name.toLowerCase();
      if (PROTECTED_SHARED_FOLDER_NAMES.has(lower)) continue;

      const folderToken = normalizeFullToken(entry.name);
      if (folderToken.length < 4) continue;

      // Skip if matched by ANY currently healthy installed app or healthy publisher
      if (healthyPublishers.has(folderToken)) continue;
      if (healthyApps.some((ha) => matchFolderToApp(entry.name, ha) !== null)) continue;

      // Check if it strictly matches a known Ghost/Broken app entry
      let bestGhost: { appName: string; confidence: 'high' | 'medium'; score: number } | null = null;
      for (const ga of ghostApps) {
        const m = matchFolderToApp(entry.name, ga);
        if (m && (!bestGhost || m.score > bestGhost.score)) {
          bestGhost = { appName: ga.name, confidence: m.confidence, score: m.score };
        }
      }

      const fullPath = path.join(root.dir, entry.name);
      const verdict = guard.evaluate(fullPath);
      if (!verdict.allowed) continue;
      if (containsSensitiveBrowserOrVaultData(fullPath)) continue;

      const stats = measureFolder(fullPath);
      if (stats.sizeBytes <= 0) continue;
      if (!bestGhost && !options.sandboxMode && stats.sizeBytes < 1024 * 1024) continue;

      orphans.push({
        id: `orphan-${crypto.createHash('sha1').update(fullPath.toLowerCase()).digest('hex').slice(0, 12)}`,
        appName: bestGhost?.appName ?? entry.name,
        path: fullPath,
        sizeBytes: stats.sizeBytes,
        fileCount: stats.fileCount,
        locationKind: root.kind,
        confidence: bestGhost ? bestGhost.confidence : 'medium',
        reasonZh: bestGhost
          ? `已精准匹配幽灵软件「${bestGhost.appName}」的孤立文件残留`
          : '未在当前已安装应用中找到对应软件，疑似历史卸载后的孤立目录，请打开核实后清理',
        reasonEn: bestGhost
          ? `Verified orphaned folder belonging to ghost app "${bestGhost.appName}"`
          : 'No matching active installation found; inspect before recycling',
      });
    }
  }

  return orphans.sort((a, b) => b.sizeBytes - a.sizeBytes);
}
