import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  MEDIA_CONTENT_TYPES,
  UPLOAD_ROOT,
  isSafeMediaPath,
} from '@/lib/uploads.server';

/**
 * Serves files saved by POST /api/uploads (and the mobile/admin upload routes).
 * Supports both the legacy flat layout (`/api/media/abc.png`) and folder-scoped
 * paths (`/api/media/avatars/abc.png`).
 */
export async function GET(request: Request, { params }: { params: Promise<{ file: string[] }> }) {
  const { file } = await params;
  const relativePath = (file ?? []).join('/');

  if (!relativePath || !isSafeMediaPath(relativePath)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const fullPath = path.join(UPLOAD_ROOT, ...relativePath.split('/'));
  if (!fullPath.startsWith(UPLOAD_ROOT) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    return new NextResponse('Not found', { status: 404 });
  }

  const extension = relativePath.split('.').pop()?.toLowerCase() ?? '';
  const contentType = MEDIA_CONTENT_TYPES[extension] ?? 'application/octet-stream';
  const data = fs.readFileSync(fullPath);

  // APKs are always offered as a download; images/videos stream inline.
  const download = extension === 'apk' || new URL(request.url).searchParams.has('download');
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'Content-Length': String(data.length),
    'Cache-Control': extension === 'apk' ? 'no-store' : 'public, max-age=31536000, immutable',
  };
  if (download) {
    const name = path.basename(relativePath);
    headers['Content-Disposition'] = `attachment; filename="${name}"`;
  }

  return new NextResponse(new Uint8Array(data), { headers });
}
