import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.resolve(rootDir, 'docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const tempRunnerSrc = path.join(os.tmpdir(), `puredisk-screenshot-runner-${Date.now()}.ts`);
const tempRunnerOut = path.join(os.tmpdir(), `puredisk-screenshot-runner-${Date.now()}.cjs`);

const runnerCode = `
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow } from 'electron';
import { registerIpcHandlers } from ${JSON.stringify(path.resolve(rootDir, 'src/main/ipcHandlers.ts'))};
import { createMockSandbox } from ${JSON.stringify(path.resolve(rootDir, 'src/core/sandbox/mockSandbox.ts'))};

const outDir = ${JSON.stringify(outDir)};
const rendererIndex = ${JSON.stringify(path.resolve(rootDir, 'dist-renderer/index.html'))};
const preloadPath = ${JSON.stringify(path.resolve(rootDir, 'dist-electron/preload.cjs'))};
const dedicatedSandbox = path.join(app.getPath('temp'), 'PureDisk-Screenshot-Sandbox');
const dedicatedUserData = path.join(app.getPath('temp'), 'PureDisk-Screenshot-UserData');

fs.mkdirSync(dedicatedUserData, { recursive: true });
app.setPath('userData', dedicatedUserData);

// Seed deterministic sandbox + realistic audit records (paths virtualized in UI via formatDisplayPath)
createMockSandbox(dedicatedSandbox);
fs.writeFileSync(
  path.join(dedicatedUserData, 'puredisk-settings.json'),
  JSON.stringify({
    theme: 'light',
    language: 'zh-CN',
    deleteMode: 'recycle_bin',
    dryRunDefault: false,
    sandboxMode: true,
    sandboxRoot: dedicatedSandbox,
    whitelist: [],
    largeFileThresholdMb: 100,
    dormantNodeModulesDays: 30,
  }),
  'utf8'
);

const auditDir = path.join(dedicatedSandbox, '.puredisk-audit');
fs.mkdirSync(auditDir, { recursive: true });
const sampleLogs = [
  {
    id: 'rec-demo-01',
    batchId: 'batch-demo-1',
    timestamp: Date.now() - 180000,
    action: 'cleanup',
    path: path.join(dedicatedSandbox, 'C_Mock/Users/Demo/AppData/Local/Temp/old_installer.tmp'),
    name: '用户临时文件 (User Temp) · old_installer.tmp',
    sizeBytes: 348160,
    riskLevel: 'safe',
    category: 'system_temp',
    mode: 'recycle_bin',
    status: 'completed',
    restorable: true,
    detail: '已安全移入沙盒回收站（未触碰宿主机真实磁盘）',
  },
  {
    id: 'rec-demo-02',
    batchId: 'batch-demo-1',
    timestamp: Date.now() - 120000,
    action: 'cleanup',
    path: path.join(dedicatedSandbox, 'C_Mock/Users/Demo/AppData/Local/D3DSCache/shader_pipeline_dx12.bin'),
    name: 'DirectX 着色器缓存 (D3DSCache) · shader_pipeline_dx12.bin',
    sizeBytes: 532480,
    riskLevel: 'safe',
    category: 'shader_cache',
    mode: 'quarantine',
    status: 'completed',
    restorable: true,
    detail: '已安全移入 PureDisk 隔离区保险库（支持无损一键还原）',
  },
  {
    id: 'rec-demo-03',
    batchId: 'batch-demo-1',
    timestamp: Date.now() - 90000,
    action: 'dry_run',
    path: path.join(dedicatedSandbox, 'D_Mock/Projects/LegacyDashboard/node_modules'),
    name: 'LegacyDashboard / node_modules',
    sizeBytes: 1003520,
    riskLevel: 'caution',
    category: 'dev_junk',
    mode: 'dry_run',
    status: 'completed',
    restorable: false,
    detail: '模拟演练完成（磁盘零写入、零改动）',
  },
  {
    id: 'rec-demo-04',
    batchId: 'batch-demo-1',
    timestamp: Date.now() - 60000,
    action: 'cleanup',
    path: path.join(dedicatedSandbox, 'C_Mock/Windows/System32/ntoskrnl.exe'),
    name: 'ntoskrnl.exe',
    sizeBytes: 98304,
    riskLevel: 'protected',
    category: 'protected_system',
    mode: 'recycle_bin',
    status: 'blocked',
    restorable: false,
    detail: 'SYSTEM_PROTECTED: Windows 系统核心受保护目录，底层安全护栏已强制拦截',
  },
];
fs.writeFileSync(
  path.join(auditDir, 'puredisk-audit.jsonl'),
  sampleLogs.map((l) => JSON.stringify(l)).join('\\n') + '\\n',
  'utf8'
);

let win: BrowserWindow | null = null;
const consoleErrors: string[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForHydration(targetWin: BrowserWindow): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const ready = await targetWin.webContents.executeJavaScript('Boolean(window.__PUREDISK_READY__)');
    if (ready) {
      await sleep(350); // allow transitions and fonts to finish painting
      return;
    }
    await sleep(150);
  }
}

app.whenReady().then(async () => {
  try {
    registerIpcHandlers(() => win);
    win = new BrowserWindow({
      width: 1280,
      height: 820,
      frame: false,
      show: false,
      paintWhenInitiallyHidden: true,
      backgroundColor: '#F5F5F7',
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    win.webContents.on('console-message', (ev) => {
      if (ev.level === 'error') consoleErrors.push(ev.message);
    });

    const baseFileUrl = pathToFileURL(rendererIndex).href;
    const shots = [
      { file: '01-dashboard-light.png', query: 'tab=dashboard&theme=light&lang=zh-CN&autoscan=1' },
      { file: '02-cleaner-light.png', query: 'tab=cleaner&theme=light&lang=zh-CN&autoscan=1' },
      { file: '03-space-lens-light.png', query: 'tab=space&theme=light&lang=zh-CN&autoscan=1' },
      { file: '04-uninstaller-dark.png', query: 'tab=uninstaller&theme=dark&lang=zh-CN&autoscan=1' },
      { file: '05-audit-restore-light.png', query: 'tab=audit&theme=light&lang=zh-CN&autoscan=1' },
      { file: '06-dashboard-dark-en.png', query: 'tab=dashboard&theme=dark&lang=en-US&autoscan=1' },
    ];

    for (const shot of shots) {
      await win.loadURL(baseFileUrl + '?' + shot.query);
      await win.webContents.insertCSS('*, *::before, *::after { transition: none !important; animation: none !important; }');
      await waitForHydration(win);
      await sleep(250);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, shot.file), img.toPNG());
      console.log('[Screenshot] Captured ' + shot.file);
    }

    if (consoleErrors.length > 0) {
      console.error('[Screenshot Runner] Renderer console errors:', consoleErrors);
      app.exit(1);
      return;
    }
    console.log('[Screenshot Runner] All 6 hydrated screenshots captured with 0 renderer errors.');
    app.exit(0);
  } catch (err) {
    console.error('[Screenshot Runner] Fatal error:', err);
    app.exit(1);
  }
});
`;

fs.writeFileSync(tempRunnerSrc, runnerCode, 'utf8');

try {
  await esbuild.build({
    entryPoints: [tempRunnerSrc],
    outfile: tempRunnerOut,
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    external: ['electron'],
    alias: {
      '@shared': path.resolve(rootDir, 'src/shared'),
      '@core': path.resolve(rootDir, 'src/core'),
    },
  });

  const electronExe = path.resolve(rootDir, 'node_modules/electron/dist/electron.exe');
  execFileSync(electronExe, [tempRunnerOut, '--sandbox'], {
    cwd: rootDir,
    stdio: 'inherit',
    timeout: 90000,
  });
} finally {
  if (fs.existsSync(tempRunnerSrc)) fs.rmSync(tempRunnerSrc, { force: true });
  if (fs.existsSync(tempRunnerOut)) fs.rmSync(tempRunnerOut, { force: true });
  for (const tempDirName of ['PureDisk-Screenshot-Sandbox', 'PureDisk-Screenshot-UserData']) {
    const dir = path.join(os.tmpdir(), tempDirName);
    try {
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}
