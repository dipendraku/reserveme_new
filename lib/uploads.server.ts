import fs from 'node:fs';
import path from 'node:path';

/**
 * Uploaded media lives on the hosting server's disk (never inside the JSON
 * store / database, which only keeps the file path). Point
 * `RESERVEME_UPLOAD_DIR` at a durable, writable folder on the host - by default
 * it sits next to the app as `.uploads`.
 */
const configuredRoot = (process.env.RESERVEME_UPLOAD_DIR ?? '').trim();

export const UPLOAD_ROOT = configuredRoot
  ? path.resolve(process.cwd(), configuredRoot)
  : path.join(process.cwd(), '.uploads');

/** Backwards-compatible alias: flat media used to live directly in the root. */
export const UPLOAD_DIR = UPLOAD_ROOT;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_APP_BYTES = 200 * 1024 * 1024;

export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const VIDEO_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

/** Browsers report APKs as octet-stream often enough that the extension matters. */
export const APP_TYPES: Record<string, string> = {
  'application/vnd.android.package-archive': 'apk',
  'application/octet-stream': 'apk',
  'application/x-authorware-bin': 'apk',
};

export const MEDIA_CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  apk: 'application/vnd.android.package-archive',
};

export type UploadFolder = 'avatars' | 'videos' | 'apps';

export function uploadFolderPath(folder: UploadFolder): string {
  return path.join(UPLOAD_ROOT, folder);
}

export function ensureUploadDir(folder?: UploadFolder): void {
  const target = folder ? uploadFolderPath(folder) : UPLOAD_ROOT;
  if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
}

/** Public URL for a stored file (`avatars/abc.png` -> `/api/media/avatars/abc.png`). */
export function mediaUrl(relativePath: string): string {
  const clean = relativePath
    .split(/[\\/]+/)
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .map(encodeURIComponent)
    .join('/');
  return `/api/media/${clean}`;
}

/** Accepts legacy flat names (`abc.png`) and folder-scoped names (`avatars/abc.png`). */
export function isSafeMediaPath(relativePath: string): boolean {
  const segments = relativePath.split('/');
  if (segments.length === 0 || segments.length > 3) return false;
  return segments.every((segment) => /^[A-Za-z0-9._-]+$/.test(segment) && segment !== '..');
}

export interface StoredUpload {
  /** Path inside the upload root, e.g. `avatars/1a2b.png` - this is what the DB keeps. */
  relativePath: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  folder: UploadFolder;
}

/** Writes the uploaded bytes to disk and returns the reference to persist. */
export function saveUploadedFile(options: {
  data: Buffer;
  extension: string;
  folder: UploadFolder;
  prefix?: string;
}): StoredUpload {
  const { data, extension, folder, prefix } = options;
  ensureUploadDir(folder);
  const base = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const fileName = `${prefix ? `${prefix}-` : ''}${base}.${extension}`;
  const relativePath = `${folder}/${fileName}`;
  fs.writeFileSync(path.join(uploadFolderPath(folder), fileName), data);
  return { relativePath, fileName, url: mediaUrl(relativePath), sizeBytes: data.length, folder };
}

/** Max number of showcase videos a professional profile may publish. */
export const MAX_PROVIDER_VIDEOS = 3;
