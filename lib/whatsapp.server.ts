import { getStore } from './store.server';
import type { WhatsappConfigSource, WhatsappPublicConfig, WhatsappSettings } from './types';

/**
 * WhatsApp transport.
 *
 * `meta` talks to the official WhatsApp Cloud API:
 *   POST https://graph.facebook.com/{apiVersion}/{phoneNumberId}/messages
 * `webhook` forwards a JSON envelope to any bridge (Twilio/Baileys/WATI/n8n).
 *
 * Admin-console values win; the WHATSAPP_* environment variables are the
 * fallback so a deployment can be configured without opening the console.
 */

const DEFAULT_API_VERSION = 'v21.0';

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

/** A blank console value means "not set here", so the environment takes over. */
function pick(stored: string | undefined, envName: string): string {
  const value = (stored ?? '').trim();
  return value || env(envName);
}

export interface ResolvedWhatsappConfig {
  settings: WhatsappSettings;
  source: WhatsappConfigSource;
  configured: boolean;
  callbackUrl: string;
}

/** Site origin used to render the webhook callback URL shown in the console. */
export function whatsappCallbackUrl(origin?: string): string {
  const configured = env('APP_URL').replace(/\/+$/, '');
  // Meta needs a publicly reachable URL, so a real APP_URL wins over the origin
  // the admin happens to be browsing from (localhost during development).
  const publicAppUrl = /^https?:\/\//i.test(configured) && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(configured)
    ? configured
    : '';
  const base = (publicAppUrl || origin || configured || 'https://reserveme.org').replace(/\/+$/, '');
  return `${base}/api/whatsapp/webhook`;
}

export function resolveWhatsappConfig(origin?: string): ResolvedWhatsappConfig {
  const store = getStore();
  const stored = store.settings.whatsapp;
  const legacySender = store.settings.whatsappSenderNumber ?? '';

  // Without an explicit WHATSAPP_ENABLED, having an env access token implies the
  // feature is on — otherwise a headless deployment would silently skip sending.
  const envEnabled = env('WHATSAPP_ENABLED');

  const settings: WhatsappSettings = {
    enabled:
      stored?.enabled === true ||
      (envEnabled ? envEnabled === 'true' : env('WHATSAPP_ACCESS_TOKEN') !== ''),
    provider: stored?.provider === 'webhook' ? 'webhook' : 'meta',
    phoneNumberId: pick(stored?.phoneNumberId, 'WHATSAPP_PHONE_NUMBER_ID'),
    wabaId: pick(stored?.wabaId, 'WHATSAPP_WABA_ID'),
    accessToken: pick(stored?.accessToken, 'WHATSAPP_ACCESS_TOKEN'),
    verifyToken: pick(stored?.verifyToken, 'WHATSAPP_VERIFY_TOKEN'),
    apiVersion: pick(stored?.apiVersion, 'WHATSAPP_API_VERSION') || DEFAULT_API_VERSION,
    senderNumber: pick(stored?.senderNumber, 'WHATSAPP_SENDER_NUMBER') || (legacySender ?? '').trim(),
    defaultDialCode: pick(stored?.defaultDialCode, 'WHATSAPP_DEFAULT_DIAL_CODE'),
    notificationsEnabled: stored?.notificationsEnabled !== false,
    queueAlertsEnabled: stored?.queueAlertsEnabled !== false,
    marketingEnabled: stored?.marketingEnabled === true,
    marketingTemplateName: (stored?.marketingTemplateName ?? '').trim(),
    marketingTemplateLang: (stored?.marketingTemplateLang || 'en').trim(),
    webhookUrl: pick(stored?.webhookUrl, 'WHATSAPP_WEBHOOK_URL'),
  };

  const source: WhatsappConfigSource = (stored?.accessToken ?? '').trim()
    ? 'custom'
    : settings.accessToken
      ? 'environment'
      : 'none';

  const configured =
    settings.enabled &&
    (settings.provider === 'webhook'
      ? settings.webhookUrl.length > 0
      : settings.phoneNumberId.length > 0 && settings.accessToken.length > 0);

  return { settings, source, configured, callbackUrl: whatsappCallbackUrl(origin) };
}

