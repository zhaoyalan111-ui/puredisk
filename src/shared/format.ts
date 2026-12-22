export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const val = bytes / Math.pow(k, i);
  return `${val.toFixed(i === 0 ? 0 : decimals)} ${units[i]}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(n)));
}

export function formatDateTime(ts: number, lang: 'zh-CN' | 'en-US' = 'zh-CN'): string {
  if (!ts) return '-';
  try {
    return new Intl.DateTimeFormat(lang, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}

export function formatRelativeDays(ts: number, lang: 'zh-CN' | 'en-US' = 'zh-CN'): string {
  if (!ts) return '-';
  const days = Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
  if (days === 0) return lang === 'zh-CN' ? '今天' : 'Today';
  if (days === 1) return lang === 'zh-CN' ? '昨天' : 'Yesterday';
  return lang === 'zh-CN' ? `${days} 天前` : `${days}d ago`;
}

export function extractDriveLabel(filePath: string): string {
  const match = /^([A-Za-z]:)/.exec(filePath.trim());
  if (match) return match[1].toUpperCase();
  const mockMatch = /([CDE]_Mock)/i.exec(filePath);
  if (mockMatch) return `${mockMatch[1][0].toUpperCase()}: (Mock)`;
  return 'DISK';
}

export function normalizeWindowsPath(inputPath: string): string {
  return inputPath.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

/**
 * Formats paths for safe UI rendering: in Sandbox Mode, strips the host temporary sandbox prefix
 * (e.g., C:\Users\<user>\AppData\Local\Temp\PureDisk-Sandbox\C_Mock\...) and displays clean virtual
 * drive paths (C:\..., D:\..., E:\...) so host usernames never appear on screen or in screenshots.
 */
export function formatDisplayPath(rawPath: string, sandboxMode = false): string {
  if (!rawPath) return '';
  if (!sandboxMode) return rawPath;
  const normalized = rawPath.replace(/\//g, '\\');
  const mockMatch = /\\([CDE])_Mock(?:\\(.*))?$/i.exec(normalized);
  if (mockMatch) {
    const drive = mockMatch[1].toUpperCase();
    const rest = mockMatch[2];
    return rest ? `${drive}:\\${rest}` : `${drive}:\\`;
  }
  const sandboxTail = /\\(PureDisk-(?:Screenshot-)?Sandbox(?:\\.*)?)$/i.exec(normalized);
  if (sandboxTail) {
    return `%TEMP%\\${sandboxTail[1]}`;
  }
  return rawPath;
}

export function formatDriveDisplayLabel(label: string, lang: 'zh-CN' | 'en-US'): string {
  if (lang === 'en-US') return label;
  const map: Record<string, string> = {
    'System (Sandbox)': '系统盘 (沙盒)',
    'Workspace (Sandbox)': '工作区 (沙盒)',
    'Archive (Sandbox)': '归档盘 (沙盒)',
    'Local Disk (System)': '本地系统盘',
    'Local Disk': '本地磁盘',
  };
  return map[label] ?? label;
}
