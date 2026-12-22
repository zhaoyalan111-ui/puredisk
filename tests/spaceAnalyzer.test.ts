import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMockSandbox } from '@core/sandbox/mockSandbox';
import { analyzeSpace } from '@core/scanner/spaceAnalyzer';
import { PathSafetyGuard } from '@core/safety/pathGuard';

describe('SpaceAnalyzer hierarchical roll-up and protection markers', () => {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-space-test-'));

  beforeAll(() => {
    createMockSandbox(sandboxRoot);
  });

  afterAll(() => {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });

  it('aggregates mock drive sizes descending and flags protected directories', async () => {
    const cRoot = path.join(sandboxRoot, 'C_Mock');
    const guard = new PathSafetyGuard({
      sandboxRoots: [sandboxRoot],
      userProfileDir: path.join(cRoot, 'Users', 'Demo'),
    });

    const tree = await analyzeSpace(cRoot, { maxDepth: 3, guard });
    expect(tree.sizeBytes).toBeGreaterThan(0);
    expect(tree.children && tree.children.length > 0).toBe(true);

    // Verify descending sort
    for (let i = 1; i < (tree.children?.length ?? 0); i++) {
      expect(tree.children![i - 1].sizeBytes).toBeGreaterThanOrEqual(tree.children![i].sizeBytes);
    }

    const winNode = tree.children?.find((c) => c.name.toLowerCase() === 'windows');
    expect(winNode?.isProtected).toBe(true);
    const pagefile = tree.children?.find((c) => c.name.toLowerCase() === 'pagefile.sys');
    expect(pagefile?.isProtected).toBe(true);
  });
});
