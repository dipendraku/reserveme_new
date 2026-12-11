import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { bumpStoreVersion, syncUserToSupabase } from '@/lib/store.server';
import {
  getVerificationSummary,
  sendVerificationCode,
  verifyVerificationCode,
  type VerificationChannel,
} from '@/lib/verification.server';

function payload(user: Parameters<typeof getVerificationSummary>[0], message?: string) {
  return { user, verification: getVerificationSummary(user), ...(message ? { message } : {}) };
}

/** Verification state for the signed-in mobile user. */
export async function GET(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  return NextResponse.json(payload(guard.user!), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * Sends or checks a verification code without leaving the app — the same codes
 * the website issues, so a customer can verify their email on the phone.
 */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: 'send_code' | 'verify_code';
    channel?: VerificationChannel;
    code?: string;
  };
  const channel: VerificationChannel = body.channel === 'phone' ? 'phone' : 'email';

  if (body.action === 'send_code') {
    const result = await sendVerificationCode(user, channel);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.message, retryAfterSeconds: result.retryAfterSeconds },
        { status: result.retryAfterSeconds ? 429 : 400 }
      );
    }
    return NextResponse.json(payload(user, result.message));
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

    const verifiedUser = result.user ?? user;
    bumpStoreVersion();
    void syncUserToSupabase(verifiedUser);

    return NextResponse.json(
      payload(verifiedUser, channel === 'email' ? 'Email verified.' : 'Mobile number verified.')
    );
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
