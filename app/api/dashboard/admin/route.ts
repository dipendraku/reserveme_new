import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { generateTemporaryPassword } from '@/lib/auth-crypto.server';
import { isEmailConfigured, sendBulkEmails, sendTransactionalEmail } from '@/lib/email.server';
import { isMobileKeyManagedByEnv } from '@/lib/mobile-auth.server';
import { getSmtpPublicConfig, verifySmtpConnection } from '@/lib/mailer.server';
import { getMobileAppRelease } from '@/lib/mobile-app.server';
import { getLiveSupportPublicConfig } from '@/lib/live-support.server';
import { getTurnstilePublicConfig } from '@/lib/turnstile.server';
import { slugifyBlogTitle } from '@/lib/blog';
import { normalizeSocialUrl } from '@/lib/seo.server';
import { sendCommissionReminders } from '@/lib/notifications.server';
import { broadcastWhatsappMarketing } from '@/lib/notifications.server';
import { getSmsPublicConfig, sendSms } from '@/lib/sms.server';
import { getWhatsappPublicConfig, resolveWhatsappConfig, sendWhatsappText } from '@/lib/whatsapp.server';
import { getSupabaseAdmin, getSupabaseBackendStatus } from '@/lib/supabase.server';
import {
  appendAuditLog,
  buildSevenDaySeries,
  bumpStoreVersion,
  deleteProfessionalProfile,
  ensureAllMonthlyCommissionCharges,
  ensureProfessionalProfileForUser,
  getCommissionConfig,
  getCommissionOverview,
  getStore,
  isCountryServed,
  recomputeProviderRatings,
  removeUserAccount,
  resolveSessionUser,
  setUserPassword,
  settleAllProviderCharges,
  settleCommissionCharge,
  syncProfessionalToSupabase,
  syncUserToSupabase,
  updateBookingStatus,
  updateProviderSubscriptionStatus,
  upsertCommissionConfig,
} from '@/lib/store.server';
import type {
  AdminServiceSummary,
  BookingStatus,
  CommissionModel,
  SubscriptionStatus,
  UserAccount,
  UserRole,
} from '@/lib/types';

async function getSessionActor(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  if (!uid) return null;

  const user = getStore().users.find((account) => account.id === uid);
  if (!user || user.suspended) return null;
  return user;
}

/** Best-effort removal of the mirrored Supabase Auth login for a deleted provider. */
async function deleteSupabaseAuthUserByEmail(email: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const target = email.trim().toLowerCase();
  try {
    const perPage = 1000;
    for (let page = 1; page <= 20; page += 1) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
      if (error || !data?.users?.length) return;
      const match = data.users.find((account) => account.email?.toLowerCase() === target);
      if (match) {
        await supabase.auth.admin.deleteUser(match.id);
        return;
      }
      if (data.users.length < perPage) return;
    }
  } catch {
    // Local store already freed the email; Supabase mirror cleanup is best-effort.
  }
}

/** Best-effort password sync for the mirrored Supabase Auth login of a provider. */
async function updateSupabaseAuthPasswordByEmail(email: string, password: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const target = email.trim().toLowerCase();
  try {
    const { data } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const match = data?.users?.find((account) => account.email?.toLowerCase() === target);
    if (match) {
      await supabase.auth.admin.updateUserById(match.id, { password });
    }
  } catch {
    // Local password already updated; Supabase mirror sync is best-effort.
  }
}

/** Platform settings safe to send to the browser (SMTP password / SMS token removed). */
function getPublicSettings() {
  const store = getStore();
  return {
    ...store.settings,
    smtp: { ...store.settings.smtp, password: '' },
    sms: { ...store.settings.sms, authToken: '' },
    mobile: { ...store.settings.mobile, apiKey: '' },
    whatsapp: {
      ...store.settings.whatsapp,
      accessToken: '',
      verifyToken: '',
    },
    turnstile: {
      ...store.settings.turnstile,
      secretKey: '',
    },
  };
}

function baseOrigin(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedHost) return `${forwardedProto ?? 'https'}://${forwardedHost}`;
  return new URL(request.url).origin;
}

function audit(
  actor: UserAccount,
  request: Request,
  action: string,
  entity: string,
  entityId: string,
  summary: string
): void {
  appendAuditLog({
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    entity,
    entityId,
    summary,
    ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '',
    userAgent: request.headers.get('user-agent') || '',
  });
}

function buildServicesSummary(): AdminServiceSummary[] {
  const store = getStore();
  const currency = store.settings.defaultCurrency || 'USD';
  return store.professionals.flatMap((pro) =>
    pro.services.map((service) => ({
      id: service.id,
      providerId: pro.id,
      providerName: pro.businessName,
      name: service.name,
      category: service.category,
      durationMin: service.durationMin,
      priceCents: service.priceCents,
      active: service.active,
      currency: pro.currency || currency,
    }))
  );
}

