import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Calendar, Clock, Globe, Images, MapPin, MessageCircle, Navigation, Phone, PlayCircle, Star } from 'lucide-react';
import { ProviderSharePanel } from '@/components/provider-share-panel';
import { ShareProviderButton } from '@/components/share-provider';
import { googleMapsDirectionsUrl, providerContactLinks } from '@/lib/contact-links';
import { formatPriceForViewer, resolvePriceView } from '@/lib/currency';
import { formatDuration } from '@/lib/format';
import { getStore } from '@/lib/store.server';
import { isCustomerVerified } from '@/lib/verification.server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const store = getStore();
  const provider = store.professionals.find((p) => p.id === id);

  if (!provider || provider.listed === false) {
    return {
      title: 'Specialist Not Found',
      description: 'Explore verified local specialists on ReserveMe.',
    };
  }

  const location = [provider.landmark || provider.neighborhood, provider.district || provider.city]
    .filter(Boolean)
    .join(', ');
  const description = `${provider.businessName} (${provider.name}) in ${location} — ${provider.category}. Rated ${provider.averageRating.toFixed(1)}★ (${provider.reviewCount} reviews). ~${provider.averageWaitMinutes || 10} min wait.`;

  return {
    title: `${provider.businessName} — ${provider.category}`,
    description,
    alternates: {
      canonical: `/provider/${encodeURIComponent(provider.id)}`,
    },
    openGraph: {
      title: `${provider.businessName} | ReserveMe`,
      description,
      url: `https://reserveme.org/provider/${encodeURIComponent(provider.id)}`,
      type: 'website',
      images: [provider.coverUrl || provider.avatarUrl],
    },
  };
}

