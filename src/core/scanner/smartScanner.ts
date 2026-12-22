import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import type {
  ScanCategory,
  ScanItem,
  ScanProgressEvent,
  SmartScanResult,
} from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { loadOrCreateSandbox } from '@core/sandbox/mockSandbox';
import { extractDriveLabel } from '@shared/format';
import { evaluateLargeFileAdvice } from '@core/scanner/smartAdvisor';

export interface SmartScanOptions {
  drives?: string[];
  sandboxMode?: boolean;
  sandboxRoot?: string;
  whitelist?: string[];
  protectedRuntimePaths?: string[];
  largeFileThresholdBytes?: number;
  dormantNodeModulesDays?: number;
  includeLargeFiles?: boolean;
  includeDevJunk?: boolean;
  onProgress?: (event: ScanProgressEvent) => void;
}

interface DirStats {
  sizeBytes: number;
  fileCount: number;
  latestMtime: number;
}

function makeId(prefix: string, targetPath: string): string {
  return `${prefix}-${crypto.createHash('sha1').update(targetPath.toLowerCase()).digest('hex').slice(0, 12)}`;
}

function statPathSafe(targetPath: string, maxFiles = 2500): DirStats {
  let sizeBytes = 0;
  let fileCount = 0;
  let latestMtime = 0;

  let rootStat: fs.Stats;
  try {
    rootStat = fs.lstatSync(targetPath);
  } catch {
    return { sizeBytes: 0, fileCount: 0, latestMtime: 0 };
  }

  if (rootStat.isSymbolicLink()) return { sizeBytes: 0, fileCount: 0, latestMtime: 0 };
  if (!rootStat.isDirectory()) {
    return {
      sizeBytes: rootStat.size,
      fileCount: 1,
      latestMtime: rootStat.mtimeMs,
    };
  }

  const stack = [targetPath];
  while (stack.length > 0 && fileCount < maxFiles) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (fileCount >= maxFiles) break;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          const st = fs.statSync(full);
          sizeBytes += st.size;
          fileCount += 1;
          if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
        } catch {
          // ignore locked/inaccessible files
        }
      }
    }
  }

  return { sizeBytes, fileCount, latestMtime: latestMtime || rootStat.mtimeMs };
}

interface RuleTarget {
  ruleId: string;
  nameZh: string;
  nameEn: string;
  targetPath: string;
  category: ScanCategory;
  reasonZh: string;
  reasonEn: string;
  requiresElevation?: boolean;
  enumerateChildren?: boolean;
}

