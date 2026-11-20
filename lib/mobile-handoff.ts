/**
 * Helpers for the "sign in on the website, come back to the app" flow.
 *
 * The website login (`/login`), sign-up (`/signup`) and password reset
 * (`/forgot-password`) accept three extra query params so the mobile app can use
 * the exact same screens:
 *
 *   mobile=1                    → this is the mobile hand-off flow
 *   key=<mobile API key>        → authenticates the token exchange
 *   return=<app URL>            → where to hand the token back (optional)
 *
 * When the user finishes, the site sends them to `/auth/mobile-handoff`, which
 * exchanges the web session cookie for a mobile user token.
 */

export const MOBILE_HANDOFF_PATH = '/auth/mobile-handoff';

export interface MobileAuthParams {
  key: string;
  /** Absolute app URL for the token hand-back (browsers only). Empty in-app. */
  returnUrl: string;
}

type SearchParamReader = { get(name: string): string | null };

export function readMobileAuthParams(searchParams: SearchParamReader): MobileAuthParams | null {
  if (searchParams.get('mobile') !== '1') return null;
  const key = (searchParams.get('key') ?? '').trim();
  if (!key) return null;
  return { key, returnUrl: (searchParams.get('return') ?? '').trim() };
}

/** `mobile=1&key=…&return=…` — for appending to another same-site page. */
export function mobileAuthQuery(params: MobileAuthParams): string {
  const search = new URLSearchParams({ mobile: '1', key: params.key });
  if (params.returnUrl) search.set('return', params.returnUrl);
  return search.toString();
}

export function withMobileAuth(path: string, params: MobileAuthParams | null): string {
  if (!params) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${mobileAuthQuery(params)}`;
}

/** Where to send the user once they are signed in on the website. */
export function mobileHandoffPath(params: MobileAuthParams | null): string | null {
  if (!params) return null;
  return `${MOBILE_HANDOFF_PATH}?${mobileAuthQuery(params)}`;
}

/** True for `/auth/mobile-handoff?...` paths (also accepted via `?next=`). */
export function isHandoffPath(path: string | null): boolean {
  return Boolean(path && path.startsWith(MOBILE_HANDOFF_PATH));
}

const PENDING_STORAGE_KEY = 'reserveme:pending-mobile-auth';

/**
 * Remembers the mobile hand-off intent for this tab. If the OAuth provider sends
 * the browser back to a different path than `/auth/callback`, the callback can
 * still find out where to hand the app's session over.
 */
export function rememberMobileAuth(params: MobileAuthParams | null): void {
  if (!params || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(params));
  } catch {
    /* private mode — the ?next= parameter still covers the normal path */
  }
}

export function recallMobileAuth(): MobileAuthParams | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MobileAuthParams>;
    if (typeof parsed.key !== 'string' || !parsed.key) return null;
    return { key: parsed.key, returnUrl: typeof parsed.returnUrl === 'string' ? parsed.returnUrl : '' };
  } catch {
    return null;
  }
}

export function forgetMobileAuth(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
