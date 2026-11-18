import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseAdmin } from '@/lib/supabase.server';
import {
  bumpStoreVersion,
  creditCustomerWallet,
  getStore,
  recomputeProviderRatings,
  resolveSessionUser,
  setUserPassword,
  syncUserToSupabase,
  updateBookingStatus,
  verifyUserPassword,
} from '@/lib/store.server';
import { getVerificationSummary, clearVerificationCode } from '@/lib/verification.server';
import type { ReviewRecord, SavedPaymentMethod, UserRole } from '@/lib/types';

async function getActiveCustomer() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  const user = resolveSessionUser(uid, roleCookie === 'customer' ? 'customer' : 'customer');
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
      walletBalanceCents: user.walletBalanceCents ?? 0,
      savedPaymentMethods: user.savedPaymentMethods ?? [],
      walletTransactions: user.walletTransactions ?? [],
      metrics: {
        upcomingCount,
        completedCount,
        pendingReviewCount: pendingReviewBookings.length,
        totalSpentCents,
        walletBalanceCents: user.walletBalanceCents ?? 0,
      },
      bookings,
      savedProfessionals,
      pendingReviewBookings,
      reviews: myReviews,
      defaultCurrency: store.settings.defaultCurrency,
      verification: getVerificationSummary(user),
      countries: store.settings.servedCountries
        .filter((country) => country.enabled)
        .map((country) => ({
          code: country.code,
          name: country.name,
          dialCode: country.dialCode,
          currency: country.currency,
        })),
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const store = getStore();
  const user = await getActiveCustomer();
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'cancel_booking'
      | 'reschedule_booking'
      | 'toggle_saved'
      | 'submit_review'
      | 'update_profile'
      | 'change_password'
      | 'add_payment_method'
      | 'remove_payment_method'
      | 'set_default_payment_method'
      | 'topup_wallet';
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
    state?: string;
    district?: string;
    countryCode?: string;
    currentPassword?: string;
    newPassword?: string;
    paymentType?: SavedPaymentMethod['type'];
    label?: string;
    last4?: string;
    expiry?: string;
    makeDefault?: boolean;
    paymentMethodId?: string;
    amountCents?: number;
    paymentMethodLabel?: string;
  };

  if (body.action === 'cancel_booking' && body.bookingId) {
    const updated = updateBookingStatus(body.bookingId, 'cancelled');
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    if (store.settings.emailRemindersEnabled) {
      await sendTransactionalEmail({
        to: updated.customerEmail,
        recipientName: updated.customerName,
        subject: `Appointment Cancelled: ${updated.serviceName}`,
        template: 'booking_cancelled',
        text: `Hi ${updated.customerName},\n\nYour ${updated.serviceName} appointment at ${updated.providerBusinessName} on ${updated.date} at ${updated.time} has been cancelled.`,
      });
    }
    return NextResponse.json({ booking: updated, message: 'Booking cancelled & email sent.' });
  }

  if (body.action === 'reschedule_booking' && body.bookingId && body.date && body.time) {
    const updated = updateBookingStatus(body.bookingId, 'confirmed', {
      date: body.date,
      time: body.time,
    });
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    if (store.settings.emailRemindersEnabled) {
      await sendTransactionalEmail({
        to: updated.customerEmail,
        recipientName: updated.customerName,
        subject: `Appointment Rescheduled: ${updated.serviceName}`,
        template: 'booking_updated',
        text: `Hi ${updated.customerName},\n\nYour ${updated.serviceName} appointment at ${updated.providerBusinessName} has been moved to ${updated.date} at ${updated.time}.`,
      });
    }
    return NextResponse.json({ booking: updated, message: 'Appointment rescheduled & email sent.' });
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
    // Only the customer who actually booked this service may review the provider.
    const ownsBooking =
      booking.customerId === user.id ||
      booking.customerEmail.toLowerCase() === user.email.toLowerCase();
    if (!ownsBooking) {
      return NextResponse.json(
        { error: 'You can only review providers you have booked.' },
        { status: 403 }
      );
    }
    if (booking.status !== 'completed') {
      return NextResponse.json(
        { error: 'You can review a provider once the appointment is completed.' },
        { status: 400 }
      );
    }
    if (store.reviews.some((review) => review.bookingId === booking.id)) {
      return NextResponse.json(
        { error: 'You have already reviewed this appointment.' },
        { status: 409 }
      );
    }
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
    if (body.phone !== undefined) {
      const nextPhone = body.phone.trim();
      if (nextPhone !== user.phone) {
        // A changed number must be re-verified before booking is unlocked again.
        user.phone = nextPhone;
        user.phoneVerified = false;
        user.phoneVerifiedAt = undefined;
        clearVerificationCode(user.id, 'phone');
      }
    }
    if (body.address !== undefined) user.address = body.address.trim();
    if (body.city !== undefined) user.city = body.city.trim();
    if (body.state !== undefined) user.state = body.state.trim();
    if (body.district !== undefined) user.district = body.district.trim();
    if (body.countryCode?.trim()) {
      const code = body.countryCode.trim().toUpperCase();
      const served = store.settings.servedCountries.find(
        (country) => country.enabled && country.code === code
      );
      if (!served) {
        return NextResponse.json(
          { error: 'Choose a country that ReserveMe currently serves.' },
          { status: 400 }
        );
      }
      user.countryCode = served.code;
      user.currency = served.currency;
    }
    bumpStoreVersion();
    void syncUserToSupabase(user);
    return NextResponse.json({
      user,
      verification: getVerificationSummary(user),
      message: 'Profile updated.',
    });
  }

  if (body.action === 'change_password') {
    const currentPassword = body.currentPassword ?? '';
    const newPassword = (body.newPassword ?? '').trim();
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: 'New password must be at least 6 characters.' },
        { status: 400 }
      );
    }
    const hasHash = Boolean(store.passwordHashes[user.id]);
    if (hasHash && !verifyUserPassword(user.id, currentPassword)) {
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 401 }
      );
    }
    setUserPassword(user.id, newPassword);
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin
        .listUsers()
        .then(({ data }) => {
          const match = data?.users?.find((u) => u.email?.toLowerCase() === user.email.toLowerCase());
          if (match) {
            return supabaseAdmin.auth.admin.updateUserById(match.id, { password: newPassword });
          }
          return undefined;
        })
        .catch(() => undefined);
    }
    void syncUserToSupabase(user);
    return NextResponse.json({ message: 'Password updated successfully.' });
  }

  if (body.action === 'add_payment_method') {
    const label = (body.label ?? '').trim();
    const type = body.paymentType || 'card';
    if (!label) {
      return NextResponse.json({ error: 'Payment method label is required.' }, { status: 400 });
    }
    const makeDefault = Boolean(body.makeDefault) || user.savedPaymentMethods.length === 0;
    if (makeDefault) {
      user.savedPaymentMethods.forEach((pm) => {
        pm.isDefault = false;
      });
    }
    const method: SavedPaymentMethod = {
      id: `pm-${Date.now().toString(36)}`,
      type,
      label,
      last4: body.last4?.trim() || undefined,
      expiry: body.expiry?.trim() || undefined,
      isDefault: makeDefault,
    };
    user.savedPaymentMethods.unshift(method);
    bumpStoreVersion();
    void syncUserToSupabase(user);
    return NextResponse.json({
      savedPaymentMethods: user.savedPaymentMethods,
      message: 'Payment method saved.',
    });
  }

  if (body.action === 'remove_payment_method' && body.paymentMethodId) {
    user.savedPaymentMethods = user.savedPaymentMethods.filter(
      (pm) => pm.id !== body.paymentMethodId
    );
    if (
      user.savedPaymentMethods.length > 0 &&
      !user.savedPaymentMethods.some((pm) => pm.isDefault)
    ) {
      user.savedPaymentMethods[0].isDefault = true;
    }
    bumpStoreVersion();
    void syncUserToSupabase(user);
    return NextResponse.json({
      savedPaymentMethods: user.savedPaymentMethods,
      message: 'Payment method removed.',
    });
  }

  if (body.action === 'set_default_payment_method' && body.paymentMethodId) {
    user.savedPaymentMethods.forEach((pm) => {
      pm.isDefault = pm.id === body.paymentMethodId;
    });
    bumpStoreVersion();
    void syncUserToSupabase(user);
    return NextResponse.json({
      savedPaymentMethods: user.savedPaymentMethods,
      message: 'Default payment method updated.',
    });
  }

  if (body.action === 'topup_wallet') {
    const amountCents = Math.round(Number(body.amountCents ?? 0));
    if (!Number.isFinite(amountCents) || amountCents < 100) {
      return NextResponse.json(
        { error: 'Please enter a valid top-up amount (minimum $1.00).' },
        { status: 400 }
      );
    }
    const defaultPm = user.savedPaymentMethods.find((pm) => pm.isDefault);
    const pmLabel = body.paymentMethodLabel || defaultPm?.label || 'Saved Card';
    const res = creditCustomerWallet(
      user.id,
      amountCents,
      'ReserveMe Wallet Top-Up',
      pmLabel
    );
    if (!res.ok) {
      return NextResponse.json({ error: 'Unable to credit wallet.' }, { status: 400 });
    }
    if (store.settings.emailRemindersEnabled) {
      await sendTransactionalEmail({
        to: user.email,
        recipientName: user.name,
        subject: `ReserveMe Wallet Loaded: +$${(amountCents / 100).toFixed(2)}`,
        template: 'booking_updated',
        text: `Hi ${user.name},\n\n$${(amountCents / 100).toFixed(2)} was added to your ReserveMe Wallet via ${pmLabel}. Your updated wallet balance is $${(res.balanceCents / 100).toFixed(2)}.`,
      });
    }
    return NextResponse.json({
      walletBalanceCents: res.balanceCents,
      walletTransactions: user.walletTransactions,
      message: `Added $${(amountCents / 100).toFixed(2)} to your ReserveMe Wallet.`,
    });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
