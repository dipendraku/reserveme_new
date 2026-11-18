import { getStore } from './store.server';
import type { SmsPublicConfig, SmsSettings } from './types';

/** Aakash SMS v4 send-user endpoint (see the provider's v4 README). */
const AAKASH_SEND_URL = 'https://sms.aakashsms.com/sms/v4/send-user';

export interface ResolvedSmsConfig {
  settings: SmsSettings;
  authToken: string;
  tokenSource: 'custom' | 'environment' | 'none';
  configured: boolean;
}

export interface SendSmsResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'not_configured' | 'invalid_number';
  provider: 'aakashsms' | 'none';
  message: string;
}

function envValue(name: string): string {
  return (process.env[name] ?? '').trim();
}

/** Settings saved in the Admin Console win; AAKASH_SMS_* environment values are the fallback. */
export function resolveSmsConfig(): ResolvedSmsConfig {
  const stored = getStore().settings.sms;
  const settings: SmsSettings = {
    enabled: Boolean(stored?.enabled),
    provider: 'aakashsms',
    authToken: (stored?.authToken ?? '').trim(),
    senderName: (stored?.senderName ?? '').trim() || 'ReserveMe',
    otpEnabled: stored?.otpEnabled !== false,
    notificationsEnabled: stored?.notificationsEnabled !== false,
  };

  const envToken = envValue('AAKASH_SMS_AUTH_TOKEN');
  const authToken = settings.authToken || envToken;
  const tokenSource = settings.authToken ? 'custom' : envToken ? 'environment' : 'none';

  return {
    settings,
    authToken,
    tokenSource,
    configured: settings.enabled && authToken.length > 0,
  };
}

export function getSmsPublicConfig(): SmsPublicConfig {
  const { settings, configured, tokenSource } = resolveSmsConfig();
  return {
    enabled: settings.enabled,
    configured,
    provider: 'aakashsms',
    senderName: settings.senderName,
    otpEnabled: settings.otpEnabled,
    notificationsEnabled: settings.notificationsEnabled,
    tokenConfigured: tokenSource !== 'none',
    tokenSource,
  };
}

export function isSmsConfigured(): boolean {
  return resolveSmsConfig().configured;
}

/**
 * Aakash SMS accepts 10-digit Nepali mobile numbers. Accepts the common input
 * formats (+977 98…, 0098…, 098…) and returns the canonical 10-digit form.
 */
export function normalizeNepaliMobile(raw: string): string | null {
  const digits = (raw ?? '').replace(/[^\d]/g, '');
  if (!digits) return null;
  let local = digits;
  if (digits.length === 13 && digits.startsWith('977')) local = digits.slice(3);
  else if (digits.length === 14 && digits.startsWith('00977')) local = digits.slice(5);
  else if (digits.length === 11 && digits.startsWith('0')) local = digits.slice(1);
  return /^9[6-8]\d{8}$/.test(local) ? local : null;
}

interface AakashResponse {
  error?: boolean;
  message?: string;
  responses?: Array<{
    error?: boolean;
    message?: string;
    data?: { valid?: Array<{ mobile?: string; status?: string }>; invalid?: unknown[] };
  }>;
  errors?: Array<{ message?: string } | string>;
}

function describeFailure(payload: AakashResponse): string {
  const nested = payload.errors
    ?.map((entry) => (typeof entry === 'string' ? entry : entry.message ?? ''))
    .filter(Boolean)
    .join(' ');
  return (
    nested ||
    payload.message ||
    payload.responses?.find((entry) => entry.error)?.message ||
    'The SMS gateway rejected the message.'
  );
}

/** Sends one SMS through Aakash SMS v4. Never throws: callers decide how loud to be. */
export async function sendSms(input: { to: string; text: string }): Promise<SendSmsResult> {
  const { settings, authToken, configured } = resolveSmsConfig();
  if (!configured) {
    return {
      ok: false,
      status: 'not_configured',
      provider: 'none',
      message:
        'SMS is not configured. Enable it in Admin Console → Settings → SMS & OTP and add the Aakash SMS auth token.',
    };
  }

  const to = normalizeNepaliMobile(input.to);
  if (!to) {
    return {
      ok: false,
      status: 'invalid_number',
      provider: 'aakashsms',
      message: 'Enter a valid 10-digit Nepali mobile number for SMS delivery.',
    };
  }

  const text = input.text.trim();
  if (!text) {
    return { ok: false, status: 'failed', provider: 'aakashsms', message: 'SMS text is empty.' };
  }

  try {
    const res = await fetch(AAKASH_SEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'auth-token': authToken,
      },
      body: JSON.stringify({ to: [to], text: [text] }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });

    const payload = (await res.json().catch(() => ({}))) as AakashResponse;
    const valid = payload.responses?.some(
      (entry) => (entry.data?.valid?.length ?? 0) > 0 && entry.error !== true
    );

    if (res.ok && payload.error !== true && valid) {
      return {
        ok: true,
        status: 'sent',
        provider: 'aakashsms',
        message: `SMS queued for ${to} via Aakash SMS${settings.senderName ? ` (${settings.senderName})` : ''}.`,
      };
    }

    return {
      ok: false,
      status: 'failed',
      provider: 'aakashsms',
      message: describeFailure(payload),
    };
  } catch (error) {
    return {
      ok: false,
      status: 'failed',
      provider: 'aakashsms',
      message: error instanceof Error ? error.message : 'Unable to reach the SMS gateway.',
    };
  }
}

/** Sends one SMS through Aakash SMS v4. Never throws: callers decide how loud to be. */