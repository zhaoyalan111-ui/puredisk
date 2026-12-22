import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findDuplicateFiles } from '@core/scanner/duplicateFinder';
import { PathSafetyGuard } from '@core/safety/pathGuard';

describe('DuplicateFinder 3-stage exact SHA-256 verification', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-dup-test-'));

  beforeAll(() => {
    fs.mkdirSync(path.join(tempRoot, 'dirA'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'dirB'), { recursive: true });

    // True duplicates (100 KB identical)
    const identical = Buffer.alloc(100 * 1024, 0x41);
    fs.writeFileSync(path.join(tempRoot, 'dirA', 'original.bin'), identical);
    fs.writeFileSync(path.join(tempRoot, 'dirB', 'copy.bin'), identical);

    // Same size AND same 8KB head + 8KB tail, but 1 single differing byte in the middle (must NOT match!)
    const fakeMatchA = Buffer.alloc(40 * 1024, 0x55);
    const fakeMatchB = Buffer.alloc(40 * 1024, 0x55);
    fakeMatchB[20 * 1024] = 0x99;
    fs.writeFileSync(path.join(tempRoot, 'dirA', 'almost-same-a.bin'), fakeMatchA);
    fs.writeFileSync(path.join(tempRoot, 'dirB', 'almost-same-b.bin'), fakeMatchB);
  });

  afterAll(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('finds exact duplicates, rejects middle-byte collisions, and marks exactly one original to keep', async () => {
    const guard = new PathSafetyGuard({ sandboxRoots: [tempRoot] });
    const res = await findDuplicateFiles([tempRoot], { minSizeBytes: 1024, guard });

    expect(res.totalGroups).toBe(1);
    expect(res.totalDuplicateFiles).toBe(1);
    expect(res.totalWastedBytes).toBe(100 * 1024);

    const group = res.groups[0];
    expect(group.files.length).toBe(2);
    const kept = group.files.filter((f) => f.recommendedKeep);
    expect(kept.length).toBe(1);

    // Regression (M2): overlapping roots must never pair a file with itself
    const overlapping = await findDuplicateFiles([tempRoot, path.join(tempRoot, 'dirA')], {
      minSizeBytes: 1024,
      guard,
    });
    expect(overlapping.totalGroups).toBe(1);
    expect(overlapping.groups[0].files.length).toBe(2);
  });
});
