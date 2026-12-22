import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export interface PathSafetyVerdict {
  allowed: boolean;
  reasonCode:
    | 'OK'
    | 'INVALID_PATH'
    | 'OUTSIDE_SANDBOX'
    | 'DRIVE_ROOT'
    | 'DEVICE_OR_UNC_PATH'
    | 'SYSTEM_PROTECTED'
    | 'PERSONAL_DATA_PROTECTED'
    | 'CREDENTIAL_OR_VCS_PROTECTED'
    | 'USER_WHITELISTED'
    | 'SYMLINK_ESCAPE';
  reasonZh: string;
  reasonEn: string;
  normalizedPath: string;
  /** Case-preserving canonical native path safe to pass directly to OS deletion APIs */
  resolvedPath?: string;
}

export interface PathGuardOptions {
  /** Custom user-configured paths that must never be deleted */
  whitelist?: string[];
  /**
   * Running application self-protection paths (e.g., Portable EXE temp extraction folder,
   * resourcesPath, userData dir) so PureDisk can NEVER scan or delete its own runtime files.
   */
  protectedRuntimePaths?: string[];
  /**
   * Optional hard sandbox jail: if non-empty, EVERY deletion MUST live strictly inside
   * one of these root directories.
   */
  sandboxRoots?: string[];
  /** Override user profile directory for deterministic unit testing */
  userProfileDir?: string;
  /** Override system drive root (defaults to C:\) */
  systemDriveRoot?: string;
}

const IMMUTABLE_SYSTEM_SUBPATHS = [
  'windows\\system32',
  'windows\\syswow64',
  'windows\\winsxs',
  'windows\\boot',
  'windows\\servicing',
  'windows\\inf',
  'windows\\fonts',
  'windows\\systemapps',
  'windows\\systemresources',
  'windows\\assembly',
  'windows\\microsoft.net',
  'windows\\drivers',
  'windows\\security',
  'windows\\explorer.exe',
  'program files\\windowsapps',
  'program files\\windows defender',
  'program files\\windows nt',
  'program files\\common files',
  'program files (x86)\\common files',
  'programdata\\microsoft',
  'recovery',
  '$recycle.bin',
  'system volume information',
  'efi',
  'perflogs',
];

const EXACT_BLOCKED_ROOT_DIRS = [
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'users',
  'boot',
];

const IMMUTABLE_SYSTEM_FILENAMES = new Set([
  'pagefile.sys',
  'hiberfil.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'ntldr',
  'ntuser.dat',
  'usrclass.dat',
  'sam',
  'system',
  'software',
  'security',
  'desktop.ini',
]);

// Sensitive credential, browser secret, chat DB, app audit vault, and VCS patterns — NEVER deletable
const CREDENTIAL_AND_SECRET_SEGMENTS = [
  '\\.ssh',
  '\\.gnupg',
  '\\gnupg',
  '\\.aws',
  '\\.kube',
  '\\.azure',
  '\\.git',
  '\\.puredisk-audit',
  '\\.puredisk-quarantine',
  '\\.puredisk-sandbox-bin',
  '\\.puredisk-reg-backups',
  '\\credential manager',
  '\\microsoft\\protect',
  '\\microsoft\\credentials',
  '\\microsoft\\vault',
  '\\wechat files\\',
  '\\tencent files\\',
  '\\xwechat_files\\',
];

const SENSITIVE_FILENAMES = new Set([
  'login data',
  'login data for account',
  'login data-journal',
  'local state',
  'cookies',
  'cookies-journal',
  'cookies.sqlite',
  'bookmarks',
  'bookmarks.bak',
  'history',
  'web data',
  'key4.db',
  'logins.json',
  'places.sqlite',
  'cert9.db',
  'id_rsa',
  'id_ed25519',
  'known_hosts',
  '.env',
  '.env.local',
]);

const SENSITIVE_EXTENSIONS = new Set(['.kdbx', '.pfx', '.p12', '.pem', '.key', '.jks']);

const PERSONAL_FOLDERS = [
  'desktop',
  'documents',
  'pictures',
  'videos',
  'music',
  'favorites',
  'contacts',
  'onedrive',
  'saved games',
];

