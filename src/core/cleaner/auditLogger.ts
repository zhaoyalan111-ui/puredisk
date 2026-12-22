import fs from 'node:fs';
import path from 'node:path';
import type { AuditLogEntry } from '@shared/types';

export class AuditLogger {
  private readonly logFilePath: string;

  constructor(storageDir: string) {
    fs.mkdirSync(storageDir, { recursive: true });
    this.logFilePath = path.join(storageDir, 'puredisk-audit.jsonl');
  }

  public append(entry: AuditLogEntry): void {
    fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
    fs.appendFileSync(this.logFilePath, `${JSON.stringify(entry)}\n`, 'utf8');
  }

  public appendMany(entries: AuditLogEntry[]): void {
    if (entries.length === 0) return;
    fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
    const payload = entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
    fs.appendFileSync(this.logFilePath, payload, 'utf8');
  }

  public list(limit = 300): AuditLogEntry[] {
    if (!fs.existsSync(this.logFilePath)) return [];
    const lines = fs
      .readFileSync(this.logFilePath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);

    const entries: AuditLogEntry[] = [];
    for (const line of lines) {
      try {
        entries.push(JSON.parse(line) as AuditLogEntry);
      } catch {
        // Skip malformed lines
      }
    }
    return entries.reverse().slice(0, Math.max(1, limit));
  }

  public findById(id: string): AuditLogEntry | undefined {
    if (!fs.existsSync(this.logFilePath)) return undefined;
    const lines = fs
      .readFileSync(this.logFilePath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]) as AuditLogEntry;
        if (parsed.id === id) return parsed;
      } catch {
        // skip malformed
      }
    }
    return undefined;
  }

  public markRestored(recordId: string, restoredPath: string): void {
    if (!fs.existsSync(this.logFilePath)) return;
    const lines = fs
      .readFileSync(this.logFilePath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);

    const updated = lines.map((line) => {
      try {
        const parsed = JSON.parse(line) as AuditLogEntry;
        if (parsed.id === recordId) {
          return JSON.stringify({
            ...parsed,
            status: 'restored',
            restorable: false,
            detail: `Restored to ${restoredPath}`,
          });
        }
        return line;
      } catch {
        return line;
      }
    });

    const tmpPath = `${this.logFilePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, `${updated.join('\n')}\n`, 'utf8');
    fs.renameSync(tmpPath, this.logFilePath);
  }

  public getFilePath(): string {
    return this.logFilePath;
  }
}