function buildSafeRules(baseSystemRoot: string, userHome: string): RuleTarget[] {
  const localAppData = path.join(userHome, 'AppData', 'Local');
  return [
    {
      ruleId: 'user-temp',
      nameZh: '用户临时文件 (User Temp)',
      nameEn: 'User Temporary Files',
      targetPath: path.join(localAppData, 'Temp'),
      category: 'system_temp',
      reasonZh: '应用程序运行时产生的临时缓存文件，可安全清理',
      reasonEn: 'Runtime temporary files created by applications; safe to remove',
      enumerateChildren: true,
    },
    {
      ruleId: 'windows-temp',
      nameZh: 'Windows 系统临时目录',
      nameEn: 'Windows System Temp',
      targetPath: path.join(baseSystemRoot, 'Windows', 'Temp'),
      category: 'system_temp',
      reasonZh: '系统与安装程序遗留的临时日志与解压文件',
      reasonEn: 'System and installer temporary files',
      requiresElevation: true,
      enumerateChildren: true,
    },
    {
      ruleId: 'windows-update-cache',
      nameZh: 'Windows 更新下载缓存',
      nameEn: 'Windows Update Download Cache',
      targetPath: path.join(baseSystemRoot, 'Windows', 'SoftwareDistribution', 'Download'),
      category: 'update_cache',
      reasonZh: '已安装系统更新残留的下载包，不会影响已安装补丁',
      reasonEn: 'Downloaded Windows Update packages; clearing does not uninstall updates',
      requiresElevation: true,
      enumerateChildren: true,
    },
    {
      ruleId: 'chrome-cache',
      nameZh: 'Chrome 浏览器缓存（不含密码与书签）',
      nameEn: 'Chrome Cache (No Passwords/Bookmarks)',
      targetPath: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Cache', 'Cache_Data'),
      category: 'browser_cache',
      reasonZh: '仅清理网页静态资源缓存，绝不触碰登录密码、Cookie 或书签',
      reasonEn: 'Static HTTP cache only; never touches passwords, cookies, or bookmarks',
      enumerateChildren: true,
    },
    {
      ruleId: 'chrome-code-cache',
      nameZh: 'Chrome 脚本编译缓存',
      nameEn: 'Chrome JS Code Cache',
      targetPath: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'),
      category: 'browser_cache',
      reasonZh: '浏览器自动生成的字节码缓存，下次访问会自动重建',
      reasonEn: 'Compiled JS bytecode cache; rebuilt automatically on demand',
      enumerateChildren: true,
    },
    {
      ruleId: 'edge-cache',
      nameZh: 'Microsoft Edge 浏览器缓存',
      nameEn: 'Microsoft Edge Cache',
      targetPath: path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache', 'Cache_Data'),
      category: 'browser_cache',
      reasonZh: '仅清理 Edge 网页缓存，完全保留收藏夹、账号密码与扩展',
      reasonEn: 'Edge static web cache only; bookmarks, logins, and extensions stay untouched',
      enumerateChildren: true,
    },
    {
      ruleId: 'd3d-shader-cache',
      nameZh: 'DirectX 着色器缓存 (D3DSCache)',
      nameEn: 'DirectX Shader Cache',
      targetPath: path.join(localAppData, 'D3DSCache'),
      category: 'shader_cache',
      reasonZh: '图形驱动生成的旧着色器缓存，清理后按需自动重新编译',
      reasonEn: 'Graphics shader cache; automatically regenerated when games or apps run',
      enumerateChildren: true,
    },
    {
      ruleId: 'crash-dumps',
      nameZh: '应用崩溃转储文件 (CrashDumps)',
      nameEn: 'Application Crash Dumps',
      targetPath: path.join(localAppData, 'CrashDumps'),
      category: 'crash_dumps',
      reasonZh: '程序异常崩溃时生成的 .dmp 诊断转储文件，普通用户无需保留',
      reasonEn: 'Diagnostic .dmp crash dump files left after application crashes',
      enumerateChildren: true,
    },
    {
      ruleId: 'thumbnail-cache',
      nameZh: '资源管理器缩略图缓存',
      nameEn: 'Explorer Thumbnail Cache',
      targetPath: path.join(localAppData, 'Microsoft', 'Windows', 'Explorer'),
      category: 'app_cache',
      reasonZh: '历史图片/视频预览缩略图缓存文件（仅匹配 thumbcache_*.db）',
      reasonEn: 'Cached image/video thumbnails (strictly matching thumbcache_*.db)',
      enumerateChildren: true,
    },
  ];
}

