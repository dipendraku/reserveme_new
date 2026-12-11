import { NextResponse } from 'next/server';
import { getMobileAppRelease } from '@/lib/mobile-app.server';

/**
 * Public description of the published Android build so the footer stays correct
 * even on statically rendered pages (short cache, no secrets).
 */
export async function GET() {
  return NextResponse.json(getMobileAppRelease(), {
    headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' },
  });
}
