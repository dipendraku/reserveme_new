import { getStore } from './store.server';
import type { TurnstilePublicConfig, TurnstileSettings } from './types';

/**
 * Cloudflare Turnstile bot protection.
 *
 * The widget renders on the client with the public site key and posts a token
 * with the form. The server verifies that token against Cloudflare's
 * `siteverify` endpoint using the secret key.
 *
 * Admin-console values win; `TURNSTILE_*` environment variables are the
 * fallback so a deployment can be configured without opening the console.
 */

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function env(...names: string[]): string {
  for (const name of names) {
    const value = (process.env[name] ?? '').trim();
    if (value) return value;
  }
  return '';
}

/** A blank console value means "not set here", so the environment takes over. */
function pick(stored: string | undefined, ...envNames: string[]): string {
  const value = (stored ?? '').trim();
  return value || env(...envNames);
}

export interface ResolvedTurnstileConfig {
  settings: TurnstileSettings;
  configured: boolean;
  source: 'custom' | 'environment' | 'none';
}

export function resolveTurnstileConfig(): ResolvedTurnstileConfig {
  const stored = getStore().settings.turnstile;

  const siteKey = pick(stored?.siteKey, 'TURNSTILE_SITE_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY');
  const secretKey = pick(stored?.secretKey, 'TURNSTILE_SECRET_KEY');

  const envEnabled = env('TURNSTILE_ENABLED', 'NEXT_PUBLIC_TURNSTILE_ENABLED');
  const enabled =
    typeof stored?.enabled === 'boolean' && stored.enabled
      ? true
      : envEnabled
        ? envEnabled === 'true'
        : Boolean(env('TURNSTILE_SITE_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY') && env('TURNSTILE_SECRET_KEY'));

  const source: ResolvedTurnstileConfig['source'] = (stored?.siteKey ?? '').trim()
    ? 'custom'
    : siteKey
      ? 'environment'
      : 'none';

  return {
    settings: { enabled, siteKey, secretKey },
    configured: enabled && siteKey.length > 0 && secretKey.length > 0,
    source,
  };
}

export function getTurnstilePublicConfig(): TurnstilePublicConfig {
  const { settings, configured, source } = resolveTurnstileConfig();
  return {
    enabled: settings.enabled,
    configured,
    siteKey: configured || settings.enabled ? settings.siteKey : '',
    secretKeyConfigured: settings.secretKey.length > 0,
    source,
  };
}

export interface VerifyTurnstileResult {
  ok: boolean;
  /** True when Turnstile is disabled/not configured, so no token was required. */
  skipped?: boolean;
  error?: string;
}

/**
 * Verifies a Turnstile token on the server. When Turnstile is disabled or not
 * configured the check is skipped so forms keep working until keys are added.
 */
export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string
): Promise<VerifyTurnstileResult> {
  const { settings, configured } = resolveTurnstileConfig();
  if (!configured) return { ok: true, skipped: true };

  const response = (token ?? '').trim();
  if (!response) {
    return {
      ok: false,
      error: 'Please complete the Cloudflare "Verify you are human" check.',
    };
  }

  try {
    const form = new URLSearchParams();
    form.append('secret', settings.secretKey);
    form.append('response', response);
    if (remoteIp) form.append('remoteip', remoteIp);

    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      'error-codes'?: string[];
    };
    if (data.success) return { ok: true };
    const codes = Array.isArray(data['error-codes']) ? data['error-codes'].join(', ') : '';
    return {
      ok: false,
      error: codes.includes('timeout-or-duplicate')
        ? 'The verification check expired. Please complete it again.'
        : 'Cloudflare verification failed. Please try again.',
    };
  } catch {
    return {
      ok: false,
      error: 'Cloudflare verification is unavailable right now. Please try again in a moment.',
    };
  }
}

/** Best-effort client IP from proxy headers for Turnstile verification. */
export function requestClientIp(request: Request): string | undefined {
  const forwarded = request.headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || request.headers.get('cf-connecting-ip')?.trim() || undefined;
}