function buildProtectedShowcase(baseSystemRoot: string, userHome: string): ScanItem[] {
  const candidates = [
    {
      ruleId: 'protected-system32',
      nameZh: 'Windows\\System32',
      nameEn: 'Windows\\System32',
      targetPath: path.join(baseSystemRoot, 'Windows', 'System32'),
      category: 'protected_system' as ScanCategory,
      reasonZh: 'Windows 操作系统内核、驱动与核心 DLL 所在目录，底层安全护栏永久锁定禁止删除',
      reasonEn: 'Core Windows OS kernel, drivers, and system DLLs. Permanently locked by PathSafetyGuard.',
    },
    {
      ruleId: 'protected-winsxs',
      nameZh: 'Windows\\WinSxS',
      nameEn: 'Windows\\WinSxS',
      targetPath: path.join(baseSystemRoot, 'Windows', 'WinSxS'),
      category: 'protected_system' as ScanCategory,
      reasonZh: 'Windows 组件存储（硬链接共享系统文件），切勿手动删除，否则会导致系统无法启动',
      reasonEn: 'Windows Component Store using NTFS hard links. Never manually delete.',
    },
    {
      ruleId: 'protected-pagefile',
      nameZh: 'pagefile.sys',
      nameEn: 'pagefile.sys',
      targetPath: path.join(baseSystemRoot, 'pagefile.sys'),
      category: 'protected_system' as ScanCategory,
      reasonZh: '系统虚拟内存分页文件，由 Windows 内核管理，禁止清理工具直接删除',
      reasonEn: 'Windows virtual memory paging file managed directly by the OS kernel.',
    },
    {
      ruleId: 'protected-documents',
      nameZh: 'Documents (个人文档)',
      nameEn: 'Documents (Personal Files)',
      targetPath: path.join(userHome, 'Documents'),
      category: 'protected_personal' as ScanCategory,
      reasonZh: '你的个人文档与工作文件目录，PureDisk 严禁自动勾选清理',
      reasonEn: 'Personal documents folder; strictly excluded from automatic cleanup.',
    },
    {
      ruleId: 'protected-ssh',
      nameZh: '.ssh (密钥与凭据)',
      nameEn: '.ssh (SSH Keys & Credentials)',
      targetPath: path.join(userHome, '.ssh'),
      category: 'protected_personal' as ScanCategory,
      reasonZh: 'SSH 私钥与认证凭据目录，受底层安全护栏强制保护',
      reasonEn: 'SSH private keys and credentials; permanently protected by PathSafetyGuard.',
    },
    {
      ruleId: 'protected-chrome-logins',
      nameZh: 'Chrome Login Data (密码库)',
      nameEn: 'Chrome Login Data (Saved Passwords)',
      targetPath: path.join(
        userHome,
        'AppData',
        'Local',
        'Google',
        'Chrome',
        'User Data',
        'Default',
        'Login Data'
      ),
      category: 'protected_personal' as ScanCategory,
      reasonZh: '浏览器保存的账号密码数据库，清理浏览器缓存时会自动绕过保护',
      reasonEn: 'Saved browser credentials database; strictly preserved during cache cleanup.',
    },
  ];

  const items: ScanItem[] = [];
  for (const c of candidates) {
    if (!fs.existsSync(c.targetPath)) continue;
    let sizeBytes = 0;
    let fileCount = 1;
    let isDirectory = false;
    let modifiedAt = Date.now();
    try {
      const st = fs.lstatSync(c.targetPath);
      isDirectory = st.isDirectory();
      modifiedAt = st.mtimeMs;
      if (!isDirectory) {
        sizeBytes = st.size;
      } else {
        const sampled = statPathSafe(c.targetPath, 400);
        sizeBytes = sampled.sizeBytes;
        fileCount = sampled.fileCount;
      }
    } catch {
      // still display as locked protected zone
    }

    items.push({
      id: makeId('prot', c.targetPath),
      name: c.nameZh,
      nameZh: c.nameZh,
      nameEn: c.nameEn,
      path: c.targetPath,
      drive: extractDriveLabel(c.targetPath),
      sizeBytes,
      fileCount,
      modifiedAt,
      riskLevel: 'protected',
      verdict: 'locked',
      impactZh: '系统/隐私核心保护区：底层引擎永久锁定，绝不允许删除',
      impactEn: 'Core system/privacy guard: permanently locked by engine',
      category: c.category,
      ruleId: c.ruleId,
      reasonZh: c.reasonZh,
      reasonEn: c.reasonEn,
      isDirectory,
      selectedByDefault: false,
    });
  }
  return items;
}

