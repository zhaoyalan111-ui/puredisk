import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { InstalledApp } from '@shared/types';

export interface SandboxManifest {
  createdAt: number;
  rootDir: string;
  drives: Array<{
    id: string;
    letter: string;
    label: string;
    rootPath: string;
    isSystemDrive: boolean;
    virtualTotalBytes: number;
    virtualUsedOffsetBytes: number;
  }>;
  mockApps: InstalledApp[];
  createdFiles: number;
}

export function getDefaultSandboxRoot(): string {
  return path.join(os.tmpdir(), 'PureDisk-Sandbox');
}

function writeSizedFile(
  filePath: string,
  sizeBytes: number,
  seedContent: string,
  daysOld = 0
): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const seedBuf = Buffer.from(seedContent, 'utf8');
  const buf = Buffer.alloc(sizeBytes);
  for (let offset = 0; offset < sizeBytes; offset += seedBuf.length) {
    seedBuf.copy(buf, offset, 0, Math.min(seedBuf.length, sizeBytes - offset));
  }
  fs.writeFileSync(filePath, buf);
  if (daysOld > 0) {
    const past = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
    fs.utimesSync(filePath, past, past);
  }
}

function resolveNativeWithAncestors(input: string): string {
  const resolved = path.resolve(input);
  let cursor = resolved;
  const tailSegments: string[] = [];
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) return resolved;
    tailSegments.unshift(path.basename(cursor));
    cursor = parent;
  }
  try {
    const realBase = fs.realpathSync.native(cursor);
    return tailSegments.length > 0 ? path.join(realBase, ...tailSegments) : realBase;
  } catch {
    return resolved;
  }
}

export function assertSafeSandboxRoot(candidateRoot: string): string {
  const resolved = path.resolve(candidateRoot);
  const tmpBase = path.resolve(os.tmpdir()).toLowerCase();
  const resolvedLower = resolved.toLowerCase();
  const realTmpBase = resolveNativeWithAncestors(os.tmpdir()).toLowerCase();
  const realResolved = resolveNativeWithAncestors(resolved).toLowerCase();
  const inLexicalTmp = resolvedLower !== tmpBase && resolvedLower.startsWith(`${tmpBase}${path.sep}`);
  const inRealTmp =
    realResolved !== realTmpBase && realResolved.startsWith(`${realTmpBase}${path.sep}`);
  if (!inLexicalTmp && !inRealTmp) {
    throw new Error(
      `Refusing to create or reset sandbox outside system temp directory: ${resolved}`
    );
  }
  return resolved;
}

/**
 * Generates an isolated, realistic multi-drive Windows mock environment (C_Mock, D_Mock, E_Mock)
 * containing safe caches, dormant dev artifacts, large files, exact duplicates, protected OS/personal files,
 * and realistic installed + ghost apps. All tests and interactive demo flows operate strictly inside this root.
 */
