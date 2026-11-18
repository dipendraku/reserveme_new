import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getStore } from '@/lib/store.server';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  UPLOAD_DIR,
  VIDEO_TYPES,
  ensureUploadDir,
} from '@/lib/uploads.server';

async function getUploader() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  if (!uid) return null;
  const user = getStore().users.find((candidate) => candidate.id === uid) ?? null;
  if (!user || user.suspended) return null;
  if (user.role !== 'professional' && user.role !== 'admin') return null;
  return user;
}

export async function POST(request: Request) {
  const uploader = await getUploader();
  if (!uploader) {
    return NextResponse.json(
      { error: 'Sign in as a professional or administrator to upload media.' },
      { status: 401 }
    );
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

  ensureUploadDir();
  const extension = isImage ? IMAGE_TYPES[mime] : VIDEO_TYPES[mime];
  const fileName = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}.${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    fs.writeFileSync(path.join(UPLOAD_DIR, fileName), buffer);
  } catch {
    return NextResponse.json({ error: 'The file could not be saved.' }, { status: 500 });
  }

  return NextResponse.json(
    {
      url: `/api/media/${fileName}`,
      fileName,
      kind: isImage ? 'image' : 'video',
      size: buffer.length,
      uploadedBy: uploader.id,
    },
    { status: 201 }
  );
}