function scanDriveForDevJunkAndLargeFiles(
  rootPath: string,
  driveLabel: string,
  guard: PathSafetyGuard,
  options: {
    includeLargeFiles: boolean;
    includeDevJunk: boolean;
    largeFileThresholdBytes: number;
    dormantNodeModulesMs: number;
    onProgress?: (event: ScanProgressEvent) => void;
  },
  cautionItems: ScanItem[]
): void {
  const SKIP_DIRS = new Set([
    'windows',
    '$recycle.bin',
    'system volume information',
    'recovery',
    '.git',
    'program files',
    'program files (x86)',
    'programdata',
    'appdata',
    'documents',
    'desktop',
    'pictures',
    'onedrive',
    'favorites',
    'contacts',
    'saved games',
  ]);

  const queue: Array<{ dir: string; depth: number }> = [{ dir: rootPath, depth: 0 }];
  let visited = 0;
  const MAX_VISITED = 7000;
  const MAX_DEPTH = 5;
  const now = Date.now();

  while (queue.length > 0 && visited < MAX_VISITED) {
    const current = queue.shift()!;
    visited += 1;

    if (visited % 120 === 0) {
      options.onProgress?.({
        phase: 'smart_scan',
        currentPath: current.dir,
        scannedCount: visited,
        messageZh: `正在扫描 ${driveLabel} 分区...`,
        messageEn: `Scanning ${driveLabel}...`,
      });
    }

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current.dir, entry.name);
      const lowerName = entry.name.toLowerCase();

      if (entry.isDirectory()) {
        // Detect Developer Junk folders before recursing inside them
        if (options.includeDevJunk) {
          if (lowerName === 'node_modules') {
            const verdict = guard.evaluate(fullPath);
            if (verdict.allowed) {
              const stats = statPathSafe(fullPath, 8000);
              let dirActivityMs = stats.latestMtime;
              try {
                const dirSt = fs.statSync(fullPath);
                dirActivityMs = Math.max(dirActivityMs, dirSt.mtimeMs);
              } catch {
                // ignore
              }
              for (const lockName of ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']) {
                const lockPath = path.join(current.dir, lockName);
                try {
                  if (fs.existsSync(lockPath)) {
                    dirActivityMs = Math.max(dirActivityMs, fs.statSync(lockPath).mtimeMs);
                  }
                } catch {
                  // ignore
                }
              }
              const ageMs = now - dirActivityMs;
              if (stats.sizeBytes > 0 && ageMs >= options.dormantNodeModulesMs) {
                const days = Math.floor(ageMs / (1000 * 60 * 60 * 24));
                const nmLabel = `${path.basename(current.dir)} / node_modules`;
                cautionItems.push({
                  id: makeId('dev-nm', fullPath),
                  name: nmLabel,
                  nameZh: nmLabel,
                  nameEn: nmLabel,
                  path: fullPath,
                  drive: driveLabel,
                  sizeBytes: stats.sizeBytes,
                  fileCount: stats.fileCount,
                  modifiedAt: dirActivityMs,
                  riskLevel: 'caution',
                  verdict: 'recommend_clean',
                  impactZh: '删除影响：仅清除可重建的第三方依赖包，你的源码文件完好无损，随时可 npm install 还原',
                  impactEn: 'Impact: Removes rebuildable packages only; source code stays intact (npm install restores)',
                  category: 'dev_junk',
                  ruleId: 'dev-dormant-node-modules',
                  reasonZh: `休眠前端依赖目录（已 ${days} 天未变动），可通过 npm install 随时还原`,
                  reasonEn: `Dormant node_modules (${days}d inactive); easily restored via npm install`,
                  isDirectory: true,
                  selectedByDefault: false,
                });
              }
            }
            continue; // Do not recurse inside node_modules
          }

          if (lowerName === '__pycache__') {
            const verdict = guard.evaluate(fullPath);
            if (verdict.allowed) {
              const stats = statPathSafe(fullPath, 4000);
              if (stats.sizeBytes > 0) {
                const pyLabel = `${path.basename(current.dir)} / __pycache__`;
                cautionItems.push({
                  id: makeId('dev-pyc', fullPath),
                  name: pyLabel,
                  nameZh: pyLabel,
                  nameEn: pyLabel,
                  path: fullPath,
                  drive: driveLabel,
                  sizeBytes: stats.sizeBytes,
                  fileCount: stats.fileCount,
                  modifiedAt: stats.latestMtime,
                  riskLevel: 'caution',
                  verdict: 'recommend_clean',
                  impactZh: '删除影响：纯 Python 运行加速缓存，删掉绝不影响任何代码或软件功能',
                  impactEn: 'Impact: Pure Python bytecode cache; zero impact on scripts or installed apps',
                  category: 'dev_junk',
                  ruleId: 'dev-pycache',
                  reasonZh: 'Python 字节码缓存目录，运行脚本时会自动重新生成',
                  reasonEn: 'Python bytecode cache; regenerated automatically on execution',
                  isDirectory: true,
                  selectedByDefault: false,
                });
              }
            }
            continue;
          }

          if (lowerName === 'target' && fs.existsSync(path.join(current.dir, 'Cargo.toml'))) {
            const verdict = guard.evaluate(fullPath);
            if (verdict.allowed) {
              const stats = statPathSafe(fullPath, 8000);
              if (stats.sizeBytes > 0) {
                const rustLabel = `${path.basename(current.dir)} / target (Rust)`;
                cautionItems.push({
                  id: makeId('dev-rust', fullPath),
                  name: rustLabel,
                  nameZh: rustLabel,
                  nameEn: rustLabel,
                  path: fullPath,
                  drive: driveLabel,
                  sizeBytes: stats.sizeBytes,
                  fileCount: stats.fileCount,
                  modifiedAt: stats.latestMtime,
                  riskLevel: 'caution',
                  verdict: 'recommend_clean',
                  impactZh: '删除影响：仅移除编译中间产物，源代码完全保留，需要时 cargo build 即可重新生成',
                  impactEn: 'Impact: Removes build artifacts only; source code stays untouched',
                  category: 'dev_junk',
                  ruleId: 'dev-rust-target',
                  reasonZh: 'Rust Cargo 编译产物目录，可通过 cargo build 重新构建',
                  reasonEn: 'Rust Cargo build artifacts; rebuildable via cargo build',
                  isDirectory: true,
                  selectedByDefault: false,
                });
              }
            }
            continue;
          }
        }

        if (SKIP_DIRS.has(lowerName)) continue;
        if (current.depth < MAX_DEPTH) {
          queue.push({ dir: fullPath, depth: current.depth + 1 });
        }
      } else if (options.includeLargeFiles) {
        try {
          const st = fs.statSync(fullPath);
          if (st.size >= options.largeFileThresholdBytes) {
            const verdict = guard.evaluate(fullPath);
            if (!verdict.allowed) continue;
            const classified = evaluateLargeFileAdvice(fullPath, st.mtimeMs, now);
            cautionItems.push({
              id: makeId('large', fullPath),
              name: entry.name,
              nameZh: entry.name,
              nameEn: entry.name,
              path: fullPath,
              drive: driveLabel,
              sizeBytes: st.size,
              fileCount: 1,
              modifiedAt: st.mtimeMs,
              riskLevel: 'caution',
              verdict: classified.verdict,
              impactZh: classified.impactZh,
              impactEn: classified.impactEn,
              category: 'large_files',
              ruleId: `large-${classified.tag}`,
              fileTypeTag: classified.tag,
              reasonZh: classified.reasonZh,
              reasonEn: classified.reasonEn,
              isDirectory: false,
              selectedByDefault: false,
            });
          }
        } catch {
          // skip unreadable file
        }
      }
    }
  }
}

