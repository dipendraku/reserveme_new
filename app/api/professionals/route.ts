import { NextResponse } from 'next/server';
import { getStore, haversineMiles, isProviderPubliclyVisible } from '@/lib/store.server';

export async function GET(request: Request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);

  const q = (searchParams.get('q') ?? '').trim().toLowerCase();
  const category = (searchParams.get('category') ?? 'all').trim();
  const country = (searchParams.get('country') ?? '').trim();
  const state = (searchParams.get('state') ?? '').trim();
  const district = (searchParams.get('district') ?? '').trim();
  const landmark = (searchParams.get('landmark') ?? '').trim();
  const sort = searchParams.get('sort') ?? 'rating';
  const onlyBookable = searchParams.get('bookable') === 'true';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const radiusParam = searchParams.get('radius');

  const userLat = latParam ? Number(latParam) : 37.7795;
  const userLng = lngParam ? Number(lngParam) : -122.4194;
  const maxRadius = radiusParam ? Number(radiusParam) : null;

  const store = getStore();
  const distanceUnit = store.settings.units?.distanceUnit ?? 'km';
  const etag = `W/"pros-v${store.version}-${q}-${category}-${country}-${state}-${district}-${landmark}-${sort}-${onlyBookable}-${maxRadius ?? 'all'}"`;

  if (request.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  // The public catalogue only lists studios that are accepting bookings and that
  // an administrator has not hidden from the application.
  let items = store.professionals    .filter(isProviderPubliclyVisible)
    .map((pro) => {
      const activeServices = pro.services.filter((s) => s.active);
      const distanceMiles = haversineMiles(userLat, userLng, pro.latitude, pro.longitude);
      return {
        ...pro,
        services: activeServices,
        distanceMiles,
        distance:
          distanceUnit === 'km'
            ? Math.round(distanceMiles * 1.60934 * 10) / 10
            : distanceMiles,
      };
    });

  if (onlyBookable) {
    items = items.filter((p) => p.bookingEnabled);
  }
  if (category && category !== 'all') {
    items = items.filter((p) => p.category.toLowerCase() === category.toLowerCase());
  }

  if (country && country !== 'all') {
    items = items.filter((p) => (p.country || '').toLowerCase() === country.toLowerCase());
  }
  if (state && state !== 'all') {
    items = items.filter((p) => (p.state || '').toLowerCase() === state.toLowerCase());
  }
  if (district && district !== 'all') {
    items = items.filter((p) => (p.district || '').toLowerCase() === district.toLowerCase());
  }
  if (landmark && landmark !== 'all') {
    items = items.filter(
      (p) =>
        (p.landmark || '').toLowerCase() === landmark.toLowerCase() ||
        (p.neighborhood || '').toLowerCase() === landmark.toLowerCase()
    );
  }

  if (q) {
    items = items.filter((p) => {
      const haystack = [
        p.name,
        p.businessName,
        p.category,
        p.neighborhood,
        p.country,
        p.state,
        p.district,
        p.landmark,
        p.address,
        p.tagline,
        ...p.services.map((s) => `${s.name} ${s.description}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  if (maxRadius !== null && Number.isFinite(maxRadius)) {
    items = items.filter((p) => (p.distanceMiles ?? 0) <= maxRadius);
  }

  items.sort((a, b) => {
    if (sort === 'distance') {
      return (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0);
    }
    if (sort === 'price_asc') {
      return a.startingPriceCents - b.startingPriceCents;
    }
    if (sort === 'name') {
      return a.businessName.localeCompare(b.businessName);
    }
    if (b.averageRating !== a.averageRating) {
      return b.averageRating - a.averageRating;
    }
    return b.reviewCount - a.reviewCount;
  });

  const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt));

  return NextResponse.json(
    {
      professionals: items,
      categories: store.settings.categories,
      distanceUnit,
      localAddresses: store.settings.localAddresses,
      defaultCurrency: store.settings.defaultCurrency,
      servedCountries: store.settings.servedCountries.map((country) => ({
        code: country.code,
        name: country.name,
      })),
      mapEnabled: store.settings.mapEnabled !== false,
      total: items.length,
      meta: {
        queryMs: elapsedMs,
        storeVersion: store.version,
      },
    },
    {
      headers: {
        ETag: etag,
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        'X-Response-Time': `${elapsedMs}ms`,
      },
    }
  );
}
