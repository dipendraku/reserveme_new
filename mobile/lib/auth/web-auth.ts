import { Platform } from 'react-native';

import { getCredentials } from '@/lib/api/client';

/**
 * The app reuses the website's sign-in, sign-up and password-reset screens so
 * Google sign-in (and every other browser-only flow) behaves exactly like the
 * web product. The site hands a mobile user token back to us afterwards:
 *
 *   in-app WebView  → window.ReactNativeWebView.postMessage({ token, role })
 *   browser preview → redirect to <app origin>?token=…&role=…
 */
export type WebAuthMode = 'sign-in' | 'google' | 'sign-up' | 'forgot-password';

const PATHS: Record<WebAuthMode, string> = {
  'sign-in': '/login',
  google: '/login',
  'sign-up': '/signup',
  'forgot-password': '/forgot-password',
};

/** Where `/auth/mobile-handoff` sends the token in browser (non-WebView) flows. */
function browserReturnUrl(): string {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
}

export function buildWebAuthUrl(
  mode: WebAuthMode,
  options: { returnUrl?: string } = {}
): string {
  const { origin, apiKey } = getCredentials();
  const target = options.returnUrl ?? browserReturnUrl();
  // Hand-rolled query string: React Native's URLSearchParams.toString() is unreliable.
  const parts = [`mobile=1`, `key=${encodeURIComponent(apiKey)}`];
  if (target) parts.push(`return=${encodeURIComponent(target)}`);
  // `google=1` makes the site start the OAuth redirect itself, so the user taps
  // "Continue with Google" only once (in the app) instead of twice.
  if (mode === 'google') parts.push('google=1');
  return `${origin}${PATHS[mode]}?${parts.join('&')}`;
}

/** True when the site can complete the flow (a key must be configured). */
export function canUseWebAuth(): boolean {
  const { apiKey } = getCredentials();
  return apiKey.trim().length > 0;
}

export interface WebAuthResult {
  token: string;
  role?: string;
}

/** Reads and clears `?token=…` from the address bar (browser preview only). */
export function consumeBrowserAuthToken(): WebAuthResult | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) return null;
    params.delete('token');
    params.delete('role');
    const query = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
    return { token };
  } catch {
    return null;
  }
}

/** Browser preview: leave the app and finish on the website. */
export function redirectToWebAuth(mode: WebAuthMode): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.location.assign(buildWebAuthUrl(mode));
}

/** Parses a `postMessage` payload coming from /auth/mobile-handoff. */
export function parseHandoffMessage(raw: string): WebAuthResult | null {
  try {
    const parsed = JSON.parse(raw) as { type?: string; token?: unknown };
    if (parsed.type !== 'reserveme:mobile-auth') return null;
    if (typeof parsed.token !== 'string' || !parsed.token) return null;
    return { token: parsed.token };
  } catch {
    return null;
  }
}
