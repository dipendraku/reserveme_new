import { NextResponse } from 'next/server';
import { createBookingForCustomer } from '@/lib/bookings.server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { getStore, updateBookingStatus } from '@/lib/store.server';
import { isCustomerVerified, verificationRequirementMessage } from '@/lib/verification.server';

/** Bookings for the signed-in mobile user (token required). */
export async function GET(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const store = getStore();
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const providerId = searchParams.get('providerId');

  let bookings = store.bookings.filter(
    (booking) =>
      booking.customerId === user.id ||
      booking.customerEmail.toLowerCase() === user.email.toLowerCase()
  );
  if (status && status !== 'all') {
    bookings = bookings.filter((booking) => booking.status === status);
  }
  if (providerId) {
    bookings = bookings.filter((booking) => booking.providerId === providerId);
  }
  bookings.sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  return NextResponse.json(
    { count: bookings.length, bookings },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** Creates a booking for the signed-in mobile user. */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  if (user.role !== 'customer') {
    return NextResponse.json(
      { error: 'Only customer accounts can create bookings.' },
      { status: 403 }
    );
  }
  if (!isCustomerVerified(user)) {
    return NextResponse.json(
      {
        error: verificationRequirementMessage(),
        verificationRequired: true,
        verificationMode: getStore().settings.customerVerificationMode ?? 'both',
        emailVerified: user.emailVerified === true,
        phoneVerified: user.phoneVerified === true,
      },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    providerId?: string;
    serviceId?: string;
    date?: string;
    time?: string;
    paymentMethod?: string;
    notes?: string;
  };

  const result = await createBookingForCustomer({ user, ...body });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { booking: result.booking, message: 'Appointment confirmed.' },
    { status: 201 }
  );
}

/** Cancels one of the signed-in user's bookings. */
export async function PATCH(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const body = (await request.json().catch(() => ({}))) as {
    bookingId?: string;
    status?: 'cancelled';
  };
  if (!body.bookingId) {
    return NextResponse.json({ error: 'bookingId is required.' }, { status: 400 });
  }

  const store = getStore();
  const booking = store.bookings.find((item) => item.id === body.bookingId);
  if (!booking) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  }
  const ownsBooking =
    booking.customerId === user.id ||
    booking.customerEmail.toLowerCase() === user.email.toLowerCase();
  if (!ownsBooking) {
    return NextResponse.json({ error: 'You can only change your own bookings.' }, { status: 403 });
  }

  const updated = updateBookingStatus(booking.id, 'cancelled');
  return NextResponse.json({ booking: updated, message: 'Booking cancelled.' });
}