// Protected user profile container roots that must NEVER be deleted as whole directories
const PROTECTED_USER_CONTAINER_SUBPATHS = [
  'appdata',
  'appdata\\local',
  'appdata\\locallow',
  'appdata\\roaming',
  'downloads',
  'appdata\\local\\google',
  'appdata\\local\\google\\chrome',
  'appdata\\local\\google\\chrome\\user data',
  'appdata\\local\\google\\chrome\\user data\\default',
  'appdata\\local\\microsoft',
  'appdata\\local\\microsoft\\edge',
  'appdata\\local\\microsoft\\edge\\user data',
  'appdata\\local\\microsoft\\edge\\user data\\default',
  'appdata\\local\\bravesoftware',
  'appdata\\roaming\\mozilla',
  'appdata\\roaming\\mozilla\\firefox',
];

const RESERVED_WIN_DEVICE_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

/**
 * Strips Windows NTFS trailing dots/spaces per segment and canonicalizes to lowercase Win32 path.
 */
function canonicalizeStrict(input: string): string {
  const resolved = path.win32.resolve(input);
  const parts = resolved.split('\\');
  const cleaned = parts.map((seg, idx) => {
    if (idx === 0) return seg.toLowerCase(); // drive prefix like c:
    return seg.replace(/[. ]+$/g, '').toLowerCase();
  });
  return cleaned.join('\\').replace(/\\+$/, '');
}

/**
 * Resolves the deepest existing ancestor via fs.realpathSync.native (expanding Windows 8.3 short
 * names like RUNNER~1 -> runneradmin) and re-attaches any non-existent tail segments.
 */
function canonicalizeWithRealAncestors(input: string): string {
  const resolved = path.win32.resolve(input);
  const parts = resolved.replace(/\\+$/, '').split('\\');
  if (parts.length <= 1) return canonicalizeStrict(resolved);

  let deepestExisting: string | null = null;
  let cursor = `${parts[0]}\\`;
  for (let i = 1; i < parts.length; i++) {
    cursor = i === 1 ? `${parts[0]}\\${parts[1]}` : `${cursor}\\${parts[i]}`;
    try {
      fs.lstatSync(cursor);
      deepestExisting = cursor;
    } catch {
      break;
    }
  }

  if (deepestExisting) {
    try {
      const realExisting = fs.realpathSync.native(deepestExisting);
      const tail = resolved.slice(deepestExisting.length);
      return canonicalizeStrict(tail ? `${realExisting}${tail}` : realExisting);
    } catch {
      // Fallback to lexical canonicalization when realpath is unavailable
    }
  }
  return canonicalizeStrict(resolved);
}

function expandLexicalAndReal(paths: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of paths) {
    if (typeof raw !== 'string' || raw.trim().length === 0) continue;
    seen.add(canonicalizeStrict(raw));
    seen.add(canonicalizeWithRealAncestors(raw));
  }
  return Array.from(seen);
}

function isSameOrInside(candidate: string, ancestor: string): boolean {
  const c = candidate.replace(/\\+$/, '').toLowerCase();
  const a = ancestor.replace(/\\+$/, '').toLowerCase();
  return c === a || c.startsWith(`${a}\\`);
}

function hasProtectedDescendantMarker(dirPath: string): boolean {
  try {
    const stat = fs.lstatSync(dirPath);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      if (lower === '.git' || lower === '.ssh' || lower === '.gnupg' || SENSITIVE_FILENAMES.has(lower)) {
        return true;
      }
      if (!entry.isDirectory() && SENSITIVE_EXTENSIONS.has(path.extname(lower))) {
        return true;
      }
    }
  } catch {
    // non-existent or unreadable directory handled elsewhere
  }
  return false;
}

export class PathSafetyGuard {
  private readonly whitelist: string[];
  private readonly protectedRuntimePaths: string[];
  private readonly sandboxRoots: Array<{ lexical: string; real: string }>;
  private readonly userProfileDirs: string[];
  private readonly systemDriveRoot: string;

