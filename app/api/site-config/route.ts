import { NextResponse } from 'next/server';
import { getSeoSettings, getSocialLinks } from '@/lib/seo.server';

export const dynamic = 'force-dynamic';

/** Public site configuration the footer fetches to stay fresh after admin changes. */
export async function GET() {
  const seo = getSeoSettings();
  return NextResponse.json(
    {
      socialLinks: getSocialLinks(),
      seo: {
        siteUrl: seo.siteUrl,
        twitterHandle: seo.twitterHandle,
        indexingEnabled: seo.indexingEnabled,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
