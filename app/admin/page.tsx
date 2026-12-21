'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gem,
  Globe2,
  Headphones,
  KeyRound,
  Layers,
  LayoutDashboard,
  LineChart,
  ListOrdered,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquareWarning,
  Percent,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Server,
  Ruler,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tags,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { AccountSecurity } from '@/components/security/account-security';
import { BookingQrCard } from '@/components/qr-code';
import { downloadCsv, printTableAsPdf } from '@/lib/csv';
import { makeMoneyFormatter } from '@/lib/currency';
import { formatDateLabel, formatTime12h } from '@/lib/format';
import type {
  AdminServiceSummary,
  AuditLogRecord,
  BlogPost,
  BookingRecord,
  BookingStatus,
  CommissionCharge,
  CommissionModel,
  EmailLogRecord,
  LiveSupportPublicConfig,
  LocalAddressEntry,
  MobileAppRelease,
  PlatformSettings,
  ProfessionalProfile,
  ProviderCommissionConfig,
  ProviderSubscription,
  ReviewRecord,
  SmsPublicConfig,
  SmtpPublicConfig,
  SubscriptionPlan,
  SubscriptionStatus,
  TurnstilePublicConfig,
  UserAccount,
  UserRole,
  WhatsappLogRecord,
  WhatsappPublicConfig,
} from '@/lib/types';

interface IssuedCredentials {
  email: string;
  temporaryPassword: string;
  role: UserRole;
  businessName: string | null;
}

interface SuspendedProviderAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl: string;
  createdAt: string;
}

interface AdminPayload {
  user: UserAccount;
  isAuthorizedAdmin: boolean;
  backend: {
    configured: boolean;
    url: string | null;
    hasServiceRole: boolean;
  };
  metrics: {
    totalUsers: number;
    totalProfessionals: number;
    activeProvidersCount: number;
    pendingVerificationCount: number;
    totalBookings: number;
    gmvCents: number;
    paidCents: number;
    flaggedReviewsCount: number;
    emailsSentCount: number;
    whatsappSentCount?: number;
  };
  sevenDaySeries: { day: string; bookings: number; revenueDollars: number }[];
  professionals: ProfessionalProfile[];
  users: UserAccount[];
  suspendedProviders?: SuspendedProviderAccount[];
  bookings: BookingRecord[];
  reviews: ReviewRecord[];
  blogs: BlogPost[];
  emailLogs: EmailLogRecord[];
  whatsappLogs: WhatsappLogRecord[];
  localAddresses: LocalAddressEntry[];
  settings: PlatformSettings;
  smtpStatus: SmtpPublicConfig;
  smsStatus: SmsPublicConfig;
  whatsappStatus: WhatsappPublicConfig;
  liveSupportStatus: LiveSupportPublicConfig;
  turnstileStatus: TurnstilePublicConfig;
  mobileApp: MobileAppRelease;
  mobileStatus: {
    enabled: boolean;
    keyConfigured: boolean;
    managedByEnv?: boolean;
    keyCreatedAt: string | null;
    keyLabel: string;
  };
  services: AdminServiceSummary[];
  subscriptionPlans: SubscriptionPlan[];
  providerSubscriptions: ProviderSubscription[];
  auditLogs: AuditLogRecord[];
  commissionConfigs: ProviderCommissionConfig[];
  commissionCharges: CommissionCharge[];
  commissionOverview: Array<{
    providerId: string;
    providerBusinessName: string;
    providerName: string;
    currency: string;
    config: ProviderCommissionConfig | null;
    totals: {
      dueCents: number;
      pendingCents: number;
      settledCents: number;
      collectedThisMonthCents: number;
    };
    chargeCount: number;
  }>;
  commissionPaymentMethods: string[];
}

