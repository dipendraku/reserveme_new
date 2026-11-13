// Supabase Edge Function: send-email
// Uses your Supabase Project's Custom SMTP / Email Provider secrets:
//   SUPABASE_SMTP_HOST, SUPABASE_SMTP_PORT, SUPABASE_SMTP_USER, SUPABASE_SMTP_PASS, SUPABASE_EMAIL_FROM
// Deploy with: supabase functions deploy send-email

// @ts-ignore -- Deno URL import for Supabase Edge Runtime
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// @ts-ignore -- Deno npm specifier for Supabase Edge Runtime
import nodemailer from 'npm:nodemailer@6.9.16';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

interface EmailPayload {
  from?: string;
  to: string;
  recipientName?: string;
  subject: string;
  text: string;
  html?: string;
  template?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const payload = (await req.json()) as EmailPayload;
    if (!payload.to || !payload.subject || !payload.text) {
      return new Response(JSON.stringify({ error: 'Missing required fields: to, subject, text' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const smtpHost = Deno.env.get('SUPABASE_SMTP_HOST');
    const smtpPort = Number(Deno.env.get('SUPABASE_SMTP_PORT') ?? '587');
    const smtpUser = Deno.env.get('SUPABASE_SMTP_USER');
    const smtpPass = Deno.env.get('SUPABASE_SMTP_PASS');
    const defaultFrom =
      Deno.env.get('SUPABASE_EMAIL_FROM') ??
      payload.from ??
      'ReserveMe <noreply@reserveme.example.com>';

    if (!smtpHost || !smtpUser || !smtpPass) {
      return new Response(
        JSON.stringify({
          error:
            'Supabase Custom SMTP secrets (SUPABASE_SMTP_HOST, SUPABASE_SMTP_USER, SUPABASE_SMTP_PASS) are not configured on this Edge Function.',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: defaultFrom,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html ?? `<p>${payload.text.replace(/\n/g, '<br/>')}</p>`,
    });

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (supabaseUrl && serviceKey) {
      const supabase = createClient(supabaseUrl, serviceKey);
      await supabase.from('email_logs').upsert({
        id: `mail-fn-${crypto.randomUUID()}`,
        recipient_email: payload.to,
        recipient_name: payload.recipientName ?? payload.to,
        subject: payload.subject,
        template: payload.template ?? 'system_test',
        body_preview: payload.text,
        provider: 'supabase_smtp',
        delivery_status: 'sent',
      });
    }

    return new Response(JSON.stringify({ delivered: true, provider: 'supabase_smtp' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to send via Supabase SMTP.';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
