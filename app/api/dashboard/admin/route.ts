import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { generateTemporaryPassword } from '@/lib/auth-crypto.server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseAdmin, getSupabaseBackendStatus } from '@/lib/supabase.server';
import {
  buildSevenDaySeries,
  bumpStoreVersion,
  ensureProfessionalProfileForUser,
  getStore,
  recomputeProviderRatings,
  resolveSessionUser,
  setUserPassword,
  syncProfessionalToSupabase,
  syncUserToSupabase,
  updateBookingStatus,
} from '@/lib/store.server';
import type { BookingStatus, UserAccount, UserRole } from '@/lib/types';

async function getSessionActor() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  return resolveSessionUser(uid, roleCookie ?? 'admin');
}

export async function GET() {
  const startedAt = performance.now();
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const sessionUser = uid ? resolveSessionUser(uid, null) : resolveSessionUser(null, 'admin');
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
      user: sessionUser,
      isAuthorizedAdmin: sessionUser.role === 'admin',
      backend: getSupabaseBackendStatus(),
      metrics: {
        totalUsers: store.users.length,
        totalProfessionals: store.professionals.length,
        activeProvidersCount,
        pendingVerificationCount,
        totalBookings: bookings.length,
        gmvCents,
        paidCents,
        flaggedReviewsCount,
        emailsSentCount: store.emailLogs.length,
        whatsappSentCount: store.whatsappLogs.length,
      },
      sevenDaySeries: buildSevenDaySeries(bookings),
      professionals: store.professionals,
      users: store.users,
      bookings,
      reviews,
      emailLogs: store.emailLogs,
      whatsappLogs: store.whatsappLogs,
      localAddresses: store.settings.localAddresses,
      settings: store.settings,
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const actor = await getSessionActor();
  if (actor.role !== 'admin') {
    return NextResponse.json(
      {
        error:
          'Admin privileges required. Only an Administrator can provision Professional logins or update system configuration.',
      },
      { status: 403 }
    );
  }

  const store = getStore();
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'verify_provider'
      | 'toggle_provider_booking'
      | 'update_provider_config'
      | 'update_user_role'
      | 'update_user'
      | 'toggle_user_suspend'
      | 'create_user'
      | 'create_professional_login'
      | 'update_booking_status'
      | 'moderate_review'
      | 'add_category'
      | 'remove_category'
      | 'add_local_address'
      | 'remove_local_address'
      | 'update_settings'
      | 'send_test_email';
    providerId?: string;
    verified?: boolean;
    userId?: string;
    role?: UserRole;
    name?: string;
    email?: string;
    password?: string;
    phone?: string;
    city?: string;
    address?: string;
    businessName?: string;
    category?: string;
    neighborhood?: string;
    country?: string;
    state?: string;
    district?: string;
    landmark?: string;
    localAddressId?: string;
    currency?: string;
    platformFeeCents?: number;
    paymentMethods?: string[];
    maxGalleryImages?: number;
    averageWaitMinutes?: number;
    sendCredentialsEmail?: boolean;
    bookingId?: string;
    status?: BookingStatus;
    reviewId?: string;
    reviewStatus?: 'published' | 'flagged';
    taxPercent?: number;
    bookingLeadHours?: number;
    emailRemindersEnabled?: boolean;
    smsRemindersEnabled?: boolean;
    whatsappEnabled?: boolean;
    whatsappSenderNumber?: string;
    autoNotifyNextQueue?: boolean;
    autoApproveProviders?: boolean;
    defaultCurrency?: string;
    defaultPlatformFeeCents?: number;
    maxGalleryImagesPerPro?: number;
    availablePaymentMethods?: string[];
  };

  if (body.action === 'verify_provider' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.verified = body.verified !== undefined ? body.verified : !pro.verified;
    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    return NextResponse.json({
      professional: pro,
      message: pro.verified ? 'Professional verified.' : 'Verification removed.',
    });
  }

  if (body.action === 'toggle_provider_booking' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.bookingEnabled = !pro.bookingEnabled;
    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    return NextResponse.json({ professional: pro });
  }

  if (body.action === 'update_provider_config' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });

    if (body.currency?.trim()) pro.currency = body.currency.trim().toUpperCase();
    if (typeof body.platformFeeCents === 'number' && Number.isFinite(body.platformFeeCents)) {
      pro.platformFeeCents = Math.max(0, Math.round(body.platformFeeCents));
    }
    if (Array.isArray(body.paymentMethods) && body.paymentMethods.length > 0) {
      pro.paymentMethods = body.paymentMethods;
    }
    if (typeof body.maxGalleryImages === 'number' && Number.isFinite(body.maxGalleryImages)) {
      pro.maxGalleryImages = Math.max(1, Math.min(20, Math.round(body.maxGalleryImages)));
    }
    if (typeof body.averageWaitMinutes === 'number' && Number.isFinite(body.averageWaitMinutes)) {
      pro.averageWaitMinutes = Math.max(1, Math.round(body.averageWaitMinutes));
    }
    if (body.country?.trim()) pro.country = body.country.trim();
    if (body.state?.trim()) pro.state = body.state.trim();
    if (body.district?.trim()) {
      pro.district = body.district.trim();
      pro.city = body.district.trim();
    }
    if (body.landmark?.trim()) {
      pro.landmark = body.landmark.trim();
      pro.neighborhood = body.landmark.trim();
    }

    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    return NextResponse.json({
      professional: pro,
      message: `Updated billing, currency (${pro.currency}), payment methods & gallery rules for ${pro.businessName}.`,
    });
  }

  if (body.action === 'update_user' && body.userId) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const previousRole = target.role;
    if (body.name?.trim()) target.name = body.name.trim();
    if (body.email?.trim()) {
      const normalized = body.email.trim().toLowerCase();
      const collision = store.users.find(
        (u) => u.id !== target.id && u.email.toLowerCase() === normalized
      );
      if (collision) {
        return NextResponse.json({ error: 'Email already belongs to another user.' }, { status: 409 });
      }
      target.email = normalized;
    }
    if (body.phone !== undefined) target.phone = body.phone.trim();
    if (body.address !== undefined) target.address = body.address.trim();
    if (body.city !== undefined) target.city = body.city.trim();
    if (body.role && ['customer', 'professional', 'admin'].includes(body.role)) {
      target.role = body.role;
    }
    if (body.password && body.password.trim().length >= 6) {
      setUserPassword(target.id, body.password.trim());
    }

    let provisionedPro = null;
    if (target.role === 'professional') {
      provisionedPro = ensureProfessionalProfileForUser(target, {
        businessName: body.businessName,
        category: body.category,
        neighborhood: body.neighborhood,
        verified: true,
      });
      provisionedPro.name = target.name;
      provisionedPro.email = target.email;
      if (target.phone) provisionedPro.phone = target.phone;

      if (previousRole !== 'professional') {
        await sendTransactionalEmail({
          to: target.email,
          recipientName: target.name,
          subject: 'Your ReserveMe Account is Now a Verified Professional Studio',
          template: 'role_upgraded',
          text: `Hi ${target.name},\n\nAn administrator has upgraded your account (${target.email}) from ${previousRole} to Professional.\nYour studio "${provisionedPro.businessName}" is ready in the Professional Cockpit (/dashboard).`,
        });
      }
    }

    bumpStoreVersion();
    void syncUserToSupabase(target);

    return NextResponse.json({
      user: target,
      professional: provisionedPro,
      message: `${target.name}'s account details updated.`,
    });
  }

  if (body.action === 'update_user_role' && body.userId && body.role) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const previousRole = target.role;
    target.role = body.role;
    let provisionedPro = null;

    if (body.role === 'professional') {
      provisionedPro = ensureProfessionalProfileForUser(target, {
        businessName: body.businessName,
        category: body.category,
        neighborhood: body.neighborhood,
        verified: true,
      });

      if (previousRole !== 'professional') {
        await sendTransactionalEmail({
          to: target.email,
          recipientName: target.name,
          subject: 'Your ReserveMe Account is Now a Verified Professional Studio',
          template: 'role_upgraded',
          text: `Hi ${target.name},\n\nAn administrator has upgraded your account (${target.email}) from Customer to Professional.\nYour studio "${provisionedPro.businessName}" is ready in the Professional Cockpit (/dashboard) and visible on the specialists map.`,
        });
      }
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin
        .from('profiles')
        .update({ role: body.role })
        .eq('id', target.id)
        .then(() => undefined, () => undefined);
    }

    bumpStoreVersion();
    void syncUserToSupabase(target);

    return NextResponse.json({
      user: target,
      professional: provisionedPro,
      message:
        body.role === 'professional' && previousRole === 'customer'
          ? `${target.name} promoted from Customer to Professional & notified by email.`
          : 'User role updated.',
    });
  }

  if (body.action === 'toggle_user_suspend' && body.userId) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    target.suspended = !target.suspended;
    bumpStoreVersion();
    void syncUserToSupabase(target);
    return NextResponse.json({
      user: target,
      message: target.suspended ? 'Account suspended.' : 'Account restored.',
    });
  }

  if (body.action === 'create_professional_login' || body.action === 'create_user') {
    const name = (body.name ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    const role: UserRole =
      body.action === 'create_professional_login'
        ? 'professional'
        : body.role ?? 'customer';

    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required.' }, { status: 400 });
    }
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      return NextResponse.json({ error: 'Email already registered.' }, { status: 409 });
    }

    const issuedPassword = (body.password ?? '').trim() || generateTemporaryPassword(10);
    if (issuedPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin
        .createUser({
          email,
          password: issuedPassword,
          email_confirm: true,
          user_metadata: { full_name: name, role },
        })
        .catch(() => undefined);
    }

    const userId = `user-${Date.now().toString(36)}`;
    const newUser: UserAccount = {
      id: userId,
      name,
      email,
      phone: body.phone?.trim() || '+1 (415) 555-0195',
      role,
      authProvider: 'admin_provisioned',
      avatarUrl: role === 'professional' ? '/images/pro_avatar_elena.jpg' : '/images/pro_avatar_sophia.jpg',
      address: body.address?.trim() || '500 Market St',
      city: body.city?.trim() || 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };

    store.users.unshift(newUser);
    setUserPassword(userId, issuedPassword);
    void syncUserToSupabase(newUser);

    let createdPro = null;
    if (role === 'professional') {
      createdPro = ensureProfessionalProfileForUser(newUser, {
        businessName: body.businessName,
        category: body.category,
        neighborhood: body.neighborhood,
        country: body.country,
        state: body.state,
        district: body.district,
        landmark: body.landmark,
        currency: body.currency,
        platformFeeCents: body.platformFeeCents,
        paymentMethods: body.paymentMethods,
        verified: true,
      });
    }

    let emailLog = null;
    if (body.sendCredentialsEmail !== false) {
      emailLog = await sendTransactionalEmail({
        to: newUser.email,
        recipientName: newUser.name,
        subject:
          role === 'professional'
            ? `Your ReserveMe Professional Login Credentials (${createdPro?.businessName})`
            : 'Your ReserveMe Account Credentials',
        template: role === 'professional' ? 'professional_credentials' : 'welcome',
        text:
          role === 'professional'
            ? `Hi ${newUser.name},\n\nAn administrator has created your Professional login for ${createdPro?.businessName}.\n\nEmail: ${newUser.email}\nTemporary Password: ${issuedPassword}\nSign in at /login to manage your Professional Cockpit and Map Pin.`
            : `Hi ${newUser.name},\n\nYour ReserveMe account has been created.\nEmail: ${newUser.email}\nTemporary Password: ${issuedPassword}`,
      });
    }

    return NextResponse.json(
      {
        user: newUser,
        professional: createdPro,
        issuedCredentials: {
          email: newUser.email,
          temporaryPassword: issuedPassword,
          role: newUser.role,
          businessName: createdPro?.businessName ?? null,
        },
        emailSent: emailLog,
        message:
          role === 'professional'
            ? `Professional login created for ${newUser.email} and credentials emailed.`
            : 'Account created.',
      },
      { status: 201 }
    );
  }

  if (body.action === 'send_test_email') {
    const recipient = (body.email ?? actor.email).trim().toLowerCase();
    const emailLog = await sendTransactionalEmail({
      to: recipient,
      recipientName: body.name || actor.name,
      subject: 'ReserveMe Transactional Email Verification',
      template: 'system_test',
      text: `This test email confirms ReserveMe Supabase Custom Email Provider dispatch is operational for ${recipient}.`,
    });
    return NextResponse.json({ emailSent: emailLog, message: `Email dispatched to ${recipient}.` });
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

  if (body.action === 'add_local_address') {
    const country = (body.country ?? '').trim();
    const state = (body.state ?? '').trim();
    const district = (body.district ?? '').trim();
    const landmark = (body.landmark ?? '').trim();
    if (!country || !state || !district || !landmark) {
      return NextResponse.json(
        { error: 'Country, State, District, and Landmark are all required.' },
        { status: 400 }
      );
    }
    const duplicate = store.settings.localAddresses.some(
      (a) =>
        a.country.toLowerCase() === country.toLowerCase() &&
        a.state.toLowerCase() === state.toLowerCase() &&
        a.district.toLowerCase() === district.toLowerCase() &&
        a.landmark.toLowerCase() === landmark.toLowerCase()
    );
    if (!duplicate) {
      store.settings.localAddresses.push({
        id: `loc-${Date.now().toString(36)}`,
        country,
        state,
        district,
        landmark,
      });
      bumpStoreVersion();
    }
    return NextResponse.json({
      localAddresses: store.settings.localAddresses,
      message: `Added ${landmark}, ${district}, ${state} (${country}).`,
    });
  }

  if (body.action === 'remove_local_address' && body.localAddressId) {
    store.settings.localAddresses = store.settings.localAddresses.filter(
      (a) => a.id !== body.localAddressId
    );
    bumpStoreVersion();
    return NextResponse.json({
      localAddresses: store.settings.localAddresses,
      message: 'Local address entry removed.',
    });
  }

  if (body.action === 'update_settings') {
    if (typeof body.taxPercent === 'number') store.settings.taxPercent = Math.max(0, body.taxPercent);
    if (typeof body.bookingLeadHours === 'number') {
      store.settings.bookingLeadHours = Math.max(0, body.bookingLeadHours);
    }
    if (typeof body.emailRemindersEnabled === 'boolean') {
      store.settings.emailRemindersEnabled = body.emailRemindersEnabled;
    }
    if (typeof body.smsRemindersEnabled === 'boolean') {
      store.settings.smsRemindersEnabled = body.smsRemindersEnabled;
    }
    if (typeof body.whatsappEnabled === 'boolean') {
      store.settings.whatsappEnabled = body.whatsappEnabled;
    }
    if (body.whatsappSenderNumber !== undefined) {
      store.settings.whatsappSenderNumber = body.whatsappSenderNumber.trim();
    }
    if (typeof body.autoNotifyNextQueue === 'boolean') {
      store.settings.autoNotifyNextQueue = body.autoNotifyNextQueue;
    }
    if (typeof body.autoApproveProviders === 'boolean') {
      store.settings.autoApproveProviders = body.autoApproveProviders;
    }
    if (body.defaultCurrency?.trim()) {
      store.settings.defaultCurrency = body.defaultCurrency.trim().toUpperCase();
    }
    if (typeof body.defaultPlatformFeeCents === 'number') {
      store.settings.defaultPlatformFeeCents = Math.max(0, Math.round(body.defaultPlatformFeeCents));
    }
    if (typeof body.maxGalleryImagesPerPro === 'number') {
      const cap = Math.max(1, Math.min(20, Math.round(body.maxGalleryImagesPerPro)));
      store.settings.maxGalleryImagesPerPro = cap;
      store.professionals.forEach((p) => {
        p.maxGalleryImages = cap;
      });
    }
    if (Array.isArray(body.availablePaymentMethods) && body.availablePaymentMethods.length > 0) {
      store.settings.availablePaymentMethods = body.availablePaymentMethods;
    }
    bumpStoreVersion();
    return NextResponse.json({ settings: store.settings, message: 'Platform settings saved.' });
  }

  return NextResponse.json({ error: 'Unsupported admin action.' }, { status: 400 });
}
