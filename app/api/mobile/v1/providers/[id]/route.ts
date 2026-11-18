import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { computeAvailableSlots, getStore } from '@/lib/store.server';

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
  if (!provider) {
    return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
  }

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

  return NextResponse.json(
    {
      provider: {
        ...provider,
        videos: provider.videos ?? [],
        services,
      },
      selectedServiceId: service?.id ?? null,
      date,
      availableSlots: service ? computeAvailableSlots(provider, date, service.durationMin) : [],
      pricing: {
        currency: provider.currency || store.settings.defaultCurrency,
        taxPercent: store.settings.taxPercent,
        platformFeeCents: provider.platformFeeCents,
      },
      reviews,
      mapEnabled: store.settings.mapEnabled !== false,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
