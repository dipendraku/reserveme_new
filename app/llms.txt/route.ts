import { NextResponse } from 'next/server';
import { formatMoney } from '@/lib/format';
import { getStore } from '@/lib/store.server';
import { listPublishedBlogs } from '@/lib/blog';
import { getSeoSettings, getSocialLinks } from '@/lib/seo.server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = getStore();
  const seo = getSeoSettings();
  const social = getSocialLinks();
  const baseUrl = seo.siteUrl;
  const categories = store.settings.categories.join(', ');
  const socialLines = Object.entries(social)
    .filter(([, url]) => Boolean(url))
    .map(([network, url]) => `- ${network}: ${url}`);

  const lines: string[] = [
    `# ${seo.siteTitle}`,
    `> Official site: ${baseUrl}/`,
    `> Sitemap (Google SEO): ${baseUrl}/site.xml`,
    '',
    seo.siteDescription,
    '',
    '## Key Public Pages',
    `- [Home](${baseUrl}/): Overview of ReserveMe and verified local specialists.`,
    `- [Find a Pro Map Directory](${baseUrl}/find-pro): Interactive map and cascading Country/State/District/Landmark search.`,
    `- [Instant Booking Checkout](${baseUrl}/book): Reserve a specialist time slot with ReserveMe Wallet, Card, Apple Pay, UPI, or Cash.`,
    `- [Blog](${baseUrl}/blog): Expert guides, studio spotlights and product updates.`,
    '',
    '## Supported Service Categories',
    categories,
    '',
    '## Verified Specialists Directory',
    ...store.professionals
      .filter((pro) => pro.listed !== false)
      .map((pro) => {
        const status = pro.bookingEnabled ? 'Accepting Reservations' : 'Not Accepting Reservations';
        const currency = pro.currency || 'USD';
        const price = formatMoney(pro.startingPriceCents, currency);
        const location = [pro.landmark || pro.neighborhood, pro.district || pro.city, pro.state, pro.country]
          .filter(Boolean)
          .join(', ');
        return `- [${pro.businessName} — ${pro.name}](${baseUrl}/provider/${pro.id}): ${pro.category} · ${location} · ${status} · Avg Wait ~${pro.averageWaitMinutes} min · Starting from ${price} · Rating ${pro.averageRating.toFixed(1)}/5 (${pro.reviewCount} reviews)`;
      }),
  ];

  const posts = listPublishedBlogs(store.blogs ?? []);
  if (posts.length > 0) {
    lines.push(
      '',
      '## Recent Articles',
      ...posts.slice(0, 20).map(
        (post) =>
          `- [${post.title}](${baseUrl}/blog/${post.slug}): ${post.summary} (${(post.publishedAt || '').slice(0, 10)})`
      )
    );
  }

  if (socialLines.length > 0) {
    lines.push('', '## Social Media', ...socialLines);
  }

  return new NextResponse(`${lines.join('\n')}\n`, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
