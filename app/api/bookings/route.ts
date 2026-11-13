import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  bumpStoreVersion,
  computeAvailableSlots,
  getStore,
  resolveSessionUser,
  updateBookingStatus,
} from '@/lib/store.server';
import type { BookingRecord, BookingStatus, UserRole } from '@/lib/types';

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
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  const sessionUser = resolveSessionUser(uid, roleCookie ?? 'customer');

  const provider = store.professionals.find((p) => p.id === body.providerId);
  if (!provider) {
    return NextResponse.json({ error: 'Selected professional not found.' }, { status: 404 });
  }
  if (!provider.bookingEnabled) {
    return NextResponse.json({ error: 'This professional is currently paused for new bookings.' }, { status: 400 });
  }

  const service = provider.services.find((s) => s.id === body.serviceId && s.active);
  if (!service) {
    return NextResponse.json({ error: 'Selected service is unavailable.' }, { status: 400 });
  }

  const date = (body.date ?? '').trim();
  const time = (body.time ?? '').trim();
  const customerName = (body.customerName ?? sessionUser.name).trim();
  const customerEmail = (body.customerEmail ?? sessionUser.email).trim().toLowerCase();
  const customerPhone = (body.customerPhone ?? sessionUser.phone).trim();

  if (!date || !time || !customerName || !customerEmail) {
    return NextResponse.json({ error: 'Please complete date, time, name, and email.' }, { status: 400 });
  }

  const availableSlots = computeAvailableSlots(provider, date, service.durationMin);
  if (!availableSlots.includes(time)) {
    return NextResponse.json(
      { error: 'That time slot was just reserved. Please pick another open slot.' },
      { status: 409 }
    );
  }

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
    customerId: sessionUser.id,
    customerName,
    customerEmail,
    customerPhone,
    date,
    time,
    status: 'confirmed',
    paymentStatus: body.paymentMethod === 'card' ? 'paid' : 'unpaid',
    paymentMethod: body.paymentMethod || 'card',
    priceCents: service.priceCents,
    queueMinutes: 0,
    notes: (body.notes ?? '').trim(),
    createdAt: new Date().toISOString(),
  };

  store.bookings.unshift(booking);
  bumpStoreVersion();

  return NextResponse.json({ booking, message: 'Appointment confirmed.' }, { status: 201 });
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
