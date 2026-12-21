import { NextResponse } from 'next/server';
import { getTurnstilePublicConfig } from '@/lib/turnstile.server';

export const dynamic = 'force-dynamic';

/** Browser-safe Cloudflare Turnstile configuration for the form widgets. */
export async function GET() {
  return NextResponse.json(getTurnstilePublicConfig(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
