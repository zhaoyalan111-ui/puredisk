import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PathSafetyGuard } from '@core/safety/pathGuard';

describe('PathSafetyGuard security invariants', () => {
  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-guard-test-'));
  const sandboxRoot = path.join(tempBase, 'sandbox');
  const outsideFile = path.join(tempBase, 'outside-secret.txt');

  beforeAll(() => {
    fs.mkdirSync(path.join(sandboxRoot, 'C_Mock', 'Users', 'Demo', 'AppData', 'Local', 'Temp'), {
      recursive: true,
    });
    fs.mkdirSync(path.join(sandboxRoot, 'C_Mock', 'Windows', 'System32'), { recursive: true });
    fs.writeFileSync(outsideFile, 'do-not-delete', 'utf8');
  });

  afterAll(() => {
    fs.rmSync(tempBase, { recursive: true, force: true });
  });

  it('blocks drive roots, empty paths, wildcards, and UNC/device paths', () => {
    const guard = new PathSafetyGuard({ userProfileDir: 'C:\\Users\\TestUser' });

    expect(guard.evaluate('').allowed).toBe(false);
    expect(guard.evaluate('C:\\').reasonCode).toBe('DRIVE_ROOT');
    expect(guard.evaluate('D:').reasonCode).toBe('DRIVE_ROOT');
    expect(guard.evaluate('E:\\').reasonCode).toBe('DRIVE_ROOT');
    expect(guard.evaluate('C:\\Temp\\*.tmp').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('\\\\server\\share\\file.txt').reasonCode).toBe('DEVICE_OR_UNC_PATH');
    expect(guard.evaluate('\\\\.\\PhysicalDrive0').reasonCode).toBe('DEVICE_OR_UNC_PATH');
  });

  it('blocks critical Windows OS directories and kernel files', () => {
    const guard = new PathSafetyGuard({ userProfileDir: 'C:\\Users\\TestUser' });

    expect(guard.evaluate('C:\\Windows').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\Windows\\System32\\cmd.exe').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\Windows\\WinSxS\\manifest.cat').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\pagefile.sys').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\hiberfil.sys').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\Program Files').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\ProgramData\\Microsoft\\Windows\\Start Menu').reasonCode).toBe(
      'SYSTEM_PROTECTED'
    );
  });

  it('blocks personal folders, browser passwords, SSH keys, and git metadata', () => {
    const guard = new PathSafetyGuard({ userProfileDir: 'C:\\Users\\TestUser' });

    expect(guard.evaluate('C:\\Users\\TestUser').reasonCode).toBe('PERSONAL_DATA_PROTECTED');
    expect(guard.evaluate('C:\\Users\\TestUser\\Documents').reasonCode).toBe('PERSONAL_DATA_PROTECTED');
    expect(guard.evaluate('C:\\Users\\TestUser\\Documents\\report.docx').reasonCode).toBe(
      'PERSONAL_DATA_PROTECTED'
    );
    expect(guard.evaluate('C:\\Users\\TestUser\\.ssh\\id_ed25519').reasonCode).toBe(
      'CREDENTIAL_OR_VCS_PROTECTED'
    );
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Login Data')
        .reasonCode
    ).toBe('CREDENTIAL_OR_VCS_PROTECTED');
    expect(guard.evaluate('D:\\Projects\\MyApp\\.git\\HEAD').reasonCode).toBe(
      'CREDENTIAL_OR_VCS_PROTECTED'
    );
    expect(guard.evaluate('D:\\Vault\\passwords.kdbx').reasonCode).toBe(
      'CREDENTIAL_OR_VCS_PROTECTED'
    );
    expect(guard.evaluate('C:\\Users\\TestUser\\Documents\\WeChat Files\\wxid\\Msg\\MSG0.db').reasonCode).toBe(
      'CREDENTIAL_OR_VCS_PROTECTED'
    );
  });

  it('allows legitimate browser/temp caches while enforcing whitelist', () => {
    const cacheFile = 'C:\\Users\\TestUser\\AppData\\Local\\Temp\\installer.tmp';
    const chromeCache =
      'C:\\Users\\TestUser\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache\\Cache_Data\\f_01';

    const guard = new PathSafetyGuard({
      userProfileDir: 'C:\\Users\\TestUser',
      whitelist: ['C:\\Users\\TestUser\\AppData\\Local\\Temp\\keep-me'],
    });

    expect(guard.evaluate(cacheFile).allowed).toBe(true);
    expect(guard.evaluate(chromeCache).allowed).toBe(true);
    expect(guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Temp\\keep-me\\a.tmp').reasonCode).toBe(
      'USER_WHITELISTED'
    );
  });

  it('enforces hard sandbox jail and blocks symlink escapes', () => {
    const guard = new PathSafetyGuard({
      sandboxRoots: [sandboxRoot],
      userProfileDir: path.join(sandboxRoot, 'C_Mock', 'Users', 'Demo'),
    });

    // Inside sandbox temp -> allowed
    const allowedTemp = path.join(
      sandboxRoot,
      'C_Mock',
      'Users',
      'Demo',
      'AppData',
      'Local',
      'Temp',
      'ok.tmp'
    );
    expect(guard.evaluate(allowedTemp).allowed).toBe(true);

    // Outside sandbox -> hard blocked
    expect(guard.evaluate(outsideFile).reasonCode).toBe('OUTSIDE_SANDBOX');
    expect(guard.evaluate('C:\\Temp\\anything.tmp').reasonCode).toBe('OUTSIDE_SANDBOX');

    // Protected path even inside mock sandbox -> blocked
    const mockSys32 = path.join(sandboxRoot, 'C_Mock', 'Windows', 'System32', 'ntoskrnl.exe');
    expect(guard.evaluate(mockSys32).reasonCode).toBe('SYSTEM_PROTECTED');

    // Directory junction pointing outside sandbox -> blocked as SYMLINK_ESCAPE (both leaf AND child inside junction!)
    const junctionDir = path.join(
      sandboxRoot,
      'C_Mock',
      'Users',
      'Demo',
      'AppData',
      'Local',
      'Temp',
      'escape_link'
    );
    try {
      fs.symlinkSync(tempBase, junctionDir, 'junction');
      expect(guard.evaluate(junctionDir).reasonCode).toBe('SYMLINK_ESCAPE');
      // Critical regression (C1): file inside an ancestor junction MUST also be blocked!
      expect(guard.evaluate(path.join(junctionDir, 'outside-secret.txt')).reasonCode).toBe(
        'SYMLINK_ESCAPE'
      );
    } finally {
      if (fs.existsSync(junctionDir)) fs.rmSync(junctionDir, { recursive: true, force: true });
    }
  });

  it('blocks NTFS ADS, trailing dots/spaces, relative paths, reserved names, and protected parent containers (C1)', () => {
    const guard = new PathSafetyGuard({ userProfileDir: 'C:\\Users\\TestUser' });

    // NTFS Alternate Data Streams
    expect(guard.evaluate('C:\\pagefile.sys:$DATA').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\Windows\\System32::$INDEX_ALLOCATION').reasonCode).toBe('INVALID_PATH');
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Login Data:$DATA')
        .reasonCode
    ).toBe('INVALID_PATH');

    // NTFS trailing dot / space obfuscation
    expect(guard.evaluate('C:\\Windows\\System32.\\cmd.exe').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\Windows .\\System32\\cmd.exe').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\pagefile.sys.').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\Users\\TestUser\\Documents.\\tax.pdf').reasonCode).toBe('INVALID_PATH');

    // Relative, drive-relative, and reserved device names
    expect(guard.evaluate('..\\Windows\\System32').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:Windows\\System32').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\Temp\\..\\Windows\\System32').reasonCode).toBe('INVALID_PATH');
    expect(guard.evaluate('C:\\Temp\\CON').reasonCode).toBe('DEVICE_OR_UNC_PATH');
    expect(guard.evaluate('C:\\Temp\\NUL.txt').reasonCode).toBe('DEVICE_OR_UNC_PATH');

    // Protected ancestor containers, other users, browser Local State & Firefox cookies, PureDisk vault
    expect(guard.evaluate('C:\\Users\\TestUser\\AppData').reasonCode).toBe('PERSONAL_DATA_PROTECTED');
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Google\\Chrome\\User Data\\Default')
        .reasonCode
    ).toBe('PERSONAL_DATA_PROTECTED');
    expect(guard.evaluate('C:\\ProgramData\\Microsoft').reasonCode).toBe('SYSTEM_PROTECTED');
    expect(guard.evaluate('C:\\Users\\AnotherPerson\\Documents\\secret.docx').reasonCode).toBe(
      'PERSONAL_DATA_PROTECTED'
    );
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Google\\Chrome\\User Data\\Local State')
        .reasonCode
    ).toBe('CREDENTIAL_OR_VCS_PROTECTED');
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles\\abc\\cookies.sqlite')
        .reasonCode
    ).toBe('CREDENTIAL_OR_VCS_PROTECTED');
    expect(guard.evaluate('C:\\Temp\\.puredisk-audit\\puredisk-audit.jsonl').reasonCode).toBe(
      'CREDENTIAL_OR_VCS_PROTECTED'
    );

    // Deleting a directory that directly houses .git must be blocked
    const repoDir = path.join(tempBase, 'repo-with-git');
    fs.mkdirSync(path.join(repoDir, '.git'), { recursive: true });
    expect(guard.evaluate(repoDir).reasonCode).toBe('CREDENTIAL_OR_VCS_PROTECTED');
  });

  it('self-protects PureDisk portable runtime extraction directory inside %TEMP% from ever being deleted', () => {
    const portableDir = 'C:\\Users\\TestUser\\AppData\\Local\\Temp\\3NpevcKVHJBKmXnObeb09zVqrJ3';
    const guard = new PathSafetyGuard({
      userProfileDir: 'C:\\Users\\TestUser',
      protectedRuntimePaths: [portableDir],
    });

    // PureDisk's own portable unpack folder and its scanWorker.cjs MUST be blocked
    expect(guard.evaluate(portableDir).reasonCode).toBe('SYSTEM_PROTECTED');
    expect(
      guard.evaluate(`${portableDir}\\resources\\app.asar.unpacked\\dist-electron\\scanWorker.cjs`)
        .reasonCode
    ).toBe('SYSTEM_PROTECTED');
    // Sibling unrelated temp files remain cleanable
    expect(
      guard.evaluate('C:\\Users\\TestUser\\AppData\\Local\\Temp\\unrelated_cache.tmp').allowed
    ).toBe(true);
  });

  it('normalizes sandbox roots against native realpath so Windows 8.3/long-path forms stay consistent', () => {
    const realSandboxRoot = fs.realpathSync.native(sandboxRoot);
    const guard = new PathSafetyGuard({
      sandboxRoots: [sandboxRoot],
      userProfileDir: path.join(sandboxRoot, 'C_Mock', 'Users', 'Demo'),
    });

    const viaRealPath = path.join(
      realSandboxRoot,
      'C_Mock',
      'Users',
      'Demo',
      'AppData',
      'Local',
      'Temp',
      'ci-runner-test.tmp'
    );
    expect(guard.evaluate(viaRealPath).allowed).toBe(true);
    expect(guard.evaluate(fs.realpathSync.native(outsideFile)).reasonCode).toBe('OUTSIDE_SANDBOX');
  });
});
