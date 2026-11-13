import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  addServiceToProvider,
  buildSevenDaySeries,
  bumpStoreVersion,
  findProfessionalByUserId,
  getProviderCrmClients,
  getStore,
  recomputeProviderRatings,
  resolveSessionUser,
  updateBookingStatus,
} from '@/lib/store.server';
import type { BookingStatus, WeeklySlot } from '@/lib/types';

async function getActiveProfessional() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const user = resolveSessionUser(uid, 'professional');
  const store = getStore();
  const linked =
    findProfessionalByUserId(user.id) ??
    store.professionals[0];
  return { user, provider: linked };
}

export async function GET() {
  const startedAt = performance.now();
  const store = getStore();
  const { user, provider } = await getActiveProfessional();

  const appointments = store.bookings
    .filter((b) => b.providerId === provider.id)
    .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  const reviews = store.reviews
    .filter((r) => r.providerId === provider.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const clients = getProviderCrmClients(provider.id);
  const sevenDaySeries = buildSevenDaySeries(appointments);

  const activeQueue = appointments.filter(
    (b) => b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in'
  );
  const completedBookings = appointments.filter((b) => b.status === 'completed');
  const totalRevenueCents = appointments
    .filter((b) => b.paymentStatus === 'paid' && b.status !== 'cancelled')
    .reduce((sum, b) => sum + b.priceCents, 0);
  const pendingCount = appointments.filter((b) => b.status === 'pending').length;
  const unrespondedReviews = reviews.filter((r) => !r.reply).length;

  return NextResponse.json(
    {
      user,
      provider,
      metrics: {
        activeQueueCount: activeQueue.length,
        completedCount: completedBookings.length,
        totalRevenueCents,
        clientCount: clients.length,
        pendingCount,
        unrespondedReviews,
        averageRating: provider.averageRating,
      },
      sevenDaySeries,
      appointments,
      clients,
      reviews,
      categories: store.settings.categories,
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const store = getStore();
  const { provider } = await getActiveProfessional();
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'toggle_booking_enabled'
      | 'update_booking_status'
      | 'deliver_service'
      | 'create_service'
      | 'toggle_service'
      | 'delete_service'
      | 'reply_review'
      | 'update_hours'
      | 'update_profile';
    bookingId?: string;
    status?: BookingStatus;
    paymentMethod?: string;
    serviceId?: string;
    name?: string;
    description?: string;
    category?: string;
    durationMin?: number;
    priceCents?: number;
    reviewId?: string;
    reply?: string;
    weeklyHours?: WeeklySlot[];
    businessName?: string;
    tagline?: string;
    phone?: string;
    address?: string;
    neighborhood?: string;
    latitude?: number;
    longitude?: number;
    paymentMethods?: string[];
  };

  if (body.action === 'toggle_booking_enabled') {
    provider.bookingEnabled = !provider.bookingEnabled;
    bumpStoreVersion();
    return NextResponse.json({ bookingEnabled: provider.bookingEnabled });
  }

  if (body.action === 'update_booking_status' && body.bookingId && body.status) {
    const updated = updateBookingStatus(body.bookingId, body.status);
    if (!updated) return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 });
    return NextResponse.json({ booking: updated, message: `Status updated to ${body.status}.` });
  }

  if (body.action === 'deliver_service' && body.bookingId) {
    const updated = updateBookingStatus(body.bookingId, 'completed', {
      paymentStatus: 'paid',
      paymentMethod: body.paymentMethod || 'card',
    });
    if (!updated) return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 });
    return NextResponse.json({ booking: updated, message: 'Service completed and payment recorded.' });
  }

  if (body.action === 'create_service') {
    const name = (body.name ?? '').trim();
    if (!name) return NextResponse.json({ error: 'Service name is required.' }, { status: 400 });
    const created = addServiceToProvider(provider.id, {
      name,
      description: (body.description ?? '').trim(),
      category: body.category || provider.category,
      durationMin: Math.max(15, Number(body.durationMin ?? 60)),
      priceCents: Math.max(0, Number(body.priceCents ?? 8500)),
      active: true,
    });
    return NextResponse.json({ service: created, message: 'Service added to catalog.' }, { status: 201 });
  }

  if (body.action === 'toggle_service' && body.serviceId) {
    const srv = provider.services.find((s) => s.id === body.serviceId);
    if (!srv) return NextResponse.json({ error: 'Service not found.' }, { status: 404 });
    srv.active = !srv.active;
    recomputeProviderRatings(provider.id);
    bumpStoreVersion();
    return NextResponse.json({ service: srv });
  }

  if (body.action === 'delete_service' && body.serviceId) {
    provider.services = provider.services.filter((s) => s.id !== body.serviceId);
    recomputeProviderRatings(provider.id);
    bumpStoreVersion();
    return NextResponse.json({ deleted: true });
  }

  if (body.action === 'reply_review' && body.reviewId) {
    const review = store.reviews.find((r) => r.id === body.reviewId && r.providerId === provider.id);
    if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
    review.reply = (body.reply ?? '').trim();
    bumpStoreVersion();
    return NextResponse.json({ review, message: 'Reply saved.' });
  }

  if (body.action === 'update_hours' && Array.isArray(body.weeklyHours)) {
    provider.weeklyHours = body.weeklyHours;
    bumpStoreVersion();
    return NextResponse.json({ weeklyHours: provider.weeklyHours, message: 'Weekly hours saved.' });
  }

  if (body.action === 'update_profile') {
    if (body.businessName?.trim()) provider.businessName = body.businessName.trim();
    if (body.tagline !== undefined) provider.tagline = body.tagline.trim();
    if (body.description !== undefined) provider.description = body.description.trim();
    if (body.category?.trim()) provider.category = body.category.trim();
    if (body.phone?.trim()) provider.phone = body.phone.trim();
    if (body.address?.trim()) provider.address = body.address.trim();
    if (body.neighborhood?.trim()) provider.neighborhood = body.neighborhood.trim();
    if (typeof body.latitude === 'number' && Number.isFinite(body.latitude)) {
      provider.latitude = body.latitude;
    }
    if (typeof body.longitude === 'number' && Number.isFinite(body.longitude)) {
      provider.longitude = body.longitude;
    }
    if (Array.isArray(body.paymentMethods)) {
      provider.paymentMethods = body.paymentMethods;
    }
    bumpStoreVersion();
    return NextResponse.json({ provider, message: 'Business profile & map pin updated.' });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
