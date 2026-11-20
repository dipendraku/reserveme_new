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

interface StashedToken {
  token: string;
  role: string;
  expiresAt: number;
}

/**
 * Short-lived mailbox so a webview that cannot post messages can still collect
 * its token: the page drops it here, the app polls with the same handoff id.
 */
const globalForHandoff = globalThis as typeof globalThis & {
  __reservemeHandoffMailbox?: Map<string, StashedToken>;
};

const HANDOFF_TTL_MS = 5 * 60 * 1000;

function mailbox(): Map<string, StashedToken> {
  if (!globalForHandoff.__reservemeHandoffMailbox) {
    globalForHandoff.__reservemeHandoffMailbox = new Map<string, StashedToken>();
  }
  return globalForHandoff.__reservemeHandoffMailbox;
}

function stashToken(handoffId: string, token: string, role: string) {
  if (!handoffId) return;
  const store = mailbox();
  const now = Date.now();
  for (const [id, entry] of store) {
    if (entry.expiresAt < now) store.delete(id);
  }
  store.set(handoffId, { token, role, expiresAt: now + HANDOFF_TTL_MS });
}

function takeToken(handoffId: string): StashedToken | null {
  const store = mailbox();
  const entry = store.get(handoffId);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    store.delete(handoffId);
    return null;
  }
  store.delete(handoffId);
  return entry;
}

function authorizeRequest(request: Request) {
  const mobile = getMobileSettings();
  if (!mobile?.enabled || !mobile.apiKey) {
    return {
      error: NextResponse.json(
        { error: 'Mobile app access is disabled for this deployment.' },
        { status: 503 }
      ),
    };
  }
  const providedKey = (request.headers.get('x-api-key') ?? '').trim();
  if (!providedKey || !safeEqual(providedKey, mobile.apiKey)) {
    return { error: NextResponse.json({ error: 'Invalid mobile API key.' }, { status: 401 }) };
  }
  return { apiKey: mobile.apiKey };
}

/**
 * Exchanges an existing **website** session cookie for a mobile user token, so
 * Google sign-in (and any other browser-only flow) can hand control back to the
 * app. Requires both the mobile API key and the signed-in web session, and is
 * served outside `/api/mobile/*` so it is same-origin only (no CORS).
 *
 * The body may carry `handoffId`; the token is then also stashed for the app to
 * poll via GET (fallback for webviews that drop messages).
 */
export async function POST(request: Request) {
  const guard = authorizeRequest(request);
  if (guard.error) return guard.error;
  const apiKey = guard.apiKey as string;

  const body = (await request.json().catch(() => ({}))) as { handoffId?: unknown };
  const handoffId =
    typeof body.handoffId === 'string' ? body.handoffId.trim().slice(0, 80) : '';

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

  const token = issueMobileToken(user, apiKey);
  stashToken(handoffId, token, user.role);

  return NextResponse.json({
    token,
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

/**
 * Polling fallback: `GET /api/auth/mobile-handoff?handoffId=…` with the API key.
 * Returns `{ status: 'ready', token, role }` once — the entry is consumed.
 */
export async function GET(request: Request) {
  const guard = authorizeRequest(request);
  if (guard.error) return guard.error;

  const handoffId = (new URL(request.url).searchParams.get('handoffId') ?? '').trim();
  if (!handoffId) {
    return NextResponse.json({ error: 'handoffId is required.' }, { status: 400 });
  }

  const stashed = takeToken(handoffId);
  if (!stashed) return NextResponse.json({ status: 'pending' });

  return NextResponse.json({ status: 'ready', token: stashed.token, role: stashed.role });
}
