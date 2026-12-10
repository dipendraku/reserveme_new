import { NextResponse } from 'next/server';
import { providerContactLinks } from '@/lib/contact-links';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { computeAvailableSlots, getStore, resolveCountryPricing } from '@/lib/store.server';

/** Provider detail + reviews + bookable slots for a given date. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = authorizeMobileRequest(request);
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const store = getStore();
  const provider = store.professionals.find((candidate) => candidate.id === id);
  if (!provider || provider.listed === false) {
    return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
  }

  const marketPricing = resolveCountryPricing(provider.country);

  const { searchParams } = new URL(request.url);
  const date =
    searchParams.get('date') ??
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const services = provider.services.filter((service) => service.active);
  const serviceId = searchParams.get('serviceId') ?? services[0]?.id ?? '';
  const service = services.find((candidate) => candidate.id === serviceId) ?? services[0] ?? null;

  const reviews = store.reviews
    .filter((review) => review.providerId === provider.id && review.status === 'published')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map((review) => ({
      id: review.id,
      customerName: review.customerName,
      rating: review.rating,
      comment: review.comment,
      reply: review.reply,
      serviceName: review.serviceName,
      createdAt: review.createdAt,
    }));

  const queueCount = store.bookings.filter(
    (booking) =>
      booking.providerId === provider.id &&
      (booking.status === 'pending' ||
        booking.status === 'confirmed' ||
        booking.status === 'checked_in')
  ).length;

  return NextResponse.json(
    {
      provider: {
        ...provider,
        videos: provider.videos ?? [],
        services,
        queueCount,
      },
      selectedServiceId: service?.id ?? null,
      date,
      availableSlots: service ? computeAvailableSlots(provider, date, service.durationMin) : [],
      // Mirrors createBookingForCustomer so the app's estimate equals the charge.
      pricing: {
        currency:
          provider.currency || marketPricing.currency || store.settings.defaultCurrency,
        // The provider can switch tax off for their invoices.
        taxPercent: provider.taxEnabled === false ? 0 : marketPricing.taxPercent,
        platformFeeCents:
          typeof provider.platformFeeCents === 'number'
            ? provider.platformFeeCents
            : marketPricing.platformFeeCents,
      },
      reviews,
      mapEnabled: store.settings.mapEnabled !== false,
      // Ready-made links so the app never has to rebuild the phone/country rules.
      contact: providerContactLinks(provider, store.settings.servedCountries),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