  constructor(options: PathGuardOptions = {}) {
    this.whitelist = expandLexicalAndReal(options.whitelist ?? []);
    this.protectedRuntimePaths = expandLexicalAndReal(options.protectedRuntimePaths ?? []);
    this.sandboxRoots = (options.sandboxRoots ?? [])
      .filter((p) => typeof p === 'string' && p.trim().length > 0)
      .map((p) => ({
        lexical: canonicalizeStrict(p),
        real: canonicalizeWithRealAncestors(p),
      }));
    this.userProfileDirs = expandLexicalAndReal([options.userProfileDir ?? os.homedir()]);
    this.systemDriveRoot = (options.systemDriveRoot ?? process.env.SystemDrive ?? 'C:')
      .replace(/\\+$/, '')
      .toLowerCase();
  }

  /**
   * Hardened synchronous path evaluation:
   * - Rejects non-absolute, relative traversal, wildcards, control chars, UNC/device paths, ADS (:stream), reserved names
   * - Walks ALL ancestors for symlinks/NTFS junctions and resolves native realpath (defeating 8.3 short names & ancestor junctions)
   * - Enforces Sandbox Jail, Custom Whitelist, Immutable OS Deny Lists, Personal Data & Credential Protection, and Ancestor-of-Protected Protection
   */
  public evaluate(rawPath: string): PathSafetyVerdict {
    if (!rawPath || typeof rawPath !== 'string' || rawPath.trim().length === 0) {
      return this.deny('', 'INVALID_PATH', '路径为空或无效', 'Path is empty or invalid');
    }

    const trimmed = rawPath.trim();

    // 1. Reject control chars, wildcards, UNC, and raw device prefixes
    if (/[\x00-\x1f*?]/.test(trimmed)) {
      return this.deny(
        trimmed,
        'INVALID_PATH',
        '拒绝包含通配符或控制字符的路径',
        'Paths containing wildcards or control characters are rejected'
      );
    }
    if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) {
      return this.deny(
        trimmed,
        'DEVICE_OR_UNC_PATH',
        '拒绝删除网络共享路径 (UNC) 或底层设备路径',
        'UNC network shares and raw Windows device paths are blocked'
      );
    }

