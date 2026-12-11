import { sendTransactionalEmail } from './email.server';
import { sendWhatsappNotification } from './notifications.server';
import { sendSms } from './sms.server';
import {
  bumpStoreVersion,
  chargeCustomerWallet,
  computeAvailableSlots,
  computeBookingTotals,
  getStore,
  resolveCountryPricing,
  syncBookingToSupabase,
} from './store.server';
import type { BookingRecord, UserAccount } from './types';

export interface CreateBookingInput {
  user: UserAccount;
  providerId?: string;
  serviceId?: string;
  date?: string;
  time?: string;
  paymentMethod?: string;
  notes?: string;
}

export type CreateBookingResult =
  | { ok: true; booking: BookingRecord }
  | { ok: false; status: number; error: string; details?: Record<string, unknown> };

/**
 * Creates a booking for a signed-in, verified customer and dispatches the
 * confirmation channels. Shared by the web route and `/api/mobile/v1`.
 */
export async function createBookingForCustomer(
  input: CreateBookingInput
): Promise<CreateBookingResult> {
  const store = getStore();
  const sessionUser = input.user;

  const provider = store.professionals.find((p) => p.id === input.providerId);
  if (!provider) {
    return { ok: false, status: 404, error: 'Selected professional not found.' };
  }
  if (!provider.bookingEnabled) {
    return {
      ok: false,
      status: 400,
      error: 'This professional is currently paused for new bookings.',
    };
  }

  const service = provider.services.find((s) => s.id === input.serviceId && s.active);
  if (!service) {
    return { ok: false, status: 400, error: 'Selected service is unavailable.' };
  }

  const date = (input.date ?? '').trim();
  const time = (input.time ?? '').trim();
  // Bookings always use the signed-in (verified) account contact details.
  const customerName = sessionUser.name.trim();
  const customerEmail = sessionUser.email.trim().toLowerCase();
  const customerPhone = sessionUser.phone.trim();
  const chosenMethod = (input.paymentMethod || provider.paymentMethods[0] || 'card').trim();

  if (!date || !time || !customerName || !customerEmail) {
    return { ok: false, status: 400, error: 'Please complete date, time, name, and email.' };
  }

  const availableSlots = computeAvailableSlots(provider, date, service.durationMin);
  if (!availableSlots.includes(time)) {
    return {
      ok: false,
      status: 409,
      error: 'That time slot was just reserved. Please pick another open slot.',
    };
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
  // The studio decides whether its invoices carry tax.
  const taxPercent = provider.taxEnabled === false ? 0 : marketPricing.taxPercent;
  const totals = computeBookingTotals(lineItems, platformFeeCents, taxPercent);
  const currency =
    provider.currency || marketPricing.currency || store.settings.defaultCurrency || 'USD';

  let paymentStatus: 'paid' | 'unpaid' =
    chosenMethod === 'card' || chosenMethod === 'apple_pay' || chosenMethod === 'upi'
      ? 'paid'
      : 'unpaid';

  if (chosenMethod === 'wallet') {
    const walletRes = chargeCustomerWallet(
      sessionUser.id,
      totals.totalCents,
      `${service.name} at ${provider.businessName}`
    );
    if (!walletRes.ok) {
      return { ok: false, status: 402, error: walletRes.error ?? 'Insufficient wallet balance.' };
    }
    paymentStatus = 'paid';
  }

  const activeQueueCount = store.bookings.filter(
    (b) =>
      b.providerId === provider.id &&
      (b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in')
  ).length;
  const queueOrder = activeQueueCount + 1;
  const queueMinutes = Math.max(
    provider.averageWaitMinutes || 10,
    activeQueueCount * (provider.averageWaitMinutes || 10)
  );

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
    notes: (input.notes ?? '').trim(),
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
      category: 'order',
      message: `ReserveMe Confirmed: ${booking.serviceName} at ${booking.providerBusinessName} on ${booking.date} at ${booking.time}. Queue #${booking.queueOrder} (~${booking.queueMinutes} min wait).`,
    });
  }

  // The studio also gets the order on WhatsApp so front-desk staff see it instantly.
  if (store.settings.whatsappEnabled && provider.phone) {
    await sendWhatsappNotification({
      toPhone: provider.phone,
      recipientName: provider.businessName,
      category: 'order',
      message:
        `ReserveMe New Order: ${booking.customerName} booked ${booking.serviceName} on ` +
        `${booking.date} at ${booking.time}. Queue #${booking.queueOrder} (~${booking.queueMinutes} min wait). ` +
        `Contact: ${booking.customerPhone || booking.customerEmail}.`,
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

  return { ok: true, booking };
}
