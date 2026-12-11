import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { resolveMobileApkPath } from '@/lib/mobile-app.server';

/** Serves the Android build uploaded in Admin → Settings → Mobile App. */
export async function GET() {
  const apkPath = resolveMobileApkPath();
  if (!apkPath) {
    return new NextResponse(
      'No Android build has been published yet. Ask an administrator to upload it from Admin → Settings → Mobile App.',
      { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
    );
  }

  const data = fs.readFileSync(apkPath);
  const downloadName = path.basename(apkPath).replace(/^[a-z0-9]+-/, 'reserveme-') || 'reserveme.apk';

  return new NextResponse(new Uint8Array(data), {
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': String(data.length),
      'Content-Disposition': `attachment; filename="${downloadName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
