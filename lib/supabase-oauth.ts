'use client';

import { getSupabaseBrowserClient } from '@/lib/supabase.client';

export const GOOGLE_OAUTH_CALLBACK_PATH = '/auth/callback';

/** Only ever follow same-origin app paths after the OAuth round trip. */
export function safeRedirectPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

function describeAuthError(message: string): string {
  if (/provider is not enabled|unsupported provider/i.test(message)) {
    return 'Google sign-in is not enabled in Supabase. Enable the Google provider under Authentication → Providers and add your Google client ID and secret.';
  }
  if (/redirect.*not allowed|url.*not allowed/i.test(message)) {
    return 'This app URL is not allowed by Supabase. Add the app origin plus /auth/callback to Authentication → URL Configuration → Redirect URLs.';
  }
  if (/flow state|code verifier|non-empty/i.test(message)) {
    return 'Google sign-in could not be verified in this browser. Supabase returned you to a different host than the one that started the sign-in — add this origin + /auth/callback to Authentication → URL Configuration → Redirect URLs, then start again from here.';
  }
  return message;
}

/**
 * Absolute callback URL Supabase returns to. It must be listed under
 * Authentication → URL Configuration → Redirect URLs in the Supabase dashboard.
 */
export function googleOAuthRedirectUrl(nextPath?: string | null): string {
  const url = new URL(GOOGLE_OAUTH_CALLBACK_PATH, window.location.origin);
  const next = safeRedirectPath(nextPath);
  if (next) url.searchParams.set('next', next);
  return url.toString();
}

/**
 * Starts Google sign-in with a full-page redirect (no pop-up window), so it works
 * even when the browser blocks pop-ups or the app runs inside a webview.
 */
export async function startGoogleSignIn(nextPath?: string | null): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    throw new Error(
      'Google sign-in is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env and restart the server.'
    );
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: googleOAuthRedirectUrl(nextPath),
      queryParams: { prompt: 'select_account' },
    },
  });

  if (error) throw new Error(describeAuthError(error.message));
}

/** Exchanges the one-time PKCE code from the redirect for a Supabase access token. */
export async function completeGoogleSignIn(code: string): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Supabase is not configured for this deployment.');

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    const message = /code verifier/i.test(error.message)
      ? 'Google sign-in was started in a different tab or browser. Start the sign-in again from this tab.'
      : describeAuthError(error.message);
    throw new Error(message);
  }

  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('Google sign-in did not return a session. Please try again.');
  return accessToken;
}

/**
 * Implicit flow return (`#access_token=…`) — Supabase uses it when the redirect
 * target falls back to the Site URL. The tokens are already in the URL, so no
 * code exchange is needed, only adoption into the browser client.
 */
export async function completeImplicitSignIn(
  hash: string
): Promise<string | null> {
  if (!/access_token=/.test(hash)) return null;
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Supabase is not configured for this deployment.');

  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) return null;

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (error) throw new Error(describeAuthError(error.message));
  return accessToken;
}