export function createMockSandbox(customRoot?: string): SandboxManifest {
  const rootDir = assertSafeSandboxRoot(customRoot ?? getDefaultSandboxRoot());
  if (fs.existsSync(rootDir)) {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
  fs.mkdirSync(rootDir, { recursive: true });

  const cRoot = path.join(rootDir, 'C_Mock');
  const dRoot = path.join(rootDir, 'D_Mock');
  const eRoot = path.join(rootDir, 'E_Mock');

  let createdFiles = 0;
  const emit = (rel: string, bytes: number, seed: string, daysOld = 0) => {
    writeSizedFile(path.join(rootDir, rel), bytes, seed, daysOld);
    createdFiles += 1;
  };

  // === C_Mock: Safe Cleanable Caches ===
  emit('C_Mock/Windows/Temp/setup_trace_01.tmp', 180 * 1024, 'WIN-TEMP-TRACE-A', 12);
  emit('C_Mock/Windows/Temp/cab_extract_02.log', 240 * 1024, 'WIN-TEMP-CAB-B', 20);
  emit('C_Mock/Windows/SoftwareDistribution/Download/kb5049999_update.cab', 650 * 1024, 'WIN-UPDATE-CACHE', 35);
  emit('C_Mock/Users/Demo/AppData/Local/Temp/installer_unpack.tmp', 320 * 1024, 'USER-TEMP-PACK', 5);
  emit('C_Mock/Users/Demo/AppData/Local/Temp/preview_render.tmp', 210 * 1024, 'USER-TEMP-RENDER', 8);
  emit('C_Mock/Users/Demo/AppData/Local/Google/Chrome/User Data/Default/Cache/Cache_Data/f_0001a2', 480 * 1024, 'CHROME-HTTP-CACHE', 3);
  emit('C_Mock/Users/Demo/AppData/Local/Google/Chrome/User Data/Default/Code Cache/js/chunk_01.bin', 260 * 1024, 'CHROME-JS-CACHE', 4);
  emit('C_Mock/Users/Demo/AppData/Local/Microsoft/Edge/User Data/Default/Cache/Cache_Data/edge_01.dat', 340 * 1024, 'EDGE-HTTP-CACHE', 6);
  emit('C_Mock/Users/Demo/AppData/Local/D3DSCache/shader_pipeline_dx12.bin', 520 * 1024, 'DX12-SHADER-CACHE', 14);
  emit('C_Mock/Users/Demo/AppData/Local/CrashDumps/OldGame.exe.14820.dmp', 410 * 1024, 'CRASH-DUMP-MINIDUMP', 18);
  emit('C_Mock/Users/Demo/AppData/Local/Microsoft/Windows/Explorer/thumbcache_256.db', 190 * 1024, 'THUMB-CACHE-DB', 10);

  // === C_Mock: Protected System & Personal Files (MUST NEVER BE DELETED) ===
  emit('C_Mock/Windows/System32/ntoskrnl.exe', 96 * 1024, 'MOCK-SYSTEM-KERNEL', 180);
  emit('C_Mock/Windows/WinSxS/amd64_microsoft-windows-core.manifest', 64 * 1024, 'MOCK-WINSXS', 180);
  emit('C_Mock/pagefile.sys', 128 * 1024, 'MOCK-PAGEFILE', 1);
  emit('C_Mock/Users/Demo/Documents/Annual_Tax_Report_2025.pdf', 80 * 1024, 'PERSONAL-DOCUMENT-IMPORTANT', 40);
  emit('C_Mock/Users/Demo/.ssh/id_ed25519', 4 * 1024, 'MOCK-SSH-KEY-PROTECTED', 100);
  emit('C_Mock/Users/Demo/AppData/Local/Google/Chrome/User Data/Default/Login Data', 32 * 1024, 'CHROME-PASSWORDS-NEVER-DELETE', 2);

  // === C_Mock: Caution Zone (Dev Junk + Large Files + Already-Extracted Archive + App Leftovers) ===
  emit('C_Mock/Users/Demo/AppData/Local/pip/cache/http/wheel_torch_meta.whl', 440 * 1024, 'PIP-CACHE-WHEEL', 45);
  emit('C_Mock/Users/Demo/Downloads/StudioSetup_v4.2_Old.exe', 1600 * 1024, 'LARGE-INSTALLER-SETUP-42', 75);
  emit('C_Mock/Users/Demo/Downloads/Design_Assets_Bundle.zip', 1200 * 1024, 'EXACT-DUPLICATE-ARCHIVE-SEED-001', 50);
  emit('C_Mock/Users/Demo/Downloads/Design_Assets_Bundle/README.txt', 4 * 1024, 'ALREADY-EXTRACTED-SIBLING', 49);

  // Orphaned leftover folders from previously uninstalled software
  emit('C_Mock/Users/Demo/AppData/Local/PhantomStudio/cache/render_blob.dat', 560 * 1024, 'PHANTOM-LEFTOVER-LOCAL', 120);
  emit('C_Mock/Users/Demo/AppData/Roaming/PhantomStudio/logs/session.log', 140 * 1024, 'PHANTOM-LEFTOVER-ROAMING', 120);
  emit('C_Mock/ProgramData/LegacyGuardAV/quarantine_index.dat', 310 * 1024, 'LEGACY-AV-LEFTOVER', 200);

  // Installed real-looking app folders in C_Mock & D_Mock
  emit('C_Mock/Program Files/AuroraCode/AuroraCode.exe', 380 * 1024, 'AURORA-APP-BIN', 30);
  emit('C_Mock/Program Files/AuroraCode/unins000.exe', 64 * 1024, 'AURORA-UNINSTALLER', 30);
  emit('C_Mock/Users/Demo/AppData/Local/AuroraCode/Cache/gpu_cache.bin', 230 * 1024, 'AURORA-CACHE', 2);

  // === D_Mock: Workspace, Dev Junk, Duplicates & Media ===
  emit('D_Mock/Projects/LegacyDashboard/package.json', 2 * 1024, '{"name":"legacy-dashboard"}', 95);
  emit('D_Mock/Projects/LegacyDashboard/node_modules/heavy-bundle/index.js', 980 * 1024, 'DORMANT-NODE-MODULES-DATA', 95);
  emit('D_Mock/Projects/LegacyDashboard/.git/HEAD', 1 * 1024, 'ref: refs/heads/main\n', 95);
  emit('D_Mock/Projects/VisionLab/__pycache__/trainer.cpython-312.pyc', 290 * 1024, 'PYCACHE-BYTECODE', 40);
  emit('D_Mock/Projects/RustCLI/Cargo.toml', 1 * 1024, '[package]\nname = "rust-cli"\n', 65);
  emit('D_Mock/Projects/RustCLI/target/debug/rust_cli.pdb', 820 * 1024, 'RUST-TARGET-BUILD-ARTIFACT', 65);
  emit('D_Mock/Backups/Design_Assets_Bundle_copy.zip', 1200 * 1024, 'EXACT-DUPLICATE-ARCHIVE-SEED-001', 25);
  emit('D_Mock/Videos/Product_Launch_4K_Cut.mp4', 2400 * 1024, 'LARGE-VIDEO-4K-STREAM-DATA', 60);
  emit('D_Mock/Apps/PixelCraft/PixelCraft.exe', 540 * 1024, 'PIXELCRAFT-BIN', 22);
  emit('D_Mock/Apps/PixelCraft/uninstall.exe', 52 * 1024, 'PIXELCRAFT-UNINST', 22);
  emit('D_Mock/Apps/BrokenApp/readme.txt', 280 * 1024, 'BROKEN-APP-REMAINING-DATA', 140);

  // === E_Mock: Archive Drive, ISO, Models & Duplicates ===
  emit('E_Mock/ISOs/Ubuntu_24.04_Old.iso', 2100 * 1024, 'LARGE-DISK-IMAGE-ISO-2404', 110);
  emit('E_Mock/AI_Models/local-llm-7b-q4.gguf', 1950 * 1024, 'LARGE-AI-MODEL-WEIGHTS', 45);
  emit('E_Mock/Archive_Mirror/Design_Assets_Bundle_final.zip', 1200 * 1024, 'EXACT-DUPLICATE-ARCHIVE-SEED-001', 10);
  emit('E_Mock/Exports/SlideDeck_Export.pdf', 750 * 1024, 'EXACT-DUPLICATE-PDF-SEED-002', 30);
  emit('E_Mock/Exports/SlideDeck_Export_v2.pdf', 750 * 1024, 'EXACT-DUPLICATE-PDF-SEED-002', 5);

  // Update mtime of dormant node_modules directory itself to 95 days ago
  const dormantNmDir = path.join(rootDir, 'D_Mock/Projects/LegacyDashboard/node_modules');
  const past95 = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000);
  fs.utimesSync(dormantNmDir, past95, past95);

  const mockApps: InstalledApp[] = [
    {
      id: 'mock-aurora-code',
      name: 'AuroraCode Studio',
      publisher: 'Aurora Labs',
      version: '2.8.1',
      installDate: '2026-09-12',
      installLocation: path.join(cRoot, 'Program Files', 'AuroraCode'),
      drive: 'C:',
      uninstallString: `"${path.join(cRoot, 'Program Files', 'AuroraCode', 'unins000.exe')}"`,
      sizeBytes: 444 * 1024,
      sizeSource: 'computed',
      source: 'sandbox_mock',
      health: 'healthy',
      healthEvidenceZh: '安装目录与卸载程序均校验存在',
      healthEvidenceEn: 'Install directory and uninstaller verified on disk',
      registryKeyPath: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AuroraCode (Mock Read-Only)',
    },
    {
      id: 'mock-pixel-craft',
      name: 'PixelCraft Designer',
      publisher: 'Nordic Creative Inc.',
      version: '5.4.0',
      installDate: '2026-10-03',
      installLocation: path.join(dRoot, 'Apps', 'PixelCraft'),
      drive: 'D:',
      uninstallString: `"${path.join(dRoot, 'Apps', 'PixelCraft', 'uninstall.exe')}"`,
      sizeBytes: 592 * 1024,
      sizeSource: 'computed',
      source: 'sandbox_mock',
      health: 'healthy',
      healthEvidenceZh: '安装目录与卸载程序均校验存在（位于 D: 盘）',
      healthEvidenceEn: 'Install directory and uninstaller verified on drive D:',
      registryKeyPath: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PixelCraft (Mock Read-Only)',
    },
    {
      id: 'mock-ghost-phantom',
      name: 'PhantomStudio Video Pro',
      publisher: 'Phantom Media Ltd.',
      version: '3.1.9',
      installDate: '2025-07-18',
      installLocation: path.join(cRoot, 'Program Files', 'PhantomStudio'),
      drive: 'C:',
      uninstallString: `"${path.join(cRoot, 'Program Files', 'PhantomStudio', 'uninstall.exe')}"`,
      sizeBytes: 0,
      sizeSource: 'unknown',
      source: 'sandbox_mock',
      health: 'ghost',
      healthEvidenceZh: '幽灵条目：安装目录与卸载程序均已从磁盘消失，但软件列表仍保留残留条目（已在 AppData 发现文件残留）',
      healthEvidenceEn: 'Ghost entry: install folder and uninstaller no longer exist on disk, yet entry remains listed (AppData leftovers found)',
      registryKeyPath: 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PhantomStudio (Mock Read-Only)',
    },
    {
      id: 'mock-ghost-legacy-av',
      name: 'LegacyGuard Antivirus 2024',
      publisher: 'LegacyGuard Corp.',
      version: '11.0.2',
      installDate: '2024-11-05',
      installLocation: path.join(cRoot, 'Program Files (x86)', 'LegacyGuardAV'),
      drive: 'C:',
      uninstallString: `"${path.join(cRoot, 'Program Files (x86)', 'LegacyGuardAV', 'uninst.exe')}"`,
      sizeBytes: 0,
      sizeSource: 'unknown',
      source: 'sandbox_mock',
      health: 'ghost',
      healthEvidenceZh: '幽灵条目：主程序目录不存在，仅剩系统列表与 ProgramData 残留文件夹',
      healthEvidenceEn: 'Ghost entry: main program folder is missing; only stale listing and ProgramData leftovers remain',
      registryKeyPath: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LegacyGuardAV (Mock Read-Only)',
    },
    {
      id: 'mock-broken-app',
      name: 'BrokenApp Converter',
      publisher: 'OldTools Studio',
      version: '1.2.0',
      installDate: '2025-02-14',
      installLocation: path.join(dRoot, 'Apps', 'BrokenApp'),
      drive: 'D:',
      uninstallString: `"${path.join(dRoot, 'Apps', 'BrokenApp', 'unins000.exe')}"`,
      sizeBytes: 280 * 1024,
      sizeSource: 'computed',
      source: 'sandbox_mock',
      health: 'broken_uninstaller',
      healthEvidenceZh: '卸载程序缺失：安装目录仍存在文件，但官方卸载程序已丢失',
      healthEvidenceEn: 'Broken uninstaller: install folder still contains files, but the official uninstaller binary is missing',
      registryKeyPath: 'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\BrokenApp (Mock Read-Only)',
    },
  ];

  const manifest: SandboxManifest = {
    createdAt: Date.now(),
    rootDir,
    drives: [
      {
        id: 'C_MOCK:',
        letter: 'C:',
        label: 'System (Sandbox)',
        rootPath: cRoot,
        isSystemDrive: true,
        virtualTotalBytes: 256 * 1024 * 1024 * 1024,
        virtualUsedOffsetBytes: 184 * 1024 * 1024 * 1024,
      },
      {
        id: 'D_MOCK:',
        letter: 'D:',
        label: 'Workspace (Sandbox)',
        rootPath: dRoot,
        isSystemDrive: false,
        virtualTotalBytes: 512 * 1024 * 1024 * 1024,
        virtualUsedOffsetBytes: 268 * 1024 * 1024 * 1024,
      },
      {
        id: 'E_MOCK:',
        letter: 'E:',
        label: 'Archive (Sandbox)',
        rootPath: eRoot,
        isSystemDrive: false,
        virtualTotalBytes: 1024 * 1024 * 1024 * 1024,
        virtualUsedOffsetBytes: 412 * 1024 * 1024 * 1024,
      },
    ],
    mockApps,
    createdFiles,
  };

  fs.writeFileSync(
    path.join(rootDir, 'sandbox-manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  return manifest;
}

export function loadOrCreateSandbox(customRoot?: string): SandboxManifest {
  const rootDir = path.resolve(customRoot ?? getDefaultSandboxRoot());
  const manifestPath = path.join(rootDir, 'sandbox-manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as SandboxManifest;
      if (parsed.rootDir === rootDir && Array.isArray(parsed.drives)) {
        return parsed;
      }
    } catch {
      // Recreate corrupt manifest
    }
  }
  return createMockSandbox(rootDir);
}
