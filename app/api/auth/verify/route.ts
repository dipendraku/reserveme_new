import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { bumpStoreVersion, getStore, syncUserToSupabase } from '@/lib/store.server';
import {
  clearVerificationCode,
  findUserForVerification,
  getVerificationSummary,
  sendVerificationCode,
  verifyVerificationCode,
  type VerificationChannel,
} from '@/lib/verification.server';
import type { UserAccount } from '@/lib/types';

async function getSessionUser(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const user = findUserForVerification(uid);
  if (!user || user.suspended) return null;
  return user;
}

function buildPayload(user: UserAccount) {
  return { user, verification: getVerificationSummary(user) };
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  return NextResponse.json(buildPayload(user), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'send_code' | 'verify_code' | 'update_contact';
    channel?: VerificationChannel;
    code?: string;
    email?: string;
    phone?: string;
  };

  if (body.action === 'update_contact') {
    const store = getStore();
    const email = (body.email ?? '').trim().toLowerCase();
    const phone = (body.phone ?? '').trim();

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }
    if (email && email !== user.email.toLowerCase()) {
      const taken = store.users.some(
        (candidate) => candidate.id !== user.id && candidate.email.toLowerCase() === email
      );
      if (taken) {
        return NextResponse.json(
          { error: 'Another account already uses that email address.' },
          { status: 409 }
        );
      }
      user.email = email;
      user.emailVerified = false;
      user.emailVerifiedAt = undefined;
      clearVerificationCode(user.id, 'email');
    }

    if (phone && phone !== user.phone) {
      user.phone = phone;
      user.phoneVerified = false;
      user.phoneVerifiedAt = undefined;
      clearVerificationCode(user.id, 'phone');
    }

    bumpStoreVersion();
    void syncUserToSupabase(user);
    return NextResponse.json({ ...buildPayload(user), message: 'Contact details saved.' });
  }

  const channel: VerificationChannel = body.channel === 'phone' ? 'phone' : 'email';

  if (body.action === 'send_code') {
    const result = await sendVerificationCode(user, channel);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, retryAfterSeconds: result.retryAfterSeconds },
        { status: result.retryAfterSeconds ? 429 : 400 }
      );
    }
    return NextResponse.json({ ...buildPayload(user), message: result.message });
  }

  if (body.action === 'verify_code') {
    const code = (body.code ?? '').trim();
    if (!/^\d{4,8}$/.test(code)) {
      return NextResponse.json({ error: 'Enter the code from your message.' }, { status: 400 });
    }
    const result = verifyVerificationCode(user, channel, code);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 401 });
    }
    return NextResponse.json({
      ...buildPayload(result.user ?? user),
      message: channel === 'email' ? 'Email verified.' : 'Mobile number verified.',
    });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
