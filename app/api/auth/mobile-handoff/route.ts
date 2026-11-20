import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getMobileSettings, issueMobileToken } from '@/lib/mobile-auth.server';
import { getStore } from '@/lib/store.server';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Exchanges an existing **website** session cookie for a mobile user token, so
 * Google sign-in (and any other browser-only flow) can hand control back to the
 * app. Requires both the mobile API key and the signed-in web session, and is
 * served outside `/api/mobile/*` so it is same-origin only (no CORS).
 */
export async function POST(request: Request) {
  const mobile = getMobileSettings();
  if (!mobile?.enabled || !mobile.apiKey) {
    return NextResponse.json(
      { error: 'Mobile app access is disabled for this deployment.' },
      { status: 503 }
    );
  }

  const providedKey = (request.headers.get('x-api-key') ?? '').trim();
  if (!providedKey || !safeEqual(providedKey, mobile.apiKey)) {
    return NextResponse.json({ error: 'Invalid mobile API key.' }, { status: 401 });
  }

  const cookieStore = await cookies();
  const userId = cookieStore.get('reserveme_uid')?.value ?? '';

  if (!userId) {
    return NextResponse.json(
      {
        error: 'Sign in on the website first, then return to the app.',
        loginRequired: true,
      },
      { status: 401 }
    );
  }

  const user = getStore().users.find((candidate) => candidate.id === userId);
  if (!user || user.suspended) {
    return NextResponse.json(
      { error: 'This account cannot sign in. Contact support.', loginRequired: true },
      { status: 401 }
    );
  }

  return NextResponse.json({
    token: issueMobileToken(user, mobile.apiKey),
    role: user.role,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
    },
  });
}