    // 2. Require strict absolute Windows drive path (reject relative & drive-relative paths like C:Windows)
    const slashNormalized = trimmed.replace(/\//g, '\\');
    if (!/^[A-Za-z]:(?:\\|$)/.test(slashNormalized)) {
      return this.deny(
        slashNormalized,
        'INVALID_PATH',
        '仅允许绝对盘符路径，拒绝相对路径操作',
        'Only absolute Windows drive paths are accepted'
      );
    }

    // Block drive roots like C:, C:\, D:\
    if (/^[A-Za-z]:\\*$/.test(slashNormalized)) {
      return this.deny(
        slashNormalized.slice(0, 2).toLowerCase(),
        'DRIVE_ROOT',
        '禁止删除磁盘分区根目录',
        'Deleting a drive root is strictly forbidden'
      );
    }

    // 3. Block NTFS Alternate Data Streams (any ':' after drive index 1)
    if (slashNormalized.indexOf(':', 2) !== -1) {
      return this.deny(
        slashNormalized,
        'INVALID_PATH',
        '检测到 NTFS 备用数据流 (ADS) 语法，已安全拦截',
        'NTFS Alternate Data Stream (:stream) syntax is strictly blocked'
      );
    }

    // 4. Reject explicit '..' traversal segments, trailing dot/space obfuscation, and Win32 reserved device names
    const rawSegments = slashNormalized.split('\\').slice(1).filter((s) => s.length > 0);
    for (const seg of rawSegments) {
      if (seg === '..' || seg === '.') {
        return this.deny(
          slashNormalized,
          'INVALID_PATH',
          '拒绝包含相对路径跳转段 (.. / .) 的路径',
          'Paths containing relative traversal segments (.. / .) are rejected'
        );
      }
      if (/[. ]$/.test(seg)) {
        return this.deny(
          slashNormalized,
          'INVALID_PATH',
          '检测到非法末尾点号或空格路径段，已拦截防止绕过',
          'Path segment ending in dot or space is blocked to prevent NTFS normalization bypass'
        );
      }
      if (RESERVED_WIN_DEVICE_NAMES.test(seg)) {
        return this.deny(
          slashNormalized,
          'DEVICE_OR_UNC_PATH',
          '拒绝操作 Windows 保留设备名称',
          'Windows reserved device name is blocked'
        );
      }
    }

    const normalized = canonicalizeStrict(slashNormalized);

    // 5. Enforce Sandbox Jail on lexical path first (accepting both lexical 8.3 & native realpath root forms)
    if (this.sandboxRoots.length > 0) {
      const insideSandbox = this.sandboxRoots.some(
        (root) =>
          (normalized !== root.lexical && isSameOrInside(normalized, root.lexical)) ||
          (normalized !== root.real && isSameOrInside(normalized, root.real))
      );
      if (!insideSandbox) {
        return this.deny(
          normalized,
          'OUTSIDE_SANDBOX',
          '沙盒保护已开启：禁止操作沙盒目录以外的任何真实磁盘文件',
          'Sandbox lock is active: operations outside the sandbox directory are blocked'
        );
      }
    }

    // 6. Ancestor symlink / NTFS junction & native realpath check (defeats ancestor junctions & 8.3 short names)
    const realpathCheck = this.inspectAncestorsAndRealpath(slashNormalized, normalized);
    if (!realpathCheck.ok) {
      return realpathCheck.verdict;
    }

    const canonicalTarget = realpathCheck.resolvedCanonical;

    // 7. Evaluate lexical AND resolved native realpath against all deny rules
    const lexicalVerdict = this.evaluateNormalizedPath(normalized);
    if (!lexicalVerdict.allowed) return lexicalVerdict;

    if (canonicalTarget !== normalized) {
      if (this.sandboxRoots.length > 0) {
        const realInSandbox = this.sandboxRoots.some(
          (root) => canonicalTarget !== root.real && isSameOrInside(canonicalTarget, root.real)
        );
        if (!realInSandbox) {
          return this.deny(
            canonicalTarget,
            'SYMLINK_ESCAPE',
            '检测到真实路径逃逸出沙盒目录，已强制拦截',
            'Resolved real path escapes the sandbox root'
          );
        }
      }
      const realVerdict = this.evaluateNormalizedPath(canonicalTarget);
      if (!realVerdict.allowed) return realVerdict;
    }

    // 8. Prevent deleting a directory that directly houses .git, .ssh, or credential databases
    if (hasProtectedDescendantMarker(slashNormalized)) {
      return this.deny(
        canonicalTarget,
        'CREDENTIAL_OR_VCS_PROTECTED',
        '该目录内部直接包含版本控制 (.git)、密钥或凭据文件，已禁止整体删除',
        'Directory directly contains protected VCS (.git), SSH, or credential files'
      );
    }

    return {
      allowed: true,
      reasonCode: 'OK',
      reasonZh: '已通过安全校验',
      reasonEn: 'Passed path safety verification',
      normalizedPath: canonicalTarget,
      resolvedPath: realpathCheck.resolvedPreserved,
    };
  }

  public isProtectedPath(rawPath: string): boolean {
    const verdict = this.evaluate(rawPath);
    return (
      !verdict.allowed &&
      verdict.reasonCode !== 'OUTSIDE_SANDBOX' &&
      verdict.reasonCode !== 'INVALID_PATH'
    );
  }

  private inspectAncestorsAndRealpath(
    rawWinPath: string,
    normalized: string
  ):
    | { ok: true; resolvedCanonical: string; resolvedPreserved: string }
    | { ok: false; verdict: PathSafetyVerdict } {
    // Build every prefix from drive root down to target: C:\a, C:\a\b, ...
    const parts = rawWinPath.replace(/\\+$/, '').split('\\');
    let deepestExisting: string | null = null;
    let cursor = `${parts[0]}\\`;

    for (let i = 1; i < parts.length; i++) {
      cursor = i === 1 ? `${parts[0]}\\${parts[1]}` : `${cursor}\\${parts[i]}`;
      try {
        const st = fs.lstatSync(cursor);
        deepestExisting = cursor;
        if (st.isSymbolicLink()) {
          return {
            ok: false,
            verdict: this.deny(
              normalized,
              'SYMLINK_ESCAPE',
              '路径或其父目录包含符号链接 / NTFS 联接点，已强制拦截防止跨目录误删',
              'Target or an ancestor directory is a symbolic link or NTFS junction; blocked for safety'
            ),
          };
        }
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ENOENT' || code === 'ENOTDIR') {
          break; // Remaining segments don't exist yet (e.g. virtual unit test paths)
        }
        // Fail closed on EACCES / EPERM / unknown I/O errors
        return {
          ok: false,
          verdict: this.deny(
            normalized,
            'SYSTEM_PROTECTED',
            `无法验证路径访问权限 (${code ?? 'IO_ERROR'})，默认安全拦截`,
            `Unable to verify path safety due to filesystem error (${code ?? 'IO_ERROR'}); failing closed`
          ),
        };
      }
    }

