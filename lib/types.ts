export type UserRole = 'customer' | 'professional' | 'admin';

export type AuthProviderType = 'password' | 'google' | 'admin_provisioned';

export interface SavedPaymentMethod {
  id: string;
  type: 'card' | 'apple_pay' | 'upi' | 'wallet' | 'bank';
  label: string;
  last4?: string;
  expiry?: string;
  isDefault: boolean;
}

export interface WalletTransaction {
  id: string;
  type: 'topup' | 'debit' | 'refund';
  amountCents: number;
  description: string;
  paymentMethodLabel?: string;
  createdAt: string;
}

export interface LocalAddressEntry {
  id: string;
  country: string;
  state: string;
  district: string;
  landmark: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  authProvider?: AuthProviderType;
  avatarUrl: string;
  address: string;
  city: string;
  /** State / province of the contact address. */
  state?: string;
  /** District / county of the contact address. */
  district?: string;
  /** ISO 3166-1 alpha-2 country code selected at registration (must be a served country). */
  countryCode?: string;
  /** Currency derived from `countryCode` at registration time. */
  currency?: string;
  /** Email confirmed with an emailed one-time code (or a verified Google account). */
  emailVerified?: boolean;
  /** Mobile number confirmed with an SMS one-time code. */
  phoneVerified?: boolean;
  emailVerifiedAt?: string;
  phoneVerifiedAt?: string;
  suspended: boolean;
  walletBalanceCents: number;
  savedPaymentMethods: SavedPaymentMethod[];
  walletTransactions: WalletTransaction[];
  createdAt: string;
  lastActiveAt: string;
  /** Two-step authentication enrolment for this account. */
  twoFactor?: UserTwoFactorState | null;
}

export type TwoFactorMethod = 'email' | 'authenticator';

/**
 * Per-account two-step enrolment. Never contains the TOTP seed or recovery
 * codes — those live in `store.twoFactorSecrets` so they can never leak into an
 * API payload that serialises a user.
 */
export interface UserTwoFactorState {
  enabled: boolean;
  method: TwoFactorMethod;
  enabledAt?: string;
}

/** Server-only secrets for two-step authentication, keyed by user id. */
export interface TwoFactorSecretRecord {
  /** Base32 TOTP seed (authenticator method). */
  secret?: string;
  /** Unused one-time recovery codes. */
  recoveryCodes?: string[];
}

/** Admin-controlled two-step authentication policy for the whole platform. */
export interface TwoFactorPolicy {
  enabled: boolean;
  /** Methods users are allowed to pick. */
  methods: { email: boolean; authenticator: boolean };
  /** Force a challenge for these roles even before they enrol. */
  requireFor: { admin: boolean; professional: boolean; customer: boolean };
}

export interface ServiceItem {
  id: string;
  providerId: string;
  name: string;
  description: string;
  category: string;
  durationMin: number;
  priceCents: number;
  active: boolean;
}

export interface WeeklySlot {
  weekday: number; // 0 = Sun ... 6 = Sat
  label: string;
  enabled: boolean;
  startTime: string;
  endTime: string;
}

export interface ProfessionalProfile {
  id: string;
  userId: string;
  name: string;
  businessName: string;
  tagline: string;
  category: string;
  description: string;
  avatarUrl: string;
  coverUrl: string;
  galleryImages: string[];
  /** Up to three showcase videos (MP4/WebM/MOV). Empty hides the section. */
  videos?: string[];
  maxGalleryImages: number;
  phone: string;
  email: string;
  website: string;
  address: string;
  city: string;
  neighborhood: string;
  country: string;
  state: string;
  district: string;
  landmark: string;
  latitude: number;
  longitude: number;
  verified: boolean;
  bookingEnabled: boolean;
  /**
   * Admin visibility switch for the whole application (search, map, home page,
   * mobile app). `false` hides the profile without deleting it.
   */
  listed?: boolean;
  /** Provider decides whether invoices include tax. Defaults to `true`. */
  taxEnabled?: boolean;
  establishedYear: number;
  staffCount: number;
  averageRating: number;
  reviewCount: number;
  startingPriceCents: number;
  averageWaitMinutes: number;
  nextAvailableLabel: string;
  currency: string;
  platformFeeCents: number;
  paymentMethods: string[];
  weeklyHours: WeeklySlot[];
  services: ServiceItem[];
  distanceMiles?: number;
  distance?: number;
}

export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';