function slugifyBlogInput(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

function generateReadablePassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let out = 'Pro!';
  for (let i = 4; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<AdminPayload | null>(null);
  // Every money figure in the console renders in the platform default currency.
  const displayCurrency = payload?.settings.defaultCurrency || 'USD';
  const formatMoney = useMemo(() => makeMoneyFormatter(displayCurrency), [displayCurrency]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [provisionMode, setProvisionMode] = useState<'professional' | 'account'>('professional');
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState(() => generateReadablePassword());
  const [newUserRole, setNewUserRole] = useState<'customer' | 'admin'>('customer');
  const [newProBusinessName, setNewProBusinessName] = useState('');
  const [newProCategory, setNewProCategory] = useState('Beauty & Grooming');
  const [newProNeighborhood, setNewProNeighborhood] = useState('SoMa');
  const [sendCredentialsEmail, setSendCredentialsEmail] = useState(true);
  const [issuedCreds, setIssuedCreds] = useState<IssuedCredentials | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit User Modal state
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserAddress, setEditUserAddress] = useState('');
  const [editUserCity, setEditUserCity] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('customer');
  const [editUserPassword, setEditUserPassword] = useState('');

  // Configure Professional Modal state
  const [editingPro, setEditingPro] = useState<ProfessionalProfile | null>(null);
  const [qrProvider, setQrProvider] = useState<ProfessionalProfile | null>(null);
  const [proCurrency, setProCurrency] = useState('USD');
  const [proFeeDollars, setProFeeDollars] = useState('3');
  const [proGalleryCap, setProGalleryCap] = useState('6');
  const [proWaitMins, setProWaitMins] = useState('15');
  const [proPaymentMethods, setProPaymentMethods] = useState<string[]>(['card', 'wallet', 'cash']);
  const [proCountry, setProCountry] = useState('');
  const [proState, setProState] = useState('');
  const [proDistrict, setProDistrict] = useState('');
  const [proLandmark, setProLandmark] = useState('');

  // Notifications view tab
  const [notifSubTab, setNotifSubTab] = useState<'email' | 'whatsapp'>('email');
  const [testEmailAddress, setTestEmailAddress] = useState('admin@reserveme.org');

  // Settings drafts
  const [newCategory, setNewCategory] = useState('');
  const [taxDraft, setTaxDraft] = useState('8.5');
  const [leadDraft, setLeadDraft] = useState('2');
  const [defaultCurrencyDraft, setDefaultCurrencyDraft] = useState('USD');
  const [defaultFeeDraft, setDefaultFeeDraft] = useState('3');
  const [galleryCapDraft, setGalleryCapDraft] = useState('6');
  const [whatsappSenderDraft, setWhatsappSenderDraft] = useState('+14155550100');

  // Email / SMTP setup drafts
  const [smtpEnabled, setSmtpEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpClearPassword, setSmtpClearPassword] = useState(false);
  const [smtpFromName, setSmtpFromName] = useState('ReserveMe');
  const [smtpFromEmail, setSmtpFromEmail] = useState('');
  const [smtpReplyTo, setSmtpReplyTo] = useState('');
  const [smtpTesting, setSmtpTesting] = useState(false);

  // SMS / Aakash SMS OTP drafts
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [smsAuthToken, setSmsAuthToken] = useState('');
  const [smsClearToken, setSmsClearToken] = useState(false);
  const [smsSenderName, setSmsSenderName] = useState('ReserveMe');
  const [smsOtpEnabled, setSmsOtpEnabled] = useState(true);
  const [smsNotificationsEnabled, setSmsNotificationsEnabled] = useState(true);
  const [smsTestTo, setSmsTestTo] = useState('');
  const [smsTesting, setSmsTesting] = useState(false);

  // WhatsApp delivery drafts (Cloud API or generic webhook)
  const [waEnabled, setWaEnabled] = useState(false);
  const [waProvider, setWaProvider] = useState<'meta' | 'webhook'>('meta');
  const [waPhoneNumberId, setWaPhoneNumberId] = useState('');
  const [waWabaId, setWaWabaId] = useState('');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [waClearToken, setWaClearToken] = useState(false);
  const [waVerifyToken, setWaVerifyToken] = useState('');
  const [waClearVerifyToken, setWaClearVerifyToken] = useState(false);
  const [waApiVersion, setWaApiVersion] = useState('v21.0');
  const [waSenderNumber, setWaSenderNumber] = useState('');
  const [waDefaultDialCode, setWaDefaultDialCode] = useState('');
  const [waNotificationsEnabled, setWaNotificationsEnabled] = useState(true);
  const [waQueueAlertsEnabled, setWaQueueAlertsEnabled] = useState(true);
  const [waMarketingEnabled, setWaMarketingEnabled] = useState(false);
  const [waMarketingTemplateName, setWaMarketingTemplateName] = useState('');
  const [waMarketingTemplateLang, setWaMarketingTemplateLang] = useState('en');
  const [waWebhookUrl, setWaWebhookUrl] = useState('');
  const [waTestTo, setWaTestTo] = useState('');
  const [waTesting, setWaTesting] = useState(false);

  // Live support (tawk.to widget + embedded agent dashboard)
  const [liveSupportEnabled, setLiveSupportEnabled] = useState(true);
  const [liveSupportPropertyId, setLiveSupportPropertyId] = useState('');
  const [liveSupportWidgetId, setLiveSupportWidgetId] = useState('default');
  const [liveSupportPrefillVisitor, setLiveSupportPrefillVisitor] = useState(true);
  const [liveSupportDashboardUrl, setLiveSupportDashboardUrl] = useState(
    'https://dashboard.tawk.to/'
  );
  const [liveSupportCopied, setLiveSupportCopied] = useState(false);
  const [liveSupportDashboardKey, setLiveSupportDashboardKey] = useState(0);
  const [liveSupportWidgetLoaded, setLiveSupportWidgetLoaded] = useState(false);

  // Cloudflare Turnstile bot protection
  const [turnstileEnabled, setTurnstileEnabled] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileSecretKey, setTurnstileSecretKey] = useState('');
  const [turnstileClearSecretKey, setTurnstileClearSecretKey] = useState(false);

  // Blog management
  const [blogSearch, setBlogSearch] = useState('');
  const [blogEditorOpen, setBlogEditorOpen] = useState(false);
  const [editingBlogId, setEditingBlogId] = useState<string | null>(null);
  const [blogTitle, setBlogTitle] = useState('');
  const [blogSlug, setBlogSlug] = useState('');
  const [blogCategory, setBlogCategory] = useState('Operations');
  const [blogAuthorName, setBlogAuthorName] = useState('');
  const [blogPublishedAt, setBlogPublishedAt] = useState('');
  const [blogSummary, setBlogSummary] = useState('');
  const [blogContent, setBlogContent] = useState('');
  const [blogImageFileName, setBlogImageFileName] = useState('');
  const [blogStatus, setBlogStatus] = useState<'published' | 'draft'>('published');
  const [blogMetaTitle, setBlogMetaTitle] = useState('');
  const [blogMetaDescription, setBlogMetaDescription] = useState('');
  const [blogMetaKeywords, setBlogMetaKeywords] = useState('');
  const [blogSaving, setBlogSaving] = useState(false);

  // SEO & social media drafts
  const [seoSiteTitle, setSeoSiteTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoKeywords, setSeoKeywords] = useState('');
  const [seoSiteUrl, setSeoSiteUrl] = useState('https://reserveme.org');
  const [seoOgImageUrl, setSeoOgImageUrl] = useState('/assets/aistudio/logo_f7b24cd0.png');
  const [seoTwitterHandle, setSeoTwitterHandle] = useState('');
  const [seoGoogleVerification, setSeoGoogleVerification] = useState('');
  const [seoBingVerification, setSeoBingVerification] = useState('');
  const [seoIndexingEnabled, setSeoIndexingEnabled] = useState(true);
  const [seoAllowAiCrawlers, setSeoAllowAiCrawlers] = useState(true);
  const [seoDisallowPaths, setSeoDisallowPaths] = useState('');
  const [seoRobotsExtraLines, setSeoRobotsExtraLines] = useState('');
  const [seoSitemapIncludeStaticPages, setSeoSitemapIncludeStaticPages] = useState(true);
  const [seoSitemapIncludeProviders, setSeoSitemapIncludeProviders] = useState(true);
  const [seoSitemapIncludeBlog, setSeoSitemapIncludeBlog] = useState(true);
  const [seoSitemapChangeFrequency, setSeoSitemapChangeFrequency] = useState('daily');
  const [seoSitemapPriority, setSeoSitemapPriority] = useState('0.8');
  const [socialYoutube, setSocialYoutube] = useState('');
  const [socialFacebook, setSocialFacebook] = useState('');
  const [socialX, setSocialX] = useState('');
  const [socialTiktok, setSocialTiktok] = useState('');
  const [socialInstagram, setSocialInstagram] = useState('');

  // Mobile app access
  const [mobileConfig, setMobileConfig] = useState<{
    enabled: boolean;
    apiBaseUrl: string;
    apiKey: string;
    keyCreatedAt: string | null;
    managedByEnv?: boolean;
    usage: { requests: number; lastUsedAt: string | null; lastEndpoint: string | null };
  } | null>(null);
  const [mobileBusy, setMobileBusy] = useState(false);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [mobileCopied, setMobileCopied] = useState<'key' | 'url' | null>(null);
  const [apkVersion, setApkVersion] = useState('');
  const [apkBusy, setApkBusy] = useState(false);
  const [apkError, setApkError] = useState<string | null>(null);
  const [apkNotice, setApkNotice] = useState<string | null>(null);

  // Marketing broadcast drafts
  const [marketingSubject, setMarketingSubject] = useState('');
  const [marketingMessage, setMarketingMessage] = useState('');
  const [marketingAudience, setMarketingAudience] = useState<'customers' | 'professionals' | 'all'>(
    'customers'
  );
  const [marketingSending, setMarketingSending] = useState(false);
  const [marketingWhatsappSending, setMarketingWhatsappSending] = useState(false);

  // New module drafts
  const [serviceSearch, setServiceSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Providers / Bookings / Payments toolbars
  const [providerSearch, setProviderSearch] = useState('');
  const [providerVerifyFilter, setProviderVerifyFilter] = useState<'all' | 'verified' | 'unverified'>('all');
  const [providerStatusFilter, setProviderStatusFilter] = useState<
    'all' | 'accepting' | 'paused' | 'hidden'
  >('all');
  const [providerCategoryFilter, setProviderCategoryFilter] = useState('all');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | BookingStatus>('all');
  const [bookingProviderFilter, setBookingProviderFilter] = useState('all');
  const [waitlistProviderFilter, setWaitlistProviderFilter] = useState('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentDateFilter, setPaymentDateFilter] = useState('');
  const [paymentProviderFilter, setPaymentProviderFilter] = useState('all');

  // Views tab
  const [viewsReportType, setViewsReportType] = useState<'bookings_over_time' | 'revenue_by_provider' | 'bookings_by_status' | 'bookings_by_category'>('bookings_over_time');
  const [viewsSearch, setViewsSearch] = useState('');

  // Add-provider modal
  const [addProviderOpen, setAddProviderOpen] = useState(false);

  // Commission plan editor
  const [commissionEditorId, setCommissionEditorId] = useState<string | null>(null);
  const [cmModel, setCmModel] = useState<CommissionModel>('per_reservation');
  const [cmPercent, setCmPercent] = useState('10');
  const [cmFlat, setCmFlat] = useState('0');
  const [cmMonthly, setCmMonthly] = useState('0');
  const [cmActive, setCmActive] = useState(true);

  // Settlements / accounts
  const [acctProviderFilter, setAcctProviderFilter] = useState('all');
  const [acctStatusFilter, setAcctStatusFilter] = useState<'all' | 'due' | 'pending_confirmation' | 'settled'>('all');
  const [acctSearch, setAcctSearch] = useState('');
  const [selectedChargeIds, setSelectedChargeIds] = useState<string[]>([]);

  // Settings sub-tabs & served-country drafts
  const [settingsSubTab, setSettingsSubTab] = useState<
    | 'fees'
    | 'payments'
    | 'units'
    | 'countries'
    | 'locations'
    | 'security'
    | 'verification'
    | 'sms'
    | 'whatsapp'
    | 'map'
    | 'mobile'
  >('fees');
  const [newCountryCode, setNewCountryCode] = useState('');
  const [newCountryName, setNewCountryName] = useState('');
  const [newCountryCurrency, setNewCountryCurrency] = useState('');
  const [newCountrySymbol, setNewCountrySymbol] = useState('');
  const [newCountryDial, setNewCountryDial] = useState('');
  const [newCountryTimezone, setNewCountryTimezone] = useState('');
  const [newCountryTax, setNewCountryTax] = useState('18');
  const [newCountryFee, setNewCountryFee] = useState('50');

  // Toolbar-derived data
  const filteredProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    const list = payload?.professionals ?? [];
    return list.filter((pro) => {
      if (providerVerifyFilter === 'verified' && !pro.verified) return false;
      if (providerVerifyFilter === 'unverified' && pro.verified) return false;
      if (providerStatusFilter === 'accepting' && !pro.bookingEnabled) return false;
      if (providerStatusFilter === 'paused' && pro.bookingEnabled) return false;
      if (providerStatusFilter === 'hidden' && pro.listed !== false) return false;
      if (providerCategoryFilter !== 'all' && pro.category !== providerCategoryFilter) return false;
      if (q) {
        const haystack = [pro.name, pro.businessName, pro.phone, pro.email, pro.category]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [payload, providerSearch, providerVerifyFilter, providerStatusFilter, providerCategoryFilter]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    const list = payload?.bookings ?? [];
    return list.filter((booking) => {
      if (bookingStatusFilter !== 'all' && booking.status !== bookingStatusFilter) return false;
      if (bookingProviderFilter !== 'all' && booking.providerId !== bookingProviderFilter) return false;
      if (q) {
        const haystack = [
          booking.customerName,
          booking.customerEmail,
          booking.customerPhone,
          booking.providerBusinessName,
          booking.providerName,
          booking.serviceName,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [payload, bookingSearch, bookingStatusFilter, bookingProviderFilter]);

  const filteredPaymentRows = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    const list = payload?.bookings ?? [];
    return list.filter((booking) => {
      if (paymentFilter !== 'all' && booking.paymentStatus !== paymentFilter) return false;
      if (paymentDateFilter && booking.date !== paymentDateFilter) return false;
      if (paymentProviderFilter !== 'all' && booking.providerId !== paymentProviderFilter) return false;
      if (q) {
        const haystack = [
          booking.customerName,
          booking.customerEmail,
          booking.providerBusinessName,
          booking.serviceName,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [payload, paymentSearch, paymentFilter, paymentDateFilter, paymentProviderFilter]);

  const filteredCommissionCharges = useMemo(() => {
    const q = acctSearch.trim().toLowerCase();
    const list = payload?.commissionCharges ?? [];
    return list.filter((charge) => {
      if (acctProviderFilter !== 'all' && charge.providerId !== acctProviderFilter) return false;
      if (acctStatusFilter !== 'all' && charge.status !== acctStatusFilter) return false;
      if (q) {
        const haystack = [
          charge.description,
          charge.periodKey,
          charge.providerBusinessName,
          charge.bookingId ?? '',
          charge.paymentReference ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [payload, acctProviderFilter, acctStatusFilter, acctSearch]);

  const commissionTotalsAll = useMemo(() => {
    const rows = payload?.commissionOverview ?? [];
    return rows.reduce(
      (acc, row) => ({
        dueCents: acc.dueCents + row.totals.dueCents,
        pendingCents: acc.pendingCents + row.totals.pendingCents,
        settledCents: acc.settledCents + row.totals.settledCents,
        collectedThisMonthCents: acc.collectedThisMonthCents + row.totals.collectedThisMonthCents,
      }),
      { dueCents: 0, pendingCents: 0, settledCents: 0, collectedThisMonthCents: 0 }
    );
  }, [payload]);

  // Cascading Local Address registry drafts
  const [addrCountry, setAddrCountry] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');

  const applyPayload = useCallback((data: AdminPayload) => {
    setError(null);
    setPayload(data);
    setTaxDraft(String(data.settings.taxPercent));
    setLeadDraft(String(data.settings.bookingLeadHours));
    setDefaultCurrencyDraft(data.settings.defaultCurrency || 'USD');
    setDefaultFeeDraft(String((data.settings.defaultPlatformFeeCents || 0) / 100));
    setGalleryCapDraft(String(data.settings.maxGalleryImagesPerPro || 6));
    setWhatsappSenderDraft(data.settings.whatsappSenderNumber || '+14155550100');

    const smtp = data.settings.smtp;
    const smtpStatus = data.smtpStatus;
    setSmtpEnabled(Boolean(smtp?.enabled));
    setSmtpHost(smtp?.host || smtpStatus?.host || '');
    setSmtpPort(String(smtp?.port || smtpStatus?.port || 587));
    setSmtpSecure(smtp?.enabled ? Boolean(smtp.secure) : Boolean(smtpStatus?.secure));
    setSmtpUsername(smtp?.username || smtpStatus?.username || '');
    setSmtpPassword('');
    setSmtpClearPassword(false);
    setSmtpFromName(smtp?.fromName || smtpStatus?.fromName || 'ReserveMe');
    setSmtpFromEmail(smtp?.fromEmail || smtpStatus?.fromEmail || '');
    setSmtpReplyTo(smtp?.replyTo || smtpStatus?.replyTo || '');

    const sms = data.settings.sms;
    const smsStatus = data.smsStatus;
    setSmsEnabled(Boolean(sms?.enabled));
    setSmsAuthToken('');
    setSmsClearToken(false);
    setSmsSenderName(sms?.senderName || smsStatus?.senderName || 'ReserveMe');
    setSmsOtpEnabled(sms?.otpEnabled !== false);
    setSmsNotificationsEnabled(sms?.notificationsEnabled !== false);

    const wa = data.settings.whatsapp;
    const waStatus = data.whatsappStatus;
    setWaEnabled(Boolean(waStatus?.enabled ?? wa?.enabled));
    setWaProvider(wa?.provider === 'webhook' ? 'webhook' : 'meta');
    setWaPhoneNumberId(wa?.phoneNumberId || waStatus?.phoneNumberId || '');
    setWaWabaId(wa?.wabaId || waStatus?.wabaId || '');
    setWaAccessToken('');
    setWaClearToken(false);
    setWaVerifyToken('');
    setWaClearVerifyToken(false);
    setWaApiVersion(wa?.apiVersion || waStatus?.apiVersion || 'v21.0');
    setWaSenderNumber(wa?.senderNumber || waStatus?.senderNumber || '');
    setWaDefaultDialCode(wa?.defaultDialCode || waStatus?.defaultDialCode || '');
    setWaNotificationsEnabled(wa?.notificationsEnabled !== false);
    setWaQueueAlertsEnabled(wa?.queueAlertsEnabled !== false);
    setWaMarketingEnabled(wa?.marketingEnabled === true);
    setWaMarketingTemplateName(wa?.marketingTemplateName || '');
    setWaMarketingTemplateLang(wa?.marketingTemplateLang || 'en');
    setWaWebhookUrl(wa?.webhookUrl || '');

    const liveSupport = data.settings.liveSupport;
    const liveSupportStatus = data.liveSupportStatus;
    setLiveSupportEnabled(Boolean(liveSupportStatus?.enabled ?? liveSupport?.enabled));
    setLiveSupportPropertyId(liveSupport?.propertyId || liveSupportStatus?.propertyId || '');
    setLiveSupportWidgetId(liveSupport?.widgetId || liveSupportStatus?.widgetId || 'default');
    setLiveSupportPrefillVisitor(liveSupport?.prefillVisitor !== false);
    setLiveSupportDashboardUrl(
      liveSupport?.dashboardUrl ||
        liveSupportStatus?.dashboardUrl ||
        'https://dashboard.tawk.to/'
    );

    const turnstile = data.settings.turnstile;
    const turnstileStatus = data.turnstileStatus;
    setTurnstileEnabled(Boolean(turnstileStatus?.enabled ?? turnstile?.enabled));
    setTurnstileSiteKey(turnstile?.siteKey || turnstileStatus?.siteKey || '');
    setTurnstileSecretKey('');
    setTurnstileClearSecretKey(false);

    const seo = data.settings.seo;
    setSeoSiteTitle(seo?.siteTitle || '');
    setSeoDescription(seo?.siteDescription || '');
    setSeoKeywords((seo?.keywords ?? []).join(', '));
    setSeoSiteUrl(seo?.siteUrl || 'https://reserveme.org');
    setSeoOgImageUrl(seo?.ogImageUrl || '/assets/aistudio/logo_f7b24cd0.png');
    setSeoTwitterHandle(seo?.twitterHandle || '');
    setSeoGoogleVerification(seo?.googleSiteVerification || '');
    setSeoBingVerification(seo?.bingSiteVerification || '');
    setSeoIndexingEnabled(seo?.indexingEnabled !== false);
    setSeoAllowAiCrawlers(seo?.allowAiCrawlers !== false);
    setSeoDisallowPaths((seo?.disallowPaths ?? []).join('\n'));
    setSeoRobotsExtraLines(seo?.robotsExtraLines || '');
    setSeoSitemapIncludeStaticPages(seo?.sitemapIncludeStaticPages !== false);
    setSeoSitemapIncludeProviders(seo?.sitemapIncludeProviders !== false);
    setSeoSitemapIncludeBlog(seo?.sitemapIncludeBlog !== false);
    setSeoSitemapChangeFrequency(seo?.sitemapChangeFrequency || 'daily');
    setSeoSitemapPriority(String(seo?.sitemapPriority ?? 0.8));

    const social = data.settings.social;
    setSocialYoutube(social?.youtube || '');
    setSocialFacebook(social?.facebook || '');
    setSocialX(social?.x || '');
    setSocialTiktok(social?.tiktok || '');
    setSocialInstagram(social?.instagram || '');

    if (data.settings.categories.length > 0) {
      setNewProCategory((prev) =>
        data.settings.categories.includes(prev) ? prev : data.settings.categories[0]
      );
    }
  }, []);

  const loadData = useCallback(
    async (force = false) => {
      try {
        const { data } = await fastFetch<AdminPayload>('/api/dashboard/admin', {
          forceRefresh: force,
        });
        applyPayload(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load admin console.');
      } finally {
        setLoading(false);
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    let active = true;
    fastFetch<AdminPayload>('/api/dashboard/admin')
      .then(({ data }) => {
        if (active) applyPayload(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load admin console.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyPayload]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const runAdminMutation = async <T = Record<string, unknown>>(
    body: unknown,
    successMsg?: string
  ): Promise<T | null> => {
    try {
      setError(null);
      const result = await mutateApi<T>('/api/dashboard/admin', 'POST', body, [
        '/api/dashboard/admin',
        '/api/professionals',
        '/api/dashboard/professional',
      ]);
      if (successMsg) showNotice(successMsg);
      await loadData(true);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
      return null;
    }
  };

  const handleUploadAndroidBuild = async (file: File | null) => {
    if (!file) return;
    setApkBusy(true);
    setApkError(null);
    setApkNotice(null);
    try {
      const body = new FormData();
      body.append('file', file);
      if (apkVersion.trim()) body.append('version', apkVersion.trim());
      const res = await fetch('/api/dashboard/admin/mobile-app', { method: 'POST', body });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'The build could not be uploaded.');
      setApkNotice(data.message ?? 'Android build uploaded.');
      setApkVersion('');
      await loadData(true);
    } catch (err) {
      setApkError(err instanceof Error ? err.message : 'The build could not be uploaded.');
    } finally {
      setApkBusy(false);
    }
  };

  const handleRemoveAndroidBuild = async () => {
    setApkBusy(true);
    setApkError(null);
    setApkNotice(null);
    try {
      const res = await fetch('/api/dashboard/admin/mobile-app', { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'The build could not be removed.');
      setApkNotice(data.message ?? 'Android build removed.');
      await loadData(true);
    } catch (err) {
      setApkError(err instanceof Error ? err.message : 'The build could not be removed.');
    } finally {
      setApkBusy(false);
    }
  };

  const handleSaveSmtpSettings = async () => {
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_smtp_settings',
      smtpEnabled,
      smtpHost,
      smtpPort: Number(smtpPort || 587),
      smtpSecure,
      smtpUsername,
      smtpPassword: smtpPassword.trim() || undefined,
      smtpFromName,
      smtpFromEmail,
      smtpReplyTo,
      smtpClearPassword,
    });
    setSmtpPassword('');
    setSmtpClearPassword(false);
    if (result?.message) showNotice(result.message);
  };

  const handleVerifySmtpConnection = async () => {
    setSmtpTesting(true);
    try {
      const result = await runAdminMutation<{ message?: string }>({
        action: 'test_smtp_connection',
      });
      if (result?.message) showNotice(result.message);
    } finally {
      setSmtpTesting(false);
    }
  };

  const handleSaveSmsSettings = async () => {
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_sms_settings',
      smsEnabled,
      smsAuthToken: smsAuthToken.trim() || undefined,
      smsClearToken,
      smsSenderName,
      smsOtpEnabled,
      smsNotificationsEnabled,
    });
    setSmsAuthToken('');
    setSmsClearToken(false);
    if (result?.message) showNotice(result.message);
  };

  const handleTestSms = async () => {
    setSmsTesting(true);
    try {
      const result = await runAdminMutation<{ message?: string }>({
        action: 'test_sms',
        smsTestTo,
      });
      if (result?.message) showNotice(result.message);
    } finally {
      setSmsTesting(false);
    }
  };

  const handleSaveWhatsappSettings = async () => {
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_whatsapp_settings',
      waEnabled,
      waProvider,
      waPhoneNumberId,
      waWabaId,
      waAccessToken: waAccessToken.trim() || undefined,
      waClearToken,
      waVerifyToken: waVerifyToken.trim() || undefined,
      waClearVerifyToken,
      waApiVersion,
      waSenderNumber,
      waDefaultDialCode,
      waNotificationsEnabled,
      waQueueAlertsEnabled,
      waMarketingEnabled,
      waMarketingTemplateName,
      waMarketingTemplateLang,
      waWebhookUrl,
    });
    setWaAccessToken('');
    setWaVerifyToken('');
    setWaClearToken(false);
    setWaClearVerifyToken(false);
    if (result?.message) showNotice(result.message);
  };

  const handleTestWhatsapp = async () => {
    setWaTesting(true);
    try {
      const result = await runAdminMutation<{ message?: string }>({
        action: 'test_whatsapp',
        waTestTo,
      });
      if (result?.message) showNotice(result.message);
    } finally {
      setWaTesting(false);
    }
  };

  const liveSupportEmbedUrl = useMemo(() => {
    const propertyId = liveSupportPropertyId.trim();
    const widgetId = liveSupportWidgetId.trim() || 'default';
    return propertyId ? `https://embed.tawk.to/${propertyId}/${widgetId}` : '';
  }, [liveSupportPropertyId, liveSupportWidgetId]);

  const liveSupportSnippet = liveSupportEmbedUrl
    ? `<script async src="${liveSupportEmbedUrl}" charset="UTF-8" crossorigin="*"></script>`
    : '';

  useEffect(() => {
    const check = () => {
      setLiveSupportWidgetLoaded(
        Boolean(window.Tawk_API && document.getElementById('tawkto-embed-script'))
      );
    };
    check();
    const interval = window.setInterval(check, 1500);
    return () => window.clearInterval(interval);
  }, []);

  const handleSaveLiveSupportSettings = async () => {
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_live_support_settings',
      liveSupportEnabled,
      liveSupportPropertyId,
      liveSupportWidgetId,
      liveSupportPrefillVisitor,
      liveSupportDashboardUrl,
    });
    if (result?.message) showNotice(result.message);
    window.dispatchEvent(new Event('reserveme:live-support-updated'));
  };

  const handleCopyLiveSupportSnippet = async () => {
    if (!liveSupportSnippet) return;
    try {
      await navigator.clipboard.writeText(liveSupportSnippet);
      setLiveSupportCopied(true);
      setTimeout(() => setLiveSupportCopied(false), 2500);
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  };

  const handleOpenLiveChatWidget = () => {
    if (window.Tawk_API && typeof window.Tawk_API.maximize === 'function') {
      window.Tawk_API.maximize();
      showNotice('Opened the live support chat widget.');
      return;
    }
    showNotice('The chat widget is not loaded yet. Save valid tawk.to IDs and reload the page.');
  };

  const loadMobileConfig = async () => {
    setMobileError(null);
    try {
      const res = await fetch('/api/mobile/config', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMobileError(
          data.error ||
            'Only a signed-in administrator can view the mobile API key. Sign in with the admin account to manage mobile access.'
        );
        return;
      }
      setMobileConfig(data);
    } catch {
      setMobileError('Unable to load the mobile app access settings.');
    }
  };

  const runMobileAction = async (
    action: 'enable' | 'disable' | 'generate' | 'revoke' | 'update',
    successFallback: string
  ) => {
    setMobileBusy(true);
    setMobileError(null);
    try {
      const res = await fetch('/api/mobile/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMobileError(data.error || 'The action could not be completed.');
        return;
      }
      setMobileConfig({
        enabled: data.enabled,
        apiBaseUrl: data.apiBaseUrl,
        apiKey: data.apiKey ?? '',
        keyCreatedAt: data.keyCreatedAt ?? null,
        usage: data.usage ?? { requests: 0, lastUsedAt: null, lastEndpoint: null },
      });
      showNotice(data.message || successFallback);
      await loadData(true);
    } catch {
      setMobileError('The action could not be completed.');
    } finally {
      setMobileBusy(false);
    }
  };

  const copyMobileValue = async (value: string, kind: 'key' | 'url') => {
    try {
      await navigator.clipboard.writeText(value);
      setMobileCopied(kind);
      setTimeout(() => setMobileCopied(null), 2000);
    } catch {
      setMobileCopied(null);
    }
  };

  const handleSendTestEmail = async (recipient: string) => {
    try {
      setError(null);
      const result = await mutateApi<{ sent: number }>(
        '/api/email',
        'POST',
        {
          to: recipient,
          recipientName: 'ReserveMe Admin Test',
          subject: 'ReserveMe SMTP test email',
          template: 'system_test',
          text: 'This is a test email sent from the ReserveMe Admin Console. If you received it, application-level SMTP delivery is working.',
        },
        ['/api/dashboard/admin']
      );
      showNotice(
        result.sent > 0 ? `Test email sent to ${recipient}.` : 'Test email was not delivered.'
      );
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send test email.');
    }
  };

  const handleSendMarketingEmail = async () => {
    if (!marketingSubject.trim() || !marketingMessage.trim()) {
      setError('Enter a marketing subject and message before sending.');
      return;
    }
    const audienceLabel =
      marketingAudience === 'all'
        ? 'all active users'
        : marketingAudience === 'professionals'
          ? 'all professionals'
          : 'all customers';
    if (!window.confirm(`Send this marketing email to ${audienceLabel}?`)) return;

    setMarketingSending(true);
    try {
      const result = await runAdminMutation<{ message?: string; sent?: number }>({
        action: 'send_marketing_email',
        marketingSubject: marketingSubject.trim(),
        marketingMessage: marketingMessage.trim(),
        marketingAudience,
      });
      if (result?.message) showNotice(result.message);
      if (result?.sent && result.sent > 0) {
        setMarketingSubject('');
        setMarketingMessage('');
      }
    } finally {
      setMarketingSending(false);
    }
  };

  const handleSendMarketingWhatsapp = async () => {
    if (!marketingSubject.trim() || !marketingMessage.trim()) {
      setError('Enter a marketing subject and message before sending.');
      return;
    }
    const audienceLabel =
      marketingAudience === 'all'
        ? 'all active users'
        : marketingAudience === 'professionals'
          ? 'all professionals'
          : 'all customers';
    if (!window.confirm(`Send this marketing message over WhatsApp to ${audienceLabel}?`)) return;

    setMarketingWhatsappSending(true);
    try {
      const result = await runAdminMutation<{
        message?: string;
        broadcast?: { sent: number };
      }>({
        action: 'send_marketing_whatsapp',
        marketingSubject: marketingSubject.trim(),
        marketingMessage: marketingMessage.trim(),
        marketingAudience,
      });
      if (result?.message) showNotice(result.message);
      if (result?.broadcast?.sent && result.broadcast.sent > 0) {
        setMarketingSubject('');
        setMarketingMessage('');
      }
    } finally {
      setMarketingWhatsappSending(false);
    }
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserPhone(u.phone);
    setEditUserAddress(u.address);
    setEditUserCity(u.city);
    setEditUserRole(u.role);
    setEditUserPassword('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const res = await runAdminMutation(
      {
        action: 'update_user',
        userId: editingUser.id,
        name: editUserName,
        email: editUserEmail,
        phone: editUserPhone,
        address: editUserAddress,
        city: editUserCity,
        role: editUserRole,
        password: editUserPassword.trim() || undefined,
      },
      `Updated ${editUserName}'s account & permissions.`
    );
    if (res) setEditingUser(null);
  };

  const openConfigurePro = (pro: ProfessionalProfile) => {
    setEditingPro(pro);
    setProCurrency(pro.currency || payload?.settings.defaultCurrency || 'USD');
    setProFeeDollars(String((pro.platformFeeCents ?? 300) / 100));
    setProGalleryCap(String(pro.maxGalleryImages ?? payload?.settings.maxGalleryImagesPerPro ?? 6));
    setProWaitMins(String(pro.averageWaitMinutes ?? 15));
    setProPaymentMethods(
      pro.paymentMethods && pro.paymentMethods.length > 0 ? pro.paymentMethods : ['card', 'wallet', 'cash']
    );
    setProCountry(pro.country || '');
    setProState(pro.state || '');
    setProDistrict(pro.district || '');
    setProLandmark(pro.landmark || '');
  };

  const handleSaveProConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPro) return;
    const res = await runAdminMutation(
      {
        action: 'update_provider_config',
        providerId: editingPro.id,
        currency: proCurrency,
        platformFeeCents: Math.round(Number(proFeeDollars || 0) * 100),
        maxGalleryImages: Number(proGalleryCap || 6),
        averageWaitMinutes: Number(proWaitMins || 15),
        paymentMethods: proPaymentMethods,
        country: proCountry || undefined,
        state: proState || undefined,
        district: proDistrict || undefined,
        landmark: proLandmark || undefined,
      },
      `Saved billing, currency & location settings for ${editingPro.businessName}.`
    );
    if (res) setEditingPro(null);
  };

  const handleProvisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isPro = provisionMode === 'professional';
    const result = await runAdminMutation<{
      issuedCredentials?: IssuedCredentials;
      message?: string;
    }>(
      isPro
        ? {
            action: 'create_professional_login',
            name: newUserName,
            email: newUserEmail,
            password: newUserPassword,
            businessName: newProBusinessName,
            category: newProCategory,
            neighborhood: newProNeighborhood,
            sendCredentialsEmail,
          }
        : {
            action: 'create_user',
            name: newUserName,
            email: newUserEmail,
            password: newUserPassword,
            role: newUserRole,
            sendCredentialsEmail,
          },
      isPro ? 'Professional login details created.' : 'Account created.'
    );

    if (result) {
      if (result.issuedCredentials) {
        setIssuedCreds(result.issuedCredentials);
        setCopiedCreds(false);
      }
      setNewUserName('');
      setNewUserEmail('');
      setNewProBusinessName('');
      setNewUserPassword(generateReadablePassword());
    }
  };

  const handleAddProviderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await runAdminMutation<{ issuedCredentials?: IssuedCredentials }>(
      {
        action: 'create_professional_login',
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        businessName: newProBusinessName,
        category: newProCategory,
        neighborhood: newProNeighborhood,
        sendCredentialsEmail,
      },
      'Provider created.'
    );
    if (result) {
      if (result.issuedCredentials) {
        setIssuedCreds(result.issuedCredentials);
        setCopiedCreds(false);
      }
      setNewUserName('');
      setNewUserEmail('');
      setNewProBusinessName('');
      setNewUserPassword(generateReadablePassword());
      setAddProviderOpen(false);
    }
  };

  const handleSaveCommissionConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commissionEditorId) return;
    const providerId = commissionEditorId;
    const currency =
      payload?.professionals.find((p) => p.id === providerId)?.currency ||
      payload?.settings.defaultCurrency ||
      'USD';
    const res = await runAdminMutation(
      {
        action: 'update_commission_config',
        providerId,
        model: cmModel,
        percentBps: Math.round(Number(cmPercent || 0) * 100),
        perReservationFeeCents: Math.round(Number(cmFlat || 0) * 100),
        monthlyFeeCents: Math.round(Number(cmMonthly || 0) * 100),
        active: cmActive,
        currency,
      },
      'Commission plan saved.'
    );
    if (res) setCommissionEditorId(null);
  };

  const handleResendProviderCredentials = async (target: {
    providerId?: string;
    userId?: string;
  }) => {
    const result = await runAdminMutation<{
      issuedCredentials?: IssuedCredentials;
      message?: string;
    }>({ action: 'resend_provider_credentials', ...target });
    if (result) {
      if (result.issuedCredentials) {
        setIssuedCreds(result.issuedCredentials);
        setCopiedCreds(false);
      }
      if (result.message) showNotice(result.message);
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCreds) return;
    const text = `ReserveMe ${issuedCreds.role === 'professional' ? 'Professional Studio' : issuedCreds.role} Login\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.temporaryPassword}${issuedCreds.businessName ? `\nStudio: ${issuedCreds.businessName}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  };

  const openBlogEditor = (post?: BlogPost) => {
    if (post) {
      setEditingBlogId(post.id);
      setBlogTitle(post.title);
      setBlogSlug(post.slug);
      setBlogCategory(post.category || 'Operations');
      setBlogAuthorName(post.authorName || '');
      setBlogPublishedAt((post.publishedAt || '').slice(0, 10));
      setBlogSummary(post.summary || '');
      setBlogContent(post.content || '');
      setBlogImageFileName(post.imageFileName || '');
      setBlogStatus(post.status === 'draft' ? 'draft' : 'published');
      setBlogMetaTitle(post.metaTitle || '');
      setBlogMetaDescription(post.metaDescription || '');
      setBlogMetaKeywords(post.metaKeywords || '');
    } else {
      setEditingBlogId(null);
      setBlogTitle('');
      setBlogSlug('');
      setBlogCategory('Operations');
      setBlogAuthorName(payload?.user.name ?? '');
      setBlogPublishedAt(new Date().toISOString().slice(0, 10));
      setBlogSummary('');
      setBlogContent('');
      setBlogImageFileName('');
      setBlogStatus('published');
      setBlogMetaTitle('');
      setBlogMetaDescription('');
      setBlogMetaKeywords('');
    }
    setError(null);
    setBlogEditorOpen(true);
  };

  const handleSaveBlogPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blogSaving) return;
    setBlogSaving(true);
    try {
      const blogBody = {
        blogTitle: blogTitle.trim(),
        blogSlug: blogSlug.trim(),
        blogCategory: blogCategory.trim(),
        blogAuthorName: blogAuthorName.trim(),
        blogPublishedAt,
        blogSummary: blogSummary.trim(),
        blogContent: blogContent.trim(),
        blogImageFileName: blogImageFileName.trim(),
        blogStatus,
        blogMetaTitle: blogMetaTitle.trim(),
        blogMetaDescription: blogMetaDescription.trim(),
        blogMetaKeywords: blogMetaKeywords.trim(),
      };
      const result = await runAdminMutation<{ message?: string }>(
        editingBlogId
          ? { action: 'update_blog', blogId: editingBlogId, ...blogBody }
          : { action: 'create_blog', ...blogBody }
      );
      if (result) {
        if (result.message) showNotice(result.message);
        setBlogEditorOpen(false);
        setEditingBlogId(null);
      }
    } finally {
      setBlogSaving(false);
    }
  };

  const handleDeleteBlogPost = async (post: BlogPost) => {
    if (!window.confirm(`Delete blog post "${post.title}"? This cannot be undone.`)) return;
    const result = await runAdminMutation<{ message?: string }>({
      action: 'delete_blog',
      blogId: post.id,
    });
    if (result?.message) showNotice(result.message);
  };

  const handleSaveTurnstileSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_turnstile_settings',
      turnstileEnabled,
      turnstileSiteKey: turnstileSiteKey.trim(),
      turnstileSecretKey: turnstileSecretKey.trim() || undefined,
      turnstileClearSecretKey,
    });
    setTurnstileSecretKey('');
    setTurnstileClearSecretKey(false);
    if (result?.message) showNotice(result.message);
  };

  const handleSaveSeoSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_seo_settings',
      seoSiteTitle: seoSiteTitle.trim(),
      seoDescription: seoDescription.trim(),
      seoKeywords,
      seoSiteUrl: seoSiteUrl.trim(),
      seoOgImageUrl: seoOgImageUrl.trim(),
      seoTwitterHandle: seoTwitterHandle.trim(),
      seoGoogleVerification: seoGoogleVerification.trim(),
      seoBingVerification: seoBingVerification.trim(),
      seoIndexingEnabled,
      seoAllowAiCrawlers,
      seoDisallowPaths,
      seoRobotsExtraLines,
      seoSitemapIncludeStaticPages,
      seoSitemapIncludeProviders,
      seoSitemapIncludeBlog,
      seoSitemapChangeFrequency,
      seoSitemapPriority: Number(seoSitemapPriority || 0.8),
    });
    if (result?.message) showNotice(result.message);
  };

  const handleSaveSocialLinks = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const result = await runAdminMutation<{ message?: string }>({
      action: 'update_social_links',
      socialLinks: {
        youtube: socialYoutube.trim(),
        facebook: socialFacebook.trim(),
        x: socialX.trim(),
        tiktok: socialTiktok.trim(),
        instagram: socialInstagram.trim(),
      },
    });
    if (result?.message) showNotice(result.message);
  };

  const navItems: WorkspaceNavItem[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'providers',
      label: 'Providers',
      icon: Building2,
      group: 'Directory',
      badgeCount: payload?.metrics.pendingVerificationCount,
    },
    { id: 'services', label: 'Services', icon: Layers },
    { id: 'categories', label: 'Categories', icon: Tags },
    {
      id: 'bookings',
      label: 'Bookings',
      icon: CalendarCheck,
      group: 'Booking & Payment',
      badgeCount: payload?.metrics.totalBookings,
    },
    { id: 'waitlists', label: 'Waitlist & Queue', icon: ListOrdered },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    {
      id: 'commissions',
      label: 'Commissions',
      icon: Percent,
      badgeCount: (payload?.commissionOverview ?? []).filter((row) => row.totals.dueCents > 0)
        .length,
    },
    { id: 'accounts', label: 'Settlements', icon: Receipt },
    {
      id: 'emails',
      label: 'Notifications',
      icon: Mail,
      group: 'Engagement',
      badgeCount: (payload?.metrics.emailsSentCount ?? 0) + (payload?.whatsappLogs?.length ?? 0),
    },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: MessageSquareWarning,
      badgeCount: payload?.metrics.flaggedReviewsCount,
    },
    {
      id: 'live-support',
      label: 'Live Support',
      icon: Headphones,
      badgeCount: payload?.liveSupportStatus?.configured ? undefined : 1,
    },
    {
      id: 'blog',
      label: 'Blog',
      icon: BookOpen,
      badgeCount: payload?.blogs?.length,
    },
    { id: 'marketing', label: 'Marketing', icon: Megaphone },
    { id: 'reports', label: 'Reports', icon: BarChart3, group: 'Report & Views' },
    { id: 'views', label: 'Views', icon: LineChart },
    { id: 'subscriptions', label: 'Subscriptions', icon: Gem, group: 'System' },
    { id: 'seo', label: 'SEO & Social', icon: Globe2 },
    { id: 'settings', label: 'Settings', icon: Settings2 },
    { id: 'users', label: 'Users & Roles', icon: Users, badgeCount: payload?.metrics.totalUsers },
    { id: 'audit-logs', label: 'Audit Logs', icon: ClipboardList },
    {
      id: 'smtp',
      label: 'Email & SMTP',
      icon: Server,
      badgeCount: payload?.smtpStatus?.configured ? undefined : 1,
    },
  ];

  const filteredBlogs = useMemo(() => {
    const q = blogSearch.trim().toLowerCase();
    const list = payload?.blogs ?? [];
    if (!q) return list;
    return list.filter((post) =>
      [post.title, post.slug, post.category, post.authorName, post.summary, post.metaKeywords ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [payload, blogSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = payload?.users ?? [];
    if (!q) return list;
    return list.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [payload, userSearch]);

  const maxChartRev = useMemo(() => {
    const vals = (payload?.sevenDaySeries ?? []).map((d) => d.revenueDollars);
    return Math.max(100, ...vals);
  }, [payload]);

  // New module derived data
  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    const list = payload?.services ?? [];
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.providerName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [payload, serviceSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const list = payload?.auditLogs ?? [];
    if (!q) return list;
    return list.filter(
      (log) =>
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q)
    );
  }, [payload, auditSearch]);

  const waitlistQueues = useMemo(() => {
    const active = (payload?.bookings ?? []).filter(
      (b) => b.status === 'pending' || b.status === 'confirmed' || b.status === 'checked_in'
    );
    const byProvider = new Map<string, BookingRecord[]>();
    for (const booking of active) {
      const list = byProvider.get(booking.providerId) ?? [];
      list.push(booking);
      byProvider.set(booking.providerId, list);
    }
    return Array.from(byProvider.entries())
      .map(([providerId, bookings]) => ({
        providerId,
        providerBusinessName: bookings[0]?.providerBusinessName ?? providerId,
        bookings: bookings.sort((a, b) => (a.queueOrder ?? 99) - (b.queueOrder ?? 99)),
      }))
      .sort((a, b) => b.bookings.length - a.bookings.length);
  }, [payload]);

  const filteredWaitlistQueues = useMemo(() => {
    if (waitlistProviderFilter === 'all') return waitlistQueues;
    return waitlistQueues.filter((queue) => queue.providerId === waitlistProviderFilter);
  }, [waitlistQueues, waitlistProviderFilter]);

  const topProvidersByRevenue = useMemo(() => {
    const revenue = new Map<string, number>();
    for (const booking of payload?.bookings ?? []) {
      if (booking.status === 'cancelled') continue;
      revenue.set(
        booking.providerBusinessName,
        (revenue.get(booking.providerBusinessName) ?? 0) + booking.priceCents
      );
    }
    return Array.from(revenue.entries())
      .map(([name, cents]) => ({ name, cents }))
      .sort((a, b) => b.cents - a.cents)
      .slice(0, 6);
  }, [payload]);

  const bookingsByStatus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const booking of payload?.bookings ?? []) {
      counts.set(booking.status, (counts.get(booking.status) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);
  }, [payload]);

  const bookingsByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const booking of payload?.bookings ?? []) {
      if (booking.status === 'cancelled') continue;
      counts.set(booking.serviceCategory, (counts.get(booking.serviceCategory) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }, [payload]);

  const filteredViewProviders = useMemo(() => {
    const q = viewsSearch.trim().toLowerCase();
    if (!q) return topProvidersByRevenue;
    return topProvidersByRevenue.filter((provider) => provider.name.toLowerCase().includes(q));
  }, [topProvidersByRevenue, viewsSearch]);

  const filteredViewCategories = useMemo(() => {
    const q = viewsSearch.trim().toLowerCase();
    if (!q) return bookingsByCategory;
    return bookingsByCategory.filter((entry) => entry.category.toLowerCase().includes(q));
  }, [bookingsByCategory, viewsSearch]);

  // Cascading local address options for Professional modal. Country options come
  // from the admin's served markets; local addresses supply the lower levels.
  const addrEntries = useMemo(() => payload?.localAddresses ?? [], [payload]);
  const servedCountryNames = useMemo(
    () =>
      (payload?.settings.servedCountries ?? [])
        .filter((country) => country.enabled)
        .map((country) => country.name),
    [payload]
  );
  const addrMatches = (a: string | undefined, b: string | undefined) =>
    (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const proCountries = useMemo(() => {
    const base =
      servedCountryNames.length > 0
        ? [...servedCountryNames]
        : Array.from(new Set(addrEntries.map((a) => a.country)));
    // Keep the provider's already-saved country visible even when it is no longer served.
    if (proCountry && !base.some((c) => addrMatches(c, proCountry))) base.push(proCountry);
    return Array.from(new Set(base)).sort();
  }, [servedCountryNames, addrEntries, proCountry]);
  const proCountryEntries = useMemo(
    () => addrEntries.filter((a) => !proCountry || addrMatches(a.country, proCountry)),
    [addrEntries, proCountry]
  );
  const proStates = useMemo(() => {
    const states = proCountryEntries.map((a) => a.state);
    if (proState && !states.some((s) => addrMatches(s, proState))) states.push(proState);
    return Array.from(new Set(states.filter(Boolean))).sort();
  }, [proCountryEntries, proState]);
  const proStateEntries = useMemo(
    () => proCountryEntries.filter((a) => !proState || addrMatches(a.state, proState)),
    [proCountryEntries, proState]
  );
  const proDistricts = useMemo(() => {
    const districts = proStateEntries.map((a) => a.district);
    if (proDistrict && !districts.some((d) => addrMatches(d, proDistrict))) {
      districts.push(proDistrict);
    }
    return Array.from(new Set(districts.filter(Boolean))).sort();
  }, [proStateEntries, proDistrict]);
  const proDistrictEntries = useMemo(
    () => proStateEntries.filter((a) => !proDistrict || addrMatches(a.district, proDistrict)),
    [proStateEntries, proDistrict]
  );
  const proLandmarks = useMemo(() => {
    const landmarks = proDistrictEntries.map((a) => a.landmark);
    if (proLandmark && !landmarks.some((l) => addrMatches(l, proLandmark))) {
      landmarks.push(proLandmark);
    }
    return Array.from(new Set(landmarks.filter(Boolean))).sort();
  }, [proDistrictEntries, proLandmark]);
  const proCountryServed =
    proCountries.includes(proCountry) &&
    servedCountryNames.some((name) => addrMatches(name, proCountry));

  const liveSupportActive = Boolean(
    payload?.liveSupportStatus?.enabled && payload?.liveSupportStatus?.configured
  );

  return (
    <WorkspaceShell
      role="admin"
      roleTitle="Admin Console"
      userName={payload?.user.name ?? 'Administrator'}
      userSubtitle={payload?.user.email ?? 'Platform Operations'}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      primaryAction={
        <Link
          href="/find-pro"
          className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
        >
          Inspect Live Map
        </Link>
      }
    >
      {payload && !payload.isAuthorizedAdmin && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950">
          <div className="flex items-center gap-2.5">
            <Lock className="size-4 shrink-0 text-red-700" />
            <span>
              Administrator access restricted. Currently signed in as{' '}
              <strong className="font-semibold">
                {payload.user.name} ({payload.user.role})
              </strong>
              . Only authorized administrators can configure fees, manage users, or moderate reviews.
            </span>
          </div>
          <Link
            href="/login"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
          >
            <ShieldCheck className="size-3.5" />
            <span>Sign in as Admin</span>
          </Link>
        </div>
      )}

      {notice && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !payload ? (
        <div className="grid gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : payload ? (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Platform GMV</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.gmvCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Total Bookings</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                    {payload.metrics.totalBookings}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Active Professionals</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.activeProvidersCount} / {payload.metrics.totalProfessionals}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Email &amp; WhatsApp Alerts</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {payload.metrics.emailsSentCount} · {payload.whatsappLogs.length}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    7-Day Marketplace Volume
                  </h2>
                  <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-slate-100 pb-3">
                    {payload.sevenDaySeries.map((pt) => {
                      const heightPct = Math.max(8, Math.round((pt.revenueDollars / maxChartRev) * 100));
                      return (
                        <div key={pt.day} className="flex h-full flex-col items-center justify-end gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatMoney(Math.round(pt.revenueDollars * 100), 'USD')}
                          </span>
                          <div
                            className="w-full max-w-[36px] rounded-t-md bg-[#0A1628]"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-xs font-medium text-slate-600">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Admin Governance Queue</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    {payload.professionals
                      .filter((p) => !p.verified)
                      .map((pro) => (
                        <div key={pro.id} className="flex items-center justify-between gap-3 py-3">
                          <div>
                            <p className="text-sm font-semibold text-[#0A1628]">
                              {pro.businessName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {pro.name} · {pro.category}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void runAdminMutation(
                                { action: 'verify_provider', providerId: pro.id, verified: true },
                                `${pro.businessName} verified.`
                              )
                            }
                            className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Approve
                          </button>
                        </div>
                      ))}
                    {payload.metrics.pendingVerificationCount === 0 && (
                      <p className="py-4 text-sm text-slate-500">
                        All listed professionals are currently verified.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'providers' && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {issuedCreds && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/80 px-5 py-3 text-xs text-emerald-900">
                  <div className="space-y-0.5 font-mono">
                    <p className="flex items-center gap-1.5 font-sans font-semibold">
                      <KeyRound className="size-3.5" />
                      Issued Login Credentials
                    </p>
                    <p>
                      <span className="text-emerald-700/70">Email:</span> {issuedCreds.email}
                    </p>
                    <p>
                      <span className="text-emerald-700/70">Password:</span>{' '}
                      {issuedCreds.temporaryPassword}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyCredentials()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      {copiedCreds ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      <span>{copiedCreds ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIssuedCreds(null)}
                      className="h-8 rounded-lg border border-emerald-300 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-4 border-b border-slate-200 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Professionals: Currency, Platform Fee, Payment Methods &amp; Local Address
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Configure per-professional currency, flat platform fee per reservation, allowed checkout methods, gallery limit, and map status.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddProviderOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      <Plus className="size-3.5" />
                      <span>Add Provider</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'providers-report',
                          [
                            { header: 'Business Name', value: (p) => p.businessName },
                            { header: 'Specialist', value: (p) => p.name },
                            { header: 'Email', value: (p) => p.email },
                            { header: 'Phone', value: (p) => p.phone },
                            { header: 'Category', value: (p) => p.category },
                            { header: 'Verified', value: (p) => (p.verified ? 'Yes' : 'No') },
                            { header: 'Availability', value: (p) => (p.bookingEnabled ? 'Accepting' : 'Paused') },
                            { header: 'Currency', value: (p) => p.currency || 'USD' },
                            { header: 'Platform Fee', value: (p) => ((p.platformFeeCents ?? 0) / 100).toFixed(2) },
                            { header: 'Avg Rating', value: (p) => p.averageRating },
                          ],
                          filteredProviders
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5 text-[#0E63B0]" />
                      <span>Export CSV</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={providerSearch}
                      onChange={(e) => setProviderSearch(e.target.value)}
                      placeholder="Search name, phone, email…"
                      className="h-9 w-60 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <select
                    value={providerVerifyFilter}
                    onChange={(e) => setProviderVerifyFilter(e.target.value as 'all' | 'verified' | 'unverified')}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All verification</option>
                    <option value="verified">Verified</option>
                    <option value="unverified">Unverified</option>
                  </select>
                  <select
                    value={providerStatusFilter}
                    onChange={(e) =>
                      setProviderStatusFilter(
                        e.target.value as 'all' | 'accepting' | 'paused' | 'hidden'
                      )
                    }
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All availability</option>
                    <option value="accepting">Accepting</option>
                    <option value="paused">Paused</option>
                    <option value="hidden">Hidden in app</option>
                  </select>
                  <select
                    value={providerCategoryFilter}
                    onChange={(e) => setProviderCategoryFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All categories</option>
                    {payload.settings.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Studio &amp; Specialist</th>
                      <th className="px-5 py-3">Region / Category</th>
                      <th className="px-5 py-3">Currency &amp; Flat Fee</th>
                      <th className="px-5 py-3">Payments &amp; Gallery</th>
                      <th className="px-5 py-3">Map Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProviders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                          No professionals match your search or filters.
                        </td>
                      </tr>
                    )}
                    {filteredProviders.map((pro) => (
                      <tr key={pro.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <img
                              src={pro.avatarUrl}
                              alt={pro.name}
                              referrerPolicy="no-referrer"
                              className="size-10 rounded-full object-cover border border-slate-200"
                            />
                            <div>
                              <p className="font-semibold text-[#0A1628]">{pro.businessName}</p>
                              <p className="text-xs text-slate-500">
                                {pro.name} · {pro.verified ? 'Verified' : 'Unverified'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          <p className="font-medium text-[#0A1628]">{pro.category}</p>
                          <p className="text-slate-500">
                            {pro.landmark || pro.neighborhood}, {pro.district || pro.city}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                          <p className="font-semibold text-[#0A1628]">{pro.currency || 'USD'}</p>
                          <p className="text-slate-500">
                            Fee: {formatMoney(pro.platformFeeCents ?? 300, pro.currency || 'USD')}/res
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          <p className="capitalize">
                            {(pro.paymentMethods ?? ['card']).map((m) => m.replace('_', ' ')).join(', ')}
                          </p>
                          <p className="text-slate-400">
                            Gallery: {pro.galleryImages?.length ?? 0}/{pro.maxGalleryImages ?? 6} photos
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`size-2 rounded-full ${
                                pro.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                              }`}
                            />
                            <span className={pro.bookingEnabled ? 'text-emerald-700' : 'text-red-700'}>
                              {pro.bookingEnabled ? 'Accepting' : 'Paused'}
                            </span>
                          </span>
                          {pro.listed === false && (
                            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <EyeOff className="size-3" />
                              Hidden in app
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openConfigurePro(pro)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#0E63B0]/30 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#0E63B0] hover:bg-sky-100"
                            >
                              <SlidersHorizontal className="size-3" />
                              <span>Configure</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const existing =
                                  payload.commissionConfigs.find((c) => c.providerId === pro.id) ??
                                  null;
                                setCommissionEditorId(pro.id);
                                setCmModel(existing?.model ?? 'per_reservation');
                                setCmPercent(((existing?.percentBps ?? 1000) / 100).toString());
                                setCmFlat(((existing?.perReservationFeeCents ?? 0) / 100).toString());
                                setCmMonthly(((existing?.monthlyFeeCents ?? 0) / 100).toString());
                                setCmActive(existing?.active ?? true);
                              }}
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              Plan
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResendProviderCredentials({ providerId: pro.id })}
                              title="Generate a new temporary password and email it to the provider"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              <KeyRound className="size-3" />
                              <span>Resend Login</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('accounts')}
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              Account
                            </button>
                            <button
                              type="button"
                              onClick={() => setQrProvider(pro)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              <QrCode className="size-3" />
                              <span>QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'verify_provider', providerId: pro.id },
                                  'Verification state updated.'
                                )
                              }
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              {pro.verified ? 'Unverify' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'toggle_provider_booking', providerId: pro.id },
                                  'Booking visibility updated.'
                                )
                              }
                              className="rounded-md bg-[#0A1628] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                            >
                              {pro.bookingEnabled ? 'Pause' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  {
                                    action: 'set_provider_listed',
                                    providerId: pro.id,
                                    listed: pro.listed === false,
                                  },
                                  pro.listed === false
                                    ? 'Provider is visible in the app again.'
                                    : 'Provider hidden from the app.'
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                                pro.listed === false
                                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'border-slate-200 text-[#0A1628] hover:bg-slate-100'
                              }`}
                            >
                              {pro.listed === false ? (
                                <Eye className="size-3" />
                              ) : (
                                <EyeOff className="size-3" />
                              )}
                              <span>{pro.listed === false ? 'Show' : 'Hide'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    `Delete the profile for ${pro.businessName}? This removes it from the app, keeps past bookings in the ledger, and deletes the provider login so the email can be reused.`
                                  )
                                ) {
                                  return;
                                }
                                void runAdminMutation(
                                  { action: 'delete_provider', providerId: pro.id },
                                  'Provider profile deleted.'
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="size-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {(payload.suspendedProviders ?? []).length > 0 && (
                <div className="border-t border-slate-200">
                  <div className="p-5 pb-3">
                    <h3 className="text-sm font-semibold text-[#0A1628]">Suspended Provider Logins</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Professional accounts suspended without an active provider profile. Re-create a
                      provider profile to restore the provider, or delete the login to free the email
                      address for a new provider.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-y border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Suspended Account</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Created</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(payload.suspendedProviders ?? [])
                          .filter((sp) => {
                            const q = providerSearch.trim().toLowerCase();
                            if (!q) return true;
                            return [sp.name, sp.email, sp.phone]
                              .join(' ')
                              .toLowerCase()
                              .includes(q);
                          })
                          .map((sp) => (
                            <tr key={sp.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  {sp.avatarUrl ? (
                                    <img
                                      src={sp.avatarUrl}
                                      alt={sp.name}
                                      referrerPolicy="no-referrer"
                                      className="size-10 rounded-full border border-slate-200 object-cover"
                                    />
                                  ) : (
                                    <span className="flex size-10 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-500">
                                      <Users className="size-4" />
                                    </span>
                                  )}
                                  <div>
                                    <p className="font-semibold text-[#0A1628]">{sp.name}</p>
                                    <p className="text-xs text-slate-500">
                                      {sp.email}
                                      {sp.phone ? ` · ${sp.phone}` : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3.5">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Suspended
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-xs text-slate-500">
                                {sp.createdAt ? formatDateLabel(sp.createdAt.slice(0, 10)) : '—'}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const businessName = window.prompt(
                                        'Business name for the re-created provider',
                                        `${sp.name} Studio`
                                      );
                                      if (businessName === null) return;
                                      void runAdminMutation(
                                        {
                                          action: 'recreate_provider',
                                          userId: sp.id,
                                          businessName,
                                        },
                                        'Provider re-created. You can now resend the login password.'
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                  >
                                    <UserPlus className="size-3" />
                                    <span>Re-create Provider</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        !window.confirm(
                                          `Delete the suspended provider login for ${sp.email}? This frees the email address so a new provider can be created with it.`
                                        )
                                      ) {
                                        return;
                                      }
                                      void runAdminMutation(
                                        { action: 'delete_suspended_provider', userId: sp.id },
                                        'Suspended provider login deleted.'
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                                  >
                                    <Trash2 className="size-3" />
                                    <span>Delete Login</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'bookings' && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="space-y-4 border-b border-slate-200 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">All Platform Bookings</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Search, filter and override booking status across the entire marketplace.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        'bookings-report',
                        [
                          { header: 'Booking ID', value: (b) => b.id },
                          { header: 'Customer', value: (b) => b.customerName },
                          { header: 'Email', value: (b) => b.customerEmail },
                          { header: 'Phone', value: (b) => b.customerPhone },
                          { header: 'Provider', value: (b) => b.providerBusinessName },
                          { header: 'Service', value: (b) => b.serviceName },
                          { header: 'Date', value: (b) => b.date },
                          { header: 'Time', value: (b) => b.time },
                          { header: 'Status', value: (b) => b.status },
                          { header: 'Payment', value: (b) => b.paymentStatus },
                          { header: 'Method', value: (b) => b.paymentMethod },
                          { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                        ],
                        filteredBookings
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <Download className="size-3.5 text-[#0E63B0]" />
                    <span>Export CSV</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                      placeholder="Search customer, provider, service…"
                      className="h-9 w-64 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <select
                    value={bookingStatusFilter}
                    onChange={(e) => setBookingStatusFilter(e.target.value as 'all' | BookingStatus)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All statuses</option>
                    <option value="pending">pending</option>
                    <option value="confirmed">confirmed</option>
                    <option value="checked_in">checked in</option>
                    <option value="completed">completed</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                  <select
                    value={bookingProviderFilter}
                    onChange={(e) => setBookingProviderFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All providers</option>
                    {payload.professionals.map((pro) => (
                      <option key={pro.id} value={pro.id}>
                        {pro.businessName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Professional &amp; Service</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3 text-right">Status Override</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBookings.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                          No bookings match your search or filters.
                        </td>
                      </tr>
                    )}
                    {filteredBookings.map((bk) => (
                      <tr key={bk.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#0A1628]">{bk.customerName}</p>
                          <p className="text-xs text-slate-500">{bk.customerEmail}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#0A1628]">{bk.providerBusinessName}</p>
                          <p className="text-xs text-slate-500">{bk.serviceName}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-700">
                          {formatDateLabel(bk.date)} · {formatTime12h(bk.time)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatMoney(bk.priceCents, bk.currency || 'USD')}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <select
                            value={bk.status}
                            aria-label={`Change status for ${bk.id}`}
                            onChange={(e) =>
                              void runAdminMutation(
                                {
                                  action: 'update_booking_status',
                                  bookingId: bk.id,
                                  status: e.target.value as BookingStatus,
                                },
                                'Booking status updated.'
                              )
                            }
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold capitalize"
                          >
                            <option value="pending">pending</option>
                            <option value="confirmed">confirmed</option>
                            <option value="checked_in">checked in</option>
                            <option value="completed">completed</option>
                            <option value="cancelled">cancelled</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'users' && (
            <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      User Management, Account Edits &amp; Role Control
                    </h2>
                    <p className="text-xs text-slate-500">
                      Self-signup is Customer-only. Edit any user account, update role, reset password, or provision Professionals.
                    </p>
                  </div>
                  <div className="relative w-60">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter name, email, role..."
                      className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">User</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3">Wallet / State</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0A1628]">{u.name}</p>
                            <p className="text-xs text-slate-500">
                              {u.email}
                              {u.authProvider ? (
                                <span className="ml-1.5 text-[11px] text-slate-400">
                                  · {u.authProvider.replace('_', ' ')}
                                </span>
                              ) : null}
                            </p>
                          </td>
                          <td className="px-5 py-3">
                            <select
                              value={u.role}
                              aria-label={`Change role for ${u.email}`}
                              onChange={(e) =>
                                void runAdminMutation(
                                  {
                                    action: 'update_user_role',
                                    userId: u.id,
                                    role: e.target.value as UserRole,
                                  },
                                  e.target.value === 'professional'
                                    ? `${u.name} promoted to Professional & notified.`
                                    : 'Role updated.'
                                )
                              }
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold capitalize"
                            >
                              <option value="customer">customer</option>
                              <option value="professional">professional</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <p className={u.suspended ? 'font-semibold text-red-600' : 'font-semibold text-[#0D9488]'}>
                              {u.suspended ? 'Suspended' : 'Active'}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              Wallet: {formatMoney(u.walletBalanceCents ?? 0)}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                              >
                                <Edit3 className="size-3" />
                                <span>Edit</span>
                              </button>
                              {u.role === 'customer' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAdminMutation(
                                      {
                                        action: 'update_user_role',
                                        userId: u.id,
                                        role: 'professional',
                                      },
                                      `${u.name} promoted from Customer to Professional & emailed.`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                >
                                  <ArrowUpRight className="size-3" />
                                  <span>Make Pro</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void runAdminMutation(
                                    { action: 'toggle_user_suspend', userId: u.id },
                                    u.suspended ? 'User restored.' : 'User suspended.'
                                  )
                                }
                                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                {u.suspended ? 'Restore' : 'Suspend'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="space-y-4 self-start">
                {issuedCreds && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <KeyRound className="size-4 shrink-0" />
                        <h3 className="text-sm font-semibold">Issued Login Credentials</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIssuedCreds(null)}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs space-y-1 text-[#0A1628]">
                      <p>
                        <span className="text-slate-500">Role:</span> {issuedCreds.role}
                      </p>
                      {issuedCreds.businessName && (
                        <p>
                          <span className="text-slate-500">Studio:</span> {issuedCreds.businessName}
                        </p>
                      )}
                      <p>
                        <span className="text-slate-500">Email:</span> {issuedCreds.email}
                      </p>
                      <p>
                        <span className="text-slate-500">Password:</span>{' '}
                        {issuedCreds.temporaryPassword}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCredentials()}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      {copiedCreds ? (
                        <>
                          <Check className="size-3.5" />
                          <span>Copied to Clipboard</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          <span>Copy Login Credentials</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleProvisionSubmit}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Provision Account &amp; Login
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Create verified Professional studio credentials or admin/customer logins.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setProvisionMode('professional')}
                      className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                        provisionMode === 'professional'
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Professional Login
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvisionMode('account')}
                      className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                        provisionMode === 'account'
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Customer / Admin
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                    <input
                      type="text"
                      required
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Login Email
                    </label>
                    <input
                      type="email"
                      required
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="alex@studio.com"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-600">
                        Temporary / Initial Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewUserPassword(generateReadablePassword())}
                        className="text-[11px] font-semibold text-[#0E63B0] hover:underline"
                      >
                        Generate
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                    />
                  </div>

                  {provisionMode === 'professional' ? (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Studio / Business Name
                        </label>
                        <input
                          type="text"
                          required
                          value={newProBusinessName}
                          onChange={(e) => setNewProBusinessName(e.target.value)}
                          placeholder="Rivera Wellness Studio"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Category
                          </label>
                          <select
                            value={newProCategory}
                            onChange={(e) => setNewProCategory(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                          >
                            {payload.settings.categories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Neighborhood
                          </label>
                          <input
                            type="text"
                            value={newProNeighborhood}
                            onChange={(e) => setNewProNeighborhood(e.target.value)}
                            placeholder="SoMa"
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Role</label>
                      <select
                        value={newUserRole}
                        onChange={(e) => setNewUserRole(e.target.value as 'customer' | 'admin')}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm capitalize"
                      >
                        <option value="customer">customer</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={sendCredentialsEmail}
                      onChange={(e) => setSendCredentialsEmail(e.target.checked)}
                    />
                    <span>Send login credentials email upon creation</span>
                  </label>

                  <button
                    type="submit"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <UserPlus className="size-4" />
                    <span>
                      {provisionMode === 'professional'
                        ? 'Create Professional Login'
                        : 'Create Account'}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'emails' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    Application SMTP &amp; WhatsApp Notification Logs
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tracks transactional, OTP, credential, and marketing emails delivered by the
                    application SMTP transport, plus automatic WhatsApp queue updates sent when
                    studios advance reservations.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setNotifSubTab('email')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        notifSubTab === 'email' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      <Mail className="size-3.5" />
                      <span>Email Outbox ({payload.emailLogs.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifSubTab('whatsapp')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        notifSubTab === 'whatsapp' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      <MessageCircle className="size-3.5 text-emerald-600" />
                      <span>WhatsApp Alerts ({payload.whatsappLogs.length})</span>
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendTestEmail(testEmailAddress);
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="email"
                      required
                      value={testEmailAddress}
                      onChange={(e) => setTestEmailAddress(e.target.value)}
                      placeholder="recipient@example.com"
                      className="h-9 w-52 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      <Send className="size-3.5" />
                      <span>Send Test Email</span>
                    </button>
                  </form>
                </div>
              </div>

              {notifSubTab === 'email' ? (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Recipient</th>
                          <th className="px-5 py-3">Subject &amp; Preview</th>
                          <th className="px-5 py-3">Template</th>
                          <th className="px-5 py-3">Transport</th>
                          <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payload.emailLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5 align-top">
                              <p className="font-semibold text-[#0A1628]">{log.recipientName}</p>
                              <p className="text-xs text-slate-500">{log.recipientEmail}</p>
                            </td>
                            <td className="px-5 py-3.5 max-w-md align-top">
                              <p className="font-medium text-[#0A1628]">{log.subject}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                                {log.bodyPreview}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 align-top font-mono text-xs text-slate-600">
                              {log.template}
                            </td>
                            <td className="px-5 py-3.5 align-top text-xs font-medium text-slate-600">
                              {log.provider === 'smtp' ? 'App SMTP' : 'Outbox (not sent)'}
                            </td>
                            <td className="px-5 py-3.5 align-top text-right text-xs font-semibold">
                              <span
                                className={
                                  log.deliveryStatus === 'sent'
                                    ? 'text-[#0D9488]'
                                    : log.deliveryStatus === 'queued_preview'
                                      ? 'text-[#0E63B0]'
                                      : 'text-red-600'
                                }
                              >
                                {log.deliveryStatus === 'queued_preview' ? 'Logged' : log.deliveryStatus}
                              </span>
                              {log.deliveryError && (
                                <p className="mt-1 max-w-[220px] text-[10px] font-normal leading-4 text-red-500">
                                  {log.deliveryError}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Customer &amp; Phone</th>
                          <th className="px-5 py-3">Queue Notification Message</th>
                          <th className="px-5 py-3">Gateway</th>
                          <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payload.whatsappLogs.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-5 py-8 text-center text-sm text-slate-500">
                              No WhatsApp queue notifications dispatched yet. They trigger automatically when a Professional completes a POS reservation.
                            </td>
                          </tr>
                        ) : (
                          payload.whatsappLogs.map((w) => (
                            <tr key={w.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3.5 align-top">
                                <p className="font-semibold text-[#0A1628]">{w.recipientName}</p>
                                <p className="font-mono text-xs text-slate-500">{w.recipientPhone}</p>
                              </td>
                              <td className="px-5 py-3.5 max-w-lg text-xs text-slate-700">
                                {w.message}
                              </td>
                              <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                                {w.provider}
                              </td>
                              <td className="px-5 py-3.5 text-right text-xs font-semibold text-emerald-700">
                                {w.deliveryStatus === 'queued_preview' ? 'Dispatched (Log)' : w.deliveryStatus}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'smtp' && (
            <div className="max-w-5xl space-y-6">
              <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Application SMTP Transport
                    </h2>
                    <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                      All ReserveMe email — password reset OTPs, booking confirmations, queue
                      alerts, account credentials, and marketing — is delivered by the
                      application-level email API using this SMTP transport.
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      payload.smtpStatus.configured
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {payload.smtpStatus.configured ? 'SMTP ready' : 'Not configured'}
                  </span>
                </div>

                <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-slate-400">Active source</p>
                    <p className="mt-0.5 font-semibold text-[#0A1628]">
                      {payload.smtpStatus.source === 'custom'
                        ? 'Admin Console (custom)'
                        : payload.smtpStatus.source === 'environment'
                          ? '.env variables'
                          : 'Not configured'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Server</p>
                    <p className="mt-0.5 font-mono text-[#0A1628]">
                      {payload.smtpStatus.host
                        ? `${payload.smtpStatus.host}:${payload.smtpStatus.port}`
                        : '—'}
                      {payload.smtpStatus.host && payload.smtpStatus.secure ? ' · TLS' : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">From address</p>
                    <p className="mt-0.5 truncate text-[#0A1628]">
                      {payload.smtpStatus.fromEmail || '—'}
                    </p>
                  </div>
                </div>

                {payload.smtpStatus.source === 'custom' && !payload.smtpStatus.configured && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Custom SMTP is enabled but incomplete. Add a host and from email (plus a
                    password when a username is set), or turn off custom mode to use the
                    SMTP_* values from .env.
                  </p>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveSmtpSettings();
                  }}
                  className="space-y-4"
                >
                  <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                    <input
                      type="checkbox"
                      checked={smtpEnabled}
                      onChange={(e) => setSmtpEnabled(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="font-semibold text-[#0A1628]">
                        Use custom SMTP settings saved in this console
                      </strong>
                      <span className="mt-0.5 block text-slate-500">
                        When off, the app falls back to SMTP_* variables in .env.
                      </span>
                    </span>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">SMTP Host</label>
                      <input
                        type="text"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.your-provider.com"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Port</label>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Security</label>
                      <select
                        value={smtpSecure ? 'tls' : 'starttls'}
                        onChange={(e) => {
                          const useTls = e.target.value === 'tls';
                          setSmtpSecure(useTls);
                          if (useTls && smtpPort === '587') setSmtpPort('465');
                          if (!useTls && smtpPort === '465') setSmtpPort('587');
                        }}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                      >
                        <option value="starttls">STARTTLS (usually 587)</option>
                        <option value="tls">Implicit TLS (usually 465)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Username</label>
                      <input
                        type="text"
                        value={smtpUsername}
                        onChange={(e) => setSmtpUsername(e.target.value)}
                        placeholder="SMTP username"
                        autoComplete="off"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Password</label>
                      <input
                        type="password"
                        value={smtpPassword}
                        onChange={(e) => setSmtpPassword(e.target.value)}
                        placeholder={
                          payload.smtpStatus.passwordConfigured
                            ? '•••••••• (unchanged)'
                            : 'SMTP password'
                        }
                        autoComplete="new-password"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">From Name</label>
                      <input
                        type="text"
                        value={smtpFromName}
                        onChange={(e) => setSmtpFromName(e.target.value)}
                        placeholder="ReserveMe"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">From Email</label>
                      <input
                        type="email"
                        value={smtpFromEmail}
                        onChange={(e) => setSmtpFromEmail(e.target.value)}
                        placeholder="noreply@reserveme.org"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Reply-To</label>
                      <input
                        type="email"
                        value={smtpReplyTo}
                        onChange={(e) => setSmtpReplyTo(e.target.value)}
                        placeholder="support@reserveme.org"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={smtpClearPassword}
                      onChange={(e) => setSmtpClearPassword(e.target.checked)}
                    />
                    Clear the stored SMTP password
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      className="h-10 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      Save SMTP Setup
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleVerifySmtpConnection()}
                      disabled={smtpTesting}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-60"
                    >
                      <ShieldCheck className="size-3.5 text-[#0D9488]" />
                      <span>{smtpTesting ? 'Testing connection…' : 'Test Saved Connection'}</span>
                    </button>
                  </div>

                  <p className="text-[11px] leading-5 text-slate-500">
                    The SMTP password is stored server-side and never returned to the browser.
                    Leave the password field blank to keep the existing password.
                  </p>
                </form>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Send a Test Email</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Uses <code className="rounded bg-slate-100 px-1">POST /api/email</code> — the same
                  application-level email API used for OTP codes and notifications.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendTestEmail(testEmailAddress);
                  }}
                  className="mt-4 flex flex-wrap items-center gap-2"
                >
                  <input
                    type="email"
                    required
                    value={testEmailAddress}
                    onChange={(e) => setTestEmailAddress(e.target.value)}
                    placeholder="recipient@example.com"
                    className="h-10 w-64 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <Send className="size-3.5" />
                    <span>Send Test Email</span>
                  </button>
                </form>
              </section>

            </div>
          )}

          {activeTab === 'marketing' && (
            <div className="max-w-3xl space-y-6">
              <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-2">
                  <Megaphone className="size-4 text-[#0E63B0]" />
                  <h2 className="text-base font-semibold text-[#0A1628]">Marketing Broadcast</h2>
                </div>
                <p className="text-xs text-slate-500">
                  Send a marketing email to the selected audience through the same SMTP transport.
                  Recipients are active (non-suspended) accounts.
                </p>

                <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Audience</label>
                    <select
                      value={marketingAudience}
                      onChange={(e) =>
                        setMarketingAudience(
                          e.target.value as 'customers' | 'professionals' | 'all'
                        )
                      }
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                    >
                      <option value="customers">All customers</option>
                      <option value="professionals">All professionals</option>
                      <option value="all">All active users</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Subject</label>
                    <input
                      type="text"
                      value={marketingSubject}
                      onChange={(e) => setMarketingSubject(e.target.value)}
                      placeholder="New services and seasonal offers"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">Message</label>
                  <textarea
                    rows={5}
                    value={marketingMessage}
                    onChange={(e) => setMarketingMessage(e.target.value)}
                    placeholder="Write the marketing message. A ReserveMe signature and account footer are added automatically."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSendMarketingEmail()}
                    disabled={marketingSending}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
                  >
                    <Send className="size-3.5" />
                    <span>{marketingSending ? 'Sending campaign…' : 'Send Marketing Email'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendMarketingWhatsapp()}
                    disabled={marketingWhatsappSending}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    <MessageCircle className="size-3.5" />
                    <span>
                      {marketingWhatsappSending
                        ? 'Sending on WhatsApp…'
                        : 'Send Marketing WhatsApp'}
                    </span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  WhatsApp broadcasts need the marketing switch enabled in{' '}
                  <strong className="font-semibold text-[#0A1628]">Settings → WhatsApp</strong>.
                </p>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Recent Marketing Emails</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Latest marketing dispatches from the email log.
                </p>
                <div className="mt-4 divide-y divide-slate-100">
                  {(payload.emailLogs ?? [])
                    .filter((log) => log.template === 'marketing')
                    .slice(0, 10)
                    .map((log) => (
                      <div key={log.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#0A1628]">
                            {log.subject}
                          </p>
                          <p className="text-xs text-slate-500">
                            {log.recipientEmail} · {new Date(log.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            log.deliveryStatus === 'sent' ? 'text-[#0D9488]' : 'text-amber-600'
                          }`}
                        >
                          {log.deliveryStatus}
                        </span>
                      </div>
                    ))}
                  {(payload.emailLogs ?? []).filter((log) => log.template === 'marketing')
                    .length === 0 && (
                    <p className="py-4 text-sm text-slate-500">No marketing emails sent yet.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'services' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">Platform Services Catalog</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Every service offered by every professional studio, with pricing, duration and
                    active status. Toggling or removing a service updates the public catalog instantly.
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={serviceSearch}
                    onChange={(e) => setServiceSearch(e.target.value)}
                    placeholder="Search services or providers…"
                    className="h-9 w-64 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Service</th>
                        <th className="px-5 py-3">Provider</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Duration</th>
                        <th className="px-5 py-3">Price</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredServices.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                            No services match your search.
                          </td>
                        </tr>
                      )}
                      {filteredServices.map((service) => (
                        <tr key={service.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-[#0A1628]">{service.name}</p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">{service.providerName}</td>
                          <td className="px-5 py-3.5 text-xs text-slate-500">{service.category}</td>
                          <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-600">
                            {service.durationMin} min
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold tabular-nums text-[#0A1628]">
                            {formatMoney(service.priceCents, service.currency)}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-semibold">
                            <span
                              className={
                                service.active ? 'text-[#0D9488]' : 'text-slate-400'
                              }
                            >
                              {service.active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void runAdminMutation(
                                    {
                                      action: 'admin_toggle_service',
                                      serviceId: service.id,
                                      serviceActive: !service.active,
                                    },
                                    `${service.name} ${service.active ? 'deactivated' : 'activated'}.`
                                  )
                                }
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                              >
                                {service.active ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void runAdminMutation(
                                    { action: 'admin_delete_service', serviceId: service.id },
                                    `${service.name} deleted.`
                                  )
                                }
                                aria-label={`Delete ${service.name}`}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'categories' && (
            <div className="max-w-3xl space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">Service Categories</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Categories power Find a Pro filters, provider profiles, and the public Industries
                  pages.
                </p>
                <div className="mt-4 divide-y divide-slate-100">
                  {payload.settings.categories.map((cat) => (
                    <div key={cat} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-medium text-[#0A1628]">{cat}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runAdminMutation({ action: 'remove_category', category: cat })
                        }
                        className="text-xs text-slate-500 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCategory.trim()) return;
                    void runAdminMutation(
                      { action: 'add_category', category: newCategory },
                      'Category added.'
                    ).then(() => setNewCategory(''));
                  }}
                  className="mt-4 flex gap-2"
                >
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="New category…"
                    className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-10 items-center gap-1 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <Plus className="size-3.5" />
                    <span>Add Category</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'waitlists' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">Live Queues &amp; Waitlists</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Active reservations ordered by queue position with estimated wait times. Use the
                    provider filter to focus on a single studio.
                  </p>
                </div>
                <select
                  value={waitlistProviderFilter}
                  onChange={(e) => setWaitlistProviderFilter(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                >
                  <option value="all">All providers</option>
                  {payload.professionals.map((pro) => (
                    <option key={pro.id} value={pro.id}>
                      {pro.businessName}
                    </option>
                  ))}
                </select>
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Queue #</th>
                        <th className="px-5 py-3">Customer</th>
                        <th className="px-5 py-3">Provider</th>
                        <th className="px-5 py-3">Service</th>
                        <th className="px-5 py-3">Date &amp; Time</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Est. Wait</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredWaitlistQueues.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                            No active reservations in any queue right now.
                          </td>
                        </tr>
                      )}
                      {filteredWaitlistQueues.map((queue) =>
                        queue.bookings.map((booking, index) => (
                          <tr key={booking.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <span className="flex size-7 items-center justify-center rounded-full bg-sky-100 font-mono text-xs font-semibold text-[#0E63B0] tabular-nums">
                                {booking.queueOrder ?? index + 1}
                              </span>
                            </td>
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-[#0A1628]">{booking.customerName}</p>
                              <p className="text-xs text-slate-500">{booking.customerEmail}</p>
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-600">
                              {booking.providerBusinessName}
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-600">{booking.serviceName}</td>
                            <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-600">
                              {formatDateLabel(booking.date)} · {formatTime12h(booking.time)}
                            </td>
                            <td className="px-5 py-3.5">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                                {booking.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#0E63B0] tabular-nums">
                              ~{booking.queueMinutes} min
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Collected (paid)</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {formatMoney(payload.metrics.paidCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Platform GMV</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.gmvCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Pending / Unpaid</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 tabular-nums">
                    {(payload.bookings ?? []).filter((b) => b.paymentStatus === 'unpaid').length}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg bg-slate-100 p-1">
                    {(['all', 'paid', 'unpaid'] as const).map((filter) => (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setPaymentFilter(filter)}
                        className={`rounded-md px-4 py-1.5 text-xs font-semibold capitalize ${
                          paymentFilter === filter
                            ? 'bg-white text-[#0A1628] shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      placeholder="Search customer, provider…"
                      className="h-9 w-56 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <input
                    type="date"
                    value={paymentDateFilter}
                    onChange={(e) => setPaymentDateFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600"
                  />
                  <select
                    value={paymentProviderFilter}
                    onChange={(e) => setPaymentProviderFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="all">All providers</option>
                    {payload.professionals.map((pro) => (
                      <option key={pro.id} value={pro.id}>
                        {pro.businessName}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'payments-report',
                      [
                        { header: 'Booking ID', value: (b) => b.id },
                        { header: 'Customer', value: (b) => b.customerName },
                        { header: 'Email', value: (b) => b.customerEmail },
                        { header: 'Provider', value: (b) => b.providerBusinessName },
                        { header: 'Service', value: (b) => b.serviceName },
                        { header: 'Date', value: (b) => b.date },
                        { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                        { header: 'Method', value: (b) => b.paymentMethod },
                        { header: 'Status', value: (b) => b.paymentStatus },
                      ],
                      filteredPaymentRows
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                >
                  <Download className="size-3.5 text-[#0E63B0]" />
                  <span>Export CSV</span>
                </button>
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Booking</th>
                        <th className="px-5 py-3">Provider</th>
                        <th className="px-5 py-3">Customer</th>
                        <th className="px-5 py-3">Amount</th>
                        <th className="px-5 py-3">Method</th>
                        <th className="px-5 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPaymentRows.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                            No payments match your search or filters.
                          </td>
                        </tr>
                      )}
                      {filteredPaymentRows.map((booking) => (
                        <tr key={booking.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-[#0A1628]">{booking.serviceName}</p>
                            <p className="text-xs text-slate-500">
                              {formatDateLabel(booking.date)} · {formatTime12h(booking.time)}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {booking.providerBusinessName}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {booking.customerName}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold tabular-nums text-[#0A1628]">
                            {formatMoney(booking.priceCents, booking.currency || 'USD')}
                          </td>
                          <td className="px-5 py-3.5 text-xs capitalize text-slate-600">
                            {booking.paymentMethod.replace('_', ' ')}
                          </td>
                          <td className="px-5 py-3.5 text-right text-xs font-semibold">
                            <span
                              className={
                                booking.paymentStatus === 'paid'
                                  ? 'text-[#0D9488]'
                                  : 'text-amber-600'
                              }
                            >
                              {booking.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'commissions' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                  <p className="text-xs font-medium text-amber-700">Outstanding due</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-900 tabular-nums">
                    {formatMoney(commissionTotalsAll.dueCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-5">
                  <p className="text-xs font-medium text-sky-700">Awaiting confirmation</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-sky-900 tabular-nums">
                    {formatMoney(commissionTotalsAll.pendingCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Collected this month</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {formatMoney(commissionTotalsAll.collectedThisMonthCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Settled lifetime</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(commissionTotalsAll.settledCents)}
                  </p>
                </div>
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Provider Commission Plans
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Set per-reservation commission (percent and/or flat) or a monthly platform
                      rental. Monthly charges are generated automatically each month.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void runAdminMutation({ action: 'send_commission_reminders' }, 'Reminder emails queued.')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <Send className="size-3.5 text-[#0E63B0]" />
                    <span>Send due reminders</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Provider</th>
                        <th className="px-5 py-3">Model</th>
                        <th className="px-5 py-3">Rate</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Due</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payload.professionals.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                            No providers yet.
                          </td>
                        </tr>
                      )}
                      {payload.professionals.map((pro) => {
                        const row = payload.commissionOverview.find((r) => r.providerId === pro.id);
                        const config = row?.config ?? null;
                        const currency = pro.currency || payload.settings.defaultCurrency;
                        return (
                          <tr key={pro.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-[#0A1628]">{pro.businessName}</p>
                              <p className="text-xs text-slate-500">{pro.name}</p>
                            </td>
                            <td className="px-5 py-3.5 text-xs capitalize text-slate-600">
                              {config
                                ? config.model === 'monthly_rental'
                                  ? 'Monthly rental'
                                  : 'Per reservation'
                                : 'Not configured'}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                              {config
                                ? config.model === 'monthly_rental'
                                  ? `${formatMoney(config.monthlyFeeCents, config.currency)}/mo`
                                  : [
                                      config.percentBps > 0
                                        ? `${(config.percentBps / 100).toFixed(2)}%`
                                        : null,
                                      config.perReservationFeeCents > 0
                                        ? formatMoney(config.perReservationFeeCents, config.currency)
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' + ') || '0'
                                : '—'}
                            </td>
                            <td className="px-5 py-3.5 text-xs font-semibold">
                              <span className={config?.active ? 'text-[#0D9488]' : 'text-slate-400'}>
                                {config?.active ? 'Active' : 'Paused'}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                              <span
                                className={
                                  (row?.totals.dueCents ?? 0) > 0 ? 'text-amber-600' : 'text-slate-400'
                                }
                              >
                                {formatMoney(row?.totals.dueCents ?? 0, currency)}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCommissionEditorId(pro.id);
                                    setCmModel(config?.model ?? 'per_reservation');
                                    setCmPercent(((config?.percentBps ?? 1000) / 100).toString());
                                    setCmFlat(((config?.perReservationFeeCents ?? 0) / 100).toString());
                                    setCmMonthly(((config?.monthlyFeeCents ?? 0) / 100).toString());
                                    setCmActive(config?.active ?? true);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#0E63B0]/30 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#0E63B0] hover:bg-sky-100"
                                >
                                  <Edit3 className="size-3" />
                                  <span>Setup</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAcctProviderFilter(pro.id);
                                    setActiveTab('accounts');
                                  }}
                                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                                >
                                  Account
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'accounts' && (() => {
            const selectedTotal = filteredCommissionCharges
              .filter((c) => selectedChargeIds.includes(c.id))
              .reduce((sum, c) => sum + c.amountCents, 0);
            return (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-500">Commission ledger</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                      {payload.commissionCharges.length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                    <p className="text-xs font-medium text-amber-700">Outstanding due</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-amber-900 tabular-nums">
                      {formatMoney(commissionTotalsAll.dueCents)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-500">Collected this month</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                      {formatMoney(commissionTotalsAll.collectedThisMonthCents)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={acctSearch}
                        onChange={(e) => setAcctSearch(e.target.value)}
                        placeholder="Search charge, booking, reference…"
                        className="h-9 w-60 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <select
                      value={acctProviderFilter}
                      onChange={(e) => setAcctProviderFilter(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                    >
                      <option value="all">All providers</option>
                      {payload.professionals.map((pro) => (
                        <option key={pro.id} value={pro.id}>
                          {pro.businessName}
                        </option>
                      ))}
                    </select>
                    <select
                      value={acctStatusFilter}
                      onChange={(e) =>
                        setAcctStatusFilter(
                          e.target.value as 'all' | 'due' | 'pending_confirmation' | 'settled'
                        )
                      }
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                    >
                      <option value="all">All statuses</option>
                      <option value="due">Due</option>
                      <option value="pending_confirmation">Awaiting confirmation</option>
                      <option value="settled">Settled</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedChargeIds.length === 0}
                      onClick={async () => {
                        const res = await runAdminMutation(
                          { action: 'mark_commission_settled', chargeIds: selectedChargeIds },
                          'Charges marked as settled.'
                        );
                        if (res) setSelectedChargeIds([]);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 text-xs font-semibold text-white hover:bg-[#0B7C72] disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-3.5" />
                      <span>
                        Mark settled
                        {selectedTotal > 0 ? ` (${formatMoney(selectedTotal)})` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'commission-ledger',
                          [
                            { header: 'Provider', value: (c) => c.providerBusinessName },
                            { header: 'Description', value: (c) => c.description },
                            { header: 'Type', value: (c) => c.type },
                            { header: 'Period', value: (c) => c.periodKey },
                            { header: 'Booking', value: (c) => c.bookingId ?? '' },
                            { header: 'Amount', value: (c) => (c.amountCents / 100).toFixed(2) },
                            { header: 'Currency', value: (c) => c.currency },
                            { header: 'Status', value: (c) => c.status },
                            { header: 'Method', value: (c) => c.paymentMethod ?? '' },
                            { header: 'Reference', value: (c) => c.paymentReference ?? '' },
                            { header: 'Created', value: (c) => c.createdAt },
                            { header: 'Settled', value: (c) => c.settledAt ?? '' },
                          ],
                          filteredCommissionCharges
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5 text-[#0E63B0]" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printTableAsPdf(
                          'Provider Commission Ledger',
                          `ReserveMe · ${filteredCommissionCharges.length} charges`,
                          [
                            { header: 'Provider', value: (c) => c.providerBusinessName },
                            { header: 'Charge', value: (c) => c.description },
                            { header: 'Period', value: (c) => c.periodKey },
                            {
                              header: 'Amount',
                              value: (c) => `${(c.amountCents / 100).toFixed(2)} ${c.currency}`,
                            },
                            { header: 'Status', value: (c) => c.status },
                            {
                              header: 'Settled',
                              value: (c) =>
                                c.settledAt ? new Date(c.settledAt).toLocaleDateString() : '—',
                            },
                          ],
                          filteredCommissionCharges
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <ArrowUpRight className="size-3.5 text-[#0E63B0]" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>

                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="w-10 px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label="Select all visible charges"
                              checked={
                                filteredCommissionCharges.length > 0 &&
                                selectedChargeIds.length === filteredCommissionCharges.length
                              }
                              onChange={(e) =>
                                setSelectedChargeIds(
                                  e.target.checked
                                    ? filteredCommissionCharges.map((c) => c.id)
                                    : []
                                )
                              }
                            />
                          </th>
                          <th className="px-5 py-3">Provider</th>
                          <th className="px-5 py-3">Charge</th>
                          <th className="px-5 py-3">Amount</th>
                          <th className="px-5 py-3">Method / Ref</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredCommissionCharges.length === 0 && (
                          <tr>
                            <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                              No commission charges match your filters.
                            </td>
                          </tr>
                        )}
                        {filteredCommissionCharges.map((charge) => (
                          <tr key={charge.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Select ${charge.description}`}
                                checked={selectedChargeIds.includes(charge.id)}
                                onChange={() =>
                                  setSelectedChargeIds((prev) =>
                                    prev.includes(charge.id)
                                      ? prev.filter((x) => x !== charge.id)
                                      : [...prev, charge.id]
                                  )
                                }
                              />
                            </td>
                            <td className="px-5 py-3.5 text-xs">
                              <p className="font-semibold text-[#0A1628]">
                                {charge.providerBusinessName}
                              </p>
                              <p className="text-slate-500">{charge.providerName}</p>
                            </td>
                            <td className="px-5 py-3.5 text-xs">
                              <p className="font-medium text-[#0A1628]">{charge.description}</p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {charge.periodKey}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs font-semibold tabular-nums text-[#0A1628]">
                              {formatMoney(charge.amountCents, charge.currency)}
                            </td>
                            <td className="px-5 py-3.5 text-xs capitalize text-slate-600">
                              {(charge.paymentMethod ?? '—').replace('_', ' ')}
                              {charge.paymentReference ? (
                                <span className="block text-[11px] text-slate-400">
                                  {charge.paymentReference}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-5 py-3.5 text-xs font-semibold">
                              <span
                                className={
                                  charge.status === 'settled'
                                    ? 'text-[#0D9488]'
                                    : charge.status === 'pending_confirmation'
                                      ? 'text-sky-600'
                                      : 'text-amber-600'
                                }
                              >
                                {charge.status === 'pending_confirmation'
                                  ? 'Awaiting confirmation'
                                  : charge.status}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              {charge.status !== 'settled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAdminMutation(
                                      { action: 'mark_commission_settled', chargeId: charge.id },
                                      'Charge marked as settled.'
                                    )
                                  }
                                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                                >
                                  Mark settled
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            );
          })()}

          {activeTab === 'reports' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Platform GMV</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.gmvCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Collected Revenue</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {formatMoney(payload.metrics.paidCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Total Users</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                    {payload.metrics.totalUsers}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Flagged Reviews</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 tabular-nums">
                    {payload.metrics.flaggedReviewsCount}
                  </p>
                </div>
              </div>

              {/* 1. Bookings Report Table */}
              <section className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Bookings Report</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {filteredBookings.length} booking{filteredBookings.length === 1 ? '' : 's'} · search, filter and export.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                        placeholder="Search bookings…"
                        className="h-9 w-52 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <select
                      value={bookingStatusFilter}
                      onChange={(e) => setBookingStatusFilter(e.target.value as 'all' | BookingStatus)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">pending</option>
                      <option value="confirmed">confirmed</option>
                      <option value="checked_in">checked in</option>
                      <option value="completed">completed</option>
                      <option value="cancelled">cancelled</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'bookings-report',
                          [
                            { header: 'Booking ID', value: (b) => b.id },
                            { header: 'Customer', value: (b) => b.customerName },
                            { header: 'Provider', value: (b) => b.providerBusinessName },
                            { header: 'Service', value: (b) => b.serviceName },
                            { header: 'Date', value: (b) => b.date },
                            { header: 'Time', value: (b) => b.time },
                            { header: 'Status', value: (b) => b.status },
                            { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                          ],
                          filteredBookings
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printTableAsPdf(
                          'Bookings Report',
                          `${filteredBookings.length} bookings`,
                          [
                            { header: 'Booking ID', value: (b) => b.id },
                            { header: 'Customer', value: (b) => b.customerName },
                            { header: 'Provider', value: (b) => b.providerBusinessName },
                            { header: 'Service', value: (b) => b.serviceName },
                            { header: 'Date', value: (b) => b.date },
                            { header: 'Time', value: (b) => b.time },
                            { header: 'Status', value: (b) => b.status },
                            { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                          ],
                          filteredBookings
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> PDF
                    </button>
                  </div>
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Customer</th>
                        <th className="px-5 py-3">Provider / Service</th>
                        <th className="px-5 py-3">Date &amp; Time</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredBookings.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                            No bookings match your search or filters.
                          </td>
                        </tr>
                      )}
                      {filteredBookings.map((booking) => (
                        <tr key={booking.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">{booking.customerName}</td>
                          <td className="px-5 py-3">
                            <p className="font-medium text-[#0A1628]">{booking.providerBusinessName}</p>
                            <p className="text-xs text-slate-500">{booking.serviceName}</p>
                          </td>
                          <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600">
                            {formatDateLabel(booking.date)} · {formatTime12h(booking.time)}
                          </td>
                          <td className="px-5 py-3">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                              {booking.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatMoney(booking.priceCents, booking.currency || 'USD')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 2. Providers Report Table */}
              <section className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Providers Report</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {filteredProviders.length} provider{filteredProviders.length === 1 ? '' : 's'} · search, filter and export.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={providerSearch}
                        onChange={(e) => setProviderSearch(e.target.value)}
                        placeholder="Search providers…"
                        className="h-9 w-52 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'providers-report',
                          [
                            { header: 'Business Name', value: (p) => p.businessName },
                            { header: 'Specialist', value: (p) => p.name },
                            { header: 'Category', value: (p) => p.category },
                            { header: 'Phone', value: (p) => p.phone },
                            { header: 'Email', value: (p) => p.email },
                            { header: 'Verified', value: (p) => (p.verified ? 'Yes' : 'No') },
                            { header: 'Rating', value: (p) => p.averageRating },
                          ],
                          filteredProviders
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printTableAsPdf(
                          'Providers Report',
                          `${filteredProviders.length} providers`,
                          [
                            { header: 'Business Name', value: (p) => p.businessName },
                            { header: 'Specialist', value: (p) => p.name },
                            { header: 'Category', value: (p) => p.category },
                            { header: 'Phone', value: (p) => p.phone },
                            { header: 'Email', value: (p) => p.email },
                            { header: 'Verified', value: (p) => (p.verified ? 'Yes' : 'No') },
                            { header: 'Rating', value: (p) => p.averageRating },
                          ],
                          filteredProviders
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> PDF
                    </button>
                  </div>
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Business</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Phone / Email</th>
                        <th className="px-5 py-3">Verification</th>
                        <th className="px-5 py-3 text-right">Rating</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProviders.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                            No providers match your search or filters.
                          </td>
                        </tr>
                      )}
                      {filteredProviders.map((pro) => (
                        <tr key={pro.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0A1628]">{pro.businessName}</p>
                            <p className="text-xs text-slate-500">{pro.name}</p>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-600">{pro.category}</td>
                          <td className="px-5 py-3 text-xs text-slate-600">
                            <p>{pro.phone}</p>
                            <p className="text-slate-400">{pro.email}</p>
                          </td>
                          <td className="px-5 py-3 text-xs font-semibold">
                            <span className={pro.verified ? 'text-[#0D9488]' : 'text-amber-600'}>
                              {pro.verified ? 'Verified' : 'Unverified'}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {pro.averageRating.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 3. Payments Report Table */}
              <section className="rounded-xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Payments Report</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {filteredPaymentRows.length} transaction{filteredPaymentRows.length === 1 ? '' : 's'} · search, filter and export.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={paymentSearch}
                        onChange={(e) => setPaymentSearch(e.target.value)}
                        placeholder="Search payments…"
                        className="h-9 w-52 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                      />
                    </div>
                    <input
                      type="date"
                      value={paymentDateFilter}
                      onChange={(e) => setPaymentDateFilter(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          'payments-report',
                          [
                            { header: 'Booking ID', value: (b) => b.id },
                            { header: 'Customer', value: (b) => b.customerName },
                            { header: 'Provider', value: (b) => b.providerBusinessName },
                            { header: 'Service', value: (b) => b.serviceName },
                            { header: 'Date', value: (b) => b.date },
                            { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                            { header: 'Method', value: (b) => b.paymentMethod },
                            { header: 'Status', value: (b) => b.paymentStatus },
                          ],
                          filteredPaymentRows
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        printTableAsPdf(
                          'Payments Report',
                          `${filteredPaymentRows.length} transactions`,
                          [
                            { header: 'Booking ID', value: (b) => b.id },
                            { header: 'Customer', value: (b) => b.customerName },
                            { header: 'Provider', value: (b) => b.providerBusinessName },
                            { header: 'Service', value: (b) => b.serviceName },
                            { header: 'Date', value: (b) => b.date },
                            { header: 'Amount', value: (b) => ((b.priceCents ?? 0) / 100).toFixed(2) },
                            { header: 'Method', value: (b) => b.paymentMethod },
                            { header: 'Status', value: (b) => b.paymentStatus },
                          ],
                          filteredPaymentRows
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> PDF
                    </button>
                  </div>
                </div>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Customer</th>
                        <th className="px-5 py-3">Provider / Service</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Method</th>
                        <th className="px-5 py-3 text-right">Amount / Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPaymentRows.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                            No payments match your search or filters.
                          </td>
                        </tr>
                      )}
                      {filteredPaymentRows.map((booking) => (
                        <tr key={booking.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">{booking.customerName}</td>
                          <td className="px-5 py-3">
                            <p className="font-medium text-[#0A1628]">{booking.providerBusinessName}</p>
                            <p className="text-xs text-slate-500">{booking.serviceName}</p>
                          </td>
                          <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600">
                            {formatDateLabel(booking.date)}
                          </td>
                          <td className="px-5 py-3 text-xs capitalize text-slate-600">
                            {booking.paymentMethod.replace('_', ' ')}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <p className="font-mono text-xs font-semibold tabular-nums text-[#0A1628]">
                              {formatMoney(booking.priceCents, booking.currency || 'USD')}
                            </p>
                            <p
                              className={`text-[11px] font-semibold ${
                                booking.paymentStatus === 'paid' ? 'text-[#0D9488]' : 'text-amber-600'
                              }`}
                            >
                              {booking.paymentStatus}
                            </p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'views' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">Report Views</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Chart of different report views with search and filter options.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={viewsReportType}
                    onChange={(e) => setViewsReportType(e.target.value as typeof viewsReportType)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
                  >
                    <option value="bookings_over_time">Bookings over time</option>
                    <option value="revenue_by_provider">Revenue by provider</option>
                    <option value="bookings_by_status">Bookings by status</option>
                    <option value="bookings_by_category">Bookings by category</option>
                  </select>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={viewsSearch}
                      onChange={(e) => setViewsSearch(e.target.value)}
                      placeholder="Filter report view…"
                      className="h-9 w-56 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
              </div>

              {viewsReportType === 'bookings_over_time' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Bookings Over Time</h2>
                  <div className="mt-6 grid h-56 grid-cols-7 items-end gap-3 border-b border-slate-100 pb-3">
                    {payload.sevenDaySeries.map((pt) => {
                      const maxBookings = Math.max(1, ...payload.sevenDaySeries.map((d) => d.bookings));
                      const heightPct = Math.max(8, Math.round((pt.bookings / maxBookings) * 100));
                      return (
                        <div key={pt.day} className="flex h-full flex-col items-center justify-end gap-2">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">{pt.bookings}</span>
                          <div
                            className="w-full max-w-[44px] rounded-t-md bg-[#0E63B0]"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-xs font-medium text-slate-600">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {viewsReportType === 'revenue_by_provider' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Revenue by Provider</h2>
                  <div className="mt-5 space-y-3">
                    {filteredViewProviders.length === 0 && (
                      <p className="text-sm text-slate-500">No providers match your search.</p>
                    )}
                    {filteredViewProviders.map((provider) => {
                      const maxCents = Math.max(1, ...filteredViewProviders.map((p) => p.cents));
                      const widthPct = Math.max(4, Math.round((provider.cents / maxCents) * 100));
                      return (
                        <div key={provider.name}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#0A1628]">{provider.name}</span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatMoney(provider.cents)}
                            </span>
                          </div>
                          <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#0D9488]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {viewsReportType === 'bookings_by_status' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Bookings by Status</h2>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {bookingsByStatus.length === 0 && (
                      <p className="text-sm text-slate-500">No bookings recorded.</p>
                    )}
                    {bookingsByStatus.map((entry) => (
                      <div key={entry.status} className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                        <p className="text-xs capitalize text-slate-500">{entry.status.replace('_', ' ')}</p>
                        <p className="mt-1 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                          {entry.count}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {viewsReportType === 'bookings_by_category' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Bookings by Category</h2>
                  <div className="mt-5 space-y-3">
                    {filteredViewCategories.length === 0 && (
                      <p className="text-sm text-slate-500">No bookings match your search.</p>
                    )}
                    {filteredViewCategories.map((entry) => {
                      const maxCount = Math.max(1, ...filteredViewCategories.map((e) => e.count));
                      const widthPct = Math.max(4, Math.round((entry.count / maxCount) * 100));
                      return (
                        <div key={entry.category}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#0A1628]">{entry.category}</span>
                            <span className="font-mono text-slate-500 tabular-nums">{entry.count}</span>
                          </div>
                          <div className="mt-1 h-3 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#0E63B0]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'subscriptions' && (
            <div className="space-y-6">
              <div className="grid gap-4 lg:grid-cols-3">
                {(payload.subscriptionPlans ?? []).map((plan) => (
                  <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold text-[#0A1628]">{plan.name}</h2>
                      <span className="font-mono text-sm font-semibold text-[#0E63B0] tabular-nums">
                        {plan.priceCentsPerMonth === 0
                          ? 'Free'
                          : `${formatMoney(plan.priceCentsPerMonth)}/mo`}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {plan.priceCentsPerYear === 0
                        ? 'Free forever'
                        : `${formatMoney(plan.priceCentsPerYear)} billed yearly`}
                    </p>
                    <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-center gap-2">
                          <Check className="size-3.5 text-[#0D9488]" />
                          <span>{feature}</span>
                        </li>
                      ))}
                      <li className="flex items-center gap-2">
                        <Users className="size-3.5 text-slate-400" />
                        <span>{plan.limits.staffCount} staff</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Layers className="size-3.5 text-slate-400" />
                        <span>{plan.limits.servicesCount} services</span>
                      </li>
                    </ul>
                  </div>
                ))}
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 p-5">
                  <h2 className="text-base font-semibold text-[#0A1628]">Provider Subscriptions</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Manage each provider studio&apos;s SaaS plan and billing status.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Provider</th>
                        <th className="px-5 py-3">Plan</th>
                        <th className="px-5 py-3">Cycle</th>
                        <th className="px-5 py-3">Renews</th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(payload.providerSubscriptions ?? []).map((subscription) => (
                        <tr key={subscription.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5 font-semibold text-[#0A1628]">
                            {subscription.providerBusinessName}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">{subscription.planName}</td>
                          <td className="px-5 py-3.5 text-xs capitalize text-slate-600">
                            {subscription.billingCycle}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-500">
                            {formatDateLabel(subscription.renewsAt.slice(0, 10))}
                          </td>
                          <td className="px-5 py-3.5">
                            <select
                              value={subscription.status}
                              onChange={(e) =>
                                void runAdminMutation(
                                  {
                                    action: 'update_subscription_status',
                                    subscriptionId: subscription.id,
                                    subscriptionStatus: e.target.value as SubscriptionStatus,
                                  },
                                  `${subscription.providerBusinessName} subscription → ${e.target.value}.`
                                )
                              }
                              className={`h-9 rounded-lg border px-2.5 text-xs font-semibold ${
                                subscription.status === 'active'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : subscription.status === 'suspended'
                                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                                    : 'border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              <option value="active">active</option>
                              <option value="suspended">suspended</option>
                              <option value="expired">expired</option>
                              <option value="cancelled">cancelled</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'audit-logs' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">Immutable Audit Trail</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Every sensitive administrative operation is recorded with the acting admin,
                    action, entity and timestamp.
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter by actor, action or entity…"
                    className="h-9 w-72 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">When</th>
                        <th className="px-5 py-3">Actor</th>
                        <th className="px-5 py-3">Action</th>
                        <th className="px-5 py-3">Entity</th>
                        <th className="px-5 py-3">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAuditLogs.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                            No audit events yet. Sensitive admin actions will appear here.
                          </td>
                        </tr>
                      )}
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-[#0A1628]">{log.actorName}</p>
                            <p className="text-xs text-slate-500">{log.actorRole}</p>
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-[#0E63B0]">
                            {log.action}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {log.entity}
                            {log.entityId && (
                              <span className="font-mono text-slate-400"> · {log.entityId}</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">{log.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-4 max-w-3xl">
              {payload.reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0A1628]">
                        {rev.customerName} → {rev.providerBusinessName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {rev.serviceName} ·{' '}
                        <span
                          className={
                            rev.status === 'published' ? 'text-[#0D9488]' : 'text-amber-600'
                          }
                        >
                          {rev.status}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminMutation(
                          {
                            action: 'moderate_review',
                            reviewId: rev.id,
                            reviewStatus: rev.status === 'published' ? 'flagged' : 'published',
                          },
                          'Review moderation updated.'
                        )
                      }
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      {rev.status === 'published' ? 'Flag / Hide' : 'Restore Published'}
                    </button>
                  </div>
                  <p className="mt-2 text-sm text-slate-700">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'blog' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-[#0A1628]">Blog Management</h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Create, edit, search, publish or remove articles shown on the public{' '}
                    <Link href="/blog" className="font-semibold text-[#0E63B0] hover:underline">
                      /blog
                    </Link>{' '}
                    pages.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/blog"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <Eye className="size-3.5" />
                    <span>View Blog</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => openBlogEditor()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                  >
                    <Plus className="size-3.5" />
                    <span>New Post</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Total Posts</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.blogs?.length ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Published</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {(payload.blogs ?? []).filter((post) => post.status !== 'draft').length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Drafts</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 tabular-nums">
                    {(payload.blogs ?? []).filter((post) => post.status === 'draft').length}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative w-full max-w-md">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={blogSearch}
                      onChange={(e) => setBlogSearch(e.target.value)}
                      placeholder="Search posts by title, slug, category, author or SEO keywords…"
                      aria-label="Search blog posts"
                      className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[#0E63B0]"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Showing {filteredBlogs.length} of {payload.blogs?.length ?? 0} posts
                  </p>
                </div>

                {filteredBlogs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <p className="text-sm font-semibold text-[#0A1628]">
                      {blogSearch.trim() ? 'No posts match your search.' : 'No blog posts yet.'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {blogSearch.trim()
                        ? 'Try a different title, slug or keyword.'
                        : 'Create your first article to start ranking on search engines.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="px-3 py-2">Post</th>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Published</th>
                          <th className="px-3 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredBlogs.map((post) => (
                          <tr key={post.id} className="border-b border-slate-100 last:border-0">
                            <td className="max-w-[340px] px-3 py-3">
                              <p className="font-semibold text-[#0A1628]">{post.title}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                /blog/{post.slug}
                              </p>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                                {post.summary}
                              </p>
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              <p className="font-medium text-[#0A1628]">{post.category}</p>
                              <p className="text-[11px] text-slate-400">{post.authorName}</p>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  post.status === 'draft'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {post.status === 'draft' ? 'Draft' : 'Published'}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {formatDateLabel((post.publishedAt || '').slice(0, 10))}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <a
                                  href={`/blog/${post.slug}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`View ${post.title}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                                >
                                  <Eye className="size-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => openBlogEditor(post)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-[#0A1628] hover:bg-slate-50"
                                >
                                  <Edit3 className="size-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBlogPost(post)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="size-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'live-support' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-[#0A1628]">Live Support</h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Tawk.to live chat widget on every page, plus the agent dashboard for answering
                    visitors.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenLiveChatWidget}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                  >
                    <MessageCircle className="size-3.5" />
                    <span>Open chat widget</span>
                  </button>
                  <a
                    href={
                      payload.liveSupportStatus?.dashboardUrl || 'https://dashboard.tawk.to/'
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <ExternalLink className="size-3.5" />
                    <span>Open tawk.to dashboard</span>
                  </a>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Chat widget</p>
                  <div className="mt-2 flex items-center gap-2">
                    <span
                      className={`size-2 rounded-full ${
                        liveSupportActive ? 'bg-[#0D9488]' : 'bg-slate-300'
                      }`}
                    />
                    <p className="text-sm font-semibold text-[#0A1628]">
                      {liveSupportActive
                        ? 'Live on every page'
                        : payload.liveSupportStatus?.enabled
                          ? 'Needs tawk.to IDs'
                          : 'Disabled'}
                    </p>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {liveSupportWidgetLoaded
                      ? 'Widget loaded in this browser'
                      : 'Widget not detected in this tab'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Property ID</p>
                  <p className="mt-2 truncate font-mono text-sm font-semibold text-[#0A1628]">
                    {payload.liveSupportStatus?.propertyId || 'Not set'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    First segment of the embed URL
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Widget ID</p>
                  <p className="mt-2 truncate font-mono text-sm font-semibold text-[#0A1628]">
                    {payload.liveSupportStatus?.widgetId || 'Not set'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">Usually default</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">Visitor prefill</p>
                  <p className="mt-2 text-sm font-semibold text-[#0A1628]">
                    {payload.liveSupportStatus?.prefillVisitor ? 'Name & email' : 'Anonymous'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Signed-in visitors are identified to agents
                  </p>
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveLiveSupportSettings();
                  }}
                  className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 xl:col-span-2"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Widget configuration
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Saved here first; <code className="font-mono">TAWKTO_*</code> environment
                      variables fill in any blank field.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                    <input
                      type="checkbox"
                      checked={liveSupportEnabled}
                      onChange={(e) => setLiveSupportEnabled(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="font-semibold text-[#0A1628]">
                        Enable live chat widget
                      </strong>
                      <span className="mt-0.5 block text-slate-500">
                        Shows the tawk.to chat bubble on public pages, auth screens and every
                        dashboard.
                      </span>
                    </span>
                  </label>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Property ID
                    </label>
                    <input
                      type="text"
                      value={liveSupportPropertyId}
                      onChange={(e) => setLiveSupportPropertyId(e.target.value)}
                      placeholder="57d436eacccb3b470cdd26a6"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Widget ID</label>
                    <input
                      type="text"
                      value={liveSupportWidgetId}
                      onChange={(e) => setLiveSupportWidgetId(e.target.value)}
                      placeholder="default"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Second segment of the embed URL — usually <code className="font-mono">default</code>.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                    <input
                      type="checkbox"
                      checked={liveSupportPrefillVisitor}
                      onChange={(e) => setLiveSupportPrefillVisitor(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="font-semibold text-[#0A1628]">
                        Prefill signed-in visitor details
                      </strong>
                      <span className="mt-0.5 block text-slate-500">
                        Sends the account name and email to the chat widget so agents know who
                        they are talking to.
                      </span>
                    </span>
                  </label>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Agent dashboard URL
                    </label>
                    <input
                      type="url"
                      value={liveSupportDashboardUrl}
                      onChange={(e) => setLiveSupportDashboardUrl(e.target.value)}
                      placeholder="https://dashboard.tawk.to/"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Embedded on the right. Paste a property inbox URL to jump straight to your
                      chats.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#0A1628]">Embed URL</p>
                      <button
                        type="button"
                        onClick={() => void handleCopyLiveSupportSnippet()}
                        disabled={!liveSupportSnippet}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
                      >
                        {liveSupportCopied ? (
                          <Check className="size-3.5 text-[#0D9488]" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                        <span>{liveSupportCopied ? 'Copied' : 'Copy snippet'}</span>
                      </button>
                    </div>
                    <p className="mt-1 break-all font-mono text-[11px] text-slate-600">
                      {liveSupportEmbedUrl || 'Set a Property ID to generate the embed URL.'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Toggling and prefill changes apply immediately; changing the IDs takes effect
                      on the next page load.
                    </p>
                  </div>

                  {payload.liveSupportStatus?.source === 'environment' && (
                    <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                      Some values are coming from <code className="font-mono">TAWKTO_*</code>{' '}
                      environment variables. Values saved here win; clear the console field to fall
                      back to the environment.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      Save live support settings
                    </button>
                  </div>
                </form>

                <section className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#0A1628]">
                        Agent dashboard
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Answer live chats from tawk.to. The dashboard needs your tawk.to agent
                        login; if the frame stays blank, open it in a new tab.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setLiveSupportDashboardKey((key) => key + 1)}
                        aria-label="Reload tawk.to dashboard"
                        className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        <RefreshCw className="size-3.5" />
                      </button>
                      <a
                        href={
                          payload.liveSupportStatus?.dashboardUrl || 'https://dashboard.tawk.to/'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                      >
                        <ExternalLink className="size-3.5" />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>
                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    <iframe
                      key={`${payload.liveSupportStatus?.dashboardUrl ?? ''}-${liveSupportDashboardKey}`}
                      title="Tawk.to live support dashboard"
                      src={
                        payload.liveSupportStatus?.dashboardUrl || 'https://dashboard.tawk.to/'
                      }
                      className="h-[720px] w-full"
                      allow="clipboard-read; clipboard-write; microphone; camera"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>
                  <p className="mt-3 text-[11px] text-slate-500">
                    Tip: to go straight to your property inbox, sign in at dashboard.tawk.to, copy
                    the inbox URL and paste it into Agent dashboard URL.
                  </p>
                </section>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-[#0A1628]">
                  Where to find your tawk.to IDs
                </h3>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-slate-600">
                  <li>
                    Sign in at <span className="font-mono">dashboard.tawk.to</span> and open{' '}
                    <strong className="font-semibold text-[#0A1628]">
                      Administration → Channels → Chat Widget
                    </strong>
                    .
                  </li>
                  <li>Open the Widget Code tab.</li>
                  <li>
                    Copy the two segments of{' '}
                    <span className="font-mono">embed.tawk.to/&lt;Property ID&gt;/&lt;Widget ID&gt;</span>{' '}
                    into the fields on the left.
                  </li>
                </ol>
              </section>
            </div>
          )}

          {activeTab === 'seo' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-[#0A1628]">SEO &amp; Social Media</h1>
                  <p className="mt-1 text-sm text-slate-500">
                    Manage search engine metadata, sitemap.xml, robots.txt and the social buttons
                    shown in the site footer.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <span>robots.txt</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <span>sitemap.xml</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                  <a
                    href="/site.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    <span>site.xml</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <form
                  onSubmit={(e) => void handleSaveSeoSettings(e)}
                  className="space-y-5 rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Search engine metadata
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Used for page titles, meta descriptions, Open Graph and X/Twitter cards across
                      the site.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Site title
                    </label>
                    <input
                      type="text"
                      value={seoSiteTitle}
                      onChange={(e) => setSeoSiteTitle(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Meta description
                    </label>
                    <textarea
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                      rows={3}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Aim for 140–160 characters. Shown in Google results and social previews.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Keywords (comma separated)
                    </label>
                    <input
                      type="text"
                      value={seoKeywords}
                      onChange={(e) => setSeoKeywords(e.target.value)}
                      placeholder="local services, appointment booking, salon"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Canonical site URL
                      </label>
                      <input
                        type="url"
                        value={seoSiteUrl}
                        onChange={(e) => setSeoSiteUrl(e.target.value)}
                        placeholder="https://reserveme.org"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Social share image URL
                      </label>
                      <input
                        type="text"
                        value={seoOgImageUrl}
                        onChange={(e) => setSeoOgImageUrl(e.target.value)}
                        placeholder="/assets/aistudio/logo_f7b24cd0.png"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        X / Twitter handle
                      </label>
                      <input
                        type="text"
                        value={seoTwitterHandle}
                        onChange={(e) => setSeoTwitterHandle(e.target.value)}
                        placeholder="@reserveme"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Google Search Console verification code
                      </label>
                      <input
                        type="text"
                        value={seoGoogleVerification}
                        onChange={(e) => setSeoGoogleVerification(e.target.value)}
                        placeholder="google-site-verification value"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-600">
                        Bing Webmaster Tools verification code
                      </label>
                      <input
                        type="text"
                        value={seoBingVerification}
                        onChange={(e) => setSeoBingVerification(e.target.value)}
                        placeholder="msvalidate.01 value"
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-[#0A1628]">
                      Sitemap (/sitemap.xml &amp; /site.xml)
                    </p>
                    {[
                      {
                        checked: seoSitemapIncludeStaticPages,
                        set: setSeoSitemapIncludeStaticPages,
                        label: 'Include static pages (home, find-pro, book, blog, industries…)',
                      },
                      {
                        checked: seoSitemapIncludeProviders,
                        set: setSeoSitemapIncludeProviders,
                        label: 'Include listed professional profiles',
                      },
                      {
                        checked: seoSitemapIncludeBlog,
                        set: setSeoSitemapIncludeBlog,
                        label: 'Include published blog articles',
                      },
                    ].map((option) => (
                      <label key={option.label} className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={option.checked}
                          onChange={(e) => option.set(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>{option.label}</span>
                      </label>
                    ))}
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Default change frequency
                        </label>
                        <select
                          value={seoSitemapChangeFrequency}
                          onChange={(e) => setSeoSitemapChangeFrequency(e.target.value)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                        >
                          {['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'].map(
                            (freq) => (
                              <option key={freq} value={freq}>
                                {freq}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Default priority (0–1)
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          max={1}
                          value={seoSitemapPriority}
                          onChange={(e) => setSeoSitemapPriority(e.target.value)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-[#0A1628]">robots.txt</p>
                    <label className="flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={seoIndexingEnabled}
                        onChange={(e) => setSeoIndexingEnabled(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="font-semibold text-[#0A1628]">
                          Allow search engines to index this site
                        </strong>
                        <span className="mt-0.5 block text-slate-500">
                          When off, robots.txt blocks all crawlers and pages send noindex.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={seoAllowAiCrawlers}
                        onChange={(e) => setSeoAllowAiCrawlers(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="font-semibold text-[#0A1628]">
                          Allow AI answer crawlers
                        </strong>
                        <span className="mt-0.5 block text-slate-500">
                          GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot and others.
                        </span>
                      </span>
                    </label>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Disallowed paths (one per line)
                      </label>
                      <textarea
                        value={seoDisallowPaths}
                        onChange={(e) => setSeoDisallowPaths(e.target.value)}
                        rows={5}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Extra robots.txt lines (appended verbatim)
                      </label>
                      <textarea
                        value={seoRobotsExtraLines}
                        onChange={(e) => setSeoRobotsExtraLines(e.target.value)}
                        rows={3}
                        placeholder={'User-agent: BadBot\nDisallow: /'}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      Save SEO settings
                    </button>
                  </div>
                </form>

                <div className="space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Live SEO files
                    </h2>
                    <p className="text-xs text-slate-500">
                      Changes saved above apply immediately — no redeploy needed.
                    </p>
                    <div className="grid gap-2 text-xs">
                      {[
                        {
                          href: '/robots.txt',
                          label: 'robots.txt',
                          hint: 'Crawler rules built from the settings on the left.',
                        },
                        {
                          href: '/sitemap.xml',
                          label: 'sitemap.xml',
                          hint: 'Standard XML sitemap for Google, Bing and other search engines.',
                        },
                        {
                          href: '/site.xml',
                          label: 'site.xml',
                          hint: 'Alternate sitemap with the same entries.',
                        },
                        {
                          href: '/llms.txt',
                          label: 'llms.txt',
                          hint: 'Plain-text summary for AI crawlers and assistants.',
                        },
                      ].map((file) => (
                        <a
                          key={file.href}
                          href={file.href}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50"
                        >
                          <span>
                            <span className="block font-mono font-semibold text-[#0A1628]">
                              {file.label}
                            </span>
                            <span className="block text-[11px] text-slate-500">{file.hint}</span>
                          </span>
                          <ExternalLink className="size-3.5 shrink-0 text-[#0E63B0]" />
                        </a>
                      ))}
                    </div>
                  </section>

                  <form
                    onSubmit={(e) => void handleSaveSocialLinks(e)}
                    className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <h2 className="text-base font-semibold text-[#0A1628]">
                        Social media links
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Shown as buttons in the site footer. Leave a field blank to hide that
                        button. Bare domains like <code className="font-mono">facebook.com/reserveme</code>{' '}
                        are accepted.
                      </p>
                    </div>
                    {[
                      { label: 'YouTube', value: socialYoutube, set: setSocialYoutube, placeholder: 'https://youtube.com/@reserveme' },
                      { label: 'Facebook', value: socialFacebook, set: setSocialFacebook, placeholder: 'https://facebook.com/reserveme' },
                      { label: 'X (Twitter)', value: socialX, set: setSocialX, placeholder: 'https://x.com/reserveme' },
                      { label: 'TikTok', value: socialTiktok, set: setSocialTiktok, placeholder: 'https://tiktok.com/@reserveme' },
                      { label: 'Instagram', value: socialInstagram, set: setSocialInstagram, placeholder: 'https://instagram.com/reserveme' },
                    ].map((field) => (
                      <div key={field.label}>
                        <label className="block text-xs font-semibold text-slate-600">
                          {field.label}
                        </label>
                        <input
                          type="text"
                          value={field.value}
                          onChange={(e) => field.set(e.target.value)}
                          placeholder={field.placeholder}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                      >
                        Save social links
                      </button>
                    </div>
                  </form>

                  <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Free tools to boost SEO
                    </h2>
                    <p className="text-xs text-slate-500">
                      Submit the sitemap and verify the site with these free webmaster tools — the
                      verification meta tags are managed above.
                    </p>
                    <div className="grid gap-2 text-xs">
                      {[
                        { href: 'https://search.google.com/search-console', label: 'Google Search Console' },
                        { href: 'https://www.bing.com/webmasters', label: 'Bing Webmaster Tools' },
                        { href: 'https://pagespeed.web.dev/', label: 'PageSpeed Insights' },
                        { href: 'https://search.google.com/test/rich-results', label: 'Rich Results Test' },
                        { href: 'https://validator.schema.org/', label: 'Schema Markup Validator' },
                      ].map((tool) => (
                        <a
                          key={tool.href}
                          href={tool.href}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E63B0] hover:underline"
                        >
                          <span>{tool.label}</span>
                          <ExternalLink className="size-3.5" />
                        </a>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5">
                {[
                  { id: 'fees' as const, label: 'Tax, Currency & Fees', icon: SlidersHorizontal },
                  { id: 'payments' as const, label: 'Payment Methods', icon: CreditCard },
                  { id: 'units' as const, label: 'Units', icon: Ruler },
                  { id: 'countries' as const, label: 'Countries to Serve', icon: Globe2 },
                  { id: 'locations' as const, label: 'Local Addresses', icon: MapPin },
                  { id: 'security' as const, label: 'Security & 2FA', icon: ShieldCheck },
                  { id: 'verification' as const, label: 'Customer Verification', icon: BadgeCheck },
                  { id: 'sms' as const, label: 'SMS & OTP', icon: MessageCircle },
                  { id: 'whatsapp' as const, label: 'WhatsApp', icon: MessageSquareWarning },
                  { id: 'map' as const, label: 'Map Setup', icon: MapPin },
                  { id: 'mobile' as const, label: 'Mobile App', icon: Smartphone },
                ].map((sub) => {
                  const Icon = sub.icon;
                  const active = settingsSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        setSettingsSubTab(sub.id);
                        if (sub.id === 'mobile') void loadMobileConfig();
                      }}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                        active ? 'bg-[#0E63B0] text-white' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="size-3.5" />
                      <span>{sub.label}</span>
                    </button>
                  );
                })}
              </div>

              {settingsSubTab === 'fees' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAdminMutation(
                      {
                        action: 'update_settings',
                        taxPercent: Number(taxDraft),
                        bookingLeadHours: Number(leadDraft),
                        defaultCurrency: defaultCurrencyDraft,
                        defaultPlatformFeeCents: Math.round(Number(defaultFeeDraft || 0) * 100),
                        maxGalleryImagesPerPro: Number(galleryCapDraft || 6),
                        whatsappSenderNumber: whatsappSenderDraft,
                      },
                      'Tax, currency, platform charge & notification settings saved.'
                    );
                  }}
                  className="space-y-5 rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Tax, Default Currency, Platform Fee &amp; Notifications
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Platform-wide defaults. Individual countries can override tax and platform fee
                      in the Countries to Serve tab.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Default Tax Rate (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={taxDraft}
                        onChange={(e) => setTaxDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Lead Time (hrs)</label>
                      <input
                        type="number"
                        value={leadDraft}
                        onChange={(e) => setLeadDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Default Currency</label>
                      <select
                        value={defaultCurrencyDraft}
                        onChange={(e) => setDefaultCurrencyDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm"
                      >
                        {Array.from(
                          new Map(
                            (payload.settings.servedCountries ?? [])
                              .filter((country) => country.enabled)
                              .map((country) => [
                                country.currency,
                                `${country.currency} (${country.currencySymbol}) — ${country.name}`,
                              ])
                          ).entries()
                        ).map(([code, label]) => (
                          <option key={code} value={code}>
                            {label}
                          </option>
                        ))}
                        {defaultCurrencyDraft &&
                          !(payload.settings.servedCountries ?? []).some(
                            (country) => country.currency === defaultCurrencyDraft
                          ) && (
                            <option value={defaultCurrencyDraft}>
                              {defaultCurrencyDraft} (not served)
                            </option>
                          )}
                      </select>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Only currencies from enabled served countries are listed.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Default Platform Charge
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={defaultFeeDraft}
                        onChange={(e) => setDefaultFeeDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Gallery Image Cap / Pro
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={galleryCapDraft}
                        onChange={(e) => setGalleryCapDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        WhatsApp Sender #
                      </label>
                      <input
                        type="text"
                        value={whatsappSenderDraft}
                        onChange={(e) => setWhatsappSenderDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Notification &amp; Automation Setup
                    </p>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.emailRemindersEnabled}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            emailRemindersEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>Email appointment confirmations &amp; alerts (application SMTP)</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.whatsappEnabled}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            whatsappEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>WhatsApp queue &amp; wait-time notifications</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.smsRemindersEnabled}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            smsRemindersEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>SMS reminders</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.autoNotifyNextQueue}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            autoNotifyNextQueue: e.target.checked,
                          })
                        }
                      />
                      <span>Auto-notify next queued customer on POS checkout completion</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.autoApproveProviders}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            autoApproveProviders: e.target.checked,
                          })
                        }
                      />
                      <span>Auto-verify admin-provisioned professionals</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                  >
                    Save Tax &amp; Fee Settings
                  </button>
                </form>
              )}

              {settingsSubTab === 'payments' && (
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Payment Methods</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Enable or disable payment methods available across studios and ReserveMe Wallet.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['card', 'wallet', 'cash', 'apple_pay', 'upi', 'hsa', 'invoice'].map((pm) => {
                      const enabled = (payload.settings.availablePaymentMethods ?? []).includes(pm);
                      return (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => {
                            const current = new Set(payload.settings.availablePaymentMethods ?? []);
                            if (enabled && current.size > 1) {
                              current.delete(pm);
                            } else {
                              current.add(pm);
                            }
                            void runAdminMutation(
                              {
                                action: 'update_settings',
                                availablePaymentMethods: Array.from(current),
                              },
                              'Global payment methods updated.'
                            );
                          }}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-semibold capitalize transition-colors ${
                            enabled
                              ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          {pm.replace('_', ' ')} {enabled ? '✓' : ''}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {settingsSubTab === 'units' && (
                <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Display Units</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      How distances, times and money are rendered across the marketplace.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Distance Unit</label>
                      <select
                        value={payload.settings.units?.distanceUnit ?? 'km'}
                        onChange={(e) =>
                          void runAdminMutation(
                            { action: 'update_units', distanceUnit: e.target.value },
                            'Distance unit updated.'
                          )
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                      >
                        <option value="km">Kilometres (km)</option>
                        <option value="mi">Miles (mi)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Time Format</label>
                      <select
                        value={payload.settings.units?.timeFormat ?? '12h'}
                        onChange={(e) =>
                          void runAdminMutation(
                            { action: 'update_units', timeFormat: e.target.value },
                            'Time format updated.'
                          )
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                      >
                        <option value="12h">12-hour (2:30 PM)</option>
                        <option value="24h">24-hour (14:30)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Currency Display</label>
                      <select
                        value={payload.settings.units?.currencyDisplay ?? 'symbol'}
                        onChange={(e) =>
                          void runAdminMutation(
                            { action: 'update_units', currencyDisplay: e.target.value },
                            'Currency display updated.'
                          )
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                      >
                        <option value="symbol">Symbol (₹1,200)</option>
                        <option value="code">Currency code (INR 1,200)</option>
                      </select>
                    </div>
                  </div>
                </section>
              )}

              {settingsSubTab === 'countries' && (
                <div className="space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-[#0A1628]">Countries to Serve</h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          Only enabled countries appear in the registration form. Each country maps to
                          a currency (auto-applied at signup), tax rate and platform fee.
                        </p>
                      </div>
                      <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-[#0E63B0]">
                        {(payload.settings.servedCountries ?? []).filter((c) => c.enabled).length}{' '}
                        active
                      </span>
                    </div>

                    <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5">Country</th>
                            <th className="px-4 py-2.5">Code</th>
                            <th className="px-4 py-2.5">Currency</th>
                            <th className="px-4 py-2.5">Dial</th>
                            <th className="px-4 py-2.5">Tax %</th>
                            <th className="px-4 py-2.5">Platform Fee</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(payload.settings.servedCountries ?? []).map((country) => (
                            <tr key={country.code} className="hover:bg-slate-50/70">
                              <td className="px-4 py-2.5 font-semibold text-[#0A1628]">
                                {country.name}
                                {country.isDefault && (
                                  <span className="ml-2 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    default
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-600">{country.code}</td>
                              <td className="px-4 py-2.5 font-mono text-slate-600">
                                {country.currency} {country.currencySymbol}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-500">
                                {country.dialCode || '—'}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-600">
                                {country.taxPercent}%
                              </td>
                              <td className="px-4 py-2.5 font-mono text-slate-600">
                                {(country.platformFeeCents / 100).toFixed(2)}
                              </td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={
                                    country.enabled
                                      ? 'font-semibold text-[#0D9488]'
                                      : 'font-semibold text-slate-400'
                                  }
                                >
                                  {country.enabled ? 'Enabled' : 'Disabled'}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void runAdminMutation(
                                        {
                                          action: 'update_served_country',
                                          countryCode: country.code,
                                          countryEnabled: !country.enabled,
                                        },
                                        `${country.name} ${country.enabled ? 'disabled' : 'enabled'}.`
                                      )
                                    }
                                    className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-[#0A1628] hover:bg-slate-50"
                                  >
                                    {country.enabled ? 'Disable' : 'Enable'}
                                  </button>
                                  {!country.isDefault && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runAdminMutation(
                                          {
                                            action: 'set_default_country',
                                            countryCode: country.code,
                                          },
                                          `${country.name} set as default market.`
                                        )
                                      }
                                      className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-[#0E63B0] hover:bg-sky-50"
                                    >
                                      Make default
                                    </button>
                                  )}
                                  {!country.isDefault && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void runAdminMutation(
                                          {
                                            action: 'remove_served_country',
                                            countryCode: country.code,
                                          },
                                          `${country.name} removed from served countries.`
                                        )
                                      }
                                      aria-label={`Remove ${country.name}`}
                                      className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <Trash2 className="size-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAdminMutation(
                        {
                          action: 'add_served_country',
                          countryCode: newCountryCode,
                          countryName: newCountryName,
                          countryCurrency: newCountryCurrency,
                          countryCurrencySymbol: newCountrySymbol,
                          countryDialCode: newCountryDial,
                          countryTimezone: newCountryTimezone,
                          countryTaxPercent: Number(newCountryTax || 0),
                          countryPlatformFeeCents: Math.round(Number(newCountryFee || 0) * 100),
                        },
                        `${newCountryName || 'Country'} added to served countries.`
                      ).then((res) => {
                        if (res) {
                          setNewCountryCode('');
                          setNewCountryName('');
                          setNewCountryCurrency('');
                          setNewCountrySymbol('');
                          setNewCountryDial('');
                          setNewCountryTimezone('');
                        }
                      });
                    }}
                    className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
                  >
                    <div>
                      <h2 className="text-base font-semibold text-[#0A1628]">Add a Country</h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Add a new market later without code changes. It becomes available in the
                        registration country list immediately.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">ISO Code</label>
                        <input
                          type="text"
                          required
                          maxLength={2}
                          value={newCountryCode}
                          onChange={(e) => setNewCountryCode(e.target.value.toUpperCase())}
                          placeholder="LK"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Country Name</label>
                        <input
                          type="text"
                          required
                          value={newCountryName}
                          onChange={(e) => setNewCountryName(e.target.value)}
                          placeholder="Sri Lanka"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Currency</label>
                        <input
                          type="text"
                          required
                          maxLength={3}
                          value={newCountryCurrency}
                          onChange={(e) => setNewCountryCurrency(e.target.value.toUpperCase())}
                          placeholder="LKR"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Symbol</label>
                        <input
                          type="text"
                          value={newCountrySymbol}
                          onChange={(e) => setNewCountrySymbol(e.target.value)}
                          placeholder="Rs"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Dial Code</label>
                        <input
                          type="text"
                          value={newCountryDial}
                          onChange={(e) => setNewCountryDial(e.target.value)}
                          placeholder="+94"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Timezone</label>
                        <input
                          type="text"
                          value={newCountryTimezone}
                          onChange={(e) => setNewCountryTimezone(e.target.value)}
                          placeholder="Asia/Colombo"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Tax %</label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          value={newCountryTax}
                          onChange={(e) => setNewCountryTax(e.target.value)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Platform Fee</label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={newCountryFee}
                          onChange={(e) => setNewCountryFee(e.target.value)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      <Plus className="size-3.5" />
                      <span>Add Country</span>
                    </button>
                  </form>
                </div>
              )}

              {settingsSubTab === 'locations' && (
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                      <MapPin className="size-4 text-[#0E63B0]" />
                      <span>Local Address Registry (Country → State → District → Landmark)</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Powers cascading location dropdowns in Find a Pro search and Professional Studio
                      profiles.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAdminMutation(
                        {
                          action: 'add_local_address',
                          country: addrCountry,
                          state: addrState,
                          district: addrDistrict,
                          landmark: addrLandmark,
                        },
                        'Local address hierarchy added.'
                      ).then((res) => {
                        if (res) {
                          setAddrLandmark('');
                        }
                      });
                    }}
                    className="mt-4 grid gap-3 sm:grid-cols-5"
                  >
                    <input
                      type="text"
                      required
                      value={addrCountry}
                      onChange={(e) => setAddrCountry(e.target.value)}
                      placeholder="Country (e.g. India)"
                      className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      placeholder="State (e.g. Bagmati)"
                      className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={addrDistrict}
                      onChange={(e) => setAddrDistrict(e.target.value)}
                      placeholder="District / City (e.g. Kathmandu)"
                      className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={addrLandmark}
                      onChange={(e) => setAddrLandmark(e.target.value)}
                      placeholder="Landmark / Area (e.g. New Baneshwar)"
                      className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      <Plus className="size-3.5" />
                      <span>Add Address</span>
                    </button>
                  </form>

                  <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Country</th>
                          <th className="px-4 py-2.5">State</th>
                          <th className="px-4 py-2.5">District</th>
                          <th className="px-4 py-2.5">Landmark</th>
                          <th className="px-4 py-2.5 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payload.localAddresses.map((loc) => (
                          <tr key={loc.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-[#0A1628]">{loc.country}</td>
                            <td className="px-4 py-2.5 text-slate-600">{loc.state}</td>
                            <td className="px-4 py-2.5 text-slate-600">{loc.district}</td>
                            <td className="px-4 py-2.5 font-semibold text-[#0E63B0]">{loc.landmark}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  void runAdminMutation(
                                    { action: 'remove_local_address', localAddressId: loc.id },
                                    'Address removed.'
                                  )
                                }
                                aria-label={`Remove ${loc.landmark}`}
                                className="inline-flex items-center text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {settingsSubTab === 'mobile' && (
                <div className="max-w-4xl space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                          <Smartphone className="size-4 text-[#0E63B0]" />
                          <span>Mobile App API Access</span>
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          Enable a dedicated, key-protected REST API for the ReserveMe mobile app at{' '}
                          <code className="rounded bg-slate-100 px-1">/api/mobile/v1</code>. Requests
                          must send the generated key in the <code className="rounded bg-slate-100 px-1">x-api-key</code>{' '}
                          header; signed-in calls also send the user token as{' '}
                          <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;token&gt;</code>.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payload.mobileStatus?.enabled
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {payload.mobileStatus?.enabled ? 'Mobile access on' : 'Mobile access off'}
                      </span>
                    </div>

                    {mobileError && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        {mobileError}
                      </p>
                    )}

                    {mobileConfig?.managedByEnv && (
                      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                        <strong className="font-semibold">Managed by environment.</strong>{' '}
                        <code className="rounded bg-white/70 px-1">MOBILE_API_KEY</code> is set on the
                        server, so this key wins over anything saved here. Rotate it by changing the
                        environment variable and redeploying;{' '}
                        <code className="rounded bg-white/70 px-1">MOBILE_ACCESS_ENABLED=false</code>{' '}
                        switches mobile access off.
                      </p>
                    )}

                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                      <input
                        type="checkbox"
                        checked={Boolean(mobileConfig?.enabled ?? payload.mobileStatus?.enabled)}
                        disabled={mobileBusy}
                        onChange={(e) =>
                          void runMobileAction(
                            e.target.checked ? 'enable' : 'disable',
                            e.target.checked ? 'Mobile access enabled.' : 'Mobile access disabled.'
                          )
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="font-semibold text-[#0A1628]">
                          Allow the mobile app to communicate with this application
                        </strong>
                        <span className="mt-0.5 block text-slate-500">
                          When off, every <code className="rounded bg-slate-100 px-1">/api/mobile/v1</code>{' '}
                          request is rejected with 503. Web sessions are unaffected.
                        </span>
                      </span>
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">API base URL</label>
                        <div className="mt-1 flex gap-2">
                          <input
                            readOnly
                            value={mobileConfig?.apiBaseUrl ?? '/api/mobile/v1'}
                            className="h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-600"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void copyMobileValue(
                                mobileConfig?.apiBaseUrl ?? '',
                                'url'
                              )
                            }
                            disabled={!mobileConfig}
                            className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Copy className="size-3.5" />
                            {mobileCopied === 'url' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          API authentication key
                        </label>
                        <div className="mt-1 flex gap-2">
                          <input
                            readOnly
                            value={
                              mobileConfig?.apiKey ||
                              (payload.mobileStatus?.keyConfigured
                                ? '•••••••••••••••• (open this tab as an admin to reveal)'
                                : 'No key generated yet')
                            }
                            className="h-10 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-600"
                          />
                          <button
                            type="button"
                            onClick={() => void copyMobileValue(mobileConfig?.apiKey ?? '', 'key')}
                            disabled={!mobileConfig?.apiKey}
                            className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Copy className="size-3.5" />
                            {mobileCopied === 'key' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {mobileConfig?.keyCreatedAt
                            ? `Generated ${new Date(mobileConfig.keyCreatedAt).toLocaleString()}`
                            : 'Generate a key to allow the mobile app to authenticate.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void runMobileAction('generate', 'New mobile API key generated.')}
                        disabled={mobileBusy}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60"
                      >
                        <KeyRound className="size-3.5" />
                        <span>
                          {payload.mobileStatus?.keyConfigured ? 'Rotate key' : 'Generate API key'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void runMobileAction('revoke', 'Mobile API key revoked.')}
                        disabled={mobileBusy || !payload.mobileStatus?.keyConfigured}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 px-4 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="size-3.5" />
                        <span>Revoke key</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadMobileConfig()}
                        disabled={mobileBusy}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className="size-3.5" />
                        <span>Refresh</span>
                      </button>
                    </div>

                    <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-slate-400">Requests (this server)</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">
                          {mobileConfig?.usage.requests ?? 0}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Last request</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">
                          {mobileConfig?.usage.lastUsedAt
                            ? new Date(mobileConfig.usage.lastUsedAt).toLocaleString()
                            : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Last endpoint</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#0A1628]">
                          {mobileConfig?.usage.lastEndpoint ?? '—'}
                        </p>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="text-sm font-semibold text-[#0A1628]">Available endpoints</h3>
                    <ul className="mt-3 space-y-1.5 font-mono text-[11px] text-slate-600">
                      <li><span className="text-emerald-700">GET</span> /api/mobile/v1/health — connectivity probe</li>
                      <li><span className="text-emerald-700">GET</span> /api/mobile/v1/providers — search, filters, services</li>
                      <li><span className="text-emerald-700">GET</span> /api/mobile/v1/providers/&lt;id&gt; — detail, reviews, slots, contact links</li>
                      <li><span className="text-amber-700">POST</span> /api/mobile/v1/auth/login — issue user token</li>
                      <li><span className="text-emerald-700">GET</span> /api/mobile/v1/me — profile + verification</li>
                      <li><span className="text-sky-700">PATCH</span> /api/mobile/v1/me — update profile</li>
                      <li><span className="text-amber-700">POST</span> /api/mobile/v1/me/avatar — profile photo</li>
                      <li><span className="text-amber-700">POST</span> /api/mobile/v1/me/password — change password</li>
                      <li><span className="text-amber-700">POST</span> /api/mobile/v1/me/payment-methods — add / set default / remove</li>
                      <li><span className="text-emerald-700">GET</span> /api/mobile/v1/bookings — my bookings</li>
                      <li><span className="text-amber-700">POST</span> /api/mobile/v1/bookings — create booking</li>
                      <li><span className="text-sky-700">PATCH</span> /api/mobile/v1/bookings — cancel booking</li>
                    </ul>
                    <p className="mt-3 text-[11px] text-slate-500">
                      Full request/response reference: <code className="rounded bg-slate-100 px-1">mobile api Guide.md</code>.
                    </p>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0A1628]">
                          <Download className="size-4 text-[#0E63B0]" />
                          <span>Android app download (website footer)</span>
                        </h3>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          Upload the signed <code className="rounded bg-slate-100 px-1">.apk</code> and the footer
                          shows an Android download button that serves it straight from this server.
                          Only the file path is saved in the database.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payload.mobileApp?.available
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {payload.mobileApp?.available ? 'Published' : 'No build'}
                      </span>
                    </div>

                    {apkError && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        {apkError}
                      </p>
                    )}
                    {apkNotice && (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                        {apkNotice}
                      </p>
                    )}

                    {payload.mobileApp?.available ? (
                      <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-slate-400">File</p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-[#0A1628]">
                            {payload.mobileApp.fileName}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Size</p>
                          <p className="mt-0.5 font-semibold text-[#0A1628]">
                            {(payload.mobileApp.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Published</p>
                          <p className="mt-0.5 font-semibold text-[#0A1628]">
                            {payload.mobileApp.uploadedAt
                              ? new Date(payload.mobileApp.uploadedAt).toLocaleString()
                              : '—'}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
                      <label className="block text-xs font-semibold text-slate-600">
                        APK file
                        <input
                          type="file"
                          accept=".apk,application/vnd.android.package-archive"
                          disabled={apkBusy}
                          onChange={(e) => void handleUploadAndroidBuild(e.target.files?.[0] ?? null)}
                          className="mt-1 block w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-[#0A1628] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-slate-600">
                        Version label (optional)
                        <input
                          value={apkVersion}
                          onChange={(e) => setApkVersion(e.target.value)}
                          placeholder="1.0.0"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href="/download/android"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                      >
                        <Download className="size-3.5" />
                        <span>Test download</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleRemoveAndroidBuild()}
                        disabled={apkBusy || !payload.mobileApp?.available}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 px-4 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Remove build</span>
                      </button>
                      {apkBusy ? <span className="text-xs text-slate-500">Uploading…</span> : null}
                    </div>
                  </section>
                </div>
              )}

              {settingsSubTab === 'map' && (
                <div className="max-w-4xl space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                          <MapPin className="size-4 text-[#0E63B0]" />
                          <span>Map Setup</span>
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          The specialists map runs on free OpenStreetMap tiles (Leaflet) — no API
                          key or billing account needed. Turning it off hides the map, map pins and
                          “Locate on Map” links — search, filters, directory cards and booking keep
                          working.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payload.settings.mapEnabled !== false
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {payload.settings.mapEnabled !== false ? 'Map enabled' : 'Map disabled'}
                      </span>
                    </div>

                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                      <input
                        type="checkbox"
                        checked={payload.settings.mapEnabled !== false}
                        onChange={(e) =>
                          void runAdminMutation(
                            { action: 'update_settings', mapEnabled: e.target.checked },
                            e.target.checked
                              ? 'Map features enabled.'
                              : 'Map features disabled. Search and filters remain available.'
                          )
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="font-semibold text-[#0A1628]">
                          Enable the specialists map for the marketplace
                        </strong>
                        <span className="mt-0.5 block text-slate-500">
                          Applies immediately to the public map, provider pages and the professional
                          cockpit GPS panel.
                        </span>
                      </span>
                    </label>

                    <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                      <div>
                        <p className="text-slate-400">Provider</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">OpenStreetMap (free)</p>
                      </div>
                      <div>
                        <p className="text-slate-400">API key</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">Not required</p>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {settingsSubTab === 'sms' && (
                <div className="max-w-4xl space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                          <MessageCircle className="size-4 text-[#0E63B0]" />
                          <span>Aakash SMS (Nepal)</span>
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          Mobile OTP verification and notification SMS are delivered through the
                          Aakash SMS v4 API. Get the auth token from your Aakash SMS dashboard and
                          paste it below (or set AAKASH_SMS_AUTH_TOKEN in .env).
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payload.smsStatus.configured
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {payload.smsStatus.configured ? 'SMS ready' : 'Not configured'}
                      </span>
                    </div>

                    <div className="grid gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-slate-400">Gateway</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">Aakash SMS v4</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Token source</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">
                          {payload.smsStatus.tokenSource === 'custom'
                            ? 'Admin Console (custom)'
                            : payload.smsStatus.tokenSource === 'environment'
                              ? '.env variable'
                              : 'Not configured'}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Sender name</p>
                        <p className="mt-0.5 font-semibold text-[#0A1628]">
                          {payload.smsStatus.senderName || 'ReserveMe'}
                        </p>
                      </div>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveSmsSettings();
                      }}
                      className="space-y-4"
                    >
                      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                        <input
                          type="checkbox"
                          checked={smsEnabled}
                          onChange={(e) => setSmsEnabled(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          <strong className="font-semibold text-[#0A1628]">
                            Enable SMS for this platform
                          </strong>
                          <span className="mt-0.5 block text-slate-500">
                            Master switch. When off, no OTP or notification SMS is sent.
                          </span>
                        </span>
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Auth token
                          </label>
                          <input
                            type="password"
                            value={smsAuthToken}
                            onChange={(e) => setSmsAuthToken(e.target.value)}
                            placeholder={
                              payload.smsStatus.tokenConfigured
                                ? '•••••••• (unchanged)'
                                : 'Aakash SMS auth token'
                            }
                            autoComplete="new-password"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                          />
                          <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <input
                              type="checkbox"
                              checked={smsClearToken}
                              onChange={(e) => {
                                setSmsClearToken(e.target.checked);
                                if (e.target.checked) setSmsAuthToken('');
                              }}
                            />
                            Remove the saved token
                          </label>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Sender name
                          </label>
                          <input
                            type="text"
                            value={smsSenderName}
                            onChange={(e) => setSmsSenderName(e.target.value)}
                            placeholder="ReserveMe"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                          <input
                            type="checkbox"
                            checked={smsOtpEnabled}
                            onChange={(e) => setSmsOtpEnabled(e.target.checked)}
                            className="mt-0.5"
                          />
                          <span>
                            <strong className="font-semibold text-[#0A1628]">
                              Send mobile verification OTPs
                            </strong>
                            <span className="mt-0.5 block text-slate-500">
                              Required for customers to verify their phone before booking.
                            </span>
                          </span>
                        </label>
                        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                          <input
                            type="checkbox"
                            checked={smsNotificationsEnabled}
                            onChange={(e) => setSmsNotificationsEnabled(e.target.checked)}
                            className="mt-0.5"
                          />
                          <span>
                            <strong className="font-semibold text-[#0A1628]">
                              Send booking &amp; queue notification SMS
                            </strong>
                            <span className="mt-0.5 block text-slate-500">
                              Booking confirmations and queue alerts go out by SMS too.
                            </span>
                          </span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                      >
                        <Check className="size-3.5" />
                        <span>Save SMS Settings</span>
                      </button>
                    </form>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#0A1628]">Send a test SMS</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Sends one message through the saved Aakash SMS configuration. Use a
                        10-digit Nepali mobile number.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <input
                        type="tel"
                        value={smsTestTo}
                        onChange={(e) => setSmsTestTo(e.target.value)}
                        placeholder="98XXXXXXXX"
                        className="h-10 w-full max-w-xs rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleTestSms()}
                        disabled={smsTesting || !smsTestTo.trim()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-60"
                      >
                        <Send className="size-3.5" />
                        <span>{smsTesting ? 'Sending…' : 'Send test SMS'}</span>
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {settingsSubTab === 'whatsapp' && (
                <div className="max-w-4xl space-y-5">
                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                          <MessageCircle className="size-4 text-[#0E63B0]" />
                          <span>WhatsApp notifications</span>
                        </h2>
                        <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                          Order confirmations, queue position + average wait updates and marketing
                          broadcasts are all delivered over WhatsApp. Use the official{' '}
                          <strong className="font-semibold text-[#0A1628]">WhatsApp Cloud API</strong>{' '}
                          or forward to your own bridge/webhook.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          payload.whatsappStatus?.configured
                            ? 'bg-emerald-50 text-emerald-700'
                            : payload.whatsappStatus?.enabled
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {payload.whatsappStatus?.configured
                          ? 'WhatsApp ready'
                          : payload.whatsappStatus?.enabled
                            ? 'Needs credentials'
                            : 'Disabled'}
                      </span>
                    </div>

                    {/* Callback URL — copy this into Meta (or the bridge). */}
                    <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
                      <p className="text-[11px] font-semibold tracking-wide text-sky-900 uppercase">
                        Webhook callback URL (paste into Meta → WhatsApp → Configuration)
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-lg border border-sky-200 bg-white px-3 py-2 font-mono text-[11px] text-[#0A1628]">
                          {payload.whatsappStatus?.webhookCallbackUrl ??
                            'https://your-domain/api/whatsapp/webhook'}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            void copyMobileValue(
                              payload.whatsappStatus?.webhookCallbackUrl ?? '',
                              'url'
                            )
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                        >
                          <Copy className="size-3.5" />
                          <span>{mobileCopied === 'url' ? 'Copied' : 'Copy URL'}</span>
                        </button>
                      </div>
                      <p className="mt-2 text-[11px] text-sky-900/80">
                        Subscribe these fields: <code className="font-mono">messages</code> (inbound +
                        delivery status) and{' '}
                        <code className="font-mono">message_template_status_update</code>. Meta calls
                        this URL with your <strong>verify token</strong> below — save it with the same
                        value or the handshake fails.
                      </p>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveWhatsappSettings();
                      }}
                      className="space-y-4"
                    >
                      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                        <input
                          type="checkbox"
                          checked={waEnabled}
                          onChange={(e) => setWaEnabled(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          <strong className="font-semibold text-[#0A1628]">
                            Enable WhatsApp messaging
                          </strong>
                          <span className="mt-0.5 block text-slate-500">
                            Master switch. When off every WhatsApp message is skipped (logged as a
                            preview) and the website is unaffected.
                          </span>
                        </span>
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Transport
                          </label>
                          <select
                            value={waProvider}
                            onChange={(e) => setWaProvider(e.target.value as 'meta' | 'webhook')}
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                          >
                            <option value="meta">WhatsApp Cloud API (Meta, official)</option>
                            <option value="webhook">Webhook bridge (Twilio / Baileys / n8n…)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Sender / display number
                          </label>
                          <input
                            type="text"
                            value={waSenderNumber}
                            onChange={(e) => setWaSenderNumber(e.target.value)}
                            placeholder="+1 (415) 555-0100"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                          />
                        </div>
                      </div>

                      {waProvider === 'meta' ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              Phone number ID
                            </label>
                            <input
                              type="text"
                              value={waPhoneNumberId}
                              onChange={(e) => setWaPhoneNumberId(e.target.value)}
                              placeholder="102345678901234"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              WhatsApp Business Account ID
                            </label>
                            <input
                              type="text"
                              value={waWabaId}
                              onChange={(e) => setWaWabaId(e.target.value)}
                              placeholder="Optional — used for template management"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              Permanent access token
                            </label>
                            <input
                              type="password"
                              value={waAccessToken}
                              onChange={(e) => setWaAccessToken(e.target.value)}
                              placeholder={
                                payload.whatsappStatus?.tokenConfigured
                                  ? '•••••••• (unchanged)'
                                  : 'EAAG… system-user token'
                              }
                              autoComplete="new-password"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              Graph API version
                            </label>
                            <input
                              type="text"
                              value={waApiVersion}
                              onChange={(e) => setWaApiVersion(e.target.value)}
                              placeholder="v21.0"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Bridge webhook URL
                          </label>
                          <input
                            type="url"
                            value={waWebhookUrl}
                            onChange={(e) => setWaWebhookUrl(e.target.value)}
                            placeholder="https://bridge.example.com/whatsapp/send"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                          />
                          <p className="mt-1 text-[11px] text-slate-500">
                            Receives <code className="font-mono">{`{ from, to, recipientName, message, category }`}</code>{' '}
                            as JSON.
                          </p>
                        </div>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Webhook verify token
                          </label>
                          <input
                            type="password"
                            value={waVerifyToken}
                            onChange={(e) => setWaVerifyToken(e.target.value)}
                            placeholder={
                              payload.whatsappStatus?.verifyTokenConfigured
                                ? '•••••••• (unchanged)'
                                : 'Any secret string you paste into Meta'
                            }
                            autoComplete="new-password"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Default country dial code
                          </label>
                          <input
                            type="text"
                            value={waDefaultDialCode}
                            onChange={(e) => setWaDefaultDialCode(e.target.value)}
                            placeholder="+977"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                          />
                          <p className="mt-1 text-[11px] text-slate-500">
                            Applied to numbers saved without a country code.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
                        <p className="font-semibold text-[#0A1628]">Send WhatsApp for</p>
                        {[
                          {
                            checked: waNotificationsEnabled,
                            set: setWaNotificationsEnabled,
                            label: 'Order & booking notifications',
                            hint: 'Confirmation to the customer and the new order to the studio.',
                          },
                          {
                            checked: waQueueAlertsEnabled,
                            set: setWaQueueAlertsEnabled,
                            label: 'Queue position & average wait time',
                            hint: '“You are next” plus wait updates whenever the queue moves.',
                          },
                          {
                            checked: waMarketingEnabled,
                            set: setWaMarketingEnabled,
                            label: 'Marketing broadcasts',
                            hint: 'Promotions to customers / professionals. Meta requires an approved template.',
                          },
                        ].map((option) => (
                          <label key={option.label} className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={option.checked}
                              onChange={(e) => option.set(e.target.checked)}
                              className="mt-0.5"
                            />
                            <span>
                              <strong className="font-semibold text-[#0A1628]">{option.label}</strong>
                              <span className="mt-0.5 block text-slate-500">{option.hint}</span>
                            </span>
                          </label>
                        ))}
                      </div>

                      {waMarketingEnabled && waProvider === 'meta' && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              Marketing template name
                            </label>
                            <input
                              type="text"
                              value={waMarketingTemplateName}
                              onChange={(e) => setWaMarketingTemplateName(e.target.value)}
                              placeholder="reserveme_promo"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">
                              Template language
                            </label>
                            <input
                              type="text"
                              value={waMarketingTemplateLang}
                              onChange={(e) => setWaMarketingTemplateLang(e.target.value)}
                              placeholder="en / en_US"
                              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 sm:col-span-2">
                            Body variables: <code className="font-mono">{'{{1}}'}</code> = recipient name,{' '}
                            <code className="font-mono">{'{{2}}'}</code> = subject + message. Leave the
                            name empty to send plain text (works only inside the 24-hour window).
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                        >
                          Save WhatsApp settings
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                    <h3 className="text-sm font-semibold text-[#0A1628]">Send a test message</h3>
                    <p className="text-xs text-slate-500">
                      Uses the saved transport. Save your changes first.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="tel"
                        value={waTestTo}
                        onChange={(e) => setWaTestTo(e.target.value)}
                        placeholder="+977 98XXXXXXXX"
                        className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => void handleTestWhatsapp()}
                        disabled={waTesting}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
                      >
                        <Send className="size-3.5" />
                        <span>{waTesting ? 'Sending…' : 'Send test WhatsApp'}</span>
                      </button>
                    </div>
                    {payload.whatsappStatus?.source === 'environment' && (
                      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] text-sky-900">
                        Credentials are also present in the environment (
                        <code className="font-mono">WHATSAPP_ACCESS_TOKEN</code>). Values saved here
                        win; clear the console field to fall back to the environment.
                      </p>
                    )}
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#0A1628]">
                        Production checklist
                      </h3>
                      <a
                        href="https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-whatsapp-communication"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#0E63B0] hover:underline"
                      >
                        Meta setup guide ↗
                      </a>
                    </div>
                    <ol className="list-decimal space-y-1.5 pl-4 text-xs text-slate-600">
                      <li>
                        Create a Meta app → add the <strong>WhatsApp</strong> product → copy the{' '}
                        <strong>Phone number ID</strong> and a <strong>permanent token</strong> from a
                        system user with <code className="font-mono">whatsapp_business_messaging</code>.
                      </li>
                      <li>
                        Paste the <strong>callback URL</strong> above into WhatsApp → Configuration,
                        enter the same verify token, and subscribe to the <code className="font-mono">messages</code>{' '}
                        field.
                      </li>
                      <li>
                        Add recipients/numbers to the WhatsApp Business account and get the marketing
                        template approved before enabling marketing broadcasts.
                      </li>
                      <li>
                        Send a test message above; delivery receipts appear in the WhatsApp log.
                      </li>
                    </ol>
                  </section>
                </div>
              )}

              {settingsSubTab === 'verification' && (() => {
                const mode = payload.settings.customerVerificationMode === 'either' ? 'either' : 'both';
                const options = [
                  {
                    id: 'either' as const,
                    title: 'Optional — one verified contact is enough',
                    detail:
                      'A customer can book once their email address OR their mobile number is verified. Customers with neither verified must still verify one before booking.',
                  },
                  {
                    id: 'both' as const,
                    title: 'Required — email and mobile must both be verified',
                    detail:
                      'Strictest setting. Booking stays locked until both the email address and the mobile number are confirmed with a one-time code.',
                  },
                ];
                return (
                  <div className="max-w-4xl space-y-5">
                    <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                            <BadgeCheck className="size-4 text-[#0E63B0]" />
                            <span>Customer Contact Verification</span>
                          </h2>
                          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
                            Controls what a customer must verify before booking a service. The same
                            rule applies on the website, the mobile app and every booking endpoint.
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                            mode === 'either'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {mode === 'either' ? 'Optional (either)' : 'Required (both)'}
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {options.map((option) => {
                          const active = mode === option.id;
                          return (
                            <label
                              key={option.id}
                              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-xs transition-colors ${
                                active
                                  ? 'border-[#0E63B0] bg-[#0E63B0]/5'
                                  : 'border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="radio"
                                name="customer-verification-mode"
                                checked={active}
                                onChange={() =>
                                  void runAdminMutation(
                                    {
                                      action: 'update_settings',
                                      customerVerificationMode: option.id,
                                    },
                                    option.id === 'either'
                                      ? 'Customer verification is now optional — one verified contact is enough.'
                                      : 'Customer verification is now required — email and mobile must both be verified.'
                                  )
                                }
                                className="mt-0.5"
                              />
                              <span>
                                <strong className="block font-semibold text-[#0A1628]">
                                  {option.title}
                                </strong>
                                <span className="mt-1 block text-slate-500">{option.detail}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      <p className="rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-[11px] text-slate-600">
                        Google sign-ups arrive with a verified email, so under
                        <strong className="font-semibold text-[#0A1628]"> Optional </strong>
                        they can book immediately; under
                        <strong className="font-semibold text-[#0A1628]"> Required </strong>
                        they still have to confirm their mobile number.
                      </p>
                    </section>
                  </div>
                );
              })()}

              {settingsSubTab === 'security' && (() => {
                const policy = payload.settings.twoFactorPolicy;
                const savePolicy = (next: typeof policy, message: string) =>
                  void runAdminMutation(
                    { action: 'update_settings', twoFactorPolicy: next },
                    message
                  );
                return (
                  <div className="space-y-5">
                    <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-semibold text-[#0A1628]">
                            Two-Step Authentication Policy
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-500">
                            When enabled, users enter a second factor (emailed code or authenticator
                            app) after their password. Enforced roles always get a challenge, even
                            before they finish setup.
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                            policy.enabled
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {policy.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>

                      <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                        <span>
                          <span className="block text-sm font-semibold text-[#0A1628]">
                            Enable two-step authentication
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Master switch for the whole platform. Disabling it also pauses every
                            account&apos;s second factor.
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={policy.enabled}
                          onChange={(e) =>
                            savePolicy(
                              { ...policy, enabled: e.target.checked },
                              e.target.checked
                                ? 'Two-step authentication enabled.'
                                : 'Two-step authentication disabled.'
                            )
                          }
                          className="size-5"
                        />
                      </label>

                      <div>
                        <p className="text-xs font-semibold text-slate-600">
                          Allowed verification methods
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={policy.methods.email}
                              onChange={(e) =>
                                savePolicy(
                                  {
                                    ...policy,
                                    methods: { ...policy.methods, email: e.target.checked },
                                  },
                                  'Verification methods updated.'
                                )
                              }
                            />
                            Email one-time code
                          </label>
                          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={policy.methods.authenticator}
                              onChange={(e) =>
                                savePolicy(
                                  {
                                    ...policy,
                                    methods: {
                                      ...policy.methods,
                                      authenticator: e.target.checked,
                                    },
                                  },
                                  'Verification methods updated.'
                                )
                              }
                            />
                            Authenticator app (TOTP)
                          </label>
                        </div>
                        {!policy.methods.email && !policy.methods.authenticator && (
                          <p className="mt-2 text-[11px] font-medium text-amber-700">
                            At least one method should stay enabled, otherwise no second factor can
                            be verified.
                          </p>
                        )}
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-slate-600">
                          Require a second factor for
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          {(['admin', 'professional', 'customer'] as const).map((role) => (
                            <label
                              key={role}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700"
                            >
                              <input
                                type="checkbox"
                                checked={policy.requireFor[role]}
                                onChange={(e) =>
                                  savePolicy(
                                    {
                                      ...policy,
                                      requireFor: {
                                        ...policy.requireFor,
                                        [role]: e.target.checked,
                                      },
                                    },
                                    `Two-step requirement updated for ${role}s.`
                                  )
                                }
                              />
                              {role === 'admin' ? 'Admins' : `${role}s`}
                            </label>
                          ))}
                        </div>
                      </div>
                    </section>

                    <form
                      onSubmit={(e) => void handleSaveTurnstileSettings(e)}
                      className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-semibold text-[#0A1628]">
                            Cloudflare Turnstile Bot Protection
                          </h2>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Adds the Cloudflare &quot;Verify you are human&quot; check to the
                            contact form, customer sign-in form and customer registration form.
                            When turned off, forms submit without a challenge.
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                            payload.turnstileStatus?.configured
                              ? 'bg-emerald-50 text-emerald-700'
                              : payload.turnstileStatus?.enabled
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {payload.turnstileStatus?.configured
                            ? 'Protected'
                            : payload.turnstileStatus?.enabled
                              ? 'Needs keys'
                              : 'Disabled'}
                        </span>
                      </div>

                      <label className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                        <span>
                          <span className="block text-sm font-semibold text-[#0A1628]">
                            Enable Cloudflare Turnstile
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Requires a Site Key and Secret Key from Cloudflare.
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={turnstileEnabled}
                          onChange={(e) => setTurnstileEnabled(e.target.checked)}
                          className="mt-0.5 size-5"
                        />
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Site Key
                          </label>
                          <input
                            type="text"
                            value={turnstileSiteKey}
                            onChange={(e) => setTurnstileSiteKey(e.target.value)}
                            placeholder="0x4AAAAAAA..."
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Secret Key
                          </label>
                          <input
                            type="password"
                            value={turnstileSecretKey}
                            onChange={(e) => setTurnstileSecretKey(e.target.value)}
                            placeholder={
                              payload.turnstileStatus?.secretKeyConfigured
                                ? 'Secret key saved — leave blank to keep'
                                : '0x4AAAAAAA...'
                            }
                            autoComplete="new-password"
                            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                          />
                        </div>
                      </div>

                      {payload.turnstileStatus?.secretKeyConfigured && (
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={turnstileClearSecretKey}
                            onChange={(e) => setTurnstileClearSecretKey(e.target.checked)}
                          />
                          Clear the saved secret key
                        </label>
                      )}

                      <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-5 text-sky-900">
                        Create a free widget in{' '}
                        <a
                          href="https://dash.cloudflare.com/"
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold underline"
                        >
                          Cloudflare Dashboard → Turnstile
                        </a>{' '}
                        (Managed Challenge or Invisible, domain = your site) and paste its Site Key
                        and Secret Key here. You can also set{' '}
                        <code className="font-mono">TURNSTILE_SITE_KEY</code> and{' '}
                        <code className="font-mono">TURNSTILE_SECRET_KEY</code> in the environment.
                        {payload.turnstileStatus?.source === 'environment' && (
                          <> Keys are currently coming from the environment.</>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                        >
                          Save Turnstile settings
                        </button>
                      </div>
                    </form>

                    <AccountSecurity />
                  </div>
                );
              })()}

              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-600">
                <p className="font-semibold text-[#0A1628]">Supabase Backend &amp; Application SMTP</p>
                <p>
                  Supabase Project:{' '}
                  <span className="font-mono font-semibold text-[#0A1628]">
                    {payload.backend.configured ? 'Connected' : 'Local Server Store Active'}
                  </span>
                </p>
                <p>
                  Database writes use <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{' '}
                  <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> when configured. Email
                  (OTP codes, notifications, credentials, and marketing) is delivered by the
                  application SMTP transport configured in the Email &amp; SMTP tab or through{' '}
                  <code className="font-mono">SMTP_*</code> variables in <code>.env</code>.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('smtp')}
                  className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                >
                  <Server className="size-3.5 text-[#0E63B0]" />
                  <span>Open Email &amp; SMTP Setup</span>
                </button>
              </section>
            </div>
          )}
        </>
      ) : null}

      {/* Blog Editor Modal */}
      {blogEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleSaveBlogPost}
            className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">
                  {editingBlogId ? 'Edit Blog Post' : 'New Blog Post'}
                </h3>
                <p className="text-xs text-slate-500">
                  Published posts appear on /blog and in the sitemap. Drafts stay hidden.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBlogEditorOpen(false)}
                aria-label="Close blog editor"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">Title</label>
                <input
                  type="text"
                  required
                  value={blogTitle}
                  onChange={(e) => {
                    const value = e.target.value;
                    setBlogTitle(value);
                    if (!editingBlogId && (!blogSlug || blogSlug === slugifyBlogInput(blogTitle))) {
                      setBlogSlug(slugifyBlogInput(value));
                    }
                  }}
                  placeholder="How to reduce salon wait times"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Slug</label>
                <input
                  type="text"
                  value={blogSlug}
                  onChange={(e) => setBlogSlug(e.target.value)}
                  placeholder="auto-generated-from-title"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Public URL: /blog/{blogSlug || 'your-slug'}
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Status</label>
                <select
                  value={blogStatus}
                  onChange={(e) => setBlogStatus(e.target.value as 'published' | 'draft')}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Category</label>
                <input
                  type="text"
                  value={blogCategory}
                  onChange={(e) => setBlogCategory(e.target.value)}
                  placeholder="Operations"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Author</label>
                <input
                  type="text"
                  value={blogAuthorName}
                  onChange={(e) => setBlogAuthorName(e.target.value)}
                  placeholder="Elena Vance"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Published date
                </label>
                <input
                  type="date"
                  value={blogPublishedAt}
                  onChange={(e) => setBlogPublishedAt(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Cover image (filename, /path or https:// URL)
                </label>
                <input
                  type="text"
                  value={blogImageFileName}
                  onChange={(e) => setBlogImageFileName(e.target.value)}
                  placeholder="studio_detail_1.jpg"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Summary</label>
              <textarea
                value={blogSummary}
                onChange={(e) => setBlogSummary(e.target.value)}
                rows={2}
                placeholder="Short description shown on the blog list and in search results."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Content</label>
              <textarea
                required
                value={blogContent}
                onChange={(e) => setBlogContent(e.target.value)}
                rows={10}
                placeholder={
                  'Write the article body. Separate paragraphs with a blank line.\n\n## Subheading\n\n- Bullet point\n- Another point'
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm leading-relaxed"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Supports blank-line paragraphs, <code className="font-mono">## Headings</code> and{' '}
                <code className="font-mono">- bullet lists</code>.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-[#0A1628]">SEO overrides (optional)</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Meta title
                  </label>
                  <input
                    type="text"
                    value={blogMetaTitle}
                    onChange={(e) => setBlogMetaTitle(e.target.value)}
                    placeholder={blogTitle || 'Defaults to the post title'}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Meta keywords (comma separated)
                  </label>
                  <input
                    type="text"
                    value={blogMetaKeywords}
                    onChange={(e) => setBlogMetaKeywords(e.target.value)}
                    placeholder="salon, wait time, booking"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Meta description
                  </label>
                  <textarea
                    value={blogMetaDescription}
                    onChange={(e) => setBlogMetaDescription(e.target.value)}
                    rows={2}
                    placeholder="Defaults to the summary."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlogEditorOpen(false)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={blogSaving}
                className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60"
              >
                {blogSaving
                  ? 'Saving…'
                  : editingBlogId
                    ? 'Save Changes'
                    : blogStatus === 'draft'
                      ? 'Save Draft'
                      : 'Publish Post'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">Edit User Account</h3>
                <p className="text-xs text-slate-500">
                  Update profile fields, switch role, or set a new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  value={editUserEmail}
                  onChange={(e) => setEditUserEmail(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Phone</label>
                <input
                  type="text"
                  value={editUserPhone}
                  onChange={(e) => setEditUserPhone(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Role</label>
                <select
                  value={editUserRole}
                  onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm capitalize"
                >
                  <option value="customer">customer</option>
                  <option value="professional">professional</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Address</label>
                <input
                  type="text"
                  value={editUserAddress}
                  onChange={(e) => setEditUserAddress(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">City</label>
                <input
                  type="text"
                  value={editUserCity}
                  onChange={(e) => setEditUserCity(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Reset Password (optional, leave blank to keep existing)
              </label>
              <input
                type="text"
                minLength={6}
                value={editUserPassword}
                onChange={(e) => setEditUserPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
              >
                Save User Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Configure Professional Billing / Currency / Location Modal */}
      {editingPro && payload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleSaveProConfig}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">
                  Configure {editingPro.businessName}
                </h3>
                <p className="text-xs text-slate-500">
                  Currency, flat platform reservation fee, allowed payment methods, gallery limit &amp; local address.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPro(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Studio Currency</label>
                <select
                  value={proCurrency}
                  onChange={(e) => setProCurrency(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm"
                >
                  {(payload.settings.supportedCurrencies ?? ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD']).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Flat Platform Fee / Reservation ({proCurrency})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={proFeeDollars}
                  onChange={(e) => setProFeeDollars(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Gallery Image Limit
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={proGalleryCap}
                  onChange={(e) => setProGalleryCap(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Average Wait Time (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={proWaitMins}
                  onChange={(e) => setProWaitMins(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Allowed Payment Methods
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {(payload.settings.availablePaymentMethods ?? ['card', 'wallet', 'cash', 'apple_pay']).map(
                  (pm) => {
                    const checked = proPaymentMethods.includes(pm);
                    return (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => {
                          setProPaymentMethods((prev) => {
                            if (prev.includes(pm)) {
                              return prev.length > 1 ? prev.filter((item) => item !== pm) : prev;
                            }
                            return [...prev, pm];
                          });
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize ${
                          checked
                            ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                            : 'border-slate-200 text-slate-500'
                        }`}
                      >
                        {pm.replace('_', ' ')} {checked ? '✓' : ''}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-semibold text-slate-600 mb-2">
                Assign Cascading Local Address (Country → State → District → Landmark)
              </p>
              <p className="mb-2 text-[11px] text-slate-500">
                Countries follow Settings → Countries to Serve; states, districts and landmarks follow
                Settings → Local Addresses.
              </p>
              {proCountry && !proCountryServed ? (
                <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Saved country ({proCountry}) is not one of the served countries. Choose a served
                  country to update the address.
                </p>
              ) : null}
              {proCountry && proCountryEntries.length === 0 ? (
                <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  No states or districts are configured for {proCountry} yet. Add entries in Settings
                  {' -> '}Local Addresses.
                </p>
              ) : null}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <select
                  value={proCountry}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    const firstEntry = addrEntries.find(
                      (a) => !nextCountry || addrMatches(a.country, nextCountry)
                    );
                    setProCountry(nextCountry);
                    setProState(firstEntry?.state ?? '');
                    setProDistrict(firstEntry?.district ?? '');
                    setProLandmark(firstEntry?.landmark ?? '');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select Country</option>
                  {proCountries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={proState}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    const firstEntry = proCountryEntries.find(
                      (a) => !nextState || addrMatches(a.state, nextState)
                    );
                    setProState(nextState);
                    setProDistrict(firstEntry?.district ?? '');
                    setProLandmark(firstEntry?.landmark ?? '');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select State</option>
                  {proStates.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={proDistrict}
                  onChange={(e) => {
                    const nextDistrict = e.target.value;
                    const firstEntry = proStateEntries.find(
                      (a) => !nextDistrict || addrMatches(a.district, nextDistrict)
                    );
                    setProDistrict(nextDistrict);
                    setProLandmark(firstEntry?.landmark ?? '');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select District</option>
                  {proDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={proLandmark}
                  onChange={(e) => setProLandmark(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select Landmark</option>
                  {proLandmarks.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPro(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
              >
                Save Professional Config
              </button>
            </div>
          </form>
        </div>
      )}

      {qrProvider && payload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                  <QrCode className="size-4 text-[#0E63B0]" />
                  <span>Booking QR — {qrProvider.businessName}</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Share or print this code. Scanning opens the provider page; booking then requires a
                  signed-in, verified customer account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrProvider(null)}
                aria-label="Close QR code"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4">
              <BookingQrCard
                path={`/provider/${encodeURIComponent(qrProvider.id)}?src=qr`}
                title={qrProvider.businessName}
                subtitle={`${qrProvider.name} · ${qrProvider.category}`}
                fileName={`reserveme-${qrProvider.id}-booking-qr`}
                details={[qrProvider.address, qrProvider.phone, qrProvider.email || ''].filter(Boolean)}
              />
            </div>
          </div>
        </div>
      )}

      {addProviderOpen && payload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleAddProviderSubmit}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">Add New Provider</h3>
                <p className="text-xs text-slate-500">
                  Creates a professional login and profile. Credentials can be emailed instantly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddProviderOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Owner Name</label>
                <input
                  required
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Elena Rossi"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Email</label>
                <input
                  required
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="owner@studio.com"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Business Name</label>
                <input
                  required
                  type="text"
                  value={newProBusinessName}
                  onChange={(e) => setNewProBusinessName(e.target.value)}
                  placeholder="Glow Hair Studio"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Category</label>
                <select
                  value={newProCategory}
                  onChange={(e) => setNewProCategory(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                >
                  {payload.settings.categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Neighborhood</label>
                <input
                  type="text"
                  value={newProNeighborhood}
                  onChange={(e) => setNewProNeighborhood(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Temporary Password</label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setNewUserPassword(generateReadablePassword())}
                    className="shrink-0 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={sendCredentialsEmail}
                onChange={(e) => setSendCredentialsEmail(e.target.checked)}
              />
              Email login credentials to the provider (uses the SMTP configuration)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddProviderOpen(false)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
              >
                Create Provider
              </button>
            </div>
          </form>
        </div>
      )}

      {commissionEditorId && payload && (() => {
        const pro = payload.professionals.find((p) => p.id === commissionEditorId);
        const currency = pro?.currency || payload.settings.defaultCurrency;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
            <form
              onSubmit={handleSaveCommissionConfig}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-semibold text-[#0A1628]">
                    Commission Setup · {pro?.businessName ?? 'Provider'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Billing currency: <span className="font-mono">{currency}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCommissionEditorId(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Billing Model</label>
                <div className="mt-1.5 flex rounded-lg bg-slate-100 p-1">
                  {(['per_reservation', 'monthly_rental'] as const).map((model) => (
                    <button
                      key={model}
                      type="button"
                      onClick={() => setCmModel(model)}
                      className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        cmModel === model ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {model === 'per_reservation' ? 'Per reservation' : 'Monthly rental'}
                    </button>
                  ))}
                </div>
              </div>

              {cmModel === 'per_reservation' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Commission (%)
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={100}
                      value={cmPercent}
                      onChange={(e) => setCmPercent(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Flat fee per booking ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={cmFlat}
                      onChange={(e) => setCmFlat(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                  </div>
                  <p className="sm:col-span-2 text-[11px] text-slate-500">
                    Charges are recorded automatically when a booking is completed and paid. Percent
                    and flat fee can be combined.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Monthly platform rental ({currency})
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    value={cmMonthly}
                    onChange={(e) => setCmMonthly(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    A due charge is generated automatically at the start of every month until settled.
                  </p>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={cmActive}
                  onChange={(e) => setCmActive(e.target.checked)}
                />
                Commission plan active
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCommissionEditorId(null)}
                  className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                >
                  Save Plan
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </WorkspaceShell>
  );
}
