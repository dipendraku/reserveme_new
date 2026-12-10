import { NextResponse } from 'next/server';
import { computeAvailableSlots, getStore, resolveCountryPricing } from '@/lib/store.server';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const date = searchParams.get('date') || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const serviceId = searchParams.get('serviceId');

  const store = getStore();
  const provider = store.professionals.find((p) => p.id === id || p.userId === id);
  if (!provider) {
    return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
  }

  const activeServices = provider.services.filter((s) => s.active);
  const selectedService =
    activeServices.find((s) => s.id === serviceId) ?? activeServices[0] ?? null;

  const reviews = store.reviews
    .filter((r) => r.providerId === provider.id && r.status === 'published')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const availableSlots = selectedService
    ? computeAvailableSlots(provider, date, selectedService.durationMin)
    : [];

  const marketPricing = resolveCountryPricing(provider.country || provider.city);

  return NextResponse.json(
    {
      professional: {
        ...provider,
        services: activeServices,
      },
      reviews,
      date,
      selectedServiceId: selectedService?.id ?? null,
      availableSlots,
      pricingConfig: {
        taxPercent: provider.taxEnabled === false ? 0 : marketPricing.taxPercent,
        taxEnabled: provider.taxEnabled !== false,
        defaultPlatformFeeCents: marketPricing.platformFeeCents,
        defaultCurrency: provider.currency || marketPricing.currency,
      },
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=45',
      },
    }
  );
}
