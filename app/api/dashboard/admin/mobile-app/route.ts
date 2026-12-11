import fs from 'node:fs';
import path from 'node:path';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getMobileAppRelease, resolveMobileApkPath } from '@/lib/mobile-app.server';
import { bumpStoreVersion, getStore } from '@/lib/store.server';
import { MAX_APP_BYTES, saveUploadedFile } from '@/lib/uploads.server';

async function getAdmin() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  if (!uid) return null;
  const user = getStore().users.find((candidate) => candidate.id === uid) ?? null;
  if (!user || user.suspended || user.role !== 'admin') return null;
  return user;
}

/** Uploads the Android build that the website footer offers for download. */
export async function POST(request: Request) {
  const admin = await getAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string' || !('arrayBuffer' in file)) {
    return NextResponse.json({ error: 'Choose the .apk file to upload.' }, { status: 400 });
  }
  if (!/\.apk$/i.test(file.name ?? '')) {
    return NextResponse.json(
      { error: 'Upload the Android package (.apk) file.' },
      { status: 415 }
    );
  }
  if (file.size > MAX_APP_BYTES) {
    return NextResponse.json(
      { error: `Builds must be ${Math.round(MAX_APP_BYTES / (1024 * 1024))} MB or smaller.` },
      { status: 413 }
    );
  }
  if (file.size < 1024) {
    return NextResponse.json({ error: 'That file looks empty or corrupted.' }, { status: 400 });
  }

  const version = String(form?.get('version') ?? '').trim().slice(0, 40);
  const buffer = Buffer.from(await file.arrayBuffer());
  const previous = resolveMobileApkPath();

  try {
    const stored = saveUploadedFile({
      data: buffer,
      extension: 'apk',
      folder: 'apps',
      prefix: 'apk',
    });
    const settings = getStore().settings;
    settings.mobile.apkFileName = stored.relativePath;
    settings.mobile.apkOriginalName = (file.name ?? 'reserveme.apk').slice(0, 120);
    settings.mobile.apkVersion = version;
    settings.mobile.apkSizeBytes = stored.sizeBytes;
    settings.mobile.apkUploadedAt = new Date().toISOString();
    bumpStoreVersion();

    // Keep only the newest build on disk.
    if (previous) fs.rm(previous, { force: true }, () => undefined);

    return NextResponse.json({
      mobileApp: getMobileAppRelease(),
      message: `Android build uploaded (${(stored.sizeBytes / (1024 * 1024)).toFixed(1)} MB). The footer download link now serves it.`,
    });
  } catch {
    return NextResponse.json(
      { error: 'The build could not be saved on the server.' },
      { status: 500 }
    );
  }
}

/** Removes the published build so the footer link disappears again. */
export async function DELETE() {
  const admin = await getAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 403 });
  }

  const previous = resolveMobileApkPath();
  const settings = getStore().settings;
  settings.mobile.apkFileName = '';
  settings.mobile.apkOriginalName = '';
  settings.mobile.apkVersion = '';
  settings.mobile.apkSizeBytes = 0;
  settings.mobile.apkUploadedAt = null;
  bumpStoreVersion();
  if (previous) fs.rm(previous, { force: true }, () => undefined);

  return NextResponse.json({ mobileApp: getMobileAppRelease(), message: 'Android build removed.' });
}
