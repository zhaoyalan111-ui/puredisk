import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const IGNORE_DIRS = new Set([
  'node_modules',
  'dist-electron',
  'dist-renderer',
  'release',
  '.git',
  '.puredisk-sandbox',
]);

const IGNORE_FILES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.yml', '.yaml', '.md', '.html', '.css', '.svg', '.txt',
]);

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const localUser = (() => {
  try {
    return os.userInfo().username;
  } catch {
    return '';
  }
})();

const PATTERNS = [
  {
    name: 'Windows local user path',
    regex: /[A-Za-z]:(?:\\|\/)Users(?:\\|\/)(?!<user>|example|username|Public|Default|Demo|TestUser|Runner|runneradmin)[^\\/\s"'`]+/gi,
  },
  {
    name: 'Unix local home path',
    regex: /\/(?:Users|home)\/(?!<user>|example|username|Demo|TestUser|runner)[^/\s"'`]+/gi,
  },
  { name: 'GitHub Personal Access Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'Private Key Material', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Generic API Secret Assignment', regex: /\b(?:api_key|apikey|secret_key|access_token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/gi },
  { name: 'Email address (non-example)', regex: /\b[A-Za-z0-9._%+-]+@(?!example\.com|users\.noreply\.github\.com)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  {
    name: 'Local workspace path leak',
    regex: new RegExp(escapeRegex(rootDir).replace(/\\\\/g, '(?:\\\\\\\\|/)'), 'gi'),
  },
];

if (localUser && localUser.length >= 3 && !['demo', 'user', 'admin', 'runner'].includes(localUser.toLowerCase())) {
  PATTERNS.push({
    name: 'Current host OS username leak',
    regex: new RegExp(`(?:\\\\\\\\|/)${escapeRegex(localUser)}(?:\\\\\\\\|/|$)`, 'gi'),
  });
}

const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name) || entry.name.startsWith('release-')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (IGNORE_FILES.has(entry.name)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;
    const rel = path.relative(rootDir, full);
    if (rel === path.join('scripts', 'privacy-audit.mjs')) continue;

    const content = fs.readFileSync(full, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const rule of PATTERNS) {
        rule.regex.lastIndex = 0;
        const match = rule.regex.exec(line);
        if (match) {
          findings.push({
            file: rel,
            line: idx + 1,
            rule: rule.name,
            snippet: match[0],
          });
        }
      }
    });
  }
}

walk(rootDir);

if (findings.length > 0) {
  console.error(`\n[Privacy Audit] FAILED — found ${findings.length} potential sensitive exposure(s):`);
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} [${f.rule}] -> ${f.snippet}`);
  }
  process.exit(1);
}

console.log('[Privacy Audit] PASSED — 0 secrets, local user paths, host usernames, emails, or sensitive strings found.');
