import net from 'node:net';
import { promises as dnsPromises } from 'node:dns';
import nodemailer, { type Transporter } from 'nodemailer';
import { getStore } from './store.server';
import type { SmtpConfigSource, SmtpPublicConfig } from './types';

export const DEFAULT_FROM_NAME = 'ReserveMe';

export interface ResolvedSmtpConfig {
  configured: boolean;
  source: SmtpConfigSource;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

export interface SendSmtpMailInput {
  to: string;
  recipientName?: string;
  subject: string;
  text: string;
  html?: string;
}

function envValue(name: string): string {
  return (process.env[name] ?? '').trim();
}

function readPort(): number {
  const raw = envValue('SMTP_PORT') || envValue('SUPABASE_SMTP_PORT') || '587';
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 587;
}

function readSecure(port: number): boolean {
  const raw = (envValue('SMTP_SECURE') || envValue('SUPABASE_SMTP_SECURE')).toLowerCase();
  if (raw) return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
  return port === 465;
}

function parseFromHeader(header: string): { name: string; email: string } {
  const match = header.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) {
    return { name: match[1].replace(/^"|"$/g, '').trim(), email: match[2].trim() };
  }
  return { name: '', email: header.trim() };
}

function normalisePort(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 587;
  return Math.round(parsed);
}

/**
 * Resolves the effective SMTP configuration.
 * Custom settings saved from the Admin Console win when `enabled` is true;
 * otherwise SMTP_* environment variables (with legacy SUPABASE_SMTP_* fallbacks) are used.
 */
export function resolveSmtpConfig(): ResolvedSmtpConfig {
  const custom = getStore().settings.smtp;

  if (custom?.enabled) {
    const host = custom.host.trim();
    const username = custom.username.trim();
    const password = custom.password || envValue('SMTP_PASS') || envValue('SUPABASE_SMTP_PASS');
    const fromEmail = custom.fromEmail.trim() || username;
    const port = normalisePort(custom.port);
    const secure = typeof custom.secure === 'boolean' ? custom.secure : port === 465;
    return {
      configured: Boolean(host && fromEmail && (!username || password)),
      source: 'custom',
      host,
      port,
      secure,
      username,
      password,
      fromName: custom.fromName.trim() || DEFAULT_FROM_NAME,
      fromEmail,
      replyTo: custom.replyTo.trim(),
    };
  }

  const host = envValue('SMTP_HOST') || envValue('SUPABASE_SMTP_HOST');
  const username = envValue('SMTP_USER') || envValue('SUPABASE_SMTP_USER');
  const password = envValue('SMTP_PASS') || envValue('SUPABASE_SMTP_PASS');
  const port = readPort();
  const secure = readSecure(port);

  const fromHeader = envValue('SMTP_FROM') || envValue('SUPABASE_EMAIL_FROM');
  const parsedHeader = parseFromHeader(fromHeader);
  const fromEmail = envValue('SMTP_FROM_EMAIL') || parsedHeader.email;
  const fromName = envValue('SMTP_FROM_NAME') || parsedHeader.name || DEFAULT_FROM_NAME;

  return {
    configured: Boolean(host && fromEmail && (!username || password)),
    source: host || fromEmail ? 'environment' : 'none',
    host,
    port,
    secure,
    username,
    password,
    fromName,
    fromEmail,
    replyTo: envValue('SMTP_REPLY_TO'),
  };
}

/** Safe representation for API responses — never includes the SMTP password. */
export function getSmtpPublicConfig(): SmtpPublicConfig {
  const config = resolveSmtpConfig();
  return {
    configured: config.configured,
    source: config.source,
    host: config.host,
    port: config.port,
    secure: config.secure,
    username: config.username,
    fromName: config.fromName,
    fromEmail: config.fromEmail,
    replyTo: config.replyTo,
    passwordConfigured: Boolean(config.password),
  };
}

let cachedTransport: { key: string; transporter: Transporter } | null = null;

/**
 * Nodemailer resolves hosts with c-ares (`dns.resolve4`/`resolve6`), which can stall and
 * time out on Windows/local resolver setups even though the OS resolver works. Resolve
 * through `dns.lookup` here, then pass the address to nodemailer while keeping the
 * original hostname as the TLS server name for SNI/certificate validation.
 */
async function resolveTransportHost(host: string): Promise<{ host: string; servername?: string }> {
  if (net.isIP(host)) return { host };
  try {
    const addresses = await dnsPromises.lookup(host, { all: true, verbatim: false });
    const preferred = addresses.find((entry) => entry.family === 4) ?? addresses[0];
    if (preferred) return { host: preferred.address, servername: host };
  } catch {
    // Fall back to nodemailer's own hostname resolution.
  }
  return { host };
}

async function getTransporter(config: ResolvedSmtpConfig): Promise<Transporter> {
  const resolved = await resolveTransportHost(config.host);
  const key = [
    resolved.host,
    config.host,
    config.port,
    config.secure,
    config.username,
    config.password,
  ].join('|');
  if (cachedTransport?.key === key) return cachedTransport.transporter;

  const transporter = nodemailer.createTransport({
    host: resolved.host,
    servername: resolved.servername,
    port: config.port,
    secure: config.secure,
    auth: config.username ? { user: config.username, pass: config.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  cachedTransport = { key, transporter };
  return transporter;
}

function formatFrom(config: ResolvedSmtpConfig): string {
  return config.fromName ? `${config.fromName} <${config.fromEmail}>` : config.fromEmail;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendSmtpMail(
  input: SendSmtpMailInput
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const config = resolveSmtpConfig();
  if (!config.configured) {
    return {
      ok: false,
      error:
        'SMTP is not configured. Set SMTP_HOST/SMTP_USER/SMTP_PASS/SMTP_FROM in .env or configure SMTP in the Admin Console.',
    };
  }

  try {
    const transporter = await getTransporter(config);
    const info = await transporter.sendMail({
      from: formatFrom(config),
      to: input.to,
      replyTo: config.replyTo || undefined,
      subject: input.subject,
      text: input.text,
      html:
        input.html ??
        `<div style="font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.6;color:#0A1628">${escapeHtml(
          input.text
        ).replace(/\n/g, '<br/>')}</div>`,
    });

    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unknown SMTP delivery error.',
    };
  }
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; error?: string }> {
  const config = resolveSmtpConfig();
  if (!config.configured) {
    return { ok: false, error: 'SMTP is not configured yet.' };
  }
  try {
    const transporter = await getTransporter(config);
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to connect to the SMTP server.',
    };
  }
}
