import { NextResponse } from 'next/server';
import { getLiveSupportPublicConfig } from '@/lib/live-support.server';

export const dynamic = 'force-dynamic';

/** Browser-safe tawk.to configuration for the site-wide chat widget. */
export async function GET() {
  return NextResponse.json(getLiveSupportPublicConfig(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
