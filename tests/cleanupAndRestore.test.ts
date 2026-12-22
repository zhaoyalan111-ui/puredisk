import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertSafeSandboxRoot, createMockSandbox } from '@core/sandbox/mockSandbox';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { AuditLogger } from '@core/cleaner/auditLogger';
import { CleanupExecutor } from '@core/cleaner/cleanupExecutor';
import { RestoreService } from '@core/cleaner/restoreService';

describe('CleanupExecutor, AuditLogger, and RestoreService (sandbox only)', () => {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-clean-test-'));
  let cRoot: string;
  let auditDir: string;
  let quarantineDir: string;

  beforeEach(() => {
    createMockSandbox(sandboxRoot);
    cRoot = path.join(sandboxRoot, 'C_Mock');
    auditDir = path.join(sandboxRoot, '.audit');
    quarantineDir = path.join(sandboxRoot, '.quarantine');
  });

  afterAll(() => {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });

  function buildExecutor(trashMock = vi.fn(async () => {})) {
    const guard = new PathSafetyGuard({
      sandboxRoots: [sandboxRoot],
      userProfileDir: path.join(cRoot, 'Users', 'Demo'),
    });
    const auditLogger = new AuditLogger(auditDir);
    const executor = new CleanupExecutor({
      guard,
      auditLogger,
      quarantineDir,
      trashHandler: trashMock,
    });
    const restoreService = new RestoreService(auditLogger);
    return { guard, auditLogger, executor, restoreService, trashMock };
  }

  it('refuses unconfirmed cleanup calls', async () => {
    const { executor } = buildExecutor();
    await expect(
      executor.execute({
        confirmedByUser: false,
        mode: 'quarantine',
        items: [],
      })
    ).rejects.toThrow(/confirmation is required/i);
  });

  it('supports Dry-Run mode with zero disk changes', async () => {
    const { executor, auditLogger } = buildExecutor();
    const target = path.join(cRoot, 'Users', 'Demo', 'AppData', 'Local', 'Temp', 'installer_unpack.tmp');
    expect(fs.existsSync(target)).toBe(true);

    const res = await executor.execute({
      confirmedByUser: true,
      mode: 'dry_run',
      items: [
        {
          path: target,
          name: 'installer_unpack.tmp',
          sizeBytes: fs.statSync(target).size,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });

    expect(res.succeededCount).toBe(1);
    expect(res.outcomes[0].status).toBe('simulated');
    expect(fs.existsSync(target)).toBe(true);
    expect(auditLogger.list()[0].action).toBe('dry_run');
  });

  it('blocks protected OS and credential paths even if caller mislabels riskLevel as safe', async () => {
    const { executor } = buildExecutor();
    const kernel = path.join(cRoot, 'Windows', 'System32', 'ntoskrnl.exe');
    const loginData = path.join(
      cRoot,
      'Users',
      'Demo',
      'AppData',
      'Local',
      'Google',
      'Chrome',
      'User Data',
      'Default',
      'Login Data'
    );

    const res = await executor.execute({
      confirmedByUser: true,
      mode: 'quarantine',
      items: [
        { path: kernel, name: 'ntoskrnl.exe', sizeBytes: 1024, riskLevel: 'safe', category: 'system_temp' },
        { path: loginData, name: 'Login Data', sizeBytes: 1024, riskLevel: 'safe', category: 'browser_cache' },
      ],
    });

    expect(res.blockedCount).toBe(2);
    expect(res.succeededCount).toBe(0);
    expect(fs.existsSync(kernel)).toBe(true);
    expect(fs.existsSync(loginData)).toBe(true);
  });

  it('deletes safely to Quarantine and restores byte-for-byte via RestoreService', async () => {
    const { executor, auditLogger, restoreService } = buildExecutor();
    const target = path.join(cRoot, 'Users', 'Demo', 'AppData', 'Local', 'Temp', 'preview_render.tmp');
    const originalBytes = fs.readFileSync(target);

    const cleanRes = await executor.execute({
      confirmedByUser: true,
      mode: 'quarantine',
      items: [
        {
          path: target,
          name: 'preview_render.tmp',
          sizeBytes: originalBytes.length,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });

    expect(cleanRes.succeededCount).toBe(1);
    expect(fs.existsSync(target)).toBe(false);

    const recordId = cleanRes.outcomes[0].recordId;
    const restoreRes = await restoreService.restoreByRecordId(recordId);
    expect(restoreRes.success).toBe(true);
    expect(fs.existsSync(target)).toBe(true);
    expect(fs.readFileSync(target).equals(originalBytes)).toBe(true);

    // Calling restore a second time is rejected safely
    const secondRestore = await restoreService.restoreByRecordId(recordId);
    expect(secondRestore.success).toBe(false);

    const logs = auditLogger.list();
    expect(logs.some((l) => l.action === 'restore' && l.status === 'completed')).toBe(true);
  });

  it('routes default recycle_bin mode to injected trashHandler without touching host bin during tests', async () => {
    const trashMock = vi.fn(async (p: string) => {
      fs.rmSync(p, { force: true });
    });
    const { executor, auditLogger } = buildExecutor(trashMock);
    const target = path.join(cRoot, 'Users', 'Demo', 'AppData', 'Local', 'Temp', 'installer_unpack.tmp');
    const expectedResolvedTarget = fs.realpathSync.native(target);

    const res = await executor.execute({
      confirmedByUser: true,
      mode: 'recycle_bin',
      items: [
        {
          path: target,
          name: 'installer_unpack.tmp',
          sizeBytes: 1024,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });

    expect(res.succeededCount).toBe(1);
    expect(trashMock).toHaveBeenCalledTimes(1);
    expect(trashMock).toHaveBeenCalledWith(expectedResolvedTarget);
    expect(auditLogger.list()[0].mode).toBe('recycle_bin');
    expect(auditLogger.list()[0].restorable).toBe(true);
  });

  it('isolates Sandbox recycle_bin into sandboxBinDir without invoking host trashHandler (C4) and restores cleanly', async () => {
    const hostTrashMock = vi.fn(async () => {});
    const sandboxBinDir = path.join(sandboxRoot, '.puredisk-sandbox-bin');
    const guard = new PathSafetyGuard({
      sandboxRoots: [sandboxRoot],
      userProfileDir: path.join(cRoot, 'Users', 'Demo'),
    });
    const auditLogger = new AuditLogger(auditDir);
    const executor = new CleanupExecutor({
      guard,
      auditLogger,
      quarantineDir,
      sandboxBinDir,
      trashHandler: hostTrashMock,
    });
    const restoreService = new RestoreService({
      auditLogger,
      guard,
      allowedVaultDirs: [quarantineDir, sandboxBinDir],
    });

    const target = path.join(cRoot, 'Users', 'Demo', 'AppData', 'Local', 'Temp', 'installer_unpack.tmp');
    const expected = fs.readFileSync(target);

    const res = await executor.execute({
      confirmedByUser: true,
      mode: 'recycle_bin',
      items: [
        {
          path: target,
          name: 'installer_unpack.tmp',
          sizeBytes: expected.length,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });

    expect(res.succeededCount).toBe(1);
    expect(hostTrashMock).not.toHaveBeenCalled();
    expect(fs.existsSync(target)).toBe(false);

    const restored = await restoreService.restoreByRecordId(res.outcomes[0].recordId);
    expect(restored.success).toBe(true);
    expect(fs.readFileSync(target).equals(expected)).toBe(true);
  });

  it('blocks personal documents even if caller passes category large_files (H1), rejects invalid mode, and blocks unsafe sandbox root (C3)', async () => {
    const { executor } = buildExecutor();
    const doc = path.join(cRoot, 'Users', 'Demo', 'Documents', 'Annual_Tax_Report_2025.pdf');

    const res = await executor.execute({
      confirmedByUser: true,
      mode: 'quarantine',
      items: [
        {
          path: doc,
          name: 'Annual_Tax_Report_2025.pdf',
          sizeBytes: fs.statSync(doc).size,
          riskLevel: 'caution',
          category: 'large_files',
        },
      ],
    });
    expect(res.blockedCount).toBe(1);
    expect(fs.existsSync(doc)).toBe(true);

    await expect(
      executor.execute({
        confirmedByUser: true,
        mode: 'permanent_shred' as unknown as 'recycle_bin',
        items: [],
      })
    ).rejects.toThrow(/unsupported deletion mode/i);

    expect(() => assertSafeSandboxRoot('C:\\Users\\TestUser\\Documents')).toThrow(
      /outside system temp directory/i
    );
  });

  it('recycles unlocked files inside a partially locked directory and classifies EBUSY/EPERM errors clearly', async () => {
    const cacheDir = path.join(cRoot, 'Users', 'Demo', 'AppData', 'Local', 'Temp', 'locked-dir-test');
    fs.mkdirSync(cacheDir, { recursive: true });
    const unlockedFile = path.join(cacheDir, 'unlocked.tmp');
    const lockedFile = path.join(cacheDir, 'in-use.tmp');
    fs.writeFileSync(unlockedFile, Buffer.alloc(4096, 1));
    fs.writeFileSync(lockedFile, Buffer.alloc(2048, 2));

    const partialTrashMock = vi.fn(async (p: string) => {
      if (p.toLowerCase() === cacheDir.toLowerCase() || p.toLowerCase().endsWith('in-use.tmp')) {
        const err = new Error('EBUSY: resource busy or locked') as NodeJS.ErrnoException;
        err.code = 'EBUSY';
        throw err;
      }
      fs.rmSync(p, { force: true });
    });

    const { executor } = buildExecutor(partialTrashMock);
    const partialRes = await executor.execute({
      confirmedByUser: true,
      mode: 'recycle_bin',
      items: [
        {
          path: cacheDir,
          name: 'locked-dir-test',
          sizeBytes: 6144,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });

    expect(partialRes.partialCount).toBe(1);
    expect(partialRes.succeededCount).toBe(1);
    expect(partialRes.lockedCount).toBe(1);
    expect(partialRes.reclaimedBytes).toBe(4096);
    expect(fs.existsSync(unlockedFile)).toBe(false);
    expect(fs.existsSync(lockedFile)).toBe(true);

    // EPERM error should surface elevationNeededCount cleanly
    const permTrashMock = vi.fn(async () => {
      const err = new Error('EPERM: operation not permitted') as NodeJS.ErrnoException;
      err.code = 'EPERM';
      throw err;
    });
    const { executor: permExec } = buildExecutor(permTrashMock);
    const permRes = await permExec.execute({
      confirmedByUser: true,
      mode: 'recycle_bin',
      items: [
        {
          path: lockedFile,
          name: 'in-use.tmp',
          sizeBytes: 2048,
          riskLevel: 'safe',
          category: 'system_temp',
        },
      ],
    });
    expect(permRes.failedCount).toBe(1);
    expect(permRes.elevationNeededCount).toBe(1);
    expect(permRes.outcomes[0].errorCode).toBe('ELEVATION_REQUIRED');
  });
});