export interface BookingLineItem {
  serviceId: string;
  name: string;
  durationMin: number;
  priceCents: number;
  quantity: number;
}

export interface BookingRecord {
  id: string;
  providerId: string;
  providerName: string;
  providerBusinessName: string;
  providerAvatarUrl: string;
  providerAddress: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: string;
  durationMin: number;
  lineItems: BookingLineItem[];
  subtotalCents: number;
  platformFeeCents: number;
  taxCents: number;
  currency: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: BookingStatus;
  paymentStatus: 'paid' | 'unpaid';
  paymentMethod: string;
  priceCents: number;
  queueMinutes: number;
  queueOrder: number;
  notes: string;
  createdAt: string;
  /** POS discount applied to the subtotal (studio currency cents). */
  discountCents?: number;
  /** Per-bill tax switch set from the POS (defaults to the studio's tax setting). */
  taxEnabled?: boolean;
  /** Split payment breakdown recorded at POS checkout. */
  payments?: { method: string; amountCents: number }[];
  /** Cash tendered at POS (cents) and the change returned. */
  tenderCents?: number;
  changeCents?: number;
  /** Cockpit service workflow timestamps (waiting → in chair → service complete). */
  serviceStartedAt?: string;
  serviceCompletedAt?: string;
}

/** One cash in/out movement recorded inside an open cash counter session. */
export interface CashCounterMovement {
  id: string;
  type: 'in' | 'out';
  amountCents: number;
  reason: string;
  createdAt: string;
  bookingId?: string | null;
}

/** A cashier shift (cash counter) for a provider's POS. */
export interface CashCounterSession {
  id: string;
  providerId: string;
  providerBusinessName: string;
  status: 'open' | 'closed';
  openingFloatCents: number;
  openedAt: string;
  openedBy: string;
  closedAt?: string;
  closedBy?: string;
  closingCountedCents?: number;
  closingNotes?: string;
  movements: CashCounterMovement[];
}

