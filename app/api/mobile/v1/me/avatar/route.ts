import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { bumpStoreVersion, syncUserToSupabase } from '@/lib/store.server';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  UPLOAD_DIR,
  ensureUploadDir,
} from '@/lib/uploads.server';

/** Uploads an avatar image for the signed-in mobile user (multipart field `file`). */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string' || !('arrayBuffer' in file)) {
    return NextResponse.json({ error: 'Choose an image to upload.' }, { status: 400 });
  }

  const mime = file.type || 'application/octet-stream';
  const extension = IMAGE_TYPES[mime];
  if (!extension) {
    return NextResponse.json(
      { error: 'Unsupported image type. Use JPEG, PNG, WebP or GIF.' },
      { status: 415 }
    );
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: `Images must be ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB or smaller.` },
      { status: 413 }
    );
  }

  ensureUploadDir();
  const fileName = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}.${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, fileName), buffer);
  } catch {
    return NextResponse.json({ error: 'The image could not be saved.' }, { status: 500 });
  }

  const url = `/api/media/${fileName}`;
  user.avatarUrl = url;
  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json(
    { avatarUrl: url, user, message: 'Profile photo updated.' },
    { status: 201 }
  );
}
