import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { bumpStoreVersion, syncUserToSupabase } from '@/lib/store.server';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  saveUploadedFile,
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

  const buffer = Buffer.from(await file.arrayBuffer());
  let url: string;
  try {
    // Bytes are stored on the hosting server; only the path is saved in the DB.
    url = saveUploadedFile({ data: buffer, extension, folder: 'avatars', prefix: 'avatar' }).url;
  } catch {
    return NextResponse.json(
      { error: 'The image could not be saved on the server.' },
      { status: 500 }
    );
  }

  user.avatarUrl = url;
  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json(
    { avatarUrl: url, user, message: 'Profile photo updated.' },
    { status: 201 }
  );
}
