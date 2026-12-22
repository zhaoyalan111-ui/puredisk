import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getWindowsPowerShellPath } from '@core/system/powershell';

const execFileAsync = promisify(execFile);

const ALLOWED_RELAUNCH_FLAGS = new Set(['--sandbox', '--dev']);

function quoteWindowsArg(arg: string): string {
  if (!/[\s"&|<>^]/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

export interface RelaunchTarget {
  execPath: string;
  workingDirectory: string;
  isPortableWrapper: boolean;
}

/**
 * Resolves the real persistent executable to relaunch under UAC.
 * Crucial for electron-builder Portable builds: `process.execPath` points inside a temporary
 * extraction folder that is deleted the moment the original process exits, so we MUST launch
 * `PORTABLE_EXECUTABLE_FILE` instead!
 */
export function resolveRelaunchTarget(
  currentExecPath: string,
  env: NodeJS.ProcessEnv = process.env,
  fallbackCwd?: string
): RelaunchTarget {
  const portableExe = env.PORTABLE_EXECUTABLE_FILE?.trim();
  if (portableExe && fs.existsSync(portableExe)) {
    const portableDir = env.PORTABLE_EXECUTABLE_DIR?.trim();
    const workingDirectory =
      portableDir && fs.existsSync(portableDir) ? portableDir : path.dirname(portableExe);
    return {
      execPath: portableExe,
      workingDirectory,
      isPortableWrapper: true,
    };
  }

  return {
    execPath: currentExecPath,
    workingDirectory: fallbackCwd || path.dirname(currentExecPath),
    isPortableWrapper: false,
  };
}

/**
 * Checks whether the current Windows process token has Administrator privileges.
 * Read-only query; never triggers UAC.
 */
export async function checkIsElevated(): Promise<boolean> {
  if (process.platform !== 'win32') {
    return typeof process.getuid === 'function' ? process.getuid() === 0 : false;
  }
  const script =
    '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)';
  try {
    const { stdout } = await execFileAsync(
      getWindowsPowerShellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 6000 }
    );
    return stdout.trim().toLowerCase() === 'true';
  } catch {
    return false;
  }
}

/**
 * Launches a new elevated instance of the executable on explicit user request via Windows UAC.
 * Handles electron-builder Portable wrappers (via PORTABLE_EXECUTABLE_FILE), NSIS installs, and dev mode.
 * Verifies a real elevated PID via `-PassThru` before signaling the caller to exit.
 */
export async function relaunchElevated(
  execPath: string,
  options?: { appPath?: string; rawArgs?: string[]; workingDirectory?: string }
): Promise<{ launched: boolean; pid?: number; message: string }> {
  if (process.platform !== 'win32') {
    return { launched: false, message: 'UAC elevation is only supported on Windows.' };
  }

  const alreadyElevated = await checkIsElevated();
  if (alreadyElevated) {
    return { launched: false, message: 'Already running with Administrator privileges.' };
  }

  const target = resolveRelaunchTarget(execPath, process.env, options?.workingDirectory);

  const safeArgs: string[] = [];
  if (!target.isPortableWrapper && options?.appPath) {
    safeArgs.push(options.appPath);
  }
  for (const arg of options?.rawArgs ?? []) {
    if (ALLOWED_RELAUNCH_FLAGS.has(arg)) {
      safeArgs.push(arg);
    }
  }

  const argString = safeArgs.map(quoteWindowsArg).join(' ');

  const psScript = `
    $ErrorActionPreference = 'Stop'
    $exe = $env:PUREDISK_ELEVATE_EXE
    $argStr = $env:PUREDISK_ELEVATE_ARGSTR
    $wd = $env:PUREDISK_ELEVATE_CWD
    if ([string]::IsNullOrWhiteSpace($argStr)) {
      $proc = Start-Process -FilePath $exe -WorkingDirectory $wd -Verb RunAs -PassThru
    } else {
      $proc = Start-Process -FilePath $exe -ArgumentList $argStr -WorkingDirectory $wd -Verb RunAs -PassThru
    }
    if ($null -eq $proc -or $proc.Id -le 0) {
      throw 'Elevated process did not return a valid PID.'
    }
    Write-Output ("STARTED:" + $proc.Id)
  `;

  try {
    const { stdout } = await execFileAsync(
      getWindowsPowerShellPath(),
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      {
        windowsHide: true,
        timeout: 45000,
        env: {
          ...process.env,
          PUREDISK_ELEVATE_EXE: target.execPath,
          PUREDISK_ELEVATE_ARGSTR: argString,
          PUREDISK_ELEVATE_CWD: target.workingDirectory,
        },
      }
    );
    const pidMatch = /STARTED:(\d+)/.exec(stdout.trim());
    if (!pidMatch) {
      return {
        launched: false,
        message: 'UAC prompt completed, but failed to confirm elevated process startup.',
      };
    }
    return {
      launched: true,
      pid: Number(pidMatch[1]),
      message: 'UAC elevation confirmed; restarting PureDisk as Administrator...',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      launched: false,
      message:
        msg.includes('canceled') || msg.includes('取消')
          ? '已取消 UAC 管理员提权。'
          : `触发 UAC 提权失败: ${msg}`,
    };
  }
}
