import { NextResponse } from 'next/server';
import { formatMoney } from '@/lib/format';
import { getStore } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

const BASE_URL = 'https://reserveme.org';

export async function GET() {
  const store = getStore();
  const categories = store.settings.categories.join(', ');

  const lines: string[] = [
    '# ReserveMe — Local Services & Verified Professional Booking Platform',
    `> Official site: ${BASE_URL}/`,
    `> Sitemap (Google SEO): ${BASE_URL}/site.xml`,
    '',
    'ReserveMe helps customers discover verified neighborhood service professionals on a live Google Map, inspect real-time availability (accepting vs paused), check average wait times and multi-currency service pricing, and book appointments with instant Email & WhatsApp queue updates.',
    '',
    '## Key Public Pages',
    `- [Home](${BASE_URL}/): Overview of ReserveMe and verified local specialists.`,
    `- [Find a Pro Map Directory](${BASE_URL}/find-pro): Interactive Google Map and cascading Country/State/District/Landmark search.`,
    `- [Instant Booking Checkout](${BASE_URL}/book): Reserve a specialist time slot with ReserveMe Wallet, Card, Apple Pay, UPI, or Cash.`,
    '',
    `## Supported Service Categories`,
    categories,
    '',
    '## Verified Specialists Directory',
    ...store.professionals.map((pro) => {
      const status = pro.bookingEnabled ? 'Accepting Reservations' : 'Not Accepting Reservations';
      const currency = pro.currency || 'USD';
      const price = formatMoney(pro.startingPriceCents, currency);
      const location = [pro.landmark || pro.neighborhood, pro.district || pro.city, pro.state, pro.country]
        .filter(Boolean)
        .join(', ');
      return `- [${pro.businessName} — ${pro.name}](${BASE_URL}/provider/${pro.id}): ${pro.category} · ${location} · ${status} · Avg Wait ~${pro.averageWaitMinutes} min · Starting from ${price} · Rating ${pro.averageRating.toFixed(1)}/5 (${pro.reviewCount} reviews)`;
    }),
  ];

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
