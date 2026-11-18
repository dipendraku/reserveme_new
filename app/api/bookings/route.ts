import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { sendWhatsappNotification } from '@/lib/notifications.server';
import { sendSms } from '@/lib/sms.server';
import { isCustomerVerified } from '@/lib/verification.server';
import {
  bumpStoreVersion,
  chargeCustomerWallet,
  computeAvailableSlots,
  computeBookingTotals,
  getStore,
  resolveCountryPricing,
  syncBookingToSupabase,
  updateBookingStatus,
} from '@/lib/store.server';
import type { BookingRecord, BookingStatus } from '@/lib/types';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const providerId = searchParams.get('providerId');
  const customerId = searchParams.get('customerId');
  const store = getStore();

  let bookings = [...store.bookings];
  if (providerId) {
    bookings = bookings.filter((b) => b.providerId === providerId);
  }
  if (customerId) {
    bookings = bookings.filter((b) => b.customerId === customerId);
  }
  bookings.sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  return NextResponse.json({ bookings }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    providerId?: string;
    serviceId?: string;
    date?: string;
    time?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    paymentMethod?: string;
    notes?: string;
  };

  const store = getStore();
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;

  if (!uid) {
    return NextResponse.json(
      {
        error: 'Sign in to your verified ReserveMe account before booking.',
        loginRequired: true,
        verificationRequired: true,
      },
      { status: 401 }
    );
  }

  const sessionUser = store.users.find((candidate) => candidate.id === uid) ?? null;
  if (!sessionUser || sessionUser.suspended) {
    return NextResponse.json(
      { error: 'Your session expired. Please sign in again.', loginRequired: true },
      { status: 401 }
    );
  }

  // Both the email address and the mobile number must be verified to book.
  if (sessionUser.role === 'customer' && !isCustomerVerified(sessionUser)) {
    return NextResponse.json(
      {
        error: 'Verify your email address and mobile number before booking a service.',
        verificationRequired: true,
        emailVerified: sessionUser.emailVerified === true,
        phoneVerified: sessionUser.phoneVerified === true,
      },
      { status: 403 }
    );
  }

  const provider = store.professionals.find((p) => p.id === body.providerId);
  if (!provider) {
    return NextResponse.json({ error: 'Selected professional not found.' }, { status: 404 });
  }
  if (!provider.bookingEnabled) {
    return NextResponse.json(
      { error: 'This professional is currently paused for new bookings.' },
      { status: 400 }
    );
  }

  const service = provider.services.find((s) => s.id === body.serviceId && s.active);
  if (!service) {
    return NextResponse.json({ error: 'Selected service is unavailable.' }, { status: 400 });
  }

  const date = (body.date ?? '').trim();
  const time = (body.time ?? '').trim();
  // Bookings always use the signed-in (verified) account contact details.
  const customerName = sessionUser.name.trim();
  const customerEmail = sessionUser.email.trim().toLowerCase();
  const customerPhone = sessionUser.phone.trim();
  const chosenMethod = (body.paymentMethod || provider.paymentMethods[0] || 'card').trim();

  if (!date || !time || !customerName || !customerEmail) {
    return NextResponse.json(
      { error: 'Please complete date, time, name, and email.' },
      { status: 400 }
    );
  }

  const availableSlots = computeAvailableSlots(provider, date, service.durationMin);
  if (!availableSlots.includes(time)) {
    return NextResponse.json(
      { error: 'That time slot was just reserved. Please pick another open slot.' },
      { status: 409 }
    );
  }

  const lineItems = [
    {
      serviceId: service.id,
      name: service.name,
      durationMin: service.durationMin,
      priceCents: service.priceCents,
      quantity: 1,
    },
  ];
  // Country-aware pricing: use the provider's market for currency, tax and flat fee.
  const marketPricing = resolveCountryPricing(provider.country || sessionUser.countryCode);
  const platformFeeCents =
    typeof provider.platformFeeCents === 'number'
      ? provider.platformFeeCents
      : marketPricing.platformFeeCents;
  const totals = computeBookingTotals(lineItems, platformFeeCents, marketPricing.taxPercent);
  const currency = provider.currency || marketPricing.currency || store.settings.defaultCurrency || 'USD';

  let paymentStatus: 'paid' | 'unpaid' = chosenMethod === 'card' || chosenMethod === 'apple_pay' || chosenMethod === 'upi' ? 'paid' : 'unpaid';

  if (chosenMethod === 'wallet') {
    const walletRes = chargeCustomerWallet(
      sessionUser.id,
      totals.totalCents,
      `${service.name} at ${provider.businessName}`
    );
    if (!walletRes.ok) {
      return NextResponse.json({ error: walletRes.error }, { status: 402 });
    }
    paymentStatus = 'paid';
  }

  const activeQueueCount = store.bookings.filter(
    (b) =>
      b.providerId === provider.id &&
      (b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in')
  ).length;
  const queueOrder = activeQueueCount + 1;
  const queueMinutes = Math.max(provider.averageWaitMinutes || 10, activeQueueCount * (provider.averageWaitMinutes || 10));

  const booking: BookingRecord = {
    id: `bk-${Date.now().toString(36)}`,
    providerId: provider.id,
    providerName: provider.name,
    providerBusinessName: provider.businessName,
    providerAvatarUrl: provider.avatarUrl,
    providerAddress: provider.address,
    serviceId: service.id,
    serviceName: service.name,
    serviceCategory: service.category,
    durationMin: service.durationMin,
    lineItems,
    subtotalCents: totals.subtotalCents,
    platformFeeCents: totals.platformFeeCents,
    taxCents: totals.taxCents,
    currency,
    customerId: sessionUser.id,
    customerName,
    customerEmail,
    customerPhone,
    date,
    time,
    status: 'confirmed',
    paymentStatus,
    paymentMethod: chosenMethod,
    priceCents: totals.totalCents,
    queueMinutes,
    queueOrder,
    notes: (body.notes ?? '').trim(),
    createdAt: new Date().toISOString(),
  };

  store.bookings.unshift(booking);
  bumpStoreVersion();
  void syncBookingToSupabase(booking);

  if (store.settings.emailRemindersEnabled) {
    await Promise.all([
      sendTransactionalEmail({
        to: booking.customerEmail,
        recipientName: booking.customerName,
        subject: `Booking Confirmed: ${booking.serviceName} at ${booking.providerBusinessName}`,
        template: 'booking_confirmed',
        text: `Hi ${booking.customerName},\n\nYour appointment for ${booking.serviceName} with ${booking.providerBusinessName} (${booking.providerName}) is confirmed for ${booking.date} at ${booking.time}.\nQueue position: #${booking.queueOrder} (Avg wait ~${booking.queueMinutes} min).\nLocation: ${booking.providerAddress}`,
      }),
      sendTransactionalEmail({
        to: provider.email,
        recipientName: provider.name,
        subject: `New Appointment: ${booking.customerName} — ${booking.serviceName}`,
        template: 'booking_confirmed',
        text: `Hi ${provider.name},\n\n${booking.customerName} (${booking.customerEmail}) booked ${booking.serviceName} on ${booking.date} at ${booking.time}.`,
      }),
    ]);
  }

  if (store.settings.whatsappEnabled && booking.customerPhone) {
    await sendWhatsappNotification({
      toPhone: booking.customerPhone,
      recipientName: booking.customerName,
      message: `ReserveMe Confirmed: ${booking.serviceName} at ${booking.providerBusinessName} on ${booking.date} at ${booking.time}. Queue #${booking.queueOrder} (~${booking.queueMinutes} min wait).`,
    });
  }

  if (
    store.settings.sms.enabled &&
    store.settings.sms.notificationsEnabled &&
    booking.customerPhone
  ) {
    await sendSms({
      to: booking.customerPhone,
      text: `ReserveMe: ${booking.serviceName} at ${booking.providerBusinessName} confirmed for ${booking.date} ${booking.time}. Queue #${booking.queueOrder} (~${booking.queueMinutes} min).`,
    });
  }

  return NextResponse.json(
    { booking, message: 'Appointment confirmed & notifications dispatched.' },
    { status: 201 }
  );
}

export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    status?: BookingStatus;
    paymentStatus?: 'paid' | 'unpaid';
    paymentMethod?: string;
    date?: string;
    time?: string;
  };

  if (!body.id) {
    return NextResponse.json({ error: 'Booking ID is required.' }, { status: 400 });
  }

  const store = getStore();
  const existing = store.bookings.find((b) => b.id === body.id);
  if (!existing) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  }

  const updated = updateBookingStatus(body.id, body.status ?? existing.status, {
    paymentStatus: body.paymentStatus,
    paymentMethod: body.paymentMethod,
    date: body.date,
    time: body.time,
  });

  return NextResponse.json({ booking: updated });
}
