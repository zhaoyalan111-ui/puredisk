import path from 'node:path';

/**
 * Returns the absolute Windows PowerShell binary path under SystemRoot to prevent PATH/CWD hijacking.
 */
export function getWindowsPowerShellPath(): string {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}
