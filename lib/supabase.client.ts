'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

function readClientEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const validUrl =
    Boolean(url) &&
    (url.startsWith('https://') || url.startsWith('http://')) &&
    !url.includes('YOUR_PROJECT_REF') &&
    !url.includes('MY_');
  const validAnon =
    Boolean(anonKey) &&
    anonKey.length > 20 &&
    !anonKey.includes('YOUR_SUPABASE_') &&
    !anonKey.includes('MY_');
  return { url, anonKey, configured: validUrl && validAnon };
}

export function isSupabaseClientConfigured(): boolean {
  return readClientEnv().configured;
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  const { url, anonKey, configured } = readClientEnv();
  if (!configured) return null;
  if (!browserClient) {
    try {
      browserClient = createClient(url, anonKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          // The OAuth hand-off is exchanged explicitly on /auth/callback so the
          // single-use PKCE code is never consumed twice.
          detectSessionInUrl: false,
        },
      });
    } catch {
      return null;
    }
  }
  return browserClient;
}
