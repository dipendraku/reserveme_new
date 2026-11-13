import { getSupabaseAdmin } from './supabase.server';
import { appendEmailLog } from './store.server';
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
 * Dispatches transactional emails exclusively through Supabase Custom Email Provider:
 * 1) Invokes the Supabase Edge Function (`SUPABASE_EMAIL_FUNCTION`, default `send-email`)
 *    configured with your Supabase Custom SMTP credentials.
 * 2) Persists every email audit record in Supabase Postgres `public.email_logs`
 *    and the local server outbox log.
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<EmailLogRecord> {
  const emailFunctionName = process.env.SUPABASE_EMAIL_FUNCTION || 'send-email';
  const fromEmail =
    process.env.SUPABASE_EMAIL_FROM || 'ReserveMe <noreply@reserveme.example.com>';
  const supabase = getSupabaseAdmin();

  let provider: EmailLogRecord['provider'] = 'outbox';
  let deliveryStatus: EmailLogRecord['deliveryStatus'] = 'queued_preview';

  if (supabase) {
    try {
      const { data, error } = await supabase.functions.invoke<{
        delivered?: boolean;
        provider?: EmailLogRecord['provider'];
      }>(emailFunctionName, {
        body: {
          from: fromEmail,
          to: input.to,
          recipientName: input.recipientName || input.to,
          subject: input.subject,
          text: input.text,
          html: input.html,
          template: input.template,
        },
      });

      if (!error && data?.delivered !== false) {
        provider = data?.provider === 'supabase_smtp' ? 'supabase_smtp' : 'supabase';
        deliveryStatus = 'sent';
      } else if (error) {
        provider = 'supabase';
        deliveryStatus = 'queued_preview';
      }
    } catch {
      provider = 'supabase';
      deliveryStatus = 'queued_preview';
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
    createdAt: new Date().toISOString(),
  };

  appendEmailLog(record);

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
        created_at: record.createdAt,
      })
      .then(() => undefined, () => undefined);
  }

  return record;
}
