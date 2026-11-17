import { resolveSmtpConfig, sendSmtpMail } from './mailer.server';
import { appendEmailLog } from './store.server';
import { getSupabaseAdmin } from './supabase.server';
import type { EmailLogRecord } from './types';

export interface SendEmailInput {
  to: string;
  recipientName?: string;
  subject: string;
  template: EmailLogRecord['template'];
  text: string;
  html?: string;
}

/**
 * Single application-level entry point for every outgoing email
 * (OTP/reset codes, booking notifications, queue alerts, credentials, marketing).
 *
 * Delivery uses the SMTP configuration resolved by `lib/mailer.server.ts`
 * (Admin Console custom settings first, then SMTP_* env vars).
 * Every attempt is written to the local email log, and mirrored to
 * Supabase `email_logs` when a service-role client is available.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<EmailLogRecord> {
  const config = resolveSmtpConfig();

  let provider: EmailLogRecord['provider'] = 'outbox';
  let deliveryStatus: EmailLogRecord['deliveryStatus'] = 'queued_preview';
  let deliveryError: string | undefined;

  if (config.configured) {
    const result = await sendSmtpMail({
      to: input.to,
      recipientName: input.recipientName,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    provider = 'smtp';
    deliveryStatus = result.ok ? 'sent' : 'failed';
    deliveryError = result.ok ? undefined : result.error;
    if (!result.ok) {
      console.warn(`[email] SMTP delivery failed for ${input.to}: ${result.error}`);
    }
  }

  const record: EmailLogRecord = {
    id: `mail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    recipientEmail: input.to,
    recipientName: input.recipientName || input.to,
    subject: input.subject,
    template: input.template,
    bodyPreview: input.text,
    provider,
    deliveryStatus,
    deliveryError,
    createdAt: new Date().toISOString(),
  };

  appendEmailLog(record);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    void supabase
      .from('email_logs')
      .insert({
        id: record.id,
        recipient_email: record.recipientEmail,
        recipient_name: record.recipientName,
        subject: record.subject,
        template: record.template,
        body_preview: record.bodyPreview,
        provider: record.provider,
        delivery_status: record.deliveryStatus,
        metadata: deliveryError ? { deliveryError } : {},
        created_at: record.createdAt,
      })
      .then(
        () => undefined,
        () => undefined
      );
  }

  return record;
}

export async function sendBulkEmails(inputs: SendEmailInput[]): Promise<{
  sent: number;
  failed: number;
  skipped: number;
  results: EmailLogRecord[];
}> {
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const results: EmailLogRecord[] = [];

  for (const input of inputs) {
    const record = await sendTransactionalEmail(input);
    results.push(record);
    if (record.deliveryStatus === 'sent') sent += 1;
    else if (record.deliveryStatus === 'failed') failed += 1;
    else skipped += 1;
  }

  return { sent, failed, skipped, results };
}

export function isEmailConfigured(): boolean {
  return resolveSmtpConfig().configured;
}
