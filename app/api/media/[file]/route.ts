import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { MEDIA_CONTENT_TYPES, UPLOAD_DIR } from '@/lib/uploads.server';

/** Serves files saved by POST /api/uploads. Only plain file names are accepted. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params;
  const safeName = path.basename(file);

  if (safeName !== file || !/^[A-Za-z0-9._-]+$/.test(safeName)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const fullPath = path.join(UPLOAD_DIR, safeName);
  if (!fullPath.startsWith(UPLOAD_DIR) || !fs.existsSync(fullPath)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const extension = safeName.split('.').pop()?.toLowerCase() ?? '';
  const contentType = MEDIA_CONTENT_TYPES[extension] ?? 'application/octet-stream';
  const data = fs.readFileSync(fullPath);

  return new NextResponse(new Uint8Array(data), {
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(data.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