export async function runSmartScan(options: SmartScanOptions = {}): Promise<SmartScanResult> {
  const startedAt = Date.now();
  const sandboxMode = Boolean(options.sandboxMode);
  const includeLargeFiles = options.includeLargeFiles ?? true;
  const includeDevJunk = options.includeDevJunk ?? true;
  const dormantDays = options.dormantNodeModulesDays ?? 30;
  const dormantNodeModulesMs = dormantDays * 24 * 60 * 60 * 1000;

  let systemRoot: string;
  let userHome: string;
  let scanRoots: Array<{ label: string; rootPath: string }> = [];
  let guard: PathSafetyGuard;
  let largeFileThresholdBytes =
    options.largeFileThresholdBytes ??
    (sandboxMode ? 500 * 1024 : 100 * 1024 * 1024);

  if (sandboxMode) {
    const manifest = loadOrCreateSandbox(options.sandboxRoot);
    const cDrive = manifest.drives[0];
    systemRoot = cDrive.rootPath;
    userHome = path.join(cDrive.rootPath, 'Users', 'Demo');
    guard = new PathSafetyGuard({
      whitelist: options.whitelist,
      sandboxRoots: [manifest.rootDir],
      userProfileDir: userHome,
      systemDriveRoot: cDrive.rootPath,
    });
    const wanted = options.drives && options.drives.length > 0 ? new Set(options.drives.map((d) => d.toUpperCase())) : null;
    scanRoots = manifest.drives
      .filter((d) => !wanted || wanted.has(d.letter.toUpperCase()) || wanted.has(d.id.toUpperCase()))
      .map((d) => ({ label: d.letter, rootPath: d.rootPath }));
  } else {
    const sysDrive = (process.env.SystemDrive ?? 'C:').toUpperCase();
    systemRoot = `${sysDrive}\\`;
    userHome = os.homedir();
    guard = new PathSafetyGuard({
      whitelist: options.whitelist,
      protectedRuntimePaths: options.protectedRuntimePaths,
      userProfileDir: userHome,
      systemDriveRoot: sysDrive,
    });
    const requestedDrives = options.drives && options.drives.length > 0 ? options.drives : [sysDrive];
    scanRoots = requestedDrives.map((d) => {
      const clean = d.replace(/\\+$/, '').toUpperCase();
      return { label: clean, rootPath: `${clean}\\` };
    });
  }

  const safeItems: ScanItem[] = [];
  const cautionItems: ScanItem[] = [];
  const seenPaths = new Set<string>();

  const systemDriveLetter = sandboxMode ? 'C:' : (process.env.SystemDrive ?? 'C:').toUpperCase();
  const includesSystemDrive = scanRoots.some(
    (r) => r.label.toUpperCase() === systemDriveLetter
  );

  // 1. Safe Cleanup Rules (only when System Drive is included in scanRoots)
  if (includesSystemDrive) {
    const safeRules = buildSafeRules(systemRoot, userHome);
    for (const rule of safeRules) {
      options.onProgress?.({
        phase: 'smart_scan',
        currentPath: rule.targetPath,
        scannedCount: safeItems.length,
        messageZh: `正在检查安全清理项: ${rule.nameZh}`,
        messageEn: `Checking safe zone: ${rule.nameEn}`,
      });

      if (!fs.existsSync(rule.targetPath)) continue;

      if (rule.enumerateChildren) {
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(rule.targetPath, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue;
          if (rule.ruleId === 'thumbnail-cache' && !/^thumbcache_.*\.db$/i.test(entry.name)) {
            continue;
          }
          const childPath = path.join(rule.targetPath, entry.name);
          const verdict = guard.evaluate(childPath);
          if (!verdict.allowed) continue;
          const key = verdict.normalizedPath;
          if (seenPaths.has(key)) continue;

          const stats = statPathSafe(childPath, 3000);
          if (stats.sizeBytes <= 0) continue;
          seenPaths.add(key);

          safeItems.push({
            id: makeId('safe', childPath),
            name: `${rule.nameZh} · ${entry.name}`,
            nameZh: `${rule.nameZh} · ${entry.name}`,
            nameEn: `${rule.nameEn} · ${entry.name}`,
            path: childPath,
            drive: extractDriveLabel(childPath),
            sizeBytes: stats.sizeBytes,
            fileCount: stats.fileCount,
            modifiedAt: stats.latestMtime,
            riskLevel: 'safe',
            verdict: 'recommend_clean',
            impactZh: '删除影响：可自动重建的静态缓存/临时文件，清理后不影响软件使用与个人数据',
            impactEn: 'Impact: Rebuildable cache/temp item; zero effect on apps or personal data',
            category: rule.category,
            ruleId: rule.ruleId,
            reasonZh: rule.reasonZh,
            reasonEn: rule.reasonEn,
            requiresElevation: rule.requiresElevation,
            isDirectory: entry.isDirectory(),
            selectedByDefault: !rule.requiresElevation,
          });
        }
      } else {
        const verdict = guard.evaluate(rule.targetPath);
        if (!verdict.allowed) continue;
        const key = verdict.normalizedPath;
        if (seenPaths.has(key)) continue;

        const stats = statPathSafe(rule.targetPath, 5000);
        if (stats.sizeBytes <= 0) continue;
        seenPaths.add(key);

        safeItems.push({
          id: makeId('safe', rule.targetPath),
          name: rule.nameZh,
          nameZh: rule.nameZh,
          nameEn: rule.nameEn,
          path: rule.targetPath,
          drive: extractDriveLabel(rule.targetPath),
          sizeBytes: stats.sizeBytes,
          fileCount: stats.fileCount,
          modifiedAt: stats.latestMtime,
          riskLevel: 'safe',
          verdict: 'recommend_clean',
          impactZh: '删除影响：可自动重建的静态缓存/临时文件，清理后不影响软件使用与个人数据',
          impactEn: 'Impact: Rebuildable cache/temp item; zero effect on apps or personal data',
          category: rule.category,
          ruleId: rule.ruleId,
          reasonZh: rule.reasonZh,
          reasonEn: rule.reasonEn,
          requiresElevation: rule.requiresElevation,
          isDirectory: true,
          selectedByDefault: !rule.requiresElevation,
        });
      }
    }
  }

  // 2. Developer Global Caches (pip / npm / gradle) -> Caution Zone (only when System Drive is included)
  if (includeDevJunk && includesSystemDrive) {
    const devCaches = [
      {
        ruleId: 'dev-pip-cache',
        nameZh: 'Python pip 缓存 (pip/cache)',
        nameEn: 'Python pip Cache (pip/cache)',
        targetPath: path.join(userHome, 'AppData', 'Local', 'pip', 'cache'),
        reasonZh: 'pip 下载缓存，清理后重新安装 Python 包时会重新下载',
        reasonEn: 'Python pip download cache; packages will re-download if needed',
      },
      {
        ruleId: 'dev-npm-cache',
        nameZh: 'Node.js npm 缓存 (npm-cache)',
        nameEn: 'Node.js npm Cache (npm-cache)',
        targetPath: path.join(userHome, 'AppData', 'Local', 'npm-cache'),
        reasonZh: 'npm 全局包缓存，安全可重建，适合释放开发环境空间',
        reasonEn: 'Global npm package cache; safe to clear and automatically rebuilt',
      },
      {
        ruleId: 'dev-gradle-cache',
        nameZh: 'Gradle 依赖缓存 (.gradle/caches)',
        nameEn: 'Gradle Dependency Cache (.gradle/caches)',
        targetPath: path.join(userHome, '.gradle', 'caches'),
        reasonZh: 'Java/Android Gradle 构建缓存，清理后下次编译会重新拉取依赖',
        reasonEn: 'Gradle build cache; dependencies re-download on next build',
      },
    ];
    for (const dc of devCaches) {
      if (!fs.existsSync(dc.targetPath)) continue;
      const verdict = guard.evaluate(dc.targetPath);
      if (!verdict.allowed) continue;
      const stats = statPathSafe(dc.targetPath, 6000);
      if (stats.sizeBytes <= 0) continue;
      cautionItems.push({
        id: makeId('dev-cache', dc.targetPath),
        name: dc.nameZh,
        nameZh: dc.nameZh,
        nameEn: dc.nameEn,
        path: dc.targetPath,
        drive: extractDriveLabel(dc.targetPath),
        sizeBytes: stats.sizeBytes,
        fileCount: stats.fileCount,
        modifiedAt: stats.latestMtime,
        riskLevel: 'caution',
        verdict: 'recommend_clean',
        impactZh: '删除影响：包管理器离线缓存，清理后绝不影响已安装的依赖或软件，需要时自动重新下载',
        impactEn: 'Impact: Package manager download cache; safe to clear and auto-rebuilt on demand',
        category: 'dev_junk',
        ruleId: dc.ruleId,
        reasonZh: dc.reasonZh,
        reasonEn: dc.reasonEn,
        isDirectory: true,
        selectedByDefault: false,
      });
    }
  }

  // 3. Multi-drive scan for Dev Junk & Large Files
  for (const root of scanRoots) {
    if (!fs.existsSync(root.rootPath)) continue;
    scanDriveForDevJunkAndLargeFiles(
      root.rootPath,
      root.label,
      guard,
      {
        includeLargeFiles,
        includeDevJunk,
        largeFileThresholdBytes,
        dormantNodeModulesMs,
        onProgress: options.onProgress,
      },
      cautionItems
    );
  }

  // 4. Protected System & Personal Zone (Read-Only Education)
  const protectedItems = buildProtectedShowcase(systemRoot, userHome);

  safeItems.sort((a, b) => b.sizeBytes - a.sizeBytes);
  cautionItems.sort((a, b) => b.sizeBytes - a.sizeBytes);

  const safeBytes = safeItems.reduce((acc, i) => acc + i.sizeBytes, 0);
  const cautionBytes = cautionItems.reduce((acc, i) => acc + i.sizeBytes, 0);
  const protectedBytes = protectedItems.reduce((acc, i) => acc + i.sizeBytes, 0);

  return {
    scannedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    drives: scanRoots.map((r) => r.label),
    sandboxMode,
    safeItems,
    cautionItems,
    protectedItems,
    totals: {
      safeBytes,
      cautionBytes,
      protectedBytes,
      safeCount: safeItems.length,
      cautionCount: cautionItems.length,
      protectedCount: protectedItems.length,
    },
  };
}
