import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ScanProgressEvent } from '@shared/types';
import type { ScanWorkerRequest } from '@core/workers/scanWorker';

function resolveWorkerScriptPath(overridePath?: string): string {
  if (overridePath) return overridePath;
  const candidate = path.join(__dirname, 'scanWorker.cjs');
  // In packaged Electron ASAR builds, Node worker_threads must load from app.asar.unpacked
  const unpacked = candidate.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
  if (unpacked !== candidate && fs.existsSync(unpacked)) {
    return unpacked;
  }
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  // Dev / screenshot runner fallback where __dirname may be in temp
  const distCandidate = path.resolve(process.cwd(), 'dist-electron', 'scanWorker.cjs');
  return distCandidate;
}

/**
 * Runs CPU/I/O-intensive filesystem & app scans in isolated Node.js worker_threads so the
 * Electron main process event loop stays 100% responsive (zero "Not Responding" freezes)
 * and supports instant cancellation.
 */
export class ScanWorkerManager {
  private readonly workerScriptPath: string;
  private readonly activeWorkers = new Map<string, Worker>();

  constructor(workerScriptPath?: string) {
    this.workerScriptPath = resolveWorkerScriptPath(workerScriptPath);
  }

  public cancel(taskKey?: string): void {
    if (taskKey) {
      const existing = this.activeWorkers.get(taskKey);
      if (existing) {
        this.activeWorkers.delete(taskKey);
        void existing.terminate();
      }
      return;
    }
    for (const [key, worker] of this.activeWorkers.entries()) {
      this.activeWorkers.delete(key);
      void worker.terminate();
    }
  }

  public run<T>(
    taskKey: string,
    request: ScanWorkerRequest,
    onProgress?: (event: ScanProgressEvent) => void
  ): Promise<T> {
    // Terminate any superseded scan for the same panel so old scans never pile up
    this.cancel(taskKey);

    return new Promise<T>((resolve, reject) => {
      const worker = new Worker(this.workerScriptPath, {
        workerData: request,
      });
      this.activeWorkers.set(taskKey, worker);

      let settled = false;
      const cleanup = () => {
        if (this.activeWorkers.get(taskKey) === worker) {
          this.activeWorkers.delete(taskKey);
        }
      };

      worker.on('message', (msg: { kind: string; data?: T; event?: ScanProgressEvent; error?: string }) => {
        if (msg.kind === 'progress' && msg.event) {
          onProgress?.(msg.event);
        } else if (msg.kind === 'result' && !settled) {
          settled = true;
          cleanup();
          resolve(msg.data as T);
        } else if (msg.kind === 'error' && !settled) {
          settled = true;
          cleanup();
          reject(new Error(msg.error || 'Background scan failed'));
        }
      });

      worker.on('error', (err) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      });

      worker.on('exit', (code) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(
            new Error(code === 0 ? 'Scan ended without result' : 'SCAN_CANCELLED')
          );
        }
      });
    });
  }
}
