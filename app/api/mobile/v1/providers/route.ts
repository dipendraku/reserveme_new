import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { getStore, isProviderPubliclyVisible } from '@/lib/store.server';
import type { ProfessionalProfile } from '@/lib/types';

function matches(provider: ProfessionalProfile, value: string | null, key: keyof ProfessionalProfile) {
  if (!value || value === 'all') return true;
  return String(provider[key] ?? '').toLowerCase() === value.toLowerCase();
}

/**
 * Provider directory for the mobile app. Mirrors the web search filters so the
 * native app gets one compact payload per screen.
 */
export async function GET(request: Request) {
  const guard = authorizeMobileRequest(request);
  if (!guard.ok) return guard.response;

  const store = getStore();
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') ?? '').trim().toLowerCase();
  const category = searchParams.get('category');
  const country = searchParams.get('country');
  const state = searchParams.get('state');
  const district = searchParams.get('district');
  const landmark = searchParams.get('landmark');
  const sort = searchParams.get('sort') ?? 'rating';
  const verifiedOnly = searchParams.get('verified') === 'true';
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? 50)));

  let items = store.professionals.filter((provider) => {
    // Hidden studios and studios with paused bookings never reach the app.
    if (!isProviderPubliclyVisible(provider)) return false;
    if (verifiedOnly && !provider.verified) return false;
    if (!matches(provider, category, 'category')) return false;
    if (!matches(provider, country, 'country')) return false;
    if (!matches(provider, state, 'state')) return false;
    if (!matches(provider, district, 'district')) return false;
    if (!matches(provider, landmark, 'landmark')) return false;
    if (q) {
      const haystack = [
        provider.businessName,
        provider.name,
        provider.category,
        provider.address,
        provider.landmark,
        provider.district,
        ...provider.services.map((service) => service.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  items = [...items].sort((a, b) => {
    if (sort === 'price') return a.startingPriceCents - b.startingPriceCents;
    if (sort === 'wait') return (a.averageWaitMinutes || 0) - (b.averageWaitMinutes || 0);
    return b.averageRating - a.averageRating;
  });

  const total = items.length;
  items = items.slice(0, limit);

  const activeBookingsByProvider = new Map<string, number>();
  for (const booking of store.bookings) {
    if (booking.status === 'pending' || booking.status === 'confirmed' || booking.status === 'checked_in') {
      activeBookingsByProvider.set(
        booking.providerId,
        (activeBookingsByProvider.get(booking.providerId) ?? 0) + 1
      );
    }
  }

  return NextResponse.json(
    {
      total,
      count: items.length,
      categories: store.settings.categories,
      localAddresses: store.settings.localAddresses,
      currency: store.settings.defaultCurrency,
      mapEnabled: store.settings.mapEnabled !== false,
      providers: items.map((provider) => ({
        id: provider.id,
        businessName: provider.businessName,
        name: provider.name,
        category: provider.category,
        tagline: provider.tagline,
        description: provider.description,
        avatarUrl: provider.avatarUrl,
        coverUrl: provider.coverUrl,
        address: provider.address,
        country: provider.country,
        state: provider.state,
        district: provider.district,
        landmark: provider.landmark,
        latitude: provider.latitude,
        longitude: provider.longitude,
        verified: provider.verified,
        bookingEnabled: provider.bookingEnabled,
        averageRating: provider.averageRating,
        reviewCount: provider.reviewCount,
        startingPriceCents: provider.startingPriceCents,
        averageWaitMinutes: provider.averageWaitMinutes,
        queueCount: activeBookingsByProvider.get(provider.id) ?? 0,
        currency: provider.currency,
        videos: provider.videos ?? [],
        services: provider.services
          .filter((service) => service.active)
          .map((service) => ({
            id: service.id,
            name: service.name,
            description: service.description,
            durationMin: service.durationMin,
            priceCents: service.priceCents,
          })),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