function normalizeBlogPublishedAt(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T09:00:00.000Z`;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function uniqueBlogSlug(
  existing: Array<{ id: string; slug: string }>,
  base: string,
  excludeId?: string
): string {
  const taken = new Set(existing.filter((p) => p.id !== excludeId).map((p) => p.slug));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export async function GET(request: Request) {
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
      suspendedProviders: store.users
        .filter(
          (u) =>
            u.role === 'professional' &&
            u.suspended &&
            !store.professionals.some((p) => p.userId === u.id)
        )
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          avatarUrl: u.avatarUrl,
          createdAt: u.createdAt,
        })),
      bookings,
      reviews,
      blogs: [...(store.blogs ?? [])].sort((a, b) =>
        (b.publishedAt || '').localeCompare(a.publishedAt || '')
      ),
      emailLogs: store.emailLogs,
      whatsappLogs: store.whatsappLogs,
      localAddresses: store.settings.localAddresses,
      settings: getPublicSettings(),
      smtpStatus: getSmtpPublicConfig(),
      smsStatus: getSmsPublicConfig(),
      mobileStatus: {
        enabled: Boolean(store.settings.mobile?.enabled),
        keyConfigured: Boolean(store.settings.mobile?.apiKey),
        keyCreatedAt: store.settings.mobile?.keyCreatedAt ?? null,
        keyLabel: store.settings.mobile?.keyLabel ?? 'Mobile app',
        managedByEnv: isMobileKeyManagedByEnv(),
      },
      whatsappStatus: getWhatsappPublicConfig(baseOrigin(request)),
      liveSupportStatus: getLiveSupportPublicConfig(),
      turnstileStatus: getTurnstilePublicConfig(),
      mobileApp: getMobileAppRelease(),
      services: buildServicesSummary(),
      subscriptionPlans: store.subscriptionPlans,
      providerSubscriptions: store.providerSubscriptions,
      auditLogs: store.auditLogs,
      commissionConfigs: store.commissionConfigs,
      commissionCharges: store.commissionCharges,
      commissionOverview: getCommissionOverview(),
      commissionPaymentMethods: store.settings.availablePaymentMethods,
      meta: { queryMs: Math.max(1, Math.round(performance.now() - startedAt)) },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const actor = await getSessionActor();
  if (!actor || actor.role !== 'admin') {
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
      | 'set_provider_listed'
      | 'delete_provider'
      | 'update_provider_config'
      | 'update_user_role'
      | 'update_user'
      | 'toggle_user_suspend'
      | 'create_user'
      | 'create_professional_login'
      | 'delete_suspended_provider'
      | 'recreate_provider'
      | 'resend_provider_credentials'
      | 'update_booking_status'
      | 'moderate_review'
      | 'add_category'
      | 'remove_category'
      | 'add_local_address'
      | 'remove_local_address'
      | 'update_settings'
      | 'send_test_email'
      | 'update_smtp_settings'
      | 'update_sms_settings'
      | 'update_whatsapp_settings'
      | 'update_live_support_settings'
      | 'update_turnstile_settings'
      | 'create_blog'
      | 'update_blog'
      | 'delete_blog'
      | 'update_seo_settings'
      | 'update_social_links'
      | 'test_whatsapp'
      | 'send_marketing_whatsapp'
      | 'test_sms'
      | 'test_smtp_connection'
      | 'send_marketing_email'
      | 'admin_toggle_service'
      | 'admin_delete_service'
      | 'update_subscription_status'
      | 'add_served_country'
      | 'update_served_country'
      | 'remove_served_country'
      | 'set_default_country'
      | 'update_units'
      | 'update_commission_config'
      | 'mark_commission_settled'
      | 'settle_all_provider_commission'
      | 'send_commission_reminders';
    providerId?: string;
    verified?: boolean;
    listed?: boolean;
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
    serviceId?: string;
    serviceActive?: boolean;
    subscriptionId?: string;
    subscriptionStatus?: SubscriptionStatus;
    countryCode?: string;
    countryName?: string;
    countryCurrency?: string;
    countryCurrencySymbol?: string;
    countryDialCode?: string;
    countryTimezone?: string;
    countryTaxPercent?: number;
    countryPlatformFeeCents?: number;
    countryEnabled?: boolean;
    distanceUnit?: 'km' | 'mi';
    timeFormat?: '12h' | '24h';
    currencyDisplay?: 'symbol' | 'code';
    commissionModel?: CommissionModel;
    commissionPercentBps?: number;
    commissionPerReservationFeeCents?: number;
    commissionMonthlyFeeCents?: number;
    commissionActive?: boolean;
    commissionCurrency?: string;
    // Short-form aliases accepted from the admin commission editor.
    model?: CommissionModel;
    percentBps?: number;
    perReservationFeeCents?: number;
    monthlyFeeCents?: number;
    active?: boolean;
    chargeId?: string;
    chargeIds?: string[];
    commissionPaymentMethod?: string;
    taxPercent?: number;
    bookingLeadHours?: number;
    emailRemindersEnabled?: boolean;
    smsRemindersEnabled?: boolean;
    whatsappEnabled?: boolean;
    whatsappSenderNumber?: string;
    autoNotifyNextQueue?: boolean;
    autoApproveProviders?: boolean;
    mapEnabled?: boolean;
    customerVerificationMode?: 'either' | 'both';
    defaultCurrency?: string;
    defaultPlatformFeeCents?: number;
    maxGalleryImagesPerPro?: number;
    availablePaymentMethods?: string[];
    smtpEnabled?: boolean;
    smtpHost?: string;
    smtpPort?: number;
    smtpSecure?: boolean;
    smtpUsername?: string;
    smtpPassword?: string;
    smtpFromName?: string;
    smtpFromEmail?: string;
    smtpReplyTo?: string;
    smtpClearPassword?: boolean;
    smsEnabled?: boolean;
    smsAuthToken?: string;
    smsClearToken?: boolean;
    smsSenderName?: string;
    smsOtpEnabled?: boolean;
    smsNotificationsEnabled?: boolean;
    waEnabled?: boolean;
    waProvider?: 'meta' | 'webhook';
    waPhoneNumberId?: string;
    waWabaId?: string;
    waAccessToken?: string;
    waClearToken?: boolean;
    waVerifyToken?: string;
    waClearVerifyToken?: boolean;
    waApiVersion?: string;
    waSenderNumber?: string;
    waDefaultDialCode?: string;
    waNotificationsEnabled?: boolean;
    waQueueAlertsEnabled?: boolean;
    waMarketingEnabled?: boolean;
    waMarketingTemplateName?: string;
    waMarketingTemplateLang?: string;
    waWebhookUrl?: string;
    waTestTo?: string;
    liveSupportEnabled?: boolean;
    liveSupportPropertyId?: string;
    liveSupportWidgetId?: string;
    liveSupportPrefillVisitor?: boolean;
    liveSupportDashboardUrl?: string;
    turnstileEnabled?: boolean;
    turnstileSiteKey?: string;
    turnstileSecretKey?: string;
    turnstileClearSecretKey?: boolean;
    blogId?: string;
    blogTitle?: string;
    blogSlug?: string;
    blogCategory?: string;
    blogAuthorName?: string;
    blogSummary?: string;
    blogContent?: string;
    blogImageFileName?: string;
    blogPublishedAt?: string;
    blogStatus?: 'published' | 'draft';
    blogMetaTitle?: string;
    blogMetaDescription?: string;
    blogMetaKeywords?: string;
    seoSiteTitle?: string;
    seoDescription?: string;
    seoKeywords?: string;
    seoSiteUrl?: string;
    seoOgImageUrl?: string;
    seoTwitterHandle?: string;
    seoGoogleVerification?: string;
    seoBingVerification?: string;
    seoIndexingEnabled?: boolean;
    seoAllowAiCrawlers?: boolean;
    seoDisallowPaths?: string;
    seoRobotsExtraLines?: string;
    seoSitemapIncludeStaticPages?: boolean;
    seoSitemapIncludeProviders?: boolean;
    seoSitemapIncludeBlog?: boolean;
    seoSitemapChangeFrequency?: string;
    seoSitemapPriority?: number;
    socialLinks?: {
      youtube?: string;
      facebook?: string;
      x?: string;
      tiktok?: string;
      instagram?: string;
    };
    smsTestTo?: string;
    marketingSubject?: string;
    marketingMessage?: string;
    marketingAudience?: 'customers' | 'professionals' | 'all';
    twoFactorPolicy?: {
      enabled?: boolean;
      methods?: { email?: boolean; authenticator?: boolean };
      requireFor?: { admin?: boolean; professional?: boolean; customer?: boolean };
    };
  };

  if (body.action === 'verify_provider' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.verified = body.verified !== undefined ? body.verified : !pro.verified;
    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    audit(
      actor,
      request,
      'verify_provider',
      'provider',
      pro.id,
      pro.verified ? `Verified ${pro.businessName}` : `Removed verification from ${pro.businessName}`
    );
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
    audit(
      actor,
      request,
      'toggle_provider_booking',
      'provider',
      pro.id,
      pro.bookingEnabled
        ? `Enabled bookings for ${pro.businessName}`
        : `Paused bookings for ${pro.businessName}`
    );
    return NextResponse.json({ professional: pro });
  }

  if (body.action === 'set_provider_listed' && body.providerId) {
    const pro = store.professionals.find((p) => p.id === body.providerId);
    if (!pro) return NextResponse.json({ error: 'Professional not found.' }, { status: 404 });
    pro.listed = body.listed !== false;
    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    audit(
      actor,
      request,
      'set_provider_listed',
      'provider',
      pro.id,
      `${pro.listed ? 'Showed' : 'Hid'} ${pro.businessName} in the application`
    );
    return NextResponse.json({
      professional: pro,
      message: pro.listed
        ? `${pro.businessName} is visible in the app again.`
        : `${pro.businessName} is hidden from the directory, search and mobile app.`,
    });
  }

  if (body.action === 'delete_provider' && body.providerId) {
    const removed = deleteProfessionalProfile(body.providerId);
    if (!removed.ok) {
      return NextResponse.json({ error: removed.error ?? 'Professional not found.' }, { status: 404 });
    }
    if (removed.userEmail) {
      void deleteSupabaseAuthUserByEmail(removed.userEmail);
    }
    audit(
      actor,
      request,
      'delete_provider',
      'provider',
      body.providerId,
      `Deleted provider profile ${removed.businessName ?? body.providerId}`
    );
    return NextResponse.json({
      message: `${removed.businessName ?? 'Provider'} deleted. Existing bookings stay in the ledger.`,
    });
  }

  if (body.action === 'delete_suspended_provider' && body.userId) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target || target.role !== 'professional') {
      return NextResponse.json({ error: 'Suspended provider login not found.' }, { status: 404 });
    }
    if (store.professionals.some((p) => p.userId === target.id)) {
      return NextResponse.json(
        { error: 'This provider still has a profile. Delete the provider profile instead.' },
        { status: 409 }
      );
    }
    removeUserAccount(target.id);
    void deleteSupabaseAuthUserByEmail(target.email);
    audit(
      actor,
      request,
      'delete_suspended_provider',
      'user',
      target.id,
      `Deleted suspended provider login for ${target.email}`
    );
    return NextResponse.json({
      message: `Suspended provider login ${target.email} deleted. The email can be used for a new provider.`,
    });
  }

  if (body.action === 'recreate_provider' && body.userId) {
    const target = store.users.find((u) => u.id === body.userId);
    if (!target || target.role !== 'professional') {
      return NextResponse.json({ error: 'Suspended provider login not found.' }, { status: 404 });
    }
    if (store.professionals.some((p) => p.userId === target.id)) {
      return NextResponse.json(
        { error: 'This provider already has a profile.' },
        { status: 409 }
      );
    }
    target.suspended = false;
    if (body.name?.trim()) target.name = body.name.trim();
    void syncUserToSupabase(target);
    const createdPro = ensureProfessionalProfileForUser(target, {
      businessName: body.businessName?.trim() || `${target.name} Studio`,
      category: body.category,
      neighborhood: body.neighborhood,
      verified: true,
    });
    audit(
      actor,
      request,
      'recreate_provider',
      'provider',
      createdPro.id,
      `Re-created provider profile ${createdPro.businessName} for ${target.email}`
    );
    return NextResponse.json(
      {
        professional: createdPro,
        message: `${createdPro.businessName} re-created. Use Resend Login Password to send fresh credentials.`,
      },
      { status: 201 }
    );
  }

  if (body.action === 'resend_provider_credentials' && (body.providerId || body.userId)) {
    let pro = body.providerId
      ? store.professionals.find((p) => p.id === body.providerId) ?? null
      : null;
    const target = pro
      ? store.users.find((u) => u.id === pro!.userId) ?? null
      : body.userId
        ? store.users.find((u) => u.id === body.userId) ?? null
        : null;
    if (!pro && target) {
      pro = store.professionals.find((p) => p.userId === target.id) ?? null;
    }
    if (!target || target.role !== 'professional') {
      return NextResponse.json({ error: 'Provider login not found.' }, { status: 404 });
    }
    if (target.suspended) {
      return NextResponse.json(
        { error: 'This provider login is suspended. Re-create or restore the account first.' },
        { status: 400 }
      );
    }

    const issuedPassword = generateTemporaryPassword(10);
    setUserPassword(target.id, issuedPassword);
    await updateSupabaseAuthPasswordByEmail(target.email, issuedPassword);

    const emailLog = await sendTransactionalEmail({
      to: target.email,
      recipientName: target.name,
      subject: `Your ReserveMe Professional Login Credentials${pro?.businessName ? ` (${pro.businessName})` : ''}`,
      template: 'professional_credentials',
      text: `Hi ${target.name},\n\nYour ReserveMe Professional login password has been reset by an administrator${pro?.businessName ? ` for ${pro.businessName}` : ''}.\n\nEmail: ${target.email}\nTemporary Password: ${issuedPassword}\nSign in at /login to manage your Professional Cockpit and Map Pin.`,
    });

    audit(
      actor,
      request,
      'resend_provider_credentials',
      'user',
      target.id,
      `Reset and emailed login password for ${target.email}`
    );

    return NextResponse.json({
      issuedCredentials: {
        email: target.email,
        temporaryPassword: issuedPassword,
        role: target.role,
        businessName: pro?.businessName ?? null,
      },
      emailSent: emailLog,
      message:
        emailLog.deliveryStatus === 'sent'
          ? `New login password emailed to ${target.email}.`
          : `Password reset, but email delivery failed${emailLog.deliveryError ? `: ${emailLog.deliveryError}` : '.'}`,
    });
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
    // Location: country follows the served markets; the lower levels follow the
    // Local Address registry for that country.
    const addressRegistry = store.settings.localAddresses ?? [];
    const nextCountry = (body.country ?? '').trim();
    const nextState = (body.state ?? '').trim();
    const nextDistrict = (body.district ?? '').trim();
    if (nextCountry && nextCountry !== pro.country) {
      if (!isCountryServed(nextCountry)) {
        return NextResponse.json(
          { error: 'Choose a country the administrator currently serves.' },
          { status: 400 }
        );
      }
      pro.country = nextCountry;
      // Drop address levels that do not exist in the new country's registry.
      if (
        !addressRegistry.some(
          (entry) => entry.country === pro.country && entry.state === pro.state
        )
      ) {
        pro.state = '';
        pro.district = '';
        pro.landmark = '';
        pro.neighborhood = '';
        pro.city = '';
      }
    }
    if (nextState && nextState !== pro.state) {
      if (
        !addressRegistry.some(
          (entry) => entry.country === pro.country && entry.state === nextState
        )
      ) {
        return NextResponse.json(
          { error: 'Choose a state from the Local Address registry for the selected country.' },
          { status: 400 }
        );
      }
      pro.state = nextState;
    }
    if (nextDistrict && nextDistrict !== pro.district) {
      if (
        !addressRegistry.some(
          (entry) =>
            entry.country === pro.country &&
            entry.state === pro.state &&
            entry.district === nextDistrict
        )
      ) {
        return NextResponse.json(
          { error: 'Choose a district that belongs to the selected state.' },
          { status: 400 }
        );
      }
      pro.district = nextDistrict;
      pro.city = nextDistrict;
    }
    if (body.landmark?.trim()) {
      pro.landmark = body.landmark.trim();
      pro.neighborhood = body.landmark.trim();
    }

    bumpStoreVersion();
    void syncProfessionalToSupabase(pro);
    audit(
      actor,
      request,
      'update_provider_config',
      'provider',
      pro.id,
      `Updated config for ${pro.businessName}`
    );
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
    audit(
      actor,
      request,
      'update_user',
      'user',
      target.id,
      previousRole !== target.role
        ? `Updated ${target.name} (role ${previousRole} → ${target.role})`
        : `Updated account details for ${target.name}`
    );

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
    audit(
      actor,
      request,
      'update_user_role',
      'user',
      target.id,
      `Changed role for ${target.name} (${previousRole} → ${body.role})`
    );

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
    audit(
      actor,
      request,
      'toggle_user_suspend',
      'user',
      target.id,
      target.suspended ? `Suspended ${target.name}` : `Restored ${target.name}`
    );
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
    const existingByEmail = store.users.find((u) => u.email.toLowerCase() === email);
    if (existingByEmail) {
      // A deleted provider's login can linger as a suspended professional account
      // with no profile; free that email so the provider can be re-created.
      const orphanedDeletedProvider =
        body.action === 'create_professional_login' &&
        existingByEmail.role === 'professional' &&
        existingByEmail.suspended &&
        !store.professionals.some((p) => p.userId === existingByEmail.id);
      if (!orphanedDeletedProvider) {
        return NextResponse.json({ error: 'Email already registered.' }, { status: 409 });
      }
      removeUserAccount(existingByEmail.id);
      void deleteSupabaseAuthUserByEmail(existingByEmail.email);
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

    audit(
      actor,
      request,
      body.action === 'create_professional_login' ? 'create_professional_login' : 'create_user',
      'user',
      newUser.id,
      `Created ${role} account for ${newUser.email}`
    );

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
    if (!isEmailConfigured()) {
      return NextResponse.json(
        {
          error:
            'SMTP is not configured. Save SMTP settings in the Email & SMTP tab or set SMTP_* in .env.',
          emailConfigured: false,
        },
        { status: 503 }
      );
    }

    const emailLog = await sendTransactionalEmail({
      to: recipient,
      recipientName: body.name || actor.name,
      subject: 'ReserveMe Transactional Email Verification',
      template: 'system_test',
      text: `This test email confirms the ReserveMe application SMTP transport is operational for ${recipient}.`,
    });

    if (emailLog.deliveryStatus !== 'sent') {
      return NextResponse.json(
        {
          error: emailLog.deliveryError || 'SMTP delivery failed. Check the server logs.',
          emailSent: emailLog,
          emailConfigured: true,
        },
        { status: 502 }
      );
    }

    audit(
      actor,
      request,
      'send_test_email',
      'email',
      recipient,
      `Sent SMTP test email to ${recipient}`
    );
    return NextResponse.json({ emailSent: emailLog, message: `Email dispatched to ${recipient}.` });
  }

  if (body.action === 'update_smtp_settings') {
    const previous = store.settings.smtp;
    const parsedPort = Number(body.smtpPort ?? previous.port ?? 587);

    store.settings.smtp = {
      enabled: body.smtpEnabled !== undefined ? Boolean(body.smtpEnabled) : previous.enabled,
      host: (body.smtpHost ?? previous.host ?? '').trim(),
      port: Number.isFinite(parsedPort) && parsedPort > 0 ? Math.round(parsedPort) : 587,
      secure: body.smtpSecure !== undefined ? Boolean(body.smtpSecure) : previous.secure,
      username: (body.smtpUsername ?? previous.username ?? '').trim(),
      password: body.smtpClearPassword
        ? ''
        : (body.smtpPassword ?? '').trim() || previous.password,
      fromName: (body.smtpFromName ?? previous.fromName ?? '').trim() || 'ReserveMe',
      fromEmail: (body.smtpFromEmail ?? previous.fromEmail ?? '').trim(),
      replyTo: (body.smtpReplyTo ?? previous.replyTo ?? '').trim(),
    };

    bumpStoreVersion();
    const smtpStatus = getSmtpPublicConfig();
    const message = store.settings.smtp.enabled
      ? smtpStatus.configured
        ? 'Custom SMTP settings saved and active.'
        : 'Custom SMTP settings saved, but host/from email (or credentials) are incomplete.'
      : 'Custom SMTP disabled. The app will use SMTP_* environment variables from .env.';

    audit(
      actor,
      request,
      'update_smtp_settings',
      'settings',
      'smtp',
      `Updated SMTP configuration (enabled=${store.settings.smtp.enabled})`
    );

    return NextResponse.json({
      settings: getPublicSettings(),
      smtpStatus,
      message,
    });
  }

  if (body.action === 'update_sms_settings') {
    const previous = store.settings.sms;
    store.settings.sms = {
      enabled: body.smsEnabled !== undefined ? Boolean(body.smsEnabled) : previous.enabled,
      provider: 'aakashsms',
      authToken: body.smsClearToken
        ? ''
        : (body.smsAuthToken ?? '').trim() || previous.authToken,
      senderName: (body.smsSenderName ?? previous.senderName ?? '').trim() || 'ReserveMe',
      otpEnabled:
        body.smsOtpEnabled !== undefined ? Boolean(body.smsOtpEnabled) : previous.otpEnabled,
      notificationsEnabled:
        body.smsNotificationsEnabled !== undefined
          ? Boolean(body.smsNotificationsEnabled)
          : previous.notificationsEnabled,
    };

    bumpStoreVersion();
    const smsStatus = getSmsPublicConfig();
    const message = store.settings.sms.enabled
      ? smsStatus.configured
        ? 'SMS settings saved. Aakash SMS is ready for OTP and notification SMS.'
        : 'SMS enabled, but no Aakash SMS auth token is configured yet.'
      : 'SMS disabled. No mobile OTP or notification SMS will be sent.';

    audit(
      actor,
      request,
      'update_sms_settings',
      'settings',
      'sms',
      `Updated SMS configuration (enabled=${store.settings.sms.enabled}, otp=${store.settings.sms.otpEnabled}, notifications=${store.settings.sms.notificationsEnabled})`
    );

    return NextResponse.json({ settings: getPublicSettings(), smsStatus, message });
  }

  if (body.action === 'update_live_support_settings') {
    const previous = store.settings.liveSupport;
    const text = (value: string | undefined, fallback: string) =>
      value === undefined ? fallback : value.trim();
    const flag = (value: boolean | undefined, fallback: boolean) =>
      value === undefined ? fallback : Boolean(value);

    const propertyId = text(body.liveSupportPropertyId, previous.propertyId);
    const widgetId = text(body.liveSupportWidgetId, previous.widgetId) || 'default';
    const dashboardUrl =
      text(body.liveSupportDashboardUrl, previous.dashboardUrl) || 'https://dashboard.tawk.to/';

    if (!/^https?:\/\//i.test(dashboardUrl)) {
      return NextResponse.json(
        { error: 'The agent dashboard URL must start with http:// or https://.' },
        { status: 400 }
      );
    }

    store.settings.liveSupport = {
      enabled: flag(body.liveSupportEnabled, previous.enabled),
      propertyId,
      widgetId,
      prefillVisitor: flag(body.liveSupportPrefillVisitor, previous.prefillVisitor),
      dashboardUrl,
    };

    bumpStoreVersion();
    const liveSupportStatus = getLiveSupportPublicConfig();
    audit(
      actor,
      request,
      'update_live_support_settings',
      'settings',
      'live-support',
      `Updated live support configuration (enabled=${store.settings.liveSupport.enabled}, configured=${liveSupportStatus.configured})`
    );

    return NextResponse.json({
      settings: getPublicSettings(),
      liveSupportStatus,
      message: store.settings.liveSupport.enabled
        ? liveSupportStatus.configured
          ? 'Live support saved. The tawk.to chat widget is live on every page.'
          : 'Live support enabled, but it needs both the tawk.to Property ID and Widget ID.'
        : 'Live support chat widget disabled.',
    });
  }

  if (body.action === 'update_turnstile_settings') {
    const previous = store.settings.turnstile;
    const text = (value: string | undefined, fallback: string) =>
      value === undefined ? fallback : value.trim();
    const flag = (value: boolean | undefined, fallback: boolean) =>
      value === undefined ? fallback : Boolean(value);

    const siteKey = text(body.turnstileSiteKey, previous.siteKey);
    const secretKey = body.turnstileClearSecretKey
      ? ''
      : (body.turnstileSecretKey ?? '').trim() || previous.secretKey;

    store.settings.turnstile = {
      enabled: flag(body.turnstileEnabled, previous.enabled),
      siteKey,
      secretKey,
    };

    bumpStoreVersion();
    const turnstileStatus = getTurnstilePublicConfig();
    audit(
      actor,
      request,
      'update_turnstile_settings',
      'settings',
      'turnstile',
      `Updated Cloudflare Turnstile settings (enabled=${store.settings.turnstile.enabled}, configured=${turnstileStatus.configured})`
    );

    return NextResponse.json({
      settings: getPublicSettings(),
      turnstileStatus,
      message: !store.settings.turnstile.enabled
        ? 'Cloudflare Turnstile disabled. Forms will submit without the human check.'
        : turnstileStatus.configured
          ? 'Cloudflare Turnstile saved. Contact, login and customer signup forms now require the human check.'
          : 'Cloudflare Turnstile enabled, but it needs both the Site Key and Secret Key to protect forms.',
    });
  }

  if (body.action === 'create_blog') {
    const title = (body.blogTitle ?? '').trim();
    const content = (body.blogContent ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Blog title is required.' }, { status: 400 });
    }
    if (!content) {
      return NextResponse.json({ error: 'Blog content is required.' }, { status: 400 });
    }
    const slugBase = slugifyBlogTitle(body.blogSlug || title) || `post-${Date.now().toString(36)}`;
    const slug = uniqueBlogSlug(store.blogs, slugBase);
    const nowIso = new Date().toISOString();
    const summary =
      (body.blogSummary ?? '').trim() || content.replace(/\s+/g, ' ').trim().slice(0, 180);
    const post = {
      id: `blog-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      slug,
      category: (body.blogCategory ?? '').trim() || 'Operations',
      summary,
      content,
      imageFileName: (body.blogImageFileName ?? '').trim(),
      authorName: (body.blogAuthorName ?? '').trim() || actor.name,
      publishedAt: normalizeBlogPublishedAt(body.blogPublishedAt) || nowIso,
      status: body.blogStatus === 'draft' ? ('draft' as const) : ('published' as const),
      metaTitle: (body.blogMetaTitle ?? '').trim(),
      metaDescription: (body.blogMetaDescription ?? '').trim(),
      metaKeywords: (body.blogMetaKeywords ?? '').trim(),
      updatedAt: nowIso,
    };
    store.blogs.unshift(post);
    bumpStoreVersion();
    audit(
      actor,
      request,
      'create_blog',
      'blog',
      post.id,
      `Created blog post "${post.title}" (${post.status})`
    );
    return NextResponse.json({
      blog: post,
      blogs: store.blogs,
      message:
        post.status === 'draft'
          ? `Blog post "${post.title}" saved as draft.`
          : `Blog post "${post.title}" published at /blog/${post.slug}.`,
    });
  }

  if (body.action === 'update_blog' && body.blogId) {
    const post = store.blogs.find((entry) => entry.id === body.blogId);
    if (!post) return NextResponse.json({ error: 'Blog post not found.' }, { status: 404 });

    if (body.blogTitle !== undefined) {
      const title = body.blogTitle.trim();
      if (!title) return NextResponse.json({ error: 'Blog title cannot be empty.' }, { status: 400 });
      post.title = title;
    }
    if (body.blogContent !== undefined) {
      const content = body.blogContent.trim();
      if (!content) return NextResponse.json({ error: 'Blog content cannot be empty.' }, { status: 400 });
      post.content = content;
    }
    if (body.blogSlug !== undefined) {
      const base = slugifyBlogTitle(body.blogSlug);
      if (base) post.slug = uniqueBlogSlug(store.blogs, base, post.id);
    }
    if (body.blogCategory !== undefined) post.category = body.blogCategory.trim() || 'Operations';
    if (body.blogAuthorName !== undefined) post.authorName = body.blogAuthorName.trim() || actor.name;
    if (body.blogSummary !== undefined) post.summary = body.blogSummary.trim();
    if (body.blogImageFileName !== undefined) post.imageFileName = body.blogImageFileName.trim();
    if (body.blogPublishedAt !== undefined) {
      const publishedAt = normalizeBlogPublishedAt(body.blogPublishedAt);
      if (publishedAt) post.publishedAt = publishedAt;
    }
    if (body.blogStatus === 'draft' || body.blogStatus === 'published') {
      post.status = body.blogStatus;
    }
    if (body.blogMetaTitle !== undefined) post.metaTitle = body.blogMetaTitle.trim();
    if (body.blogMetaDescription !== undefined) {
      post.metaDescription = body.blogMetaDescription.trim();
    }
    if (body.blogMetaKeywords !== undefined) post.metaKeywords = body.blogMetaKeywords.trim();
    post.updatedAt = new Date().toISOString();

    bumpStoreVersion();
    audit(actor, request, 'update_blog', 'blog', post.id, `Updated blog post "${post.title}"`);
    return NextResponse.json({
      blog: post,
      blogs: store.blogs,
      message: `Blog post "${post.title}" updated.`,
    });
  }

  if (body.action === 'delete_blog' && body.blogId) {
    const index = store.blogs.findIndex((entry) => entry.id === body.blogId);
    if (index < 0) return NextResponse.json({ error: 'Blog post not found.' }, { status: 404 });
    const [removed] = store.blogs.splice(index, 1);
    bumpStoreVersion();
    audit(actor, request, 'delete_blog', 'blog', removed.id, `Deleted blog post "${removed.title}"`);
    return NextResponse.json({
      blogs: store.blogs,
      message: `Deleted blog post "${removed.title}".`,
    });
  }

  if (body.action === 'update_seo_settings') {
    const previous = store.settings.seo;
    const text = (value: string | undefined, fallback: string) =>
      value === undefined ? fallback : value.trim();
    const flag = (value: boolean | undefined, fallback: boolean) =>
      value === undefined ? fallback : Boolean(value);

    const siteUrl = text(body.seoSiteUrl, previous.siteUrl);
    if (siteUrl && !/^https?:\/\//i.test(siteUrl)) {
      return NextResponse.json(
        { error: 'Canonical site URL must start with http:// or https://.' },
        { status: 400 }
      );
    }

    const frequencies = ['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'];
    const changeFrequency =
      body.seoSitemapChangeFrequency && frequencies.includes(body.seoSitemapChangeFrequency)
        ? (body.seoSitemapChangeFrequency as typeof previous.sitemapChangeFrequency)
        : previous.sitemapChangeFrequency;

    store.settings.seo = {
      siteTitle: text(body.seoSiteTitle, previous.siteTitle),
      siteDescription: text(body.seoDescription, previous.siteDescription),
      keywords:
        body.seoKeywords !== undefined
          ? body.seoKeywords
              .split(',')
              .map((keyword) => keyword.trim())
              .filter(Boolean)
          : previous.keywords,
      siteUrl: siteUrl.replace(/\/+$/, ''),
      ogImageUrl: text(body.seoOgImageUrl, previous.ogImageUrl),
      twitterHandle: text(body.seoTwitterHandle, previous.twitterHandle).replace(/^@/, ''),
      googleSiteVerification: text(
        body.seoGoogleVerification,
        previous.googleSiteVerification
      ),
      bingSiteVerification: text(body.seoBingVerification, previous.bingSiteVerification),
      indexingEnabled: flag(body.seoIndexingEnabled, previous.indexingEnabled),
      allowAiCrawlers: flag(body.seoAllowAiCrawlers, previous.allowAiCrawlers),
      disallowPaths:
        body.seoDisallowPaths !== undefined
          ? body.seoDisallowPaths
              .split(/\r?\n/)
              .map((path) => path.trim())
              .filter(Boolean)
          : previous.disallowPaths,
      robotsExtraLines: text(body.seoRobotsExtraLines, previous.robotsExtraLines),
      sitemapIncludeStaticPages: flag(
        body.seoSitemapIncludeStaticPages,
        previous.sitemapIncludeStaticPages
      ),
      sitemapIncludeProviders: flag(
        body.seoSitemapIncludeProviders,
        previous.sitemapIncludeProviders
      ),
      sitemapIncludeBlog: flag(body.seoSitemapIncludeBlog, previous.sitemapIncludeBlog),
      sitemapChangeFrequency: changeFrequency,
      sitemapPriority:
        typeof body.seoSitemapPriority === 'number' && Number.isFinite(body.seoSitemapPriority)
          ? Math.min(1, Math.max(0, body.seoSitemapPriority))
          : previous.sitemapPriority,
    };

    bumpStoreVersion();
    audit(
      actor,
      request,
      'update_seo_settings',
      'settings',
      'seo',
      `Updated SEO settings (indexing=${store.settings.seo.indexingEnabled}, site=${store.settings.seo.siteUrl})`
    );
    return NextResponse.json({
      settings: getPublicSettings(),
      message: store.settings.seo.indexingEnabled
        ? 'SEO settings saved. Sitemap and robots.txt now use the new configuration.'
        : 'SEO settings saved. Search engines are now blocked (noindex).',
    });
  }

  if (body.action === 'update_social_links') {
    const previous = store.settings.social;
    const input = body.socialLinks ?? {};
    const labels: Record<keyof typeof previous, string> = {
      youtube: 'YouTube',
      facebook: 'Facebook',
      x: 'X (Twitter)',
      tiktok: 'TikTok',
      instagram: 'Instagram',
    };
    const next = { ...previous };
    for (const key of Object.keys(labels) as Array<keyof typeof previous>) {
      if (input[key] === undefined) continue;
      const normalized = normalizeSocialUrl(input[key]);
      if (normalized === null) {
        return NextResponse.json(
          { error: `The ${labels[key]} link is not a valid URL.` },
          { status: 400 }
        );
      }
      next[key] = normalized;
    }
    store.settings.social = next;
    bumpStoreVersion();
    audit(
      actor,
      request,
      'update_social_links',
      'settings',
      'social',
      'Updated footer social media links'
    );
    return NextResponse.json({
      settings: getPublicSettings(),
      message: 'Social media links saved. The footer now shows the configured buttons.',
    });
  }

  if (body.action === 'update_whatsapp_settings') {
    const previous = store.settings.whatsapp;
    const text = (value: string | undefined, fallback: string) =>
      value === undefined ? fallback : value.trim();
    const flag = (value: boolean | undefined, fallback: boolean) =>
      value === undefined ? fallback : Boolean(value);

    store.settings.whatsapp = {
      enabled: flag(body.waEnabled, previous.enabled),
      provider: body.waProvider === 'webhook' ? 'webhook' : body.waProvider === 'meta' ? 'meta' : previous.provider,
      phoneNumberId: text(body.waPhoneNumberId, previous.phoneNumberId),
      wabaId: text(body.waWabaId, previous.wabaId),
      accessToken: body.waClearToken ? '' : (body.waAccessToken ?? '').trim() || previous.accessToken,
      verifyToken: body.waClearVerifyToken
        ? ''
        : (body.waVerifyToken ?? '').trim() || previous.verifyToken,
      apiVersion: text(body.waApiVersion, previous.apiVersion) || 'v21.0',
      senderNumber: text(body.waSenderNumber, previous.senderNumber),
      defaultDialCode: text(body.waDefaultDialCode, previous.defaultDialCode),
      notificationsEnabled: flag(body.waNotificationsEnabled, previous.notificationsEnabled),
      queueAlertsEnabled: flag(body.waQueueAlertsEnabled, previous.queueAlertsEnabled),
      marketingEnabled: flag(body.waMarketingEnabled, previous.marketingEnabled),
      marketingTemplateName: text(body.waMarketingTemplateName, previous.marketingTemplateName),
      marketingTemplateLang: text(body.waMarketingTemplateLang, previous.marketingTemplateLang) || 'en',
      webhookUrl: text(body.waWebhookUrl, previous.webhookUrl),
    };

    // Keep the legacy switches (used by older screens) aligned.
    store.settings.whatsappEnabled = store.settings.whatsapp.enabled;
    if (store.settings.whatsapp.senderNumber) {
      store.settings.whatsappSenderNumber = store.settings.whatsapp.senderNumber;
    }

    bumpStoreVersion();
    const whatsappStatus = getWhatsappPublicConfig(baseOrigin(request));
    audit(
      actor,
      request,
      'update_whatsapp_settings',
      'settings',
      'whatsapp',
      `Updated WhatsApp configuration (provider=${store.settings.whatsapp.provider}, enabled=${store.settings.whatsapp.enabled}, marketing=${store.settings.whatsapp.marketingEnabled})`
    );

    return NextResponse.json({
      settings: getPublicSettings(),
      whatsappStatus,
      message: store.settings.whatsapp.enabled
        ? whatsappStatus.configured
          ? 'WhatsApp settings saved. Notifications, queue alerts and order updates are live.'
          : 'WhatsApp enabled, but it is not configured yet — add the Cloud API credentials or a webhook URL.'
        : 'WhatsApp disabled. No WhatsApp message will be sent.',
    });
  }

  if (body.action === 'test_whatsapp') {
    const to = (body.waTestTo ?? '').trim();
    if (!to) {
      return NextResponse.json({ error: 'Enter a WhatsApp number for the test.' }, { status: 400 });
    }
    const result = await sendWhatsappText({
      toPhone: to,
      recipientName: actor.name,
      category: 'system',
      message: `ReserveMe test message ✅ — WhatsApp delivery from ${store.settings.whatsapp.provider === 'meta' ? 'the WhatsApp Cloud API' : 'your webhook bridge'} is working. Sent ${new Date().toLocaleString()}.`,
    });
    const whatsappStatus = getWhatsappPublicConfig(baseOrigin(request));
    return NextResponse.json(
      {
        whatsappStatus,
        whatsappSent: result.ok,
        message: result.ok
          ? `Test message sent to ${to}. ${result.message}`
          : `Test message not sent: ${result.message}`,
      },
      { status: result.ok ? 200 : result.status === 'not_configured' ? 503 : 502 }
    );
  }

  if (body.action === 'send_marketing_whatsapp') {
    const subject = (body.marketingSubject ?? '').trim();
    const messageBody = (body.marketingMessage ?? '').trim();
    const audience = body.marketingAudience ?? 'customers';

    if (!subject || !messageBody) {
      return NextResponse.json(
        { error: 'Marketing subject and message are required.' },
        { status: 400 }
      );
    }
    if (!['customers', 'professionals', 'all'].includes(audience)) {
      return NextResponse.json({ error: 'Invalid marketing audience.' }, { status: 400 });
    }
    const whatsapp = resolveWhatsappConfig(baseOrigin(request));
    if (!whatsapp.configured || !whatsapp.settings.marketingEnabled) {
      return NextResponse.json(
        {
          error:
            'WhatsApp marketing is not ready. Enable it and add Cloud API credentials (or a webhook) in Settings → WhatsApp.',
        },
        { status: 503 }
      );
    }

    const result = await broadcastWhatsappMarketing({ subject, message: messageBody, audience });
    audit(
      actor,
      request,
      'send_marketing_whatsapp',
      'settings',
      'whatsapp',
      `WhatsApp marketing broadcast (${audience}) → sent ${result.sent}/${result.requested}`
    );
    return NextResponse.json({
      whatsappStatus: getWhatsappPublicConfig(baseOrigin(request)),
      broadcast: result,
      message: `WhatsApp broadcast finished: ${result.sent} sent, ${result.skipped} skipped, ${result.failures} failed of ${result.requested} recipients.`,
    });
  }

  if (body.action === 'test_sms') {
    const to = (body.smsTestTo ?? '').trim();
    if (!to) {
      return NextResponse.json({ error: 'Enter a mobile number for the test SMS.' }, { status: 400 });
    }
    const result = await sendSms({
      to,
      text: 'ReserveMe test SMS: your Aakash SMS gateway is configured correctly.',
    });
    if (result.ok) {
      audit(actor, request, 'test_sms', 'sms', to, `Sent Aakash SMS test message to ${to}`);
    }
    return NextResponse.json(
      { ...result, smsStatus: getSmsPublicConfig(), message: result.message },
      { status: result.ok ? 200 : 502 }
    );
  }

  if (body.action === 'test_smtp_connection') {
    const result = await verifySmtpConnection();
    return NextResponse.json(
      {
        ...result,
        smtpStatus: getSmtpPublicConfig(),
        message: result.ok
          ? 'SMTP connection verified successfully.'
          : result.error || 'Unable to verify the SMTP connection.',
      },
      { status: result.ok ? 200 : 502 }
    );
  }

  if (body.action === 'send_marketing_email') {
    const subject = (body.marketingSubject ?? '').trim();
    const messageBody = (body.marketingMessage ?? '').trim();
    const audience = body.marketingAudience ?? 'customers';

    if (!subject || !messageBody) {
      return NextResponse.json(
        { error: 'Marketing subject and message are required.' },
        { status: 400 }
      );
    }
    if (!['customers', 'professionals', 'all'].includes(audience)) {
      return NextResponse.json({ error: 'Invalid marketing audience.' }, { status: 400 });
    }
    if (!isEmailConfigured()) {
      return NextResponse.json(
        {
          error:
            'SMTP is not configured. Save SMTP settings in the Email & SMTP tab or set SMTP_* in .env.',
          emailConfigured: false,
        },
        { status: 503 }
      );
    }

    const audienceRole =
      audience === 'customers' ? 'customer' : audience === 'professionals' ? 'professional' : null;

    const recipients = new Map<string, UserAccount>();
    for (const user of store.users) {
      if (user.suspended) continue;
      if (audienceRole && user.role !== audienceRole) continue;
      recipients.set(user.email.toLowerCase(), user);
    }

    if (recipients.size === 0) {
      return NextResponse.json(
        { error: 'No recipients match the selected audience.' },
        { status: 400 }
      );
    }

    const result = await sendBulkEmails(
      Array.from(recipients.values()).map((user) => ({
        to: user.email,
        recipientName: user.name,
        subject,
        template: 'marketing' as const,
        text: `Hi ${user.name},\n\n${messageBody}\n\n— The ReserveMe Team\n\nYou are receiving this email because you have a ReserveMe account.`,
      }))
    );

    audit(
      actor,
      request,
      'send_marketing_email',
      'marketing',
      audience,
      `Marketing email "${subject}" sent to ${result.sent}/${recipients.size} ${audience}`
    );

    return NextResponse.json(
      {
        sent: result.sent,
        failed: result.failed,
        skipped: result.skipped,
        recipientCount: recipients.size,
        message:
          result.sent > 0
            ? `Marketing email sent to ${result.sent} of ${recipients.size} recipient(s).`
            : 'No marketing emails were delivered. Check your SMTP settings.',
      },
      { status: result.sent > 0 ? 200 : 502 }
    );
  }

  if (body.action === 'update_booking_status' && body.bookingId && body.status) {
    const updated = updateBookingStatus(body.bookingId, body.status);
    if (!updated) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    audit(
      actor,
      request,
      'update_booking_status',
      'booking',
      updated.id,
      `Set booking ${updated.id} status to ${body.status}`
    );
    return NextResponse.json({ booking: updated });
  }

  if (body.action === 'moderate_review' && body.reviewId && body.reviewStatus) {
    const review = store.reviews.find((r) => r.id === body.reviewId);
    if (!review) return NextResponse.json({ error: 'Review not found.' }, { status: 404 });
    review.status = body.reviewStatus;
    recomputeProviderRatings(review.providerId);
    bumpStoreVersion();
    audit(
      actor,
      request,
      'moderate_review',
      'review',
      review.id,
      `Marked review ${review.id} as ${body.reviewStatus}`
    );
    return NextResponse.json({ review });
  }

  if (body.action === 'add_category' && body.category?.trim()) {
    const cat = body.category.trim();
    if (!store.settings.categories.includes(cat)) {
      store.settings.categories.push(cat);
      bumpStoreVersion();
    }
    audit(actor, request, 'add_category', 'category', cat, `Added category "${cat}"`);
    return NextResponse.json({ categories: store.settings.categories });
  }

  if (body.action === 'remove_category' && body.category) {
    store.settings.categories = store.settings.categories.filter((c) => c !== body.category);
    bumpStoreVersion();
    audit(
      actor,
      request,
      'remove_category',
      'category',
      body.category,
      `Removed category "${body.category}"`
    );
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
    audit(
      actor,
      request,
      'add_local_address',
      'local_address',
      `${country}/${state}/${district}/${landmark}`,
      `Added local address ${landmark}, ${district}, ${state}`
    );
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
    audit(
      actor,
      request,
      'remove_local_address',
      'local_address',
      body.localAddressId,
      'Removed local address entry'
    );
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
    if (body.customerVerificationMode === 'either' || body.customerVerificationMode === 'both') {
      store.settings.customerVerificationMode = body.customerVerificationMode;
    }
    if (typeof body.mapEnabled === 'boolean') {
      store.settings.mapEnabled = body.mapEnabled;
    }
    if (body.defaultCurrency?.trim()) {
      const code = body.defaultCurrency.trim().toUpperCase();
      const servedCurrencies = new Set(
        (store.settings.servedCountries ?? [])
          .filter((country) => country.enabled)
          .map((country) => country.currency)
      );
      if (!servedCurrencies.has(code)) {
        return NextResponse.json(
          {
            error: `${code} is not a currency of any enabled served country. Add the country first in Countries to Serve.`,
          },
          { status: 400 }
        );
      }
      store.settings.defaultCurrency = code;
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
    if (body.twoFactorPolicy) {
      const current = store.settings.twoFactorPolicy ?? {
        enabled: false,
        methods: { email: true, authenticator: true },
        requireFor: { admin: false, professional: false, customer: false },
      };
      const next = body.twoFactorPolicy as Partial<typeof current>;
      store.settings.twoFactorPolicy = {
        enabled:
          typeof next.enabled === 'boolean' ? next.enabled : current.enabled,
        methods: { ...current.methods, ...(next.methods ?? {}) },
        requireFor: { ...current.requireFor, ...(next.requireFor ?? {}) },
      };
      store.settings.twoStepAuthEnabled = store.settings.twoFactorPolicy.enabled;
    }
    bumpStoreVersion();
    audit(actor, request, 'update_settings', 'settings', 'global', 'Updated platform settings');
    return NextResponse.json({ settings: getPublicSettings(), message: 'Platform settings saved.' });
  }

  if (body.action === 'admin_toggle_service' && body.serviceId) {
    const owner = store.professionals.find((p) =>
      p.services.some((s) => s.id === body.serviceId)
    );
    const service = owner?.services.find((s) => s.id === body.serviceId);
    if (!owner || !service) {
      return NextResponse.json({ error: 'Service not found.' }, { status: 404 });
    }
    service.active = body.serviceActive !== undefined ? body.serviceActive : !service.active;
    recomputeProviderRatings(owner.id);
    bumpStoreVersion();
    void syncProfessionalToSupabase(owner);
    audit(
      actor,
      request,
      'admin_toggle_service',
      'service',
      service.id,
      `${service.active ? 'Activated' : 'Deactivated'} service "${service.name}" (${owner.businessName})`
    );
    return NextResponse.json({
      service: buildServicesSummary().find((s) => s.id === service.id) ?? null,
      message: `Service ${service.active ? 'activated' : 'deactivated'}.`,
    });
  }

  if (body.action === 'admin_delete_service' && body.serviceId) {
    const owner = store.professionals.find((p) =>
      p.services.some((s) => s.id === body.serviceId)
    );
    const service = owner?.services.find((s) => s.id === body.serviceId);
    if (!owner || !service) {
      return NextResponse.json({ error: 'Service not found.' }, { status: 404 });
    }
    owner.services = owner.services.filter((s) => s.id !== body.serviceId);
    recomputeProviderRatings(owner.id);
    bumpStoreVersion();
    void syncProfessionalToSupabase(owner);
    audit(
      actor,
      request,
      'admin_delete_service',
      'service',
      service.id,
      `Deleted service "${service.name}" from ${owner.businessName}`
    );
    return NextResponse.json({ deleted: true, message: 'Service deleted.' });
  }

  if (body.action === 'update_subscription_status' && body.subscriptionId && body.subscriptionStatus) {
    const allowed: SubscriptionStatus[] = ['active', 'expired', 'cancelled', 'suspended'];
    if (!allowed.includes(body.subscriptionStatus)) {
      return NextResponse.json({ error: 'Invalid subscription status.' }, { status: 400 });
    }
    const subscription = updateProviderSubscriptionStatus(
      body.subscriptionId,
      body.subscriptionStatus
    );
    if (!subscription) {
      return NextResponse.json({ error: 'Subscription not found.' }, { status: 404 });
    }
    audit(
      actor,
      request,
      'update_subscription_status',
      'subscription',
      subscription.id,
      `Set ${subscription.providerBusinessName} subscription to ${body.subscriptionStatus}`
    );
    return NextResponse.json({ subscription, message: 'Subscription status updated.' });
  }

  // ---- Countries to Serve -------------------------------------------------
  if (body.action === 'add_served_country') {
    const code = (body.countryCode ?? '').trim().toUpperCase();
    const name = (body.countryName ?? '').trim();
    const currency = (body.countryCurrency ?? '').trim().toUpperCase();

    if (!/^[A-Z]{2}$/.test(code)) {
      return NextResponse.json(
        { error: 'Country code must be a 2-letter ISO code (e.g. IN, NP).' },
        { status: 400 }
      );
    }
    if (!name) {
      return NextResponse.json({ error: 'Country name is required.' }, { status: 400 });
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      return NextResponse.json(
        { error: 'Currency must be a 3-letter ISO code (e.g. INR, NPR).' },
        { status: 400 }
      );
    }
    if (store.settings.servedCountries.some((c) => c.code === code)) {
      return NextResponse.json(
        { error: `${name} (${code}) is already in the served country list.` },
        { status: 409 }
      );
    }

    const newCountry = {
      code,
      name,
      currency,
      currencySymbol: (body.countryCurrencySymbol ?? '').trim() || currency,
      dialCode: (body.countryDialCode ?? '').trim(),
      timezone: (body.countryTimezone ?? '').trim() || 'UTC',
      taxPercent:
        typeof body.countryTaxPercent === 'number' && Number.isFinite(body.countryTaxPercent)
          ? Math.max(0, body.countryTaxPercent)
          : store.settings.taxPercent,
      platformFeeCents:
        typeof body.countryPlatformFeeCents === 'number' &&
        Number.isFinite(body.countryPlatformFeeCents)
          ? Math.max(0, Math.round(body.countryPlatformFeeCents))
          : store.settings.defaultPlatformFeeCents,
      enabled: body.countryEnabled !== false,
      isDefault: false,
    };

    store.settings.servedCountries.push(newCountry);

    // Keep the supported-currency list in sync so the new market is usable.
    if (!store.settings.supportedCurrencies.includes(currency)) {
      store.settings.supportedCurrencies.push(currency);
    }

    bumpStoreVersion();
    audit(
      actor,
      request,
      'add_served_country',
      'country',
      code,
      `Added ${name} (${currency}) to served countries`
    );
    return NextResponse.json(
      {
        servedCountries: store.settings.servedCountries,
        message: `${name} added. Registration and currency (${currency}) are now available.`,
      },
      { status: 201 }
    );
  }

  if (body.action === 'update_served_country' && body.countryCode) {
    const code = body.countryCode.trim().toUpperCase();
    const country = store.settings.servedCountries.find((c) => c.code === code);
    if (!country) {
      return NextResponse.json({ error: 'Country not found.' }, { status: 404 });
    }

    if (body.countryName?.trim()) country.name = body.countryName.trim();
    if (body.countryCurrency?.trim()) {
      country.currency = body.countryCurrency.trim().toUpperCase();
      if (!store.settings.supportedCurrencies.includes(country.currency)) {
        store.settings.supportedCurrencies.push(country.currency);
      }
    }
    if (body.countryCurrencySymbol !== undefined) {
      country.currencySymbol = body.countryCurrencySymbol.trim();
    }
    if (body.countryDialCode !== undefined) country.dialCode = body.countryDialCode.trim();
    if (body.countryTimezone !== undefined) country.timezone = body.countryTimezone.trim();
    if (typeof body.countryTaxPercent === 'number' && Number.isFinite(body.countryTaxPercent)) {
      country.taxPercent = Math.max(0, body.countryTaxPercent);
    }
    if (
      typeof body.countryPlatformFeeCents === 'number' &&
      Number.isFinite(body.countryPlatformFeeCents)
    ) {
      country.platformFeeCents = Math.max(0, Math.round(body.countryPlatformFeeCents));
    }
    if (typeof body.countryEnabled === 'boolean') {
      if (!body.countryEnabled && country.isDefault) {
        return NextResponse.json(
          { error: 'The default country cannot be disabled. Set another country as default first.' },
          { status: 400 }
        );
      }
      country.enabled = body.countryEnabled;
    }

    bumpStoreVersion();
    audit(
      actor,
      request,
      'update_served_country',
      'country',
      code,
      `Updated ${country.name} market settings`
    );
    return NextResponse.json({
      servedCountries: store.settings.servedCountries,
      message: `${country.name} settings saved.`,
    });
  }

  if (body.action === 'remove_served_country' && body.countryCode) {
    const code = body.countryCode.trim().toUpperCase();
    const country = store.settings.servedCountries.find((c) => c.code === code);
    if (!country) {
      return NextResponse.json({ error: 'Country not found.' }, { status: 404 });
    }
    if (country.isDefault) {
      return NextResponse.json(
        { error: 'Set another country as default before removing the default country.' },
        { status: 400 }
      );
    }

    store.settings.servedCountries = store.settings.servedCountries.filter(
      (c) => c.code !== code
    );
    bumpStoreVersion();
    audit(
      actor,
      request,
      'remove_served_country',
      'country',
      code,
      `Removed ${country.name} from served countries`
    );
    return NextResponse.json({
      servedCountries: store.settings.servedCountries,
      message: `${country.name} removed. New registrations from this country are blocked.`,
    });
  }

  if (body.action === 'set_default_country' && body.countryCode) {
    const code = body.countryCode.trim().toUpperCase();
    const country = store.settings.servedCountries.find((c) => c.code === code);
    if (!country) {
      return NextResponse.json({ error: 'Country not found.' }, { status: 404 });
    }

    store.settings.servedCountries.forEach((c) => {
      c.isDefault = c.code === code;
      if (c.code === code) c.enabled = true;
    });
    store.settings.defaultCurrency = country.currency;

    bumpStoreVersion();
    audit(
      actor,
      request,
      'set_default_country',
      'country',
      code,
      `Set ${country.name} as the default market`
    );
    return NextResponse.json({
      servedCountries: store.settings.servedCountries,
      message: `${country.name} is now the default market (${country.currency}).`,
    });
  }

  if (body.action === 'update_units') {
    if (body.distanceUnit === 'km' || body.distanceUnit === 'mi') {
      store.settings.units.distanceUnit = body.distanceUnit;
    }
    if (body.timeFormat === '12h' || body.timeFormat === '24h') {
      store.settings.units.timeFormat = body.timeFormat;
    }
    if (body.currencyDisplay === 'symbol' || body.currencyDisplay === 'code') {
      store.settings.units.currencyDisplay = body.currencyDisplay;
    }
    bumpStoreVersion();
    audit(actor, request, 'update_units', 'settings', 'units', 'Updated unit preferences');
    return NextResponse.json({
      units: store.settings.units,
      message: 'Unit preferences saved.',
    });
  }

  if (body.action === 'update_commission_config' && body.providerId) {
    const provider = store.professionals.find((p) => p.id === body.providerId);
    if (!provider) {
      return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
    }

    const model: CommissionModel =
      (body.model ?? body.commissionModel) === 'monthly_rental' ? 'monthly_rental' : 'per_reservation';
    const percentBps = Math.max(
      0,
      Math.round(body.percentBps ?? body.commissionPercentBps ?? 0)
    );
    const flatFeeCents = Math.max(
      0,
      Math.round(body.perReservationFeeCents ?? body.commissionPerReservationFeeCents ?? 0)
    );
    const monthlyFeeCents = Math.max(
      0,
      Math.round(body.monthlyFeeCents ?? body.commissionMonthlyFeeCents ?? 0)
    );

    if (model === 'per_reservation' && percentBps === 0 && flatFeeCents === 0) {
      return NextResponse.json(
        { error: 'Set a commission percentage or a flat per-reservation fee.' },
        { status: 400 }
      );
    }
    if (model === 'monthly_rental' && monthlyFeeCents === 0) {
      return NextResponse.json(
        { error: 'Set the monthly rental amount for this provider.' },
        { status: 400 }
      );
    }

    const config = upsertCommissionConfig(provider.id, {
      model,
      percentBps,
      perReservationFeeCents: flatFeeCents,
      monthlyFeeCents,
      currency: (
        body.currency ||
        body.commissionCurrency ||
        provider.currency ||
        store.settings.defaultCurrency
      ).toUpperCase(),
      active: (body.active ?? body.commissionActive) !== false,
    });

    // Create this month's rental invoice immediately when switching to monthly.
    if (config?.model === 'monthly_rental' && config.active) {
      ensureAllMonthlyCommissionCharges();
    }

    audit(
      actor,
      request,
      'update_commission_config',
      'provider_commission',
      provider.id,
      model === 'monthly_rental'
        ? `Set monthly rental ${(config?.monthlyFeeCents ?? 0) / 100} ${config?.currency} for ${provider.businessName}`
        : `Set ${(percentBps / 100).toFixed(2)}% per-reservation commission for ${provider.businessName}`
    );

    return NextResponse.json({
      commissionConfig: getCommissionConfig(provider.id),
      commissionOverview: getCommissionOverview(),
      message: `Commission setup saved for ${provider.businessName}.`,
    });
  }

  if (body.action === 'mark_commission_settled' && (body.chargeId || body.chargeIds?.length)) {
    const ids = body.chargeId ? [body.chargeId] : body.chargeIds ?? [];
    let settled = 0;

    for (const id of ids) {
      const charge = settleCommissionCharge(id, {
        paymentMethod: body.commissionPaymentMethod,
        settledBy: actor.name,
      });
      if (charge) settled += 1;
    }

    if (settled === 0) {
      return NextResponse.json({ error: 'No matching commission charges found.' }, { status: 404 });
    }

    audit(
      actor,
      request,
      'mark_commission_settled',
      'provider_commission',
      ids.join(','),
      `Marked ${settled} commission charge(s) as settled`
    );

    return NextResponse.json({
      settled,
      commissionCharges: store.commissionCharges,
      commissionOverview: getCommissionOverview(),
      message: `${settled} commission charge(s) marked as settled.`,
    });
  }

  if (body.action === 'settle_all_provider_commission' && body.providerId) {
    const provider = store.professionals.find((p) => p.id === body.providerId);
    if (!provider) {
      return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
    }
    const count = settleAllProviderCharges(provider.id, {
      paymentMethod: body.commissionPaymentMethod,
      settledBy: actor.name,
    });
    audit(
      actor,
      request,
      'settle_all_provider_commission',
      'provider_commission',
      provider.id,
      `Settled ${count} commission charge(s) for ${provider.businessName}`
    );
    return NextResponse.json({
      settled: count,
      commissionCharges: store.commissionCharges,
      commissionOverview: getCommissionOverview(),
      message: `${count} charge(s) settled for ${provider.businessName}.`,
    });
  }

  if (body.action === 'send_commission_reminders') {
    const result = await sendCommissionReminders();
    audit(
      actor,
      request,
      'send_commission_reminders',
      'provider_commission',
      'all',
      `Sent ${result.sent} commission due reminder(s)`
    );
    return NextResponse.json({
      ...result,
      message:
        result.sent > 0
          ? `Reminder sent to ${result.sent} provider(s) with outstanding commission.`
          : 'No providers have outstanding commission right now.',
    });
  }

  return NextResponse.json({ error: 'Unsupported admin action.' }, { status: 400 });
}
