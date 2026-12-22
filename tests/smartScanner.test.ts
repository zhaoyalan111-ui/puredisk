import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMockSandbox } from '@core/sandbox/mockSandbox';
import { runSmartScan } from '@core/scanner/smartScanner';

describe('SmartScanner multi-drive tri-zone classification (sandbox only)', () => {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'puredisk-scan-test-'));

  beforeAll(() => {
    createMockSandbox(sandboxRoot);
  });

  afterAll(() => {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });

  it('classifies C/D/E mock drives into Safe, Caution, and Protected zones without mutating files', async () => {
    const result = await runSmartScan({
      sandboxMode: true,
      sandboxRoot,
      includeLargeFiles: true,
      includeDevJunk: true,
    });

    expect(result.sandboxMode).toBe(true);
    expect(result.drives).toEqual(['C:', 'D:', 'E:']);

    // Safe items should include caches & temp files
    expect(result.safeItems.length).toBeGreaterThanOrEqual(6);
    expect(result.safeItems.some((i) => i.category === 'browser_cache')).toBe(true);
    expect(result.safeItems.some((i) => i.category === 'system_temp')).toBe(true);
    expect(result.safeItems.some((i) => i.category === 'shader_cache')).toBe(true);

    // Safe & Caution zones MUST NEVER include protected credentials or kernel files
    const allCleanable = [...result.safeItems, ...result.cautionItems];
    expect(allCleanable.some((i) => i.path.toLowerCase().includes('login data'))).toBe(false);
    expect(allCleanable.some((i) => i.path.toLowerCase().includes('ntoskrnl.exe'))).toBe(false);
    expect(allCleanable.some((i) => i.path.toLowerCase().includes('id_ed25519'))).toBe(false);
    expect(allCleanable.some((i) => i.path.toLowerCase().includes('annual_tax_report'))).toBe(false);

    // Caution items should detect dormant node_modules, __pycache__, Rust target, and large files across D/E
    expect(result.cautionItems.some((i) => i.ruleId === 'dev-dormant-node-modules')).toBe(true);
    expect(result.cautionItems.some((i) => i.ruleId === 'dev-pycache')).toBe(true);
    expect(result.cautionItems.some((i) => i.ruleId === 'dev-rust-target')).toBe(true);
    expect(result.cautionItems.some((i) => i.fileTypeTag === 'video')).toBe(true);
    expect(result.cautionItems.some((i) => i.fileTypeTag === 'disk_image')).toBe(true);
    expect(result.cautionItems.some((i) => i.fileTypeTag === 'model_data')).toBe(true);

    // Smart Verdict Advisor checks for non-technical users:
    const oldInstaller = result.cautionItems.find((i) => i.name === 'StudioSetup_v4.2_Old.exe');
    expect(oldInstaller?.verdict).toBe('recommend_clean');
    expect(oldInstaller?.impactZh).toBeTruthy();

    // Already-extracted zip (sibling folder Design_Assets_Bundle/ exists) -> recommend_clean!
    const extractedZip = result.cautionItems.find((i) => i.name === 'Design_Assets_Bundle.zip');
    expect(extractedZip?.verdict).toBe('recommend_clean');

    // Personal video -> proactively tagged recommend_keep so non-tech users never delete by mistake
    const videoFile = result.cautionItems.find((i) => i.name === 'Product_Launch_4K_Cut.mp4');
    expect(videoFile?.verdict).toBe('recommend_keep');

    // Protected showcase should be strictly read-only and never selected by default
    expect(result.protectedItems.length).toBeGreaterThanOrEqual(4);
    expect(result.protectedItems.every((i) => i.riskLevel === 'protected' && !i.selectedByDefault)).toBe(
      true
    );
  });

  it('respects custom user whitelist exclusions', async () => {
    const whitelisted = path.join(sandboxRoot, 'D_Mock', 'Projects', 'LegacyDashboard', 'node_modules');
    const result = await runSmartScan({
      sandboxMode: true,
      sandboxRoot,
      whitelist: [whitelisted],
    });

    expect(
      result.cautionItems.some((i) => i.path.toLowerCase() === whitelisted.toLowerCase())
    ).toBe(false);
  });

  it('respects single-drive scoping (M1) and fresh lockfile activity on node_modules (M4)', async () => {
    // Scanning ONLY D: must not emit C: safe temp rules
    const dOnly = await runSmartScan({
      sandboxMode: true,
      sandboxRoot,
      drives: ['D:'],
    });
    expect(dOnly.safeItems.length).toBe(0);
    expect(dOnly.cautionItems.every((i) => i.drive === 'D:')).toBe(true);

    // Adding a fresh package-lock.json marks the project as active (not dormant)
    const lockPath = path.join(sandboxRoot, 'D_Mock', 'Projects', 'LegacyDashboard', 'package-lock.json');
    fs.writeFileSync(lockPath, '{}', 'utf8');
    try {
      const afterActive = await runSmartScan({
        sandboxMode: true,
        sandboxRoot,
        drives: ['D:'],
      });
      expect(afterActive.cautionItems.some((i) => i.ruleId === 'dev-dormant-node-modules')).toBe(false);
    } finally {
      fs.rmSync(lockPath, { force: true });
    }
  });
});
