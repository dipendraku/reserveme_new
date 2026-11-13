import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  buildSevenDaySeries,
  bumpStoreVersion,
  getStore,
  recomputeProviderRatings,
  resolveSessionUser,
  updateBookingStatus,
} from '@/lib/store.server';
import type { BookingStatus, UserRole } from '@/lib/types';

export async function GET() {
  const startedAt = performance.now();
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const user = resolveSessionUser(uid, 'admin');
  const store = getStore();

  const bookings = [...store.bookings].sort((a, b) =>
    `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`)
  );
  const reviews = [...store.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const gmvCents = bookings
    .filter((b) => b.status !== 'cancelled')
    .reduce((sum, b) => sum + b.priceCents, 0);
  const paidCents = bookings
    .filter((b) => b.paymentStatus === 'paid' && b.status !== 'cancelled')
    .reduce((sum, b) => sum + b.priceCents, 0);
  const pendingVerificationCount = store.professionals.filter((p) => !p.verified).length;
  const activeProvidersCount = store.professionals.filter((p) => p.bookingEnabled).length;
  const flaggedReviewsCount = reviews.filter((r) => r.status === 'flagged').length;

  return NextResponse.json(
    {
      user: user.role === 'admin' ? user : resolveSessionUser(null, 'admin'),
      metrics: {
        totalUsers: store.users.length,
        totalProfessionals: store.professionals.length,
        activeProvidersCount,
        pendingVerificationCount,
        totalBookings: bookings.length,
        gmvCents,
        paidCents,
        flaggedReviewsCount,
      },
      sevenDaySeries: buildSevenDaySeries(bookings),
      professionals: store.professionals,
      users: store.users,
      bookings,
      reviews,
      settings: store.settings,
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const store = getStore();
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'verify_provider'
      | 'toggle_provider_booking'
      | 'update_user_role'
      | 'toggle_user_suspend'
      | 'create_user'
      | 'update_booking_status'
      | 'moderate_review'
      | 'add_category'
      | 'remove_category'
      | 'update_settings';
    providerId?: string;
    verified?: boolean;
    userId?: string;
    role?: UserRole;
    name?: string;
    email?: string;
    phone?: string;
    city?: string;
    bookingId?: string;
    status?: BookingStatus;
    reviewId?: string;
    reviewStatus?: 'published' | 'flagged';
    category?: string;
    taxPercent?: number;
    bookingLeadHours?: number;
    emailRemindersEnabled?: boolean;
    smsRemindersEnabled?: boolean;
    whatsappEnabled?: boolean;
    autoApproveProviders?: boolean;
  };

  if (body.action === 'verify_provider' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.verified = body.verified !== undefined ? body.verified : !pro.verified;
    bumpStoreVersion();
    return NextResponse.json({ professional: pro, message: pro.verified ? 'Professional verified.' : 'Verification removed.' });
  }

  if (body.action === 'toggle_provider_booking' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.bookingEnabled = !pro.bookingEnabled;
    bumpStoreVersion();
    return NextResponse.json({ professional: pro });
  }

  if (body.action === 'update_user_role' && body.userId && body.role) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    target.role = body.role;
    bumpStoreVersion();
    return NextResponse.json({ user: target, message: 'User role updated.' });
  }

  if (body.action === 'toggle_user_suspend' && body.userId) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    target.suspended = !target.suspended;
    bumpStoreVersion();
    return NextResponse.json({ user: target, message: target.suspended ? 'Account suspended.' : 'Account restored.' });
  }

  if (body.action === 'create_user') {
    const name = (body.name ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    const role: UserRole = body.role ?? 'customer';
    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required.' }, { status: 400 });
    }
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      return NextResponse.json({ error: 'Email already registered.' }, { status: 409 });
    }
    const newUser = {
      id: `user-${Date.now().toString(36)}`,
      name,
      email,
      phone: body.phone?.trim() || '+1 (415) 555-0195',
      role,
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      address: '100 Main St',
      city: body.city?.trim() || 'San Francisco, CA',
      suspended: false,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    store.users.unshift(newUser);
    bumpStoreVersion();
    return NextResponse.json({ user: newUser, message: 'Account created.' }, { status: 201 });
  }

  if (body.action === 'update_booking_status' && body.bookingId && body.status) {
    const updated = updateBookingStatus(body.bookingId, body.status);
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    return NextResponse.json({ booking: updated });
  }

  if (body.action === 'moderate_review' && body.reviewId && body.reviewStatus) {
    const review = store.reviews.find((r) => r.id === body.reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
    review.status = body.reviewStatus;
    recomputeProviderRatings(review.providerId);
    bumpStoreVersion();
    return NextResponse.json({ review });
  }

  if (body.action === 'add_category' && body.category?.trim()) {
    const cat = body.category.trim();
    if (!store.settings.categories.includes(cat)) {
      store.settings.categories.push(cat);
      bumpStoreVersion();
    }
    return NextResponse.json({ categories: store.settings.categories });
  }

  if (body.action === 'remove_category' && body.category) {
    store.settings.categories = store.settings.categories.filter((c) => c !== body.category);
    bumpStoreVersion();
    return NextResponse.json({ categories: store.settings.categories });
  }

  if (body.action === 'update_settings') {
    if (typeof body.taxPercent === 'number') store.settings.taxPercent = body.taxPercent;
    if (typeof body.bookingLeadHours === 'number') store.settings.bookingLeadHours = body.bookingLeadHours;
    if (typeof body.emailRemindersEnabled === 'boolean') store.settings.emailRemindersEnabled = body.emailRemindersEnabled;
    if (typeof body.smsRemindersEnabled === 'boolean') store.settings.smsRemindersEnabled = body.smsRemindersEnabled;
    if (typeof body.whatsappEnabled === 'boolean') store.settings.whatsappEnabled = body.whatsappEnabled;
    if (typeof body.autoApproveProviders === 'boolean') store.settings.autoApproveProviders = body.autoApproveProviders;
    bumpStoreVersion();
    return NextResponse.json({ settings: store.settings, message: 'Platform settings saved.' });
  }

  return NextResponse.json({ error: 'Unsupported admin action.' }, { status: 400 });
}
