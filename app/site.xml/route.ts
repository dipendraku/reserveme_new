import { NextResponse } from 'next/server';
import { getStore } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

const BASE_URL = 'https://reserveme.org';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const store = getStore();
  const nowIso = new Date().toISOString();

  const urls: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${BASE_URL}/`, lastmod: nowIso, changefreq: 'daily', priority: '1.0' },
    { loc: `${BASE_URL}/find-pro`, lastmod: nowIso, changefreq: 'hourly', priority: '0.95' },
    { loc: `${BASE_URL}/book`, lastmod: nowIso, changefreq: 'daily', priority: '0.85' },
    { loc: `${BASE_URL}/llms.txt`, lastmod: nowIso, changefreq: 'daily', priority: '0.6' },
  ];

  for (const pro of store.professionals) {
    urls.push({
      loc: `${BASE_URL}/provider/${encodeURIComponent(pro.id)}`,
      lastmod: nowIso,
      changefreq: 'daily',
      priority: pro.verified ? '0.9' : '0.7',
    });
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (item) => `  <url>
    <loc>${escapeXml(item.loc)}</loc>
    <lastmod>${escapeXml(item.lastmod)}</lastmod>
    <changefreq>${item.changefreq}</changefreq>
    <priority>${item.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
