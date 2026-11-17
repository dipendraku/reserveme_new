import { NextResponse } from 'next/server';
import { sendCommissionReminders } from '@/lib/notifications.server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Daily commission reminder job.
 *
 * Intended to be called once a day by a scheduler (GitHub Actions, Vercel Cron,
 * EasyCron, Windows Task Scheduler, etc.):
 *
 *   GET /api/cron/commission-reminders?secret=$CRON_SECRET
 *
 * Set CRON_SECRET in .env to protect the endpoint. When CRON_SECRET is empty the
 * endpoint refuses to run so reminders can never be triggered anonymously.
 * The admin console also exposes a manual "Send reminders now" button.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? '';

  if (!secret) {
    return NextResponse.json(
      {
        error:
          'CRON_SECRET is not configured. Set it in .env to enable the daily commission reminder job.',
      },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const provided =
    searchParams.get('secret') ?? request.headers.get('authorization')?.replace('Bearer ', '') ?? '';

  if (provided !== secret) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const result = await sendCommissionReminders();
  return NextResponse.json(
    { ok: true, ranAt: new Date().toISOString(), ...result },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