    if (deepestExisting) {
      try {
        const realExisting = fs.realpathSync.native(deepestExisting);
        const tail = rawWinPath.slice(deepestExisting.length);
        const combined = tail ? `${realExisting}${tail}` : realExisting;
        return {
          ok: true,
          resolvedCanonical: canonicalizeStrict(combined),
          resolvedPreserved: path.win32.resolve(combined),
        };
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'ENOENT') {
          return {
            ok: false,
            verdict: this.deny(
              normalized,
              'SYMLINK_ESCAPE',
              '无法解析路径的真实物理位置，已默认安全拦截',
              'Could not resolve native realpath safely; failing closed'
            ),
          };
        }
      }
    }

    return {
      ok: true,
      resolvedCanonical: normalized,
      resolvedPreserved: path.win32.resolve(rawWinPath),
    };
  }

  private evaluateNormalizedPath(normalized: string): PathSafetyVerdict {
    // 0. PureDisk self-protection (never allow scanning or deleting own portable extraction dir / resources / userData)
    for (const selfPath of this.protectedRuntimePaths) {
      if (isSameOrInside(normalized, selfPath) || isSameOrInside(selfPath, normalized)) {
        return this.deny(
          normalized,
          'SYSTEM_PROTECTED',
          'PureDisk 自身运行目录受保护，禁止自我清理',
          'PureDisk runtime directory is self-protected from cleanup'
        );
      }
    }

    // 1. Custom User Whitelist (block target itself, descendants, AND ancestors of whitelisted paths!)
    for (const white of this.whitelist) {
      if (isSameOrInside(normalized, white) || isSameOrInside(white, normalized)) {
        return this.deny(
          normalized,
          'USER_WHITELISTED',
          '该路径或其子目录位于你的安全白名单中，已自动跳过',
          'Path or one of its subdirectories is protected by your custom whitelist'
        );
      }
    }

    const driveRelativeCandidates: string[] = [];
    const driveMatch = /^([a-z]:)\\(.*)$/i.exec(normalized);
    if (driveMatch) {
      driveRelativeCandidates.push(driveMatch[2]);
    }
    const mockDriveMatch = /\\(?:c|d|e)_mock\\(.*)$/i.exec(normalized);
    if (mockDriveMatch) {
      driveRelativeCandidates.push(mockDriveMatch[1]);
    }

    const baseName = path.win32.basename(normalized).toLowerCase();
    const extName = path.win32.extname(baseName).toLowerCase();

    // 2. Immutable Windows critical system filenames
    if (IMMUTABLE_SYSTEM_FILENAMES.has(baseName)) {
      return this.deny(
        normalized,
        'SYSTEM_PROTECTED',
        `系统核心保护文件 (${baseName})，禁止删除`,
        `Critical OS file (${baseName}) is permanently protected`
      );
    }

    // 3. Exact top-level system directories, immutable system subtrees, AND ancestors of system subtrees
    for (const rel of driveRelativeCandidates) {
      if (EXACT_BLOCKED_ROOT_DIRS.includes(rel)) {
        return this.deny(
          normalized,
          'SYSTEM_PROTECTED',
          '系统核心顶级目录，禁止整体删除',
          'Top-level system directory cannot be deleted'
        );
      }

      for (const sysSub of IMMUTABLE_SYSTEM_SUBPATHS) {
        if (
          rel === sysSub ||
          rel.startsWith(`${sysSub}\\`) ||
          sysSub.startsWith(`${rel}\\`)
        ) {
          return this.deny(
            normalized,
            'SYSTEM_PROTECTED',
            'Windows 系统核心受保护目录，底层安全围栏已强制拦截',
            'Protected Windows OS directory blocked by immutable path guard'
          );
        }
      }
    }

    // 4. Credentials, browser secrets, chat databases, git repos, PureDisk vault (highest specificity)
    if (SENSITIVE_FILENAMES.has(baseName) || SENSITIVE_EXTENSIONS.has(extName)) {
      return this.deny(
        normalized,
        'CREDENTIAL_OR_VCS_PROTECTED',
        `检测到凭据、密码库或浏览器隐私数据 (${baseName})，禁止清理`,
        `Sensitive credential, key, or browser privacy database (${baseName}) is blocked`
      );
    }

    const paddedPath = `${normalized}\\`;
    for (const secretSeg of CREDENTIAL_AND_SECRET_SEGMENTS) {
      if (
        normalized.endsWith(secretSeg) ||
        paddedPath.includes(`${secretSeg}\\`) ||
        (secretSeg.endsWith('\\') && paddedPath.includes(secretSeg))
      ) {
        return this.deny(
          normalized,
          'CREDENTIAL_OR_VCS_PROTECTED',
          '检测到密钥、版本控制 (.git)、审计保险库或聊天记录核心目录，已强制保护',
          'Protected secrets, VCS (.git), vault, or chat history directory is blocked'
        );
      }
    }

    // 5. Protect ANY user profile root (users\<any-user>) and its personal/AppData container roots
    for (const rel of driveRelativeCandidates) {
      const userRelMatch = /^users\\([^\\]+)(?:\\(.*))?$/i.exec(rel);
      if (userRelMatch) {
        const sub = userRelMatch[2] ?? '';
        if (!sub) {
          return this.deny(
            normalized,
            'PERSONAL_DATA_PROTECTED',
            '禁止删除用户主目录',
            'User profile root directory cannot be deleted'
          );
        }
        if (PROTECTED_USER_CONTAINER_SUBPATHS.includes(sub)) {
          return this.deny(
            normalized,
            'PERSONAL_DATA_PROTECTED',
            `用户核心容器目录 (${sub}) 禁止整体删除`,
            `Protected user container directory (${sub}) cannot be deleted as a whole`
          );
        }
        for (const personalFolder of PERSONAL_FOLDERS) {
          if (sub === personalFolder || sub.startsWith(`${personalFolder}\\`)) {
            return this.deny(
              normalized,
              'PERSONAL_DATA_PROTECTED',
              `个人资料目录 (${personalFolder}) 受安全护栏保护，禁止清理`,
              `Personal data directory (${personalFolder}) is protected by PathSafetyGuard`
            );
          }
        }
      }
    }

    // Also block exact configured user profile root and its direct personal/AppData containers
    for (const profileDir of this.userProfileDirs) {
      if (normalized === profileDir || isSameOrInside(profileDir, normalized)) {
        return this.deny(
          normalized,
          'PERSONAL_DATA_PROTECTED',
          '禁止删除当前用户主目录或其父目录',
          'User profile root directory or its ancestor cannot be deleted'
        );
      }

      for (const personalFolder of PERSONAL_FOLDERS) {
        const realPersonalPath = `${profileDir}\\${personalFolder}`;
        if (isSameOrInside(normalized, realPersonalPath)) {
          return this.deny(
            normalized,
            'PERSONAL_DATA_PROTECTED',
            `个人资料目录 (${personalFolder}) 受安全护栏保护，禁止清理`,
            `Personal data directory (${personalFolder}) is protected by PathSafetyGuard`
          );
        }
      }
    }

    // Block exact systemDriveRoot deletion if configured as non-standard root
    if (normalized === this.systemDriveRoot) {
      return this.deny(
        normalized,
        'DRIVE_ROOT',
        '禁止删除系统分区根目录',
        'System drive root cannot be deleted'
      );
    }

    return {
      allowed: true,
      reasonCode: 'OK',
      reasonZh: '已通过安全校验',
      reasonEn: 'Passed path safety verification',
      normalizedPath: normalized,
    };
  }

  private deny(
    normalizedPath: string,
    reasonCode: PathSafetyVerdict['reasonCode'],
    reasonZh: string,
    reasonEn: string
  ): PathSafetyVerdict {
    return {
      allowed: false,
      reasonCode,
      reasonZh,
      reasonEn,
      normalizedPath,
    };
  }
}
