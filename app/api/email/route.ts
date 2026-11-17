import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isEmailConfigured, sendBulkEmails } from '@/lib/email.server';
import { getSmtpPublicConfig, verifySmtpConnection } from '@/lib/mailer.server';
import { getStore } from '@/lib/store.server';
import type { EmailLogRecord } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMAIL_TEMPLATES: EmailLogRecord['template'][] = [
  'welcome',
  'booking_confirmed',
  'booking_updated',
  'booking_cancelled',
  'professional_credentials',
  'role_upgraded',
  'password_reset',
  'queue_alert',
  'marketing',
  'system_test',
];

async function requireAdmin(): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const actor = uid ? getStore().users.find((user) => user.id === uid) : null;

  if (!actor || actor.role !== 'admin' || actor.suspended) {
    return {
      ok: false,
      status: 403,
      error: 'Administrator privileges required to send email through this API.',
    };
  }
  return { ok: true };
}

/** SMTP status for the admin console (never exposes the password). */
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  return NextResponse.json(
    {
      smtp: getSmtpPublicConfig(),
      configured: isEmailConfigured(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Application-level email API.
 * POST body: { to, recipientName?, subject, text, html?, template? }
 * `to` may be a single address or an array (max 100).
 */
export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = (await request.json().catch(() => ({}))) as {
    to?: string | string[];
    recipientName?: string;
    subject?: string;
    text?: string;
    html?: string;
    template?: EmailLogRecord['template'];
  };

  const recipientList = (Array.isArray(body.to) ? body.to : [body.to ?? ''])
    .map((value) => value.trim())
    .filter(Boolean);
  const subject = (body.subject ?? '').trim();
  const text = (body.text ?? '').trim();

  if (recipientList.length === 0) {
    return NextResponse.json({ error: 'At least one recipient email is required.' }, { status: 400 });
  }
  if (recipientList.length > 100) {
    return NextResponse.json({ error: 'A maximum of 100 recipients per request is allowed.' }, { status: 400 });
  }
  if (!subject || !text) {
    return NextResponse.json({ error: 'Subject and message body are required.' }, { status: 400 });
  }

  const invalid = recipientList.find((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (invalid) {
    return NextResponse.json({ error: `Invalid recipient email: ${invalid}` }, { status: 400 });
  }

  if (!isEmailConfigured()) {
    return NextResponse.json(
      {
        error:
          'SMTP is not configured. Set SMTP_* in .env or save SMTP settings in the Admin Console first.',
      },
      { status: 503 }
    );
  }

  const template: EmailLogRecord['template'] =
    body.template && EMAIL_TEMPLATES.includes(body.template) ? body.template : 'system_test';

  const result = await sendBulkEmails(
    recipientList.map((to) => ({
      to,
      recipientName: body.recipientName,
      subject,
      text,
      html: body.html,
      template,
    }))
  );

  return NextResponse.json(
    {
      sent: result.sent,
      failed: result.failed,
      skipped: result.skipped,
      emailLogs: result.results,
      emailLog: result.results[0] ?? null,
    },
    { status: result.sent > 0 ? 200 : 502 }
  );
}

/** Verify the active SMTP connection without sending a message. */
export async function PUT() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const result = await verifySmtpConnection();
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