/** Provider-managed customer record (CRM contact that may not have bookings yet). */
export interface ProviderClientRecord {
  id: string;
  providerId: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewRecord {
  id: string;
  providerId: string;
  providerBusinessName: string;
  bookingId?: string;
  serviceName: string;
  customerId: string;
  customerName: string;
  rating: number;
  comment: string;
  reply: string;
  status: 'published' | 'flagged';
  createdAt: string;
}

export interface ClientCrmRecord {
  id: string;
  providerId: string;
  /** Registry id when the client was added/edited by the provider. */
  clientId?: string | null;
  name: string;
  email: string;
  phone: string;
  totalVisits: number;
  totalSpentCents: number;
  lastVisitDate: string;
  notes: string;
}

export interface EmailLogRecord {
  id: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  template:
    | 'welcome'
    | 'booking_confirmed'
    | 'booking_updated'
    | 'booking_cancelled'
    | 'professional_credentials'
    | 'role_upgraded'
    | 'password_reset'
    | 'queue_alert'
    | 'email_verification'
    | 'marketing'
    | 'system_test';
  bodyPreview: string;
  provider: 'smtp' | 'outbox';
  deliveryStatus: 'sent' | 'queued_preview' | 'failed';
  deliveryError?: string;
  createdAt: string;
}

export interface WhatsappLogRecord {
  id: string;
  recipientPhone: string;
  recipientName: string;
  message: string;
  provider: 'meta_cloud' | 'whatsapp_webhook' | 'whatsapp_outbox';
  deliveryStatus: 'sent' | 'queued_preview' | 'failed';
  /** Booking / queue / marketing / test */
  category?: 'order' | 'queue' | 'marketing' | 'system';
  deliveryError?: string;
  createdAt: string;
}

/**
 * WhatsApp delivery. Two transports are supported:
 * - `meta`: the official WhatsApp Cloud API (graph.facebook.com). Supports text
 *   messages inside the 24-hour window and pre-approved templates for
 *   business-initiated messages such as marketing.
 * - `webhook`: forwards a JSON payload to any bridge you run (Twilio, Baileys,
 *   WATI, n8n…).
 */
export interface WhatsappSettings {
  /** Master switch for every WhatsApp message. */
  enabled: boolean;
  provider: 'meta' | 'webhook';
  /** Meta: WhatsApp Business phone number id (NOT the phone number). */
  phoneNumberId: string;
  /** Meta: WhatsApp Business Account id (used for template management). */
  wabaId: string;
  /** Meta: permanent system-user access token. */
  accessToken: string;
  /** Meta: token Meta echoes back when verifying the webhook callback. */
  verifyToken: string;
  /** Meta Graph API version, e.g. v21.0 */
  apiVersion: string;
  /** Display/origin number used in logs and generic webhooks. */
  senderNumber: string;
  /** Browser-facing/default country dial code used to normalise numbers. */
  defaultDialCode: string;
  /** Send booking/order notifications. */
  notificationsEnabled: boolean;
  /** Send queue position + average-wait alerts. */
  queueAlertsEnabled: boolean;
  /** Send marketing broadcasts (Meta requires an approved template). */
  marketingEnabled: boolean;
  /** Approved Meta template used for marketing broadcasts. */
  marketingTemplateName: string;
  marketingTemplateLang: string;
  /** `webhook` transport endpoint. */
  webhookUrl: string;
}

export type WhatsappConfigSource = 'custom' | 'environment' | 'none';

export interface WhatsappPublicConfig {
  enabled: boolean;
  configured: boolean;
  provider: 'meta' | 'webhook';
  source: WhatsappConfigSource;
  senderNumber: string;
  defaultDialCode: string;
  notificationsEnabled: boolean;
  queueAlertsEnabled: boolean;
  marketingEnabled: boolean;
  marketingTemplateName: string;
  marketingTemplateLang: string;
  phoneNumberId: string;
  wabaId: string;
  apiVersion: string;
  tokenConfigured: boolean;
  verifyTokenConfigured: boolean;
  webhookConfigured: boolean;
  /** Callback URL to paste into the Meta app (or any bridge). */
  webhookCallbackUrl: string;
}

export interface SmtpSettings {
  /** When true the values below override SMTP_* environment variables. */
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

export type SmtpConfigSource = 'custom' | 'environment' | 'none';

export interface SmtpPublicConfig {
  configured: boolean;
  source: SmtpConfigSource;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  passwordConfigured: boolean;
}

/**
 * Aakash SMS (Nepal) transport used for mobile OTP verification and
 * notification SMS. The auth token can also come from AAKASH_SMS_AUTH_TOKEN.
 */
export interface SmsSettings {
  /** Master switch: when false no SMS is ever sent. */
  enabled: boolean;
  provider: 'aakashsms';
  /** API token from the Aakash SMS dashboard. */
  authToken: string;
  senderName: string;
  /** Send mobile verification OTPs. */
  otpEnabled: boolean;
  /** Send booking / queue notification SMS. */
  notificationsEnabled: boolean;
}

export interface SmsPublicConfig {
  enabled: boolean;
  configured: boolean;
  provider: 'aakashsms';
  senderName: string;
  otpEnabled: boolean;
  notificationsEnabled: boolean;
  tokenConfigured: boolean;
  tokenSource: 'custom' | 'environment' | 'none';
}

/**
 * Mobile app access: a platform API key that authorises the native app to call
 * `/api/mobile/v1/*`. The key is never exposed by public endpoints.
 */
export interface MobileAppSettings {
  enabled: boolean;
  apiKey: string;
  keyCreatedAt: string | null;
  keyLabel: string;
  /** Stored Android build — the bytes live on the host, only this path is saved. */
  apkFileName: string;
  apkOriginalName: string;
  apkVersion: string;
  apkSizeBytes: number;
  apkUploadedAt: string | null;
}

/** Public view of the Android build used by the site footer. */
export interface MobileAppRelease {
  available: boolean;
  fileName: string;
  version: string;
  sizeBytes: number;
  uploadedAt: string | null;
  url: string;
}

/** Browser-safe view of the mobile access settings (key masked). */
export interface MobileAppStatus {
  enabled: boolean;
  keyConfigured: boolean;
  /** True when `MOBILE_API_KEY` in the environment overrides the admin console. */
  managedByEnv: boolean;
  keyCreatedAt: string | null;
  keyLabel: string;
  apiBaseUrl: string;
}

export type DistanceUnit = 'km' | 'mi';
export type TimeFormat = '12h' | '24h';
export type CurrencyDisplay = 'symbol' | 'code';

/** Display/measurement preferences applied across the marketplace. */
export interface UnitSettings {
  distanceUnit: DistanceUnit;
  timeFormat: TimeFormat;
  currencyDisplay: CurrencyDisplay;
}

/**
 * A country the marketplace serves. Controls registration availability,
 * currency, tax and platform fee for that market.
 */
export interface ServedCountry {
  code: string; // ISO 3166-1 alpha-2, e.g. IN
  name: string;
  currency: string; // ISO 4217, e.g. INR
  currencySymbol: string; // ₹ / ₨
  dialCode: string; // +91
  timezone: string; // Asia/Kolkata
  taxPercent: number;
  platformFeeCents: number;
  enabled: boolean;
  isDefault: boolean;
}

export type CustomerVerificationMode = 'either' | 'both';

export interface PlatformSettings {
  categories: string[];
  taxPercent: number;
  bookingLeadHours: number;
  emailRemindersEnabled: boolean;
  smsRemindersEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappSenderNumber: string;
  /** Full WhatsApp delivery configuration (Cloud API or generic webhook). */
  whatsapp: WhatsappSettings;
  autoNotifyNextQueue: boolean;
  autoApproveProviders: boolean;
  /**
   * Contact verification a customer needs before booking.
   * `either` = an email OR a mobile verification unlocks booking;
   * `both` = email and mobile must both be verified.
   */
  customerVerificationMode: CustomerVerificationMode;
  defaultCity: string;
  defaultCurrency: string;
  supportedCurrencies: string[];
  defaultPlatformFeeCents: number;
  maxGalleryImagesPerPro: number;
  availablePaymentMethods: string[];
  twoStepAuthEnabled?: boolean;
  /** Two-step authentication policy (email OTP and/or authenticator app). */
  twoFactorPolicy: TwoFactorPolicy;
  localAddresses: LocalAddressEntry[];
  /** Admin master switch for the specialists map. Search/filters keep working when off. */
  mapEnabled: boolean;
  /** Native mobile app API access (key protected `/api/mobile/v1`). */
  mobile: MobileAppSettings;
  smtp: SmtpSettings;
  sms: SmsSettings;
  /** Markets this instance serves. Registration is restricted to enabled entries. */
  servedCountries: ServedCountry[];
  units: UnitSettings;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  category: string;
  summary: string;
  content: string;
  imageFileName: string; // stored in public folder, e.g. 'blog_hair.jpg'
  authorName: string;
  publishedAt: string;
}

export interface SessionState {
  user: UserAccount;
}

export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'suspended';

export interface SubscriptionPlan {
  id: string;
  name: string;
  priceCentsPerMonth: number;
  priceCentsPerYear: number;
  features: string[];
  limits: {
    staffCount: number;
    servicesCount: number;
    bookingVolume: number;
    reportsEnabled: boolean;
    smsEnabled: boolean;
    storageGb: number;
  };
}

export interface ProviderSubscription {
  id: string;
  providerId: string;
  providerBusinessName: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  status: SubscriptionStatus;
  startedAt: string;
  renewsAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  ip: string;
  userAgent: string;
  createdAt: string;
}

export interface AdminServiceSummary {
  id: string;
  providerId: string;
  providerName: string;
  name: string;
  category: string;
  durationMin: number;
  priceCents: number;
  active: boolean;
  currency: string;
}

/** How the platform charges a provider. */
export type CommissionModel = 'per_reservation' | 'monthly_rental';

export interface ProviderCommissionConfig {
  providerId: string;
  model: CommissionModel;
  /** Percentage of each completed booking in basis points (1000 = 10%). */
  percentBps: number;
  /** Flat fee per completed reservation in minor units (used when percentBps = 0). */
  perReservationFeeCents: number;
  /** Recurring monthly platform charge in minor units. */
  monthlyFeeCents: number;
  currency: string;
  active: boolean;
  updatedAt: string;
}

/** due → payable now; pending_confirmation → provider declared payment; settled → confirmed. */
export type CommissionChargeStatus = 'due' | 'pending_confirmation' | 'settled';

export interface CommissionCharge {
  id: string;
  providerId: string;
  providerBusinessName: string;
  providerName?: string;
  type: 'reservation' | 'monthly';
  bookingId?: string;
  /** Booking id for reservation charges, or YYYY-MM for monthly charges. */
  periodKey: string;
  description: string;
  amountCents: number;
  currency: string;
  status: CommissionChargeStatus;
  paymentMethod?: string;
  /** Provider-declared payment reference / note. */
  paymentReference?: string;
  paidAt?: string;
  settledAt?: string;
  settledBy?: string;
  createdAt: string;
}
