import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedAnonServerClient: SupabaseClient | null = null;

function isRealHttpUrl(value: string): boolean {
  if (!value || value.includes('YOUR_PROJECT_REF') || value.includes('MY_')) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isRealKey(value: string): boolean {
  return Boolean(
    value &&
      value.length > 20 &&
      !value.includes('YOUR_SUPABASE_') &&
      !value.includes('MY_')
  );
}

function readServerEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  const validUrl = isRealHttpUrl(url);
  const validAnon = isRealKey(anonKey);
  const validService = isRealKey(serviceKey);

  return {
    url,
    anonKey,
    serviceKey,
    hasPublicClient: validUrl && validAnon,
    hasAdminClient: validUrl && validService,
  };
}

export function getSupabaseBackendStatus() {
  const env = readServerEnv();
  return {
    configured: env.hasPublicClient || env.hasAdminClient,
    url: env.hasPublicClient || env.hasAdminClient ? env.url : null,
    hasServiceRole: env.hasAdminClient,
    supabaseConfigured: env.hasPublicClient || env.hasAdminClient,
    supabaseAdminConfigured: env.hasAdminClient,
    supabaseAuthConfigured: env.hasPublicClient,
  };
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const { url, serviceKey, hasAdminClient } = readServerEnv();
  if (!hasAdminClient) return null;
  if (!cachedAdminClient) {
    try {
      cachedAdminClient = createClient(url, serviceKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } catch {
      return null;
    }
  }
  return cachedAdminClient;
}

export function getSupabaseServerAnon(): SupabaseClient | null {
  const { url, anonKey, hasPublicClient } = readServerEnv();
  if (!hasPublicClient) return null;
  if (!cachedAnonServerClient) {
    try {
      cachedAnonServerClient = createClient(url, anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } catch {
      return null;
    }
  }
  return cachedAnonServerClient;
}