export default async function ProviderProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const store = getStore();
  const provider = store.professionals.find((p) => p.id === id) ?? null;

  if (!provider || provider.listed === false) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#0A1628]">
          Specialist not found
        </h1>
        <Link
          href="/find-pro"
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#0E63B0] px-5 text-sm font-semibold text-white"
        >
          Return to Map Directory
        </Link>
      </div>
    );
  }

  const reviews = store.reviews
    .filter((r) => r.providerId === provider.id && r.status === 'published')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const ratingBreakdown: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of reviews) {
    const rounded = Math.min(5, Math.max(1, Math.round(r.rating)));
    ratingBreakdown[rounded] += 1;
  }

  const gallery = Array.isArray(provider.galleryImages) ? provider.galleryImages : [];
  const videos = Array.isArray(provider.videos) ? provider.videos.filter(Boolean) : [];
  const mapEnabled = store.settings.mapEnabled !== false;

  // "Get direction" + WhatsApp use the coordinates and phone the provider keeps
  // in its own profile, so they work even when the on-site map is switched off.
  const { directionsUrl, whatsAppUrl } = providerContactLinks(
    provider,
    store.settings.servedCountries
  );

  // Booking requires a signed-in account that satisfies the verification policy.
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const sessionUser = uid ? store.users.find((u) => u.id === uid) ?? null : null;
  // Local customers see the studio rate untouched; international customers also
  // get a converted estimate in their own currency.
  const priceView = resolvePriceView({
    providerCountry: provider.country,
    providerCurrency: provider.currency,
    viewerCountry: sessionUser?.countryCode,
    viewerCurrency: sessionUser?.currency,
    platformCurrency: store.settings.defaultCurrency,
    servedCountries: store.settings.servedCountries,
  });
  const verificationMode = store.settings.customerVerificationMode ?? 'both';
  const bookingHrefFor = (serviceId?: string) => {
    const path = `/book?provider=${encodeURIComponent(provider.id)}${
      serviceId ? `&service=${encodeURIComponent(serviceId)}` : ''
    }`;
    if (!sessionUser) return `/login?next=${encodeURIComponent(path)}`;
    if (!isCustomerVerified(sessionUser)) return `/verify?next=${encodeURIComponent(path)}`;
    return path;
  };
  const bookingPath = `/book?provider=${encodeURIComponent(provider.id)}`;
  const bookingHref = bookingHrefFor();

  const localBusinessJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: provider.businessName,
    description: provider.description,
    url: `https://reserveme.org/provider/${provider.id}`,
    telephone: provider.phone,
    email: provider.email,
    image: provider.avatarUrl,
    address: {
      '@type': 'PostalAddress',
      streetAddress: provider.address,
      addressLocality: provider.district || provider.city,
      addressRegion: provider.state || 'CA',
      addressCountry: provider.country || 'US',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: provider.latitude,
      longitude: provider.longitude,
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: provider.averageRating,
      reviewCount: Math.max(1, provider.reviewCount),
    },
  };

  return (
    <div className="bg-[#F8FAFC] pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd) }}
      />

      <div className="relative h-60 w-full overflow-hidden bg-[#0A1628]">
        <img
          src={provider.coverUrl}
          alt={provider.businessName}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/60 via-transparent to-transparent"
        />
      </div>

      <div className="mx-auto -mt-14 max-w-5xl px-4 lg:px-6">
        <div className="relative rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="relative shrink-0">
                <img
                  src={provider.avatarUrl}
                  alt={provider.name}
                  referrerPolicy="no-referrer"
                  className="size-20 rounded-2xl object-cover border-2 border-white shadow-md"
                />
                <span
                  title={provider.bookingEnabled ? 'Available Now' : 'Currently Paused'}
                  className={`absolute -right-1 -bottom-1 size-4 rounded-full border-2 border-white ${
                    provider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
              </div>
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#0A1628] sm:text-3xl">
                  {provider.businessName}
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {provider.name} · {provider.category} · {provider.landmark || provider.neighborhood}
                  {provider.country ? `, ${provider.country}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0A1628]">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    {provider.averageRating.toFixed(1)} ({provider.reviewCount} reviews)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      provider.bookingEnabled ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    <span
                      className={`size-2 rounded-full ${
                        provider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    {provider.bookingEnabled
                      ? 'Accepting Online Reservations'
                      : 'Currently Not Accepting'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono font-medium text-[#0E63B0]">
                    <Clock className="size-3.5" />
                    ~{provider.averageWaitMinutes || 10} min avg wait
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {directionsUrl && (
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                >
                  <Navigation className="size-3.5 text-[#0E63B0]" />
                  <span>Get Direction</span>
                </a>
              )}
              {whatsAppUrl && (
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="size-3.5" />
                  <span>WhatsApp Chat</span>
                </a>
              )}
              {mapEnabled && (
                <Link
                  href={`/find-pro?focus=${provider.id}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                >
                  <MapPin className="size-3.5 text-[#0E63B0]" />
                  <span>Locate on Map</span>
                </Link>
              )}
              <ShareProviderButton
                providerId={provider.id}
                businessName={provider.businessName}
                category={provider.category}
                avatarUrl={provider.avatarUrl}
                path={`/provider/${encodeURIComponent(provider.id)}`}
              />
              {provider.bookingEnabled && (
                <Link
                  href={bookingHref}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                >
                  <Calendar className="size-3.5" />
                  <span>Book Appointment</span>
                </Link>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#0A1628]">
              About {provider.businessName}
            </h2>
            <p className="whitespace-pre-line text-sm leading-6 text-slate-600">
              {provider.description ||
                'This specialist has not added a business description yet.'}
            </p>
          </div>

          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 text-xs text-slate-600 sm:grid-cols-3">
            <span className="inline-flex items-center gap-2">
              <MapPin className="size-4 text-slate-400" />
              {provider.address}
            </span>
            <span className="inline-flex items-center gap-2">
              <Phone className="size-4 text-slate-400" />
              {provider.phone}
            </span>
            {provider.website && (
              <span className="inline-flex items-center gap-2">
                <Globe className="size-4 text-slate-400" />
                {provider.website}
              </span>
            )}
          </div>
        </div>

        {/* Share the provider, or generate a booking QR on demand */}
        <section className="mt-6 grid gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:grid-cols-[0.95fr_1.05fr]">
          <ProviderSharePanel
            providerId={provider.id}
            businessName={provider.businessName}
            providerName={provider.name}
            category={provider.category}
            avatarUrl={provider.avatarUrl}
            details={[
              provider.businessName,
              provider.name,
              provider.address,
              provider.phone,
              provider.website || '',
            ].filter(Boolean)}
          />
          <div className="space-y-4">
            <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#0A1628]">
              <Star className="size-4 text-[#0E63B0]" />
              <span>Share &amp; Scan to Book</span>
            </h2>
            <ol className="space-y-3 text-sm text-slate-600">
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#0E63B0]/10 text-[11px] font-bold text-[#0E63B0]">
                  1
                </span>
                <span>
                  Tap <strong className="font-semibold text-[#0A1628]">Share Provider</strong> to
                  send this provider card (photo + link) to WhatsApp, Facebook, X, Telegram or
                  email.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#0E63B0]/10 text-[11px] font-bold text-[#0E63B0]">
                  2
                </span>
                <span>
                  Or tap{' '}
                  <strong className="font-semibold text-[#0A1628]">Generate Shareable QR</strong> to
                  print or show a code that opens this page.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#0E63B0]/10 text-[11px] font-bold text-[#0E63B0]">
                  3
                </span>
                <span>
                  Tap <strong className="font-semibold text-[#0A1628]">Book Appointment</strong>, then
                  sign in and verify once. Verified customers go straight to the booking page.
                </span>
              </li>
            </ol>
            {!sessionUser && (
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                New here?{' '}
                <Link href="/signup" className="font-semibold underline">
                  Create a customer account
                </Link>{' '}
                first — it takes under a minute.
              </p>
            )}
            {sessionUser && !isCustomerVerified(sessionUser) && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {verificationMode === 'either'
                  ? 'Verify your email or mobile number to unlock booking.'
                  : 'Finish verifying your email and mobile to unlock booking.'}{' '}
                <Link href={`/verify?next=${encodeURIComponent(bookingPath)}`} className="font-semibold underline">
                  Verify now
                </Link>
              </p>
            )}
          </div>
        </section>

        {/* Video showcase — only rendered when the provider published videos */}
        {videos.length > 0 && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#0A1628]">
                <PlayCircle className="size-4 text-[#0E63B0]" />
                <span>Service Video Showcase</span>
              </h2>
              <span className="font-mono text-xs text-slate-400">
                {videos.length} video{videos.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {videos.map((video, index) => (
                <div
                  key={`${video}-${index}`}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900"
                >
                  <video
                    src={video}
                    controls
                    playsInline
                    preload="metadata"
                    className="aspect-video w-full bg-black object-cover"
                  />
                  <p className="px-3 py-2 text-[11px] text-slate-300">
                    {provider.businessName} · clip {index + 1}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Service Photo Gallery */}
        {gallery.length > 0 && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#0A1628]">
                <Images className="size-4 text-[#0E63B0]" />
                <span>Studio &amp; Service Gallery</span>
              </h2>
              <span className="font-mono text-xs text-slate-400">
                {gallery.length} photo{gallery.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {gallery.map((imgUrl, idx) => (
                <div
                  key={`${imgUrl}-${idx}`}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[16/10]"
                >
                  <img
                    src={imgUrl}
                    alt={`${provider.businessName} gallery ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Services List */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#0A1628]">
              Services &amp; Pricing ({priceView.currency})
            </h2>
            <span className="text-xs text-slate-500">
              Accepted: {provider.paymentMethods.map((m) => m.replace('_', ' ')).join(', ')}
            </span>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {provider.services.map((srv) => (
              <div key={srv.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">{srv.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{srv.description}</p>
                  <p className="mt-1 inline-flex items-center gap-2 font-mono text-xs text-slate-500 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatDuration(srv.durationMin)}
                    </span>
                    <span>·</span>
                    <span>~{provider.averageWaitMinutes || 10} min wait</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                    {formatPriceForViewer(srv.priceCents, priceView)}
                  </span>
                  {provider.bookingEnabled && (
                    <Link
                      href={bookingHrefFor(srv.id)}
                      className="inline-flex h-9 items-center rounded-lg bg-[#0A1628] px-3.5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      Book Now
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Ratings & Reviews */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="grid gap-6 border-b border-slate-100 pb-6 sm:grid-cols-[200px_1fr]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#0A1628]">
                Ratings &amp; Reviews
              </h2>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-mono text-4xl font-semibold text-[#0A1628] tabular-nums">
                  {provider.averageRating.toFixed(1)}
                </span>
                <span className="text-xs text-slate-500">
                  out of 5 ({reviews.length} review{reviews.length === 1 ? '' : 's'})
                </span>
              </div>
            </div>
            <div className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = ratingBreakdown[star] ?? 0;
                const pct = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-3 text-xs">
                    <span className="w-8 font-mono font-semibold text-slate-600 tabular-nums">
                      {star} ★
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-amber-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-slate-500 tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {reviews.length === 0 ? (
            <p className="mt-5 text-sm text-slate-500">No published reviews yet.</p>
          ) : (
            <div className="mt-5 space-y-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="border-b border-slate-100 pb-4 last:border-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[#0A1628]">{rev.customerName}</p>
                      <p className="text-xs text-slate-400">{rev.serviceName}</p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                      {rev.rating}.0 ★
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{rev.comment}</p>
                  {rev.reply && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <strong>Studio Reply:</strong> {rev.reply}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