export function getWhatsappPublicConfig(origin?: string): WhatsappPublicConfig {
  const { settings, source, configured, callbackUrl } = resolveWhatsappConfig(origin);
  return {
    enabled: settings.enabled,
    configured,
    provider: settings.provider,
    source,
    senderNumber: settings.senderNumber,
    defaultDialCode: settings.defaultDialCode,
    notificationsEnabled: settings.notificationsEnabled,
    queueAlertsEnabled: settings.queueAlertsEnabled,
    marketingEnabled: settings.marketingEnabled,
    marketingTemplateName: settings.marketingTemplateName,
    marketingTemplateLang: settings.marketingTemplateLang,
    phoneNumberId: settings.phoneNumberId,
    wabaId: settings.wabaId,
    apiVersion: settings.apiVersion,
    tokenConfigured: settings.accessToken.length > 0,
    verifyTokenConfigured: settings.verifyToken.length > 0,
    webhookConfigured: settings.webhookUrl.length > 0,
    webhookCallbackUrl: callbackUrl,
  };
}

export function isWhatsappConfigured(): boolean {
  return resolveWhatsappConfig().configured;
}

/**
 * Digits-only, international form accepted by WhatsApp (`919841234567`).
 * A leading `+` is trusted; otherwise the trunk `0` is dropped and the default
 * dial code is prefixed.
 */
export function normalizeWhatsappNumber(raw: string, defaultDialCode = ''): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  const explicitInternational = value.startsWith('+') || value.startsWith('00');
  let digits = value.replace(/\D/g, '');
  if (value.startsWith('00')) digits = digits.slice(2);
  if (!digits) return null;

  const dial = defaultDialCode.replace(/\D/g, '');
  if (explicitInternational) return digits.length >= 8 ? digits : null;
  if (dial && digits.startsWith(dial) && digits.length >= dial.length + 6) return digits;
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (!dial) return digits.length >= 8 ? digits : null;
  return digits.length >= 6 ? `${dial}${digits}` : null;
}

export type WhatsappCategory = 'order' | 'queue' | 'marketing' | 'system';

export interface SendWhatsappMessageInput {
  toPhone: string;
  recipientName?: string;
  /** Plain text body (sent as a text message). */
  message: string;
  category?: WhatsappCategory;
}

export interface SendWhatsappResult {
  ok: boolean;
  status: 'sent' | 'skipped' | 'not_configured' | 'invalid_number' | 'failed';
  provider: 'meta_cloud' | 'whatsapp_webhook' | 'whatsapp_outbox';
  transport: 'meta' | 'webhook' | 'none';
  message: string;
  error?: string;
}

/** True when the category is enabled by the admin switches. */
export function isWhatsappCategoryEnabled(category: WhatsappCategory): boolean {
  const { settings } = resolveWhatsappConfig();
  if (!settings.enabled) return false;
  if (category === 'marketing') return settings.marketingEnabled;
  if (category === 'queue') return settings.queueAlertsEnabled && settings.notificationsEnabled;
  if (category === 'order') return settings.notificationsEnabled;
  return true;
}

function metaEndpoint(settings: WhatsappSettings): string {
  return `https://graph.facebook.com/${settings.apiVersion || DEFAULT_API_VERSION}/${settings.phoneNumberId}/messages`;
}

/** Delivers a plain text WhatsApp message. */
export async function sendWhatsappText(
  input: SendWhatsappMessageInput
): Promise<SendWhatsappResult> {
  const { settings, configured } = resolveWhatsappConfig();
  const category = input.category ?? 'system';

  if (!settings.enabled) {
    return { ok: false, status: 'skipped', provider: 'whatsapp_outbox', transport: 'none', message: 'WhatsApp is disabled.' };
  }
  if (!isWhatsappCategoryEnabled(category)) {
    return {
      ok: false,
      status: 'skipped',
      provider: 'whatsapp_outbox',
      transport: 'none',
      message: `WhatsApp ${category} messages are turned off in the admin console.`,
    };
  }
  if (!configured) {
    return {
      ok: false,
      status: 'not_configured',
      provider: 'whatsapp_outbox',
      transport: 'none',
      message: 'WhatsApp is not configured (missing access token / phone number id / webhook).',
    };
  }

  const to = normalizeWhatsappNumber(input.toPhone, settings.defaultDialCode);
  if (!to) {
    return {
      ok: false,
      status: 'invalid_number',
      provider: settings.provider === 'webhook' ? 'whatsapp_webhook' : 'meta_cloud',
      transport: settings.provider,
      message: `“${input.toPhone}” is not a valid WhatsApp number.`,
    };
  }

  if (settings.provider === 'webhook') {
    try {
      const res = await fetch(settings.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: settings.senderNumber,
          to,
          recipientName: input.recipientName || to,
          message: input.message,
          category,
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          status: 'failed',
          provider: 'whatsapp_webhook',
          transport: 'webhook',
          message: `Bridge responded ${res.status}.`,
          error: (await res.text().catch(() => '')).slice(0, 300),
        };
      }
      return { ok: true, status: 'sent', provider: 'whatsapp_webhook', transport: 'webhook', message: 'Sent via webhook bridge.' };
    } catch (error) {
      return {
        ok: false,
        status: 'failed',
        provider: 'whatsapp_webhook',
        transport: 'webhook',
        message: 'The webhook bridge could not be reached.',
        error: error instanceof Error ? error.message : undefined,
      };
    }
  }

  // Official WhatsApp Cloud API.
  try {
    const res = await fetch(metaEndpoint(settings), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: input.message },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      messages?: Array<{ id: string }>;
    };
    if (!res.ok) {
      return {
        ok: false,
        status: 'failed',
        provider: 'meta_cloud',
        transport: 'meta',
        message: body.error?.message ?? `Cloud API responded ${res.status}.`,
        error: body.error?.message,
      };
    }
    return {
      ok: true,
      status: 'sent',
      provider: 'meta_cloud',
      transport: 'meta',
      message: `Sent (message id ${body.messages?.[0]?.id ?? 'n/a'}).`,
    };
  } catch (error) {
    return {
      ok: false,
      status: 'failed',
      provider: 'meta_cloud',
      transport: 'meta',
      message: 'The WhatsApp Cloud API could not be reached.',
      error: error instanceof Error ? error.message : undefined,
    };
  }
}

