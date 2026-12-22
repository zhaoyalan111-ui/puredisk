import { parentPort, workerData } from 'node:worker_threads';
import type { InstalledApp, ScanProgressEvent } from '@shared/types';
import { PathSafetyGuard } from '@core/safety/pathGuard';
import { runSmartScan, type SmartScanOptions } from '@core/scanner/smartScanner';
import { analyzeSpace } from '@core/scanner/spaceAnalyzer';
import { findDuplicateFiles } from '@core/scanner/duplicateFinder';
import { listInstalledApps } from '@core/uninstaller/appDiscovery';
import { scanAppFileLeftovers, scanOrphanedLeftovers } from '@core/uninstaller/leftoverScanner';

export type ScanWorkerRequest =
  | {
      type: 'smart_scan';
      payload: Omit<SmartScanOptions, 'onProgress'>;
    }
  | {
      type: 'space_lens';
      payload: {
        rootPath: string;
        maxDepth: number;
        whitelist?: string[];
        protectedRuntimePaths?: string[];
        sandboxRoots?: string[];
        userProfileDir?: string;
        systemDriveRoot?: string;
      };
    }
  | {
      type: 'duplicates';
      payload: {
        rootPaths: string[];
        minSizeBytes: number;
        whitelist?: string[];
        protectedRuntimePaths?: string[];
        sandboxRoots?: string[];
        userProfileDir?: string;
        systemDriveRoot?: string;
      };
    }
  | {
      type: 'list_apps';
      payload: { sandboxMode?: boolean; sandboxRoot?: string };
    }
  | {
      type: 'app_leftovers';
      payload: {
        app: InstalledApp;
        allInstalledApps?: InstalledApp[];
        sandboxMode?: boolean;
        sandboxRoot?: string;
        whitelist?: string[];
      };
    }
  | {
      type: 'orphaned_leftovers';
      payload: {
        apps: InstalledApp[];
        sandboxMode?: boolean;
        sandboxRoot?: string;
        whitelist?: string[];
      };
    };

async function run(): Promise<void> {
  const req = workerData as ScanWorkerRequest;
  let lastProgressSent = 0;

  const emitProgress = (event: ScanProgressEvent) => {
    const now = Date.now();
    if (now - lastProgressSent < 120) return;
    lastProgressSent = now;
    parentPort?.postMessage({ kind: 'progress', event });
  };

  try {
    let data: unknown;
    switch (req.type) {
      case 'smart_scan': {
        data = await runSmartScan({
          ...req.payload,
          onProgress: emitProgress,
        });
        break;
      }
      case 'space_lens': {
        const guard = new PathSafetyGuard({
          whitelist: req.payload.whitelist,
          protectedRuntimePaths: req.payload.protectedRuntimePaths,
          sandboxRoots: req.payload.sandboxRoots,
          userProfileDir: req.payload.userProfileDir,
          systemDriveRoot: req.payload.systemDriveRoot,
        });
        data = await analyzeSpace(req.payload.rootPath, {
          maxDepth: req.payload.maxDepth,
          guard,
        });
        break;
      }
      case 'duplicates': {
        const guard = new PathSafetyGuard({
          whitelist: req.payload.whitelist,
          protectedRuntimePaths: req.payload.protectedRuntimePaths,
          sandboxRoots: req.payload.sandboxRoots,
          userProfileDir: req.payload.userProfileDir,
          systemDriveRoot: req.payload.systemDriveRoot,
        });
        data = await findDuplicateFiles(req.payload.rootPaths, {
          minSizeBytes: req.payload.minSizeBytes,
          guard,
        });
        break;
      }
      case 'list_apps': {
        data = await listInstalledApps(req.payload);
        break;
      }
      case 'app_leftovers': {
        data = await scanAppFileLeftovers(req.payload.app, {
          allInstalledApps: req.payload.allInstalledApps,
          sandboxMode: req.payload.sandboxMode,
          sandboxRoot: req.payload.sandboxRoot,
          whitelist: req.payload.whitelist,
        });
        break;
      }
      case 'orphaned_leftovers': {
        data = await scanOrphanedLeftovers(req.payload.apps, {
          sandboxMode: req.payload.sandboxMode,
          sandboxRoot: req.payload.sandboxRoot,
          whitelist: req.payload.whitelist,
        });
        break;
      }
      default:
        throw new Error('Unknown worker task type');
    }

    parentPort?.postMessage({ kind: 'result', data });
  } catch (err) {
    parentPort?.postMessage({
      kind: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

void run();
