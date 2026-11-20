import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createBookingForCustomer } from '@/lib/bookings.server';
import { isCustomerVerified, verificationRequirementMessage } from '@/lib/verification.server';
import { getStore, updateBookingStatus } from '@/lib/store.server';
import type { BookingStatus } from '@/lib/types';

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

  // Customers must satisfy the admin's contact-verification policy to book.
  if (sessionUser.role === 'customer' && !isCustomerVerified(sessionUser)) {
    return NextResponse.json(
      {
        error: verificationRequirementMessage(),
        verificationRequired: true,
        verificationMode: store.settings.customerVerificationMode ?? 'both',
        emailVerified: sessionUser.emailVerified === true,
        phoneVerified: sessionUser.phoneVerified === true,
      },
      { status: 403 }
    );
  }

  const result = await createBookingForCustomer({ user: sessionUser, ...body });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { booking: result.booking, message: 'Appointment confirmed & notifications dispatched.' },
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
