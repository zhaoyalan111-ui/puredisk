import type { PureDiskApi } from '@shared/types';

declare global {
  interface Window {
    puredisk?: PureDiskApi;
  }
}

export function getPureDiskApi(): PureDiskApi {
  if (!window.puredisk) {
    throw new Error(
      'PureDisk Electron preload bridge is unavailable. Please launch PureDisk via Electron (`npm run dev` or the Windows executable).'
    );
  }
  return window.puredisk;
}
