import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { notifyNextQueuedCustomer } from '@/lib/notifications.server';
import { MAX_PROVIDER_VIDEOS } from '@/lib/uploads.server';
import {
  addCashCounterMovement,
  addServiceToProvider,
  appendAuditLog,
  buildSevenDaySeries,
  bumpStoreVersion,
  chargeCustomerWallet,
  closeCashCounter,
  computeBookingTotals,
  createProviderClient,
  findProfessionalByUserId,
  getActiveCashCounter,
  getCommissionConfig,
  getCommissionTotals,
  getProviderCashCounters,
  getProviderCommissionCharges,
  getProviderCurrencyOptions,
  getProviderCrmClients,
  getServedCountries,
  getStore,
  isCountryServed,
  openCashCounter,
  recordReservationCommission,
  recomputeProviderRatings,
  requestCommissionPayment,
  resolveSessionUser,
  syncBookingToSupabase,
  syncProfessionalToSupabase,
  updateBookingStatus,
  updateProviderClient,
} from '@/lib/store.server';
import type { BookingRecord, BookingStatus, ProfessionalProfile, WeeklySlot } from '@/lib/types';

function auditCommissionRequest(
  provider: { id: string; businessName: string },
  amountCents: number,
  paymentMethod: string
): void {
  appendAuditLog({
    actorId: provider.id,
    actorName: provider.businessName,
    actorRole: 'professional',
    action: 'commission_payment_declared',
    entity: 'provider_commission',
    entityId: provider.id,
    summary: `Declared ${(amountCents / 100).toFixed(2)} payment via ${paymentMethod} awaiting confirmation`,
  });
}

async function getActiveProfessional() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const user = resolveSessionUser(uid, 'professional');
  const store = getStore();
  const linked = findProfessionalByUserId(user.id) ?? store.professionals[0];
  return { user, provider: linked };
}

/** Recalculates a booking's POS bill (line items, discount, tax toggle, platform fee). */
function applyPosBillTotals(
  store: ReturnType<typeof getStore>,
  provider: ProfessionalProfile,
  booking: BookingRecord
): void {
  if (!Array.isArray(booking.lineItems) || booking.lineItems.length === 0) {
    booking.lineItems = [
      {
        serviceId: booking.serviceId,
        name: booking.serviceName,
        durationMin: booking.durationMin,
        priceCents: booking.subtotalCents || booking.priceCents,
        quantity: 1,
      },
    ];
  }
  const taxEnabled = booking.taxEnabled ?? provider.taxEnabled !== false;
  const taxPercent = taxEnabled ? store.settings.taxPercent : 0;
  const totals = computeBookingTotals(
    booking.lineItems,
    booking.platformFeeCents ?? provider.platformFeeCents ?? store.settings.defaultPlatformFeeCents,
    taxPercent,
    { discountCents: booking.discountCents ?? 0 }
  );
  booking.subtotalCents = totals.subtotalCents;
  booking.discountCents = totals.discountCents;
  booking.platformFeeCents = totals.platformFeeCents;
  booking.taxCents = totals.taxCents;
  booking.priceCents = totals.totalCents;
  booking.durationMin = booking.lineItems.reduce((sum, i) => sum + i.durationMin * i.quantity, 0);
  booking.serviceName = booking.lineItems
    .map((i) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name))
    .join(' + ');
}

