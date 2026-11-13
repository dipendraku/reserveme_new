import { NextResponse } from 'next/server';
import { getStore, haversineMiles } from '@/lib/store.server';

export async function GET(request: Request) {
  const startedAt = performance.now();
  const { searchParams } = new URL(request.url);

  const q = (searchParams.get('q') ?? '').trim().toLowerCase();
  const category = (searchParams.get('category') ?? 'all').trim();
  const sort = searchParams.get('sort') ?? 'rating';
  const onlyBookable = searchParams.get('bookable') === 'true';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const radiusParam = searchParams.get('radius');

  const userLat = latParam ? Number(latParam) : 37.7795;
  const userLng = lngParam ? Number(lngParam) : -122.4194;
  const maxRadius = radiusParam ? Number(radiusParam) : null;

  const store = getStore();
  const etag = `W/"pros-v${store.version}-${q}-${category}-${sort}-${onlyBookable}-${maxRadius ?? 'all'}"`;

  if (request.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  let items = store.professionals.map((pro) => {
    const activeServices = pro.services.filter((s) => s.active);
    const distanceMiles = haversineMiles(userLat, userLng, pro.latitude, pro.longitude);
    return {
      ...pro,
      services: activeServices,
      distanceMiles,
    };
  });

  if (onlyBookable) {
    items = items.filter((p) => p.bookingEnabled);
  }

  if (category && category !== 'all') {
    items = items.filter((p) => p.category.toLowerCase() === category.toLowerCase());
  }

  if (q) {
    items = items.filter((p) => {
      const haystack = [
        p.name,
        p.businessName,
        p.category,
        p.neighborhood,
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