/**
 * Sends an approved template. Required by Meta for business-initiated messages
 * (marketing) outside the 24-hour customer service window.
 */
export async function sendWhatsappTemplate(input: {
  toPhone: string;
  recipientName?: string;
  templateName: string;
  languageCode?: string;
  /** Ordered body parameters ({{1}}, {{2}}…). */
  parameters?: string[];
  category?: WhatsappCategory;
}): Promise<SendWhatsappResult> {
  const { settings } = resolveWhatsappConfig();
  const to = normalizeWhatsappNumber(input.toPhone, settings.defaultDialCode);
  if (!to) {
    return {
      ok: false,
      status: 'invalid_number',
      provider: 'meta_cloud',
      transport: 'meta',
      message: `“${input.toPhone}” is not a valid WhatsApp number.`,
    };
  }
  if (settings.provider === 'webhook') {
    // Bridges template themselves; fall back to text with the parameters inlined.
    const body =
      input.parameters?.length
        ? `${input.templateName}: ${input.parameters.join(' · ')}`
        : input.templateName;
    return sendWhatsappText({
      toPhone: to,
      recipientName: input.recipientName,
      message: body,
      category: input.category ?? 'marketing',
    });
  }
  if (!settings.enabled || !settings.phoneNumberId || !settings.accessToken) {
    return {
      ok: false,
      status: 'not_configured',
      provider: 'meta_cloud',
      transport: 'meta',
      message: 'WhatsApp is not configured for template messages.',
    };
  }

  try {
    const res = await fetch(metaEndpoint(settings), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: input.templateName,
          language: { code: input.languageCode || 'en' },
          ...(input.parameters?.length
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: input.parameters.map((text) => ({ type: 'text', text })),
                  },
                ],
              }
            : {}),
        },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      messages?: Array<{ id: string }>;
    };
    if (!res.ok) {
      return {
        ok: false,
        status: 'failed',
        provider: 'meta_cloud',
        transport: 'meta',
        message: body.error?.message ?? `Cloud API responded ${res.status}.`,
        error: body.error?.message,
      };
    }
    return {
      ok: true,
      status: 'sent',
      provider: 'meta_cloud',
      transport: 'meta',
      message: `Template “${input.templateName}” sent (id ${body.messages?.[0]?.id ?? 'n/a'}).`,
    };
  } catch (error) {
    return {
      ok: false,
      status: 'failed',
      provider: 'meta_cloud',
      transport: 'meta',
      message: 'The WhatsApp Cloud API could not be reached.',
      error: error instanceof Error ? error.message : undefined,
    };
  }
}

/** Checks the `hub.challenge` handshake Meta sends when saving the callback URL. */
export function verifyWebhookSubscription(
  mode: string | null,
  token: string | null,
  challenge: string | null
): { ok: boolean; challenge: string | null; reason?: string } {
  const { settings } = resolveWhatsappConfig();
  const expected = settings.verifyToken || env('WHATSAPP_VERIFY_TOKEN');
  if (mode !== 'subscribe') return { ok: false, challenge: null, reason: 'Unsupported mode.' };
  if (!expected) return { ok: false, challenge: null, reason: 'No verify token is configured.' };
  if (!token || token !== expected) return { ok: false, challenge: null, reason: 'Verify token mismatch.' };
  return { ok: true, challenge };
}
