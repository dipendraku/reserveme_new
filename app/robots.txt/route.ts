import { NextResponse } from 'next/server';
import { buildRobotsTxt } from '@/lib/seo.server';

export const dynamic = 'force-dynamic';

/** Dynamic `/robots.txt` generated from Admin → SEO & Social settings. */
export async function GET() {
  return new NextResponse(buildRobotsTxt(), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    },
  });
}
