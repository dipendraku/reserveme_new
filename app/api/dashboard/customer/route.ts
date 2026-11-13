import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  bumpStoreVersion,
  getStore,
  recomputeProviderRatings,
  resolveSessionUser,
  updateBookingStatus,
} from '@/lib/store.server';
import type { ReviewRecord, UserRole } from '@/lib/types';

async function getActiveCustomer() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  const user = resolveSessionUser(uid, roleCookie === 'customer' ? 'customer' : 'customer');
  // If user is customer, use their id; otherwise show primary customer workspace when previewing Customer Dashboard
  return user.role === 'customer' ? user : resolveSessionUser(null, 'customer');
}

export async function GET() {
  const startedAt = performance.now();
  const store = getStore();
  const user = await getActiveCustomer();

  const bookings = store.bookings
    .filter((b) => b.customerId === user.id || b.customerEmail.toLowerCase() === user.email.toLowerCase())
    .sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  const savedIds = new Set(store.savedProvidersByCustomer[user.id] ?? []);
  const savedProfessionals = store.professionals.filter((p) => savedIds.has(p.id));

  const reviewedBookingIds = new Set(store.reviews.map((r) => r.bookingId).filter(Boolean));
  const pendingReviewBookings = bookings.filter(
    (b) => b.status === 'completed' && !reviewedBookingIds.has(b.id)
  );

  const myReviews = store.reviews
    .filter((r) => r.customerId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const upcomingCount = bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'pending' || b.status === 'checked_in'
  ).length;
  const completedCount = bookings.filter((b) => b.status === 'completed').length;
  const totalSpentCents = bookings
    .filter((b) => b.paymentStatus === 'paid')
    .reduce((sum, b) => sum + b.priceCents, 0);

  return NextResponse.json(
    {
      user,
      metrics: {
        upcomingCount,
        completedCount,
        pendingReviewCount: pendingReviewBookings.length,
        totalSpentCents,
      },
      bookings,
      savedProfessionals,
      pendingReviewBookings,
      reviews: myReviews,
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const store = getStore();
  const user = await getActiveCustomer();
  const body = (await request.json().catch(() => ({}))) as {
    action?: 'cancel_booking' | 'reschedule_booking' | 'toggle_saved' | 'submit_review' | 'update_profile';
    bookingId?: string;
    date?: string;
    time?: string;
    providerId?: string;
    rating?: number;
    comment?: string;
    name?: string;
    phone?: string;
    address?: string;
    city?: string;
  };

  if (body.action === 'cancel_booking' && body.bookingId) {
    const updated = updateBookingStatus(body.bookingId, 'cancelled');
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    return NextResponse.json({ booking: updated, message: 'Booking cancelled.' });
  }

  if (body.action === 'reschedule_booking' && body.bookingId && body.date && body.time) {
    const updated = updateBookingStatus(body.bookingId, 'confirmed', {
      date: body.date,
      time: body.time,
    });
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    return NextResponse.json({ booking: updated, message: 'Appointment rescheduled.' });
  }

  if (body.action === 'toggle_saved' && body.providerId) {
    const current = new Set(store.savedProvidersByCustomer[user.id] ?? []);
    if (current.has(body.providerId)) {
      current.delete(body.providerId);
    } else {
      current.add(body.providerId);
    }
    store.savedProvidersByCustomer[user.id] = Array.from(current);
    bumpStoreVersion();
    return NextResponse.json({ savedIds: store.savedProvidersByCustomer[user.id] });
  }

  if (body.action === 'submit_review' && body.bookingId) {
    const booking = store.bookings.find((b) => b.id === body.bookingId);
    if (!booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    const rating = Math.min(5, Math.max(1, Number(body.rating ?? 5)));
    const review: ReviewRecord = {
      id: `rev-${Date.now().toString(36)}`,
      providerId: booking.providerId,
      providerBusinessName: booking.providerBusinessName,
      bookingId: booking.id,
      serviceName: booking.serviceName,
      customerId: user.id,
      customerName: user.name,
      rating,
      comment: (body.comment ?? '').trim(),
      reply: '',
      status: 'published',
      createdAt: new Date().toISOString(),
    };
    store.reviews.unshift(review);
    recomputeProviderRatings(booking.providerId);
    bumpStoreVersion();
    return NextResponse.json({ review, message: 'Review published.' }, { status: 201 });
  }

  if (body.action === 'update_profile') {
    if (body.name?.trim()) user.name = body.name.trim();
    if (body.phone?.trim()) user.phone = body.phone.trim();
    if (body.address?.trim()) user.address = body.address.trim();
    if (body.city?.trim()) user.city = body.city.trim();
    bumpStoreVersion();
    return NextResponse.json({ user, message: 'Profile updated.' });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