export async function GET() {
  const startedAt = performance.now();
  const store = getStore();
  const { user, provider } = await getActiveProfessional();

  const appointments = store.bookings
    .filter((b) => b.providerId === provider.id)
    .sort((a, b) => {
      const aActive = a.status === 'pending' || a.status === 'confirmed' || a.status === 'checked_in';
      const bActive = b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in';
      if (aActive && bActive) {
        const qDiff = (a.queueOrder ?? 99) - (b.queueOrder ?? 99);
        if (qDiff !== 0) return qDiff;
      }
      return `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`);
    });

  const reviews = store.reviews
    .filter((r) => r.providerId === provider.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const clients = getProviderCrmClients(provider.id);
  const sevenDaySeries = buildSevenDaySeries(appointments);
  const cashCounter = {
    active: getActiveCashCounter(provider.id),
    recent: getProviderCashCounters(provider.id, 10),
  };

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
      cashCounter,
      reviews,
      categories: store.settings.categories,
      localAddresses: store.settings.localAddresses,
      servedCountries: getServedCountries(),
      mapEnabled: store.settings.mapEnabled !== false,
      maxVideos: MAX_PROVIDER_VIDEOS,
      defaultCurrency: store.settings.defaultCurrency,
      supportedCurrencies: getProviderCurrencyOptions(),
      pricingConfig: {
        taxPercent: provider.taxEnabled === false ? 0 : store.settings.taxPercent,
        taxEnabled: provider.taxEnabled !== false,
        defaultPlatformFeeCents: store.settings.defaultPlatformFeeCents,
        maxGalleryImagesPerPro: store.settings.maxGalleryImagesPerPro,
      },
      commission: {
        config: getCommissionConfig(provider.id),
        charges: getProviderCommissionCharges(provider.id),
        totals: getCommissionTotals(getProviderCommissionCharges(provider.id)),
        paymentMethods: store.settings.availablePaymentMethods,
      },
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
      | 'reorder_queue'
      | 'deliver_service'
      | 'pos_add_service'
      | 'pos_remove_service'
      | 'pos_update_billing'
      | 'pos_set_customer'
      | 'pos_complete_checkout'
      | 'start_service'
      | 'complete_service'
      | 'open_cash_counter'
      | 'cash_counter_movement'
      | 'close_cash_counter'
      | 'create_provider_client'
      | 'update_provider_client'
      | 'create_service'
      | 'update_service'
      | 'toggle_service'
      | 'delete_service'
      | 'reply_review'
      | 'update_hours'
      | 'add_gallery_image'
      | 'remove_gallery_image'
      | 'update_avatar'
      | 'update_cover'
      | 'add_video'
      | 'remove_video'
      | 'update_profile'
      | 'request_commission_payment';
    bookingId?: string;
    direction?: 'up' | 'down';
    status?: BookingStatus;
    paymentMethod?: string;
    serviceId?: string;
    name?: string;
    description?: string;
    category?: string;
    durationMin?: number;
    priceCents?: number;
    active?: boolean;
    reviewId?: string;
    reply?: string;
    weeklyHours?: WeeklySlot[];
    imageUrl?: string;
    avatarUrl?: string;
    coverUrl?: string;
    videoUrl?: string;
    businessName?: string;
    tagline?: string;
    descriptionText?: string;
    phone?: string;
    address?: string;
    neighborhood?: string;
    country?: string;
    state?: string;
    district?: string;
    landmark?: string;
    averageWaitMinutes?: number;
    latitude?: number;
    longitude?: number;
    taxEnabled?: boolean;
    currency?: string;
    paymentMethods?: string[];
    chargeIds?: string[];
    paymentReference?: string;
    discountCents?: number;
    payments?: { method?: string; amountCents?: number }[];
    tenderCents?: number;
    clientId?: string;
    lookupEmail?: string;
    email?: string;
    notes?: string;
    openingFloatCents?: number;
    closingCountedCents?: number;
    movementType?: 'in' | 'out';
    amountCents?: number;
    reason?: string;
  };

  if (body.action === 'toggle_booking_enabled') {
    provider.bookingEnabled = !provider.bookingEnabled;
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ bookingEnabled: provider.bookingEnabled });
  }

  if (body.action === 'reorder_queue' && body.bookingId && body.direction) {
    const activeList = store.bookings
      .filter(
        (b) =>
          b.providerId === provider.id &&
          (b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in')
      )
      .sort((a, b) => (a.queueOrder ?? 99) - (b.queueOrder ?? 99));

    const idx = activeList.findIndex((b) => b.id === body.bookingId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Active queue reservation not found.' }, { status: 404 });
    }
    const swapIdx = body.direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx >= 0 && swapIdx < activeList.length) {
      const temp = activeList[idx];
      activeList[idx] = activeList[swapIdx];
      activeList[swapIdx] = temp;
      const baseWait = Math.max(5, provider.averageWaitMinutes || 10);
      activeList.forEach((bk, position) => {
        bk.queueOrder = position + 1;
        bk.queueMinutes = position === 0 ? Math.min(5, baseWait) : position * baseWait;
        void syncBookingToSupabase(bk);
      });
      bumpStoreVersion();
    }
    return NextResponse.json({ message: 'Queue order updated.' });
  }

  if (body.action === 'pos_add_service' && body.bookingId && body.serviceId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    const service = provider.services.find((s) => s.id === body.serviceId);
    if (!booking || !service) {
      return NextResponse.json({ error: 'Reservation or service not found.' }, { status: 404 });
    }
    if (!Array.isArray(booking.lineItems) || booking.lineItems.length === 0) {
      booking.lineItems = [
        {
          serviceId: booking.serviceId,
          name: booking.serviceName,
          durationMin: booking.durationMin,
          priceCents: booking.subtotalCents || booking.priceCents,
          quantity: 1,
        },
      ];
    }
    const existingItem = booking.lineItems.find((li) => li.serviceId === service.id);
    if (existingItem) {
      existingItem.quantity += 1;
    } else {
      booking.lineItems.push({
        serviceId: service.id,
        name: service.name,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        quantity: 1,
      });
    }

    applyPosBillTotals(store, provider, booking);

    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({
      booking,
      message: `Added ${service.name} to POS bill.`,
    });
  }

  if (body.action === 'pos_remove_service' && body.bookingId && body.serviceId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 });
    if (!Array.isArray(booking.lineItems) || booking.lineItems.length === 0) {
      return NextResponse.json({ error: 'No removable line items on this order.' }, { status: 400 });
    }

    const idx = booking.lineItems.findIndex((li) => li.serviceId === body.serviceId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Line item not found.' }, { status: 404 });
    }
    if (booking.lineItems.length === 1 && booking.lineItems[0].quantity <= 1) {
      return NextResponse.json(
        { error: 'An order must retain at least one service item.' },
        { status: 400 }
      );
    }

    if (booking.lineItems[idx].quantity > 1) {
      booking.lineItems[idx].quantity -= 1;
    } else {
      booking.lineItems.splice(idx, 1);
    }

    applyPosBillTotals(store, provider, booking);

    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({
      booking,
      message: 'Removed service item and recalculated POS total.',
    });
  }

  if (body.action === 'pos_update_billing' && body.bookingId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 });

    if (body.discountCents !== undefined) {
      const discount = Math.round(Number(body.discountCents));
      if (!Number.isFinite(discount) || discount < 0) {
        return NextResponse.json(
          { error: 'Discount must be zero or a positive amount.' },
          { status: 400 }
        );
      }
      booking.discountCents = discount;
    }
    if (typeof body.taxEnabled === 'boolean') {
      booking.taxEnabled = body.taxEnabled;
    }
    applyPosBillTotals(store, provider, booking);
    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({ booking, message: 'Bill totals updated.' });
  }

  if (body.action === 'pos_set_customer' && body.bookingId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 });
    if (booking.status === 'completed' || booking.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Completed or cancelled reservations cannot be edited.' },
        { status: 400 }
      );
    }
    let client = body.clientId
      ? store.providerClients.find(
          (c) => c.id === body.clientId && c.providerId === provider.id
        ) ?? null
      : null;
    if (!client && body.email?.trim()) {
      const email = body.email.trim().toLowerCase();
      client =
        store.providerClients.find(
          (c) => c.providerId === provider.id && c.email.toLowerCase() === email
        ) ?? null;
      if (!client) {
        const created = createProviderClient(provider.id, {
          name: body.name?.trim() || email,
          email,
          phone: body.phone,
        });
        if (!created.ok) {
          return NextResponse.json({ error: created.error }, { status: 400 });
        }
        client = created.client ?? null;
      }
    }
    if (!client) return NextResponse.json({ error: 'Customer not found.' }, { status: 404 });

    const email = client.email.toLowerCase();
    const account = store.users.find(
      (u) => u.role === 'customer' && u.email.toLowerCase() === email
    );
    booking.customerId = account?.id ?? `client-${client.id}`;
    booking.customerName = client.name;
    booking.customerEmail = email;
    booking.customerPhone = client.phone;
    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({
      booking,
      message: `Customer changed to ${client.name}.`,
    });
  }

  if (body.action === 'start_service' && body.bookingId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 });
    if (booking.status === 'completed' || booking.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Completed or cancelled reservations cannot be started.' },
        { status: 400 }
      );
    }
    booking.status = 'checked_in';
    booking.serviceStartedAt = new Date().toISOString();
    booking.serviceCompletedAt = undefined;
    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({
      booking,
      message: `Service started for ${booking.customerName}.`,
    });
  }

  if (body.action === 'complete_service' && body.bookingId) {
    const booking = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 });
    if (booking.status === 'completed' || booking.status === 'cancelled') {
      return NextResponse.json(
        { error: 'Completed or cancelled reservations cannot be changed.' },
        { status: 400 }
      );
    }
    const now = new Date().toISOString();
    booking.status = 'checked_in';
    booking.serviceStartedAt = booking.serviceStartedAt ?? now;
    booking.serviceCompletedAt = now;
    bumpStoreVersion();
    void syncBookingToSupabase(booking);
    return NextResponse.json({
      booking,
      message: `Service completed for ${booking.customerName}. Collect payment in POS.`,
    });
  }

  if (body.action === 'open_cash_counter') {
    const openingFloatCents = Math.round(Number(body.openingFloatCents ?? 0));
    if (!Number.isFinite(openingFloatCents) || openingFloatCents < 0) {
      return NextResponse.json(
        { error: 'Opening float must be zero or a positive amount.' },
        { status: 400 }
      );
    }
    const opened = openCashCounter(
      provider.id,
      provider.businessName,
      openingFloatCents,
      provider.name
    );
    if (!opened.ok) return NextResponse.json({ error: opened.error }, { status: 400 });
    return NextResponse.json({
      cashCounter: opened.session,
      recentCashCounters: getProviderCashCounters(provider.id, 10),
      message: 'Cash counter opened.',
    });
  }

  if (body.action === 'cash_counter_movement') {
    const moved = addCashCounterMovement(provider.id, {
      type: body.movementType === 'out' ? 'out' : 'in',
      amountCents: Number(body.amountCents ?? 0),
      reason: body.reason,
    });
    if (!moved.ok) return NextResponse.json({ error: moved.error }, { status: 400 });
    return NextResponse.json({
      cashCounter: moved.session,
      movement: moved.movement,
      message: moved.movement?.type === 'out' ? 'Cash out recorded.' : 'Cash in recorded.',
    });
  }

  if (body.action === 'close_cash_counter') {
    const closeCount = Math.round(Number(body.closingCountedCents ?? 0));
    if (!Number.isFinite(closeCount) || closeCount < 0) {
      return NextResponse.json(
        { error: 'Counted cash must be zero or a positive amount.' },
        { status: 400 }
      );
    }
    const closed = closeCashCounter(provider.id, closeCount, provider.name, body.notes);
    if (!closed.ok) return NextResponse.json({ error: closed.error }, { status: 400 });
    return NextResponse.json({
      cashCounter: closed.session,
      recentCashCounters: getProviderCashCounters(provider.id, 10),
      message: 'Cash counter closed.',
    });
  }

  if (body.action === 'create_provider_client') {
    const created = createProviderClient(provider.id, {
      name: body.name ?? '',
      email: body.email ?? '',
      phone: body.phone,
      notes: body.notes,
    });
    if (!created.ok) return NextResponse.json({ error: created.error }, { status: 400 });
    return NextResponse.json(
      {
        client: created.client,
        clients: getProviderCrmClients(provider.id),
        message: `${created.client?.name} added to your customers.`,
      },
      { status: 201 }
    );
  }

  if (body.action === 'update_provider_client' && (body.clientId || body.lookupEmail)) {
    const updatedClient = updateProviderClient(provider.id, {
      clientId: body.clientId,
      lookupEmail: body.lookupEmail,
      name: body.name,
      email: body.email,
      phone: body.phone,
      notes: body.notes,
    });
    if (!updatedClient.ok) {
      return NextResponse.json(
        { error: updatedClient.error },
        { status: updatedClient.error === 'Customer not found.' ? 404 : 400 }
      );
    }
    return NextResponse.json({
      client: updatedClient.client,
      clients: getProviderCrmClients(provider.id),
      message: 'Customer updated.',
    });
  }

  if (
    (body.action === 'pos_complete_checkout' || body.action === 'deliver_service') &&
    body.bookingId
  ) {
    const existing = store.bookings.find(
      (b) => b.id === body.bookingId && b.providerId === provider.id
    );
    if (!existing) return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 });

    const nextStatus: BookingStatus = body.status || 'completed';
    const totalDue = existing.priceCents;
    const allowedMethods = Array.from(
      new Set([...(provider.paymentMethods ?? []), 'card', 'wallet', 'cash'])
    );

    // Build the payment breakdown: split payments when provided, otherwise one method.
    const rawPayments = Array.isArray(body.payments) ? body.payments : [];
    const paymentList: { method: string; amountCents: number }[] = [];
    if (rawPayments.length > 0) {
      for (const raw of rawPayments) {
        const method = (raw?.method ?? '').trim().toLowerCase();
        const amountCents = Math.round(Number(raw?.amountCents ?? 0));
        if (!method) continue;
        if (!Number.isFinite(amountCents) || amountCents <= 0) {
          return NextResponse.json(
            { error: 'Each split payment must have a positive amount.' },
            { status: 400 }
          );
        }
        if (!allowedMethods.includes(method)) {
          return NextResponse.json(
            { error: `Payment method "${method}" is not accepted by this studio.` },
            { status: 400 }
          );
        }
        const same = paymentList.find((p) => p.method === method);
        if (same) same.amountCents += amountCents;
        else paymentList.push({ method, amountCents });
      }
      const paidSum = paymentList.reduce((sum, p) => sum + p.amountCents, 0);
      if (paymentList.length === 0) {
        return NextResponse.json({ error: 'Add at least one payment.' }, { status: 400 });
      }
      if (paidSum !== totalDue) {
        return NextResponse.json(
          {
            error: `Split payments must add up to the total due (${(totalDue / 100).toFixed(2)}). Currently ${(paidSum / 100).toFixed(2)}.`,
          },
          { status: 400 }
        );
      }
    } else {
      const paymentMethod = body.paymentMethod || existing.paymentMethod || 'card';
      paymentList.push({ method: paymentMethod, amountCents: totalDue });
    }

    const walletTotal = paymentList
      .filter((p) => p.method === 'wallet')
      .reduce((sum, p) => sum + p.amountCents, 0);
    const cashTotal = paymentList
      .filter((p) => p.method === 'cash')
      .reduce((sum, p) => sum + p.amountCents, 0);

    if (walletTotal > 0 && existing.paymentStatus !== 'paid') {
      const charge = chargeCustomerWallet(
        existing.customerId,
        walletTotal,
        `POS Checkout: ${existing.serviceName} at ${provider.businessName}`
      );
      if (!charge.ok) {
        return NextResponse.json({ error: charge.error }, { status: 402 });
      }
    }

    let tenderCents: number | undefined;
    let changeCents: number | undefined;
    if (cashTotal > 0) {
      tenderCents =
        body.tenderCents !== undefined && Number.isFinite(Number(body.tenderCents))
          ? Math.round(Number(body.tenderCents))
          : cashTotal;
      if (tenderCents < cashTotal) {
        return NextResponse.json(
          {
            error: `Cash tendered is less than the cash due (${(cashTotal / 100).toFixed(2)}).`,
          },
          { status: 400 }
        );
      }
      changeCents = tenderCents - cashTotal;
    }

    const paymentLabel =
      paymentList.length > 1
        ? paymentList.map((p) => p.method).join(' + ')
        : paymentList[0].method;

    existing.payments = paymentList;
    if (cashTotal > 0) {
      existing.tenderCents = tenderCents;
      existing.changeCents = changeCents;
    } else {
      delete existing.tenderCents;
      delete existing.changeCents;
    }
    existing.serviceCompletedAt = existing.serviceCompletedAt ?? new Date().toISOString();

    const updated = updateBookingStatus(existing.id, nextStatus, {
      paymentStatus: nextStatus === 'completed' ? 'paid' : existing.paymentStatus,
      paymentMethod: paymentLabel,
    });

    // Cash taken at the POS is tallied in the open cash counter session.
    if (cashTotal > 0 && getActiveCashCounter(provider.id)) {
      addCashCounterMovement(provider.id, {
        type: 'in',
        amountCents: cashTotal,
        reason: `POS cash sale — ${existing.serviceName} (${existing.customerName})`,
        bookingId: existing.id,
      });
    }

    // Platform commission is recorded when the final service payment is settled.
    let commissionCharge = null;
    if (updated && nextStatus === 'completed') {
      commissionCharge = recordReservationCommission(updated);
    }

    const queueNotification = await notifyNextQueuedCustomer(provider, existing.id);

    return NextResponse.json({
      booking: updated,
      queueNotification,
      commissionCharge,
      cashCounter: getActiveCashCounter(provider.id),
      recentCashCounters: getProviderCashCounters(provider.id, 10),
      message: queueNotification.notifiedBooking
        ? `Billing settled (${nextStatus}). Notified next customer ${queueNotification.notifiedBooking.customerName} (#${queueNotification.queuePosition}, ~${queueNotification.estimatedWaitMinutes}m wait) via Email & WhatsApp.`
        : `POS billing settled and status updated to ${nextStatus}.`,
    });
  }

  if (body.action === 'update_booking_status' && body.bookingId && body.status) {
    const updated = updateBookingStatus(body.bookingId, body.status);
    if (!updated) return NextResponse.json({ error: 'Appointment not found.' }, { status: 404 });

    let commissionCharge = null;
    if (body.status === 'completed') {
      commissionCharge = recordReservationCommission(updated);
    }

    let queueNotification = null;
    if (body.status === 'completed' || body.status === 'cancelled') {
      queueNotification = await notifyNextQueuedCustomer(provider, updated.id);
    }

    return NextResponse.json({
      booking: updated,
      queueNotification,
      commissionCharge,
      message:
        queueNotification?.notifiedBooking
          ? `Status updated to ${body.status}. Next queued customer (${queueNotification.notifiedBooking.customerName}) notified via Email & WhatsApp.`
          : `Status updated to ${body.status}.`,
    });
  }

  if (body.action === 'request_commission_payment') {
    const chargeIds = Array.isArray(body.chargeIds) ? body.chargeIds : [];
    const paymentMethod = (body.paymentMethod ?? 'wallet').trim();

    if (chargeIds.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one due commission charge to settle.' },
        { status: 400 }
      );
    }

    const result = requestCommissionPayment(
      provider.id,
      chargeIds,
      paymentMethod,
      body.paymentReference
    );

    if (result.updated === 0) {
      return NextResponse.json(
        { error: 'None of the selected charges are payable. Refresh and try again.' },
        { status: 400 }
      );
    }

    auditCommissionRequest(provider, result.amountCents, paymentMethod);

    return NextResponse.json({
      updated: result.updated,
      amountCents: result.amountCents,
      message: `Payment of ${(result.amountCents / 100).toFixed(2)} ${provider.currency || 'USD'} declared via ${paymentMethod.replace('_', ' ')}. Awaiting administrator confirmation.`,
    });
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
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ service: created, message: 'Service added to catalog.' }, { status: 201 });
  }

  if (body.action === 'update_service' && body.serviceId) {
    const srv = provider.services.find((s) => s.id === body.serviceId);
    if (!srv) return NextResponse.json({ error: 'Service not found.' }, { status: 404 });
    if (body.name?.trim()) srv.name = body.name.trim();
    if (body.description !== undefined) srv.description = body.description.trim();
    if (body.category?.trim()) srv.category = body.category.trim();
    if (typeof body.durationMin === 'number' && Number.isFinite(body.durationMin)) {
      srv.durationMin = Math.max(15, Math.round(body.durationMin));
    }
    if (typeof body.priceCents === 'number' && Number.isFinite(body.priceCents)) {
      srv.priceCents = Math.max(0, Math.round(body.priceCents));
    }
    if (typeof body.active === 'boolean') srv.active = body.active;
    recomputeProviderRatings(provider.id);
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ service: srv, message: 'Service charge & details updated.' });
  }

  if (body.action === 'toggle_service' && body.serviceId) {
    const srv = provider.services.find((s) => s.id === body.serviceId);
    if (!srv) return NextResponse.json({ error: 'Service not found.' }, { status: 404 });
    srv.active = !srv.active;
    recomputeProviderRatings(provider.id);
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ service: srv });
  }

  if (body.action === 'delete_service' && body.serviceId) {
    provider.services = provider.services.filter((s) => s.id !== body.serviceId);
    recomputeProviderRatings(provider.id);
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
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
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ weeklyHours: provider.weeklyHours, message: 'Weekly hours saved.' });
  }

  if (body.action === 'add_gallery_image' && body.imageUrl?.trim()) {
    const limit = provider.maxGalleryImages || store.settings.maxGalleryImagesPerPro || 6;
    const current = Array.isArray(provider.galleryImages) ? provider.galleryImages : [];
    if (current.length >= limit) {
      return NextResponse.json(
        { error: `Gallery image limit (${limit}) set by Administrator has been reached.` },
        { status: 400 }
      );
    }
    const cleanUrl = body.imageUrl.trim();
    if (!current.includes(cleanUrl)) {
      provider.galleryImages = [...current, cleanUrl];
      bumpStoreVersion();
      void syncProfessionalToSupabase(provider);
    }
    return NextResponse.json({
      galleryImages: provider.galleryImages,
      message: `Image added (${provider.galleryImages.length}/${limit}).`,
    });
  }

  if (body.action === 'remove_gallery_image' && body.imageUrl) {
    provider.galleryImages = (provider.galleryImages ?? []).filter((img) => img !== body.imageUrl);
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({
      galleryImages: provider.galleryImages,
      message: 'Gallery image removed.',
    });
  }

  if (body.action === 'update_avatar') {
    const avatarUrl = (body.avatarUrl ?? '').trim();
    if (!avatarUrl) {
      return NextResponse.json({ error: 'Upload an image first.' }, { status: 400 });
    }
    provider.avatarUrl = avatarUrl;
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ avatarUrl: provider.avatarUrl, message: 'Profile photo updated.' });
  }

  if (body.action === 'update_cover') {
    const coverUrl = (body.coverUrl ?? '').trim();
    if (!coverUrl) {
      return NextResponse.json({ error: 'Upload an image first.' }, { status: 400 });
    }
    provider.coverUrl = coverUrl;
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ coverUrl: provider.coverUrl, message: 'Cover photo updated.' });
  }

  if (body.action === 'add_video') {
    const videoUrl = (body.videoUrl ?? '').trim();
    if (!videoUrl) {
      return NextResponse.json({ error: 'Upload a video first.' }, { status: 400 });
    }
    const current = Array.isArray(provider.videos) ? provider.videos : [];
    if (current.length >= MAX_PROVIDER_VIDEOS) {
      return NextResponse.json(
        { error: `You can publish up to ${MAX_PROVIDER_VIDEOS} showcase videos.` },
        { status: 400 }
      );
    }
    if (!current.includes(videoUrl)) {
      provider.videos = [...current, videoUrl];
      bumpStoreVersion();
      void syncProfessionalToSupabase(provider);
    }
    return NextResponse.json({
      videos: provider.videos,
      message: `Video added (${provider.videos?.length ?? 0}/${MAX_PROVIDER_VIDEOS}).`,
    });
  }

  if (body.action === 'remove_video' && body.videoUrl) {
    provider.videos = (provider.videos ?? []).filter((video) => video !== body.videoUrl);
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ videos: provider.videos, message: 'Video removed.' });
  }

  if (body.action === 'update_profile') {
    if (body.businessName?.trim()) provider.businessName = body.businessName.trim();
    if (body.tagline !== undefined) provider.tagline = body.tagline.trim();
    if (body.descriptionText !== undefined) provider.description = body.descriptionText.trim();
    if (body.avatarUrl?.trim()) provider.avatarUrl = body.avatarUrl.trim();
    if (body.coverUrl?.trim()) provider.coverUrl = body.coverUrl.trim();
    if (body.category?.trim()) provider.category = body.category.trim();
    if (body.phone?.trim()) provider.phone = body.phone.trim();
    if (body.address?.trim()) provider.address = body.address.trim();
    // Country follows the admin's served markets; state/district/landmark must be
    // in the Local Address registry for that country.
    const registry = store.settings.localAddresses ?? [];
    const country = (body.country ?? '').trim();
    const state = (body.state ?? '').trim();
    const district = (body.district ?? '').trim();
    if (country && country !== provider.country) {
      if (!isCountryServed(country)) {
        return NextResponse.json(
          { error: 'Choose a country the administrator currently serves.' },
          { status: 400 }
        );
      }
      provider.country = country;
      // Drop address levels that do not exist in the new country's registry.
      if (!registry.some((entry) => entry.country === provider.country && entry.state === provider.state)) {
        provider.state = '';
        provider.district = '';
        provider.landmark = '';
        provider.neighborhood = '';
        provider.city = '';
      }
    }
    if (state && state !== provider.state) {
      if (!registry.some((entry) => entry.country === provider.country && entry.state === state)) {
        return NextResponse.json(
          { error: 'Choose a state from the administrator’s Local Address list for the selected country.' },
          { status: 400 }
        );
      }
      provider.state = state;
    }
    if (district && district !== provider.district) {
      if (
        !registry.some(
          (entry) =>
            entry.country === provider.country &&
            entry.state === provider.state &&
            entry.district === district
        )
      ) {
        return NextResponse.json(
          { error: 'Choose a district that belongs to the selected state.' },
          { status: 400 }
        );
      }
      provider.district = district;
      provider.city = district;
    }
    if (body.landmark?.trim()) {
      provider.landmark = body.landmark.trim();
      provider.neighborhood = body.landmark.trim();
    } else if (body.neighborhood?.trim()) {
      provider.neighborhood = body.neighborhood.trim();
      provider.landmark = body.neighborhood.trim();
    }
    if (typeof body.averageWaitMinutes === 'number' && Number.isFinite(body.averageWaitMinutes)) {
      provider.averageWaitMinutes = Math.max(1, Math.round(body.averageWaitMinutes));
    }
    if (typeof body.latitude === 'number' && Number.isFinite(body.latitude)) {
      provider.latitude = body.latitude;
    }
    if (typeof body.longitude === 'number' && Number.isFinite(body.longitude)) {
      provider.longitude = body.longitude;
    }
    if (Array.isArray(body.paymentMethods)) {
      provider.paymentMethods = body.paymentMethods;
    }
    if (typeof body.taxEnabled === 'boolean') {
      provider.taxEnabled = body.taxEnabled;
    }
    // The studio bills in its own currency; changing it never re-prices history.
    if (body.currency !== undefined) {
      const code = body.currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        return NextResponse.json(
          { error: 'Currency must be a 3-letter ISO code (e.g. INR, NPR, USD).' },
          { status: 400 }
        );
      }
      if (!getProviderCurrencyOptions().includes(code)) {
        return NextResponse.json(
          { error: 'Choose a currency the platform currently supports.' },
          { status: 400 }
        );
      }
      provider.currency = code;
    }
    bumpStoreVersion();
    void syncProfessionalToSupabase(provider);
    return NextResponse.json({ provider, message: 'Business profile & live map pin updated.' });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
