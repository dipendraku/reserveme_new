import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getStore, resolveSessionUser } from '@/lib/store.server';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  VIDEO_TYPES,
  saveUploadedFile,
} from '@/lib/uploads.server';

async function getUploader() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const store = getStore();
  if (uid) {
    const user = store.users.find((candidate) => candidate.id === uid) ?? null;
    if (user) return user.suspended ? null : user;
  }
  // The provider/admin cockpits open with a demo fallback identity when the
  // session cookie is missing or stale; mirror that identity so media uploads
  // from the visible workspace still succeed instead of returning 401.
  const fallback = resolveSessionUser(uid, 'professional');
  if (!fallback || fallback.suspended) return null;
  return fallback;
}

export async function POST(request: Request) {
  const uploader = await getUploader();
  if (!uploader) {
    return NextResponse.json({ error: 'Sign in to upload media.' }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string' || !('arrayBuffer' in file)) {
    return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 });
  }

  const mime = file.type || 'application/octet-stream';
  const isImage = Boolean(IMAGE_TYPES[mime]);
  const isVideo = Boolean(VIDEO_TYPES[mime]);
  if (!isImage && !isVideo) {
    return NextResponse.json(
      {
        error:
          'Unsupported file type. Upload a JPEG/PNG/WebP/GIF image or an MP4/WebM/MOV video.',
      },
      { status: 415 }
    );
  }

  const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (file.size > maxBytes) {
    return NextResponse.json(
      {
        error: `${isImage ? 'Images' : 'Videos'} must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.`,
      },
      { status: 413 }
    );
  }

  const extension = isImage ? IMAGE_TYPES[mime] : VIDEO_TYPES[mime];
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    // The bytes live on the hosting server; the store only keeps `fileName`.
    const stored = saveUploadedFile({
      data: buffer,
      extension,
      folder: isImage ? 'avatars' : 'videos',
    });

    return NextResponse.json(
      {
        url: stored.url,
        fileName: stored.relativePath,
        kind: isImage ? 'image' : 'video',
        size: stored.sizeBytes,
        uploadedBy: uploader.id,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: 'The file could not be saved on the server.' },
      { status: 500 }
    );
  }
}
