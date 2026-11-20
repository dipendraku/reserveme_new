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
  options: { returnUrl?: string; handoffId?: string } = {}
): string {
  const { origin, apiKey } = getCredentials();
  const target = options.returnUrl ?? browserReturnUrl();
  // Hand-rolled query string: React Native's URLSearchParams.toString() is unreliable.
  const parts = [`mobile=1`, `key=${encodeURIComponent(apiKey)}`];
  if (target) parts.push(`return=${encodeURIComponent(target)}`);
  if (options.handoffId) parts.push(`handoff=${encodeURIComponent(options.handoffId)}`);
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

/** `http://localhost:3000`, `http://127.0.0.1:3000`, `[::1]` — never reachable from a phone. */
const LOOPBACK_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?=[/?#]|$)/i;

/**
 * Supabase redirects the browser to the project's Site URL when the requested
 * redirect URL is not allow-listed. A Site URL of `http://localhost:3000` points
 * at the phone itself, so the flow dies with `ERR_CONNECTION_REFUSED`. The dev
 * server answers on both hosts, so re-point that return at the origin this app
 * talks to — where the PKCE verifier is stored — and the sign-in still completes.
 */
export function remapLoopbackUrl(url: string, apiOrigin: string): string | null {
  if (!LOOPBACK_ORIGIN.test(url)) return null;
  const origin = apiOrigin.replace(/\/+$/, '');
  if (!origin || LOOPBACK_ORIGIN.test(origin)) return null;
  return url.replace(LOOPBACK_ORIGIN, () => origin);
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

/** Sentinel the hand-off page navigates to when the JS bridge is unavailable. */
export const AUTH_COMPLETE_PATH = '/auth/mobile-complete';

/** Reads the token out of the `AUTH_COMPLETE_PATH` sentinel URL. */
export function readHandoffTokenFromUrl(url: string): string | null {
  const match = url.match(/[?&]token=([^&#]+)/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Pages that only render once the site has an authenticated web session. */
export function isSignedInSiteUrl(url: string): boolean {
  return /\/(customer|dashboard|admin)(\?|#|$)/.test(url) || url.includes('/auth/mobile-handoff');
}

/**
 * Safety net: runs inside the webview page (so the site's session cookie applies)
 * and asks the site to mint a mobile token, which is posted back through the bridge.
 * Works even when the page itself cannot reach `window.ReactNativeWebView`.
 */
export function createHandoffId(): string {
  const random = () => Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 10);
  return `${Date.now().toString(36)}${random()}${random()}`;
}

/**
 * Polls the site for a token stashed by `/auth/mobile-handoff`. This is the
 * fallback channel when neither the JS bridge nor URL interception delivers the
 * token (e.g. a webview that swallows postMessage).
 */
export async function pollHandoff(handoffId: string): Promise<WebAuthResult | null> {
  if (!handoffId) return null;
  const { origin, apiKey } = getCredentials();
  const response = await fetch(
    `${origin}/api/auth/mobile-handoff?handoffId=${encodeURIComponent(handoffId)}`,
    { headers: { 'x-api-key': apiKey } }
  );
  if (!response.ok) return null;
  const data = (await response.json()) as { status?: string; token?: string; role?: string };
  if (data.status !== 'ready' || !data.token) return null;
  return { token: data.token, role: data.role };
}
