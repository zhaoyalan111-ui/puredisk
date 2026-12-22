import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveRelaunchTarget } from '@core/system/elevation';

describe('UAC elevation target resolution (Portable vs Installed)', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-elev-test-'));
  const fakePortableExe = path.join(tempDir, 'PureDisk-1.0.0-Portable-x64.exe');
  const fakeTempExtractedExe = path.join(tempDir, 'temp-unpacked', 'PureDisk.exe');

  beforeAll(() => {
    fs.mkdirSync(path.dirname(fakeTempExtractedExe), { recursive: true });
    fs.writeFileSync(fakePortableExe, 'portable-stub');
    fs.writeFileSync(fakeTempExtractedExe, 'extracted-bin');
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('prefers PORTABLE_EXECUTABLE_FILE and PORTABLE_EXECUTABLE_DIR over temporary extracted process.execPath', () => {
    const target = resolveRelaunchTarget(fakeTempExtractedExe, {
      PORTABLE_EXECUTABLE_FILE: fakePortableExe,
      PORTABLE_EXECUTABLE_DIR: tempDir,
    });

    expect(target.isPortableWrapper).toBe(true);
    expect(target.execPath).toBe(fakePortableExe);
    expect(target.workingDirectory).toBe(tempDir);
  });

  it('falls back to installed execPath and its parent directory when not running as portable wrapper', () => {
    const target = resolveRelaunchTarget(fakeTempExtractedExe, {});
    expect(target.isPortableWrapper).toBe(false);
    expect(target.execPath).toBe(fakeTempExtractedExe);
    expect(target.workingDirectory).toBe(path.dirname(fakeTempExtractedExe));
  });
});
