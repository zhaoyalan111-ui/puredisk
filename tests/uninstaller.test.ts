import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  evaluateAppHealth,
  listInstalledApps,
  parseExecutablePath,
  splitCommandArgs,
} from '@core/uninstaller/appDiscovery';
import {
  extractDistinctiveWords,
  matchFolderToApp,
  scanAppFileLeftovers,
  scanOrphanedLeftovers,
} from '@core/uninstaller/leftoverScanner';
import {
  removeGhostUninstallEntry,
  validateGhostUninstallKey,
} from '@core/uninstaller/ghostEntryManager';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { RestoreService } from '@core/cleaner/restoreService';
import { createMockSandbox } from '@core/sandbox/mockSandbox';

describe('Next-Gen Uninstaller: Ghost detection, file leftovers, and zero-registry-mutation', () => {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-uninst-test-'));

  beforeAll(() => {
    createMockSandbox(sandboxRoot);
  });

  afterAll(() => {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });

  it('parses quoted, unquoted-with-spaces, and %ENV%-expanded Windows uninstall strings cleanly (C2/M4)', () => {
    expect(parseExecutablePath('"C:\\Program Files\\Foo\\unins000.exe" /SILENT')).toBe(
      'C:\\Program Files\\Foo\\unins000.exe'
    );
    expect(parseExecutablePath('C:\\Apps\\Bar\\icon.exe,0')).toBe('C:\\Apps\\Bar\\icon.exe');
    expect(splitCommandArgs('"C:\\Program Files\\Foo\\unins000.exe" /VERYSILENT /NORESTART')).toEqual({
      exe: 'C:\\Program Files\\Foo\\unins000.exe',
      args: ['/VERYSILENT', '/NORESTART'],
    });
    // Unquoted executable path with spaces (e.g. C:\Program Files\...)
    expect(splitCommandArgs('C:\\Program Files\\Vendor App\\uninst.exe /S')).toEqual({
      exe: 'C:\\Program Files\\Vendor App\\uninst.exe',
      args: ['/S'],
    });
  });

  it('flags Ghost entries and Broken Uninstallers accurately', () => {
    const ghost = evaluateAppHealth({
      installLocation: path.join(sandboxRoot, 'C_Mock', 'Program Files', 'MissingGhostApp'),
      uninstallString: `"${path.join(sandboxRoot, 'C_Mock', 'Program Files', 'MissingGhostApp', 'unins000.exe')}"`,
      source: 'win32_hklm',
    });
    expect(ghost.health).toBe('ghost');

    const broken = evaluateAppHealth({
      installLocation: path.join(sandboxRoot, 'D_Mock', 'Apps', 'BrokenApp'),
      uninstallString: `"${path.join(sandboxRoot, 'D_Mock', 'Apps', 'BrokenApp', 'unins000.exe')}"`,
      source: 'win32_hkcu',
    });
    expect(broken.health).toBe('broken_uninstaller');

    const healthy = evaluateAppHealth({
      installLocation: path.join(sandboxRoot, 'C_Mock', 'Program Files', 'AuroraCode'),
      uninstallString: `"${path.join(sandboxRoot, 'C_Mock', 'Program Files', 'AuroraCode', 'unins000.exe')}"`,
      source: 'win32_hklm',
    });
    expect(healthy.health).toBe('healthy');
  });

  it('detects file-system leftovers for ghost apps while ignoring shared vendor folders', async () => {
    const apps = await listInstalledApps({ sandboxMode: true, sandboxRoot });
    const phantom = apps.find((a) => a.id === 'mock-ghost-phantom');
    expect(phantom?.health).toBe('ghost');

    const leftovers = await scanAppFileLeftovers(phantom!, { sandboxMode: true, sandboxRoot });
    expect(leftovers.length).toBeGreaterThanOrEqual(2);
    expect(leftovers.every((l) => l.path.toLowerCase().includes('phantomstudio'))).toBe(true);

    const orphans = await scanOrphanedLeftovers(apps, { sandboxMode: true, sandboxRoot });
    expect(orphans.some((o) => o.path.toLowerCase().includes('phantomstudio'))).toBe(true);
    expect(orphans.some((o) => o.path.toLowerCase().includes('legacyguardav'))).toBe(true);
    // Shared/system directories must never show up as orphaned app leftovers
    expect(orphans.some((o) => /\\(google|microsoft|temp|d3dscache|crashdumps)$/i.test(o.path))).toBe(
      false
    );

    // Regression (H6): scanOrphanedLeftovers must respect user whitelist
    const whitelistedOrphan = path.join(sandboxRoot, 'C_Mock', 'ProgramData', 'LegacyGuardAV');
    const filteredOrphans = await scanOrphanedLeftovers(apps, {
      sandboxMode: true,
      sandboxRoot,
      whitelist: [whitelistedOrphan],
    });
    expect(
      filteredOrphans.some((o) => o.path.toLowerCase() === whitelistedOrphan.toLowerCase())
    ).toBe(false);
  });

  it('never mismatches similar-prefix apps like "Escape from Tarkov" vs "EscapeTheBackrooms"', async () => {
    expect(extractDistinctiveWords('EscapeTheBackrooms')).toEqual(['escape', 'backrooms']);
    expect(extractDistinctiveWords('Escape from Tarkov')).toEqual(['escape', 'tarkov']);

    // Must NEVER match different games/apps sharing only one word!
    expect(
      matchFolderToApp('EscapeTheBackrooms', {
        name: 'Escape from Tarkov',
        installLocation: 'C:\\Battlestate Games\\EFT',
      })
    ).toBeNull();
    expect(
      matchFolderToApp('CallOfCthulhu', {
        name: 'Call of Duty',
        installLocation: 'D:\\Games\\Call of Duty',
      })
    ).toBeNull();
    expect(
      matchFolderToApp('DarkestDungeon', {
        name: 'Dark Souls III',
        installLocation: 'D:\\Steam\\steamapps\\common\\DARK SOULS III',
      })
    ).toBeNull();

    // True matches must succeed with high confidence
    expect(
      matchFolderToApp('EscapeFromTarkov', {
        name: 'Escape from Tarkov',
        installLocation: 'C:\\Battlestate Games\\EFT',
      })?.confidence
    ).toBe('high');
    expect(
      matchFolderToApp('EscapeTheBackrooms', {
        name: 'Escape the Backrooms',
        installLocation: 'D:\\Steam\\steamapps\\common\\EscapeTheBackrooms',
      })?.confidence
    ).toBe('high');

    // End-to-end filesystem test inside sandbox: EscapeTheBackrooms folder MUST NOT match Escape from Tarkov
    const backroomsDir = path.join(
      sandboxRoot,
      'C_Mock',
      'Users',
      'Demo',
      'AppData',
      'Local',
      'EscapeTheBackrooms'
    );
    fs.mkdirSync(backroomsDir, { recursive: true });
    fs.writeFileSync(path.join(backroomsDir, 'save.dat'), 'real-save-data', 'utf8');
    try {
      const tarkovGhost = {
        id: 'ghost-tarkov',
        name: 'Escape from Tarkov',
        publisher: 'Battlestate Games',
        version: '0.15',
        installDate: '2025-01-01',
        installLocation: path.join(sandboxRoot, 'C_Mock', 'Battlestate Games', 'EFT'),
        drive: 'C:',
        uninstallString: '',
        sizeBytes: 0,
        sizeSource: 'unknown' as const,
        source: 'sandbox_mock' as const,
        health: 'ghost' as const,
        healthEvidenceZh: '',
        healthEvidenceEn: '',
      };
      const found = await scanAppFileLeftovers(tarkovGhost, { sandboxMode: true, sandboxRoot });
      expect(found.some((f) => f.path.toLowerCase().includes('escapethebackrooms'))).toBe(false);
    } finally {
      fs.rmSync(backroomsDir, { recursive: true, force: true });
    }
  });

  it('validates Ghost Uninstall registry allowlist strictly and enforces mandatory .reg backup & restore', async () => {
    // Allowlisted single Uninstall subkeys -> valid
    expect(
      validateGhostUninstallKey(
        'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OldApp'
      ).valid
    ).toBe(true);
    expect(
      validateGhostUninstallKey(
        'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OldApp32'
      ).valid
    ).toBe(true);
    expect(
      validateGhostUninstallKey(
        'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\UserApp'
      ).valid
    ).toBe(true);

    // Forbidden targets MUST be blocked: Uninstall root, nested keys, SYSTEM hive, HKCR, wildcards
    expect(
      validateGhostUninstallKey('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall')
        .valid
    ).toBe(false);
    expect(
      validateGhostUninstallKey(
        'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\App\\Nested'
      ).valid
    ).toBe(false);
    expect(validateGhostUninstallKey('HKLM\\SYSTEM\\CurrentControlSet\\Services').valid).toBe(
      false
    );
    expect(validateGhostUninstallKey('HKEY_CLASSES_ROOT\\.exe').valid).toBe(false);
    expect(
      validateGhostUninstallKey(
        'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
      ).valid
    ).toBe(false);

    // End-to-end Sandbox Ghost Removal -> .reg Backup -> One-Click Restore cycle (zero host registry touch!)
    const appsBefore = await listInstalledApps({ sandboxMode: true, sandboxRoot });
    const ghostApp = appsBefore.find((a) => a.id === 'mock-ghost-phantom')!;
    const healthyApp = appsBefore.find((a) => a.id === 'mock-aurora-code')!;
    const auditDir = path.join(sandboxRoot, '.ghost-test-audit');
    const regBackupDir = path.join(sandboxRoot, '.ghost-test-reg-backups');
    const auditLogger = new AuditLogger(auditDir);

    // Refuses removing healthy apps!
    const healthyAttempt = await removeGhostUninstallEntry(healthyApp, {
      confirmedByUser: true,
      sandboxMode: true,
      sandboxRoot,
      regBackupDir,
      auditLogger,
    });
    expect(healthyAttempt.success).toBe(false);

    // Removes ghost entry with .reg backup
    const removeRes = await removeGhostUninstallEntry(ghostApp, {
      confirmedByUser: true,
      sandboxMode: true,
      sandboxRoot,
      regBackupDir,
      auditLogger,
    });
    expect(removeRes.success).toBe(true);
    expect(removeRes.backupPath && fs.existsSync(removeRes.backupPath)).toBe(true);

    const appsAfterRemove = await listInstalledApps({ sandboxMode: true, sandboxRoot });
    expect(appsAfterRemove.some((a) => a.id === 'mock-ghost-phantom')).toBe(false);

    // Restore from Audit Log restores the ghost entry cleanly back into sandbox!
    const restoreService = new RestoreService({
      auditLogger,
      allowedVaultDirs: [regBackupDir],
      sandboxMode: true,
      sandboxRoot,
    });
    const restoreRes = await restoreService.restoreByRecordId(removeRes.recordId!);
    expect(restoreRes.success).toBe(true);

    const appsAfterRestore = await listInstalledApps({ sandboxMode: true, sandboxRoot });
    expect(appsAfterRestore.some((a) => a.id === 'mock-ghost-phantom')).toBe(true);

    // Production regRunner safety test: if reg export fails, reg delete MUST NOT be invoked!
    const regMock = async (args: string[]) => {
      if (args[0] === 'export') throw new Error('Export failed');
      throw new Error('reg delete must never run after export failure');
    };
    const aborted = await removeGhostUninstallEntry(
      { ...ghostApp, source: 'win32_hkcu' },
      {
        confirmedByUser: true,
        sandboxMode: false,
        regBackupDir,
        auditLogger,
        regRunner: regMock,
      }
    );
    expect(aborted.success).toBe(false);
    expect(aborted.message).toMatch(/备份失败/);
  });

  it('confines registry operations strictly to the allowlisted ghostEntryManager module', () => {
    const srcDir = path.resolve(__dirname, '../src');
    const forbiddenRegistryWritePatterns = [
      /\breg\s+(?:delete|add|import)\b/i,
      /\bRemove-ItemProperty\b/i,
      /\bSet-ItemProperty\b/i,
      /\bNew-ItemProperty\b/i,
      /Remove-Item\s+.*HK(?:LM|CU|CR|U):/i,
    ];

    const stack = [srcDir];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) {
          if (entry.name === 'ghostEntryManager.ts') continue; // Single audited allowlisted module
          const content = fs.readFileSync(full, 'utf8');
          for (const pat of forbiddenRegistryWritePatterns) {
            expect(pat.test(content), `Forbidden registry write pattern ${pat} found in ${full}`).toBe(
              false
            );
          }
        }
      }
    }
  });
});
