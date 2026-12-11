import fs from 'node:fs';
import path from 'node:path';
import { getStore } from './store.server';
import { UPLOAD_ROOT, isSafeMediaPath } from './uploads.server';
import type { MobileAppRelease } from './types';

/** Stable public link the footer advertises; it always resolves to the latest build. */
export const ANDROID_DOWNLOAD_PATH = '/download/android';

/** Absolute path of the uploaded APK, or null when nothing usable is stored. */
export function resolveMobileApkPath(): string | null {
  const fileName = (getStore().settings.mobile?.apkFileName ?? '').trim();
  if (!fileName || !isSafeMediaPath(fileName)) return null;
  const fullPath = path.join(UPLOAD_ROOT, ...fileName.split('/'));
  if (!fullPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(fullPath)) return null;
  return fullPath;
}

/** Public description of the current Android build (safe to render client-side). */
export function getMobileAppRelease(): MobileAppRelease {
  const mobile = getStore().settings.mobile;
  const available = resolveMobileApkPath() !== null;
  return {
    available,
    fileName: available ? (mobile?.apkFileName ?? '') : '',
    version: available ? (mobile?.apkVersion ?? '') : '',
    sizeBytes: available ? Number(mobile?.apkSizeBytes ?? 0) : 0,
    uploadedAt: available ? (mobile?.apkUploadedAt ?? null) : null,
    url: ANDROID_DOWNLOAD_PATH,
  };
}
