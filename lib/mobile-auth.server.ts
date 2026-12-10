import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getStore } from './store.server';
import type { MobileAppSettings, UserAccount } from './types';

export const MOBILE_API_PREFIX = '/api/mobile/v1';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface UsageCounter {
  requests: number;
  lastUsedAt: string | null;
  lastEndpoint: string | null;
}

const globalForMobile = globalThis as typeof globalThis & {
  __reservemeMobileUsage?: UsageCounter;
};

function usage(): UsageCounter {
  if (!globalForMobile.__reservemeMobileUsage) {
    globalForMobile.__reservemeMobileUsage = {
      requests: 0,
      lastUsedAt: null,
      lastEndpoint: null,
    };
  }
  return globalForMobile.__reservemeMobileUsage;
}

export function getMobileUsage(): UsageCounter {
  return { ...usage() };
}

export function generateMobileApiKey(): string {
  return `mob_${randomBytes(24).toString('hex')}`;
}

/**
 * A deployment can pin the mobile credentials in the environment instead of the
 * JSON store (`MOBILE_API_KEY`, `MOBILE_ACCESS_ENABLED`). That keeps the mobile
 * API working after a restart/redeploy even if the store file is recreated, and
 * is the recommended setup for production.
 */
function envMobileKey(): string {
  return (process.env.MOBILE_API_KEY ?? '').trim();
}

export function isMobileKeyManagedByEnv(): boolean {
  return envMobileKey().length > 0;
}

/** Effective mobile settings: env wins over the admin-console value. */
export function getMobileSettings(): MobileAppSettings {
  const stored = getStore().settings.mobile;
  const key = envMobileKey();
  if (!key) return stored;
  return {
    ...stored,
    enabled: (process.env.MOBILE_ACCESS_ENABLED ?? 'true').trim().toLowerCase() !== 'false',
    apiKey: key,
    keyLabel: stored?.keyLabel || 'Mobile app (environment)',
  };
}

/** The key that signs user tokens — always the effective one. */
export function getMobileApiKey(): string {
  return getMobileSettings().apiKey ?? '';
}

/** The API key is only accepted while mobile access is enabled. */
export function isMobileAccessEnabled(): boolean {
  const mobile = getMobileSettings();
  return Boolean(mobile?.enabled && mobile.apiKey);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readBearer(request: Request): string {
  const authorization = request.headers.get('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export type MobileGuardFailure = {
  ok: false;
  response: NextResponse;
};

export type MobileGuardSuccess = {
  ok: true;
  user: UserAccount | null;
  endpoint: string;
};

export type MobileGuardResult = MobileGuardFailure | MobileGuardSuccess;

/**
 * Validates the platform API key (and, when required, the user bearer token)
 * for every `/api/mobile/v1` request.
 */
export function authorizeMobileRequest(
  request: Request,
  options: { requireUser?: boolean } = {}
): MobileGuardResult {
  const mobile = getMobileSettings();
  const endpoint = new URL(request.url).pathname;

  if (!mobile?.enabled) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Mobile app access is disabled for this deployment.' },
        { status: 503 }
      ),
    };
  }

  const storedKey = mobile.apiKey ?? '';
  const bearer = readBearer(request);
  const headerKey = (request.headers.get('x-api-key') ?? '').trim();
  // The platform key may travel in x-api-key (preferred) or as the bearer token.
  const providedKey =
    headerKey || (bearer && storedKey && safeEqual(bearer, storedKey) ? bearer : '');

  if (!providedKey || !storedKey || !safeEqual(providedKey, storedKey)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'Invalid API key. Send the platform mobile key in the x-api-key header (or Authorization: Bearer <key>).',
        },
        { status: 401 }
      ),
    };
  }

  const counter = usage();
  counter.requests += 1;
  counter.lastUsedAt = new Date().toISOString();
  counter.lastEndpoint = endpoint;

  let user: UserAccount | null = null;
  if (options.requireUser) {
    const userToken =
      (request.headers.get('x-user-token') ?? '').trim() ||
      (bearer && bearer !== storedKey ? bearer : '');

    user = userToken ? verifyMobileToken(userToken, storedKey) : null;
    if (!user || user.suspended) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'A valid user session token is required.', loginRequired: true },
          { status: 401 }
        ),
      };
    }
  }

  return { ok: true, user, endpoint };
}

function sign(payload: string, key: string): string {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

/** Issues a stateless HMAC token bound to the current API key. */
export function issueMobileToken(user: UserAccount, apiKey: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: user.id, exp: Date.now() + TOKEN_TTL_MS })
  ).toString('base64url');
  return `${payload}.${sign(payload, apiKey)}`;
}

export function verifyMobileToken(token: string, apiKey: string): UserAccount | null {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  if (!safeEqual(sign(payload, apiKey), signature)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;
    return getStore().users.find((candidate) => candidate.id === parsed.sub) ?? null;
  } catch {
    return null;
  }
}
