import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  generateMobileApiKey,
  getMobileSettings,
  getMobileUsage,
  isMobileKeyManagedByEnv,
  MOBILE_API_PREFIX,
} from '@/lib/mobile-auth.server';
import { bumpStoreVersion, getStore } from '@/lib/store.server';
import type { MobileAppStatus, UserAccount } from '@/lib/types';

async function getAdminActor(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  if (!uid) return null;
  const user = getStore().users.find((candidate) => candidate.id === uid) ?? null;
  if (!user || user.suspended || user.role !== 'admin') return null;
  return user;
}

function baseUrlFrom(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedHost) {
    return `${forwardedProto ?? 'https'}://${forwardedHost}${MOBILE_API_PREFIX}`;
  }
  return `${new URL(request.url).origin}${MOBILE_API_PREFIX}`;
}

function statusPayload(request: Request): MobileAppStatus {
  const mobile = getMobileSettings();
  return {
    enabled: Boolean(mobile?.enabled),
    keyConfigured: Boolean(mobile?.apiKey),
    keyCreatedAt: mobile?.keyCreatedAt ?? null,
    keyLabel: mobile?.keyLabel ?? 'Mobile app',
    managedByEnv: isMobileKeyManagedByEnv(),
    apiBaseUrl: baseUrlFrom(request),
  };
}
/** Admin-only: full mobile access config, including the secret API key. */
export async function GET(request: Request) {
  const actor = await getAdminActor();
  if (!actor) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  const mobile = getMobileSettings();
  return NextResponse.json(
    {
      ...statusPayload(request),
      apiKey: mobile?.apiKey ?? '',
      usage: getMobileUsage(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const actor = await getAdminActor();
  if (!actor) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: 'enable' | 'disable' | 'generate' | 'revoke' | 'update';
    enabled?: boolean;
    keyLabel?: string;
  };

  const store = getStore();
  const mobile = store.settings.mobile;

  switch (body.action) {
    case 'enable':
      mobile.enabled = true;
      if (!mobile.apiKey) {
        mobile.apiKey = generateMobileApiKey();
        mobile.keyCreatedAt = new Date().toISOString();
      }
      break;
    case 'disable':
      mobile.enabled = false;
      break;
    case 'generate':
      mobile.apiKey = generateMobileApiKey();
      mobile.keyCreatedAt = new Date().toISOString();
      mobile.enabled = true;
      break;
    case 'revoke':
      mobile.apiKey = '';
      mobile.keyCreatedAt = null;
      mobile.enabled = false;
      break;
    case 'update':
      if (typeof body.enabled === 'boolean') mobile.enabled = body.enabled;
      if (body.keyLabel !== undefined) mobile.keyLabel = body.keyLabel.trim() || 'Mobile app';
      break;
    default:
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  }

  bumpStoreVersion();

  return NextResponse.json({
    ...statusPayload(request),
    apiKey: mobile.apiKey,
    usage: getMobileUsage(),
    message:
      body.action === 'generate'
        ? 'A new mobile API key was generated. Previously issued keys and sessions are now invalid.'
        : body.action === 'revoke'
          ? 'Mobile API key revoked and mobile access disabled.'
          : mobile.enabled
            ? 'Mobile app access enabled.'
            : 'Mobile app access disabled.',
  });
}
