import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, verifyPassword } from './auth-crypto.server';
import { getSupabaseAdmin } from './supabase.server';
import type {
  AuditLogRecord,
  BookingRecord,
  BookingStatus,
  CashCounterMovement,
  CashCounterSession,
  ClientCrmRecord,
  CommissionCharge,
  EmailLogRecord,
  LocalAddressEntry,
  PlatformSettings,
  ProfessionalProfile,
  ProviderClientRecord,
  ProviderCommissionConfig,
  ProviderSubscription,
  ReviewRecord,
  ServedCountry,
  ServiceItem,
  SubscriptionPlan,
  SubscriptionStatus,
  TwoFactorSecretRecord,
  UserAccount,
  UserRole,
  UserTwoFactorState,
  WalletTransaction,
  WeeklySlot,
  WhatsappLogRecord,
  BlogPost,
} from './types';

interface ReserveStore {
  users: UserAccount[];
  passwordHashes: Record<string, string>;
  professionals: ProfessionalProfile[];
  bookings: BookingRecord[];
  reviews: ReviewRecord[];
  emailLogs: EmailLogRecord[];
  whatsappLogs: WhatsappLogRecord[];
  savedProvidersByCustomer: Record<string, string[]>;
  settings: PlatformSettings;
  blogs: BlogPost[];
  subscriptionPlans: SubscriptionPlan[];
  providerSubscriptions: ProviderSubscription[];
  auditLogs: AuditLogRecord[];
  commissionConfigs: ProviderCommissionConfig[];
  commissionCharges: CommissionCharge[];
  /** POS cash counter sessions (open/closed) per provider. */
  cashCounters: CashCounterSession[];
  /** Provider-managed customer contacts for the CRM & POS picker. */
  providerClients: ProviderClientRecord[];
  /** Server-only two-step secrets (TOTP seed / recovery codes) keyed by user id. */
  twoFactorSecrets: Record<string, TwoFactorSecretRecord>;
  version: number;
}

/**
 * Where the JSON store is persisted.
 *
 * Local dev keeps the historical `/tmp` location. A deployment (VPS, cPanel,
 * Docker) should point `RESERVEME_STORE_FILE` at a durable path such as
 * `<app>/.data/reserveme-store.json`, otherwise data resets whenever the
 * temporary directory is cleared or the process is redeployed.
 */
const PERSIST_FILE = (() => {
  const configured = process.env.RESERVEME_STORE_FILE?.trim();
  if (!configured) return path.join('/tmp', 'reserveme-store-v3.json');
  return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
})();

const DEFAULT_HOURS: WeeklySlot[] = [
  { weekday: 0, label: 'Sunday', enabled: false, startTime: '10:00', endTime: '16:00' },
  { weekday: 1, label: 'Monday', enabled: true, startTime: '09:00', endTime: '18:00' },
  { weekday: 2, label: 'Tuesday', enabled: true, startTime: '09:00', endTime: '18:00' },
  { weekday: 3, label: 'Wednesday', enabled: true, startTime: '09:00', endTime: '19:00' },
  { weekday: 4, label: 'Thursday', enabled: true, startTime: '09:00', endTime: '19:00' },
  { weekday: 5, label: 'Friday', enabled: true, startTime: '09:00', endTime: '17:30' },
  { weekday: 6, label: 'Saturday', enabled: true, startTime: '10:00', endTime: '16:00' },
];

/**
 * Markets served by default. Admin can add/remove countries in
 * Settings → Countries to Serve; registration is restricted to enabled entries.
 * India and Nepal are the launch markets.
 */
export const DEFAULT_SERVED_COUNTRIES: ServedCountry[] = [
  {
    code: 'IN',
    name: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    dialCode: '+91',
    timezone: 'Asia/Kolkata',
    taxPercent: 18,
    platformFeeCents: 5000,
    enabled: true,
    isDefault: true,
  },
  {
    code: 'NP',
    name: 'Nepal',
    currency: 'NPR',
    currencySymbol: '₨',
    dialCode: '+977',
    timezone: 'Asia/Kathmandu',
    taxPercent: 13,
    platformFeeCents: 8000,
    enabled: true,
    isDefault: false,
  },
];

/** Enabled served countries, in display order (default market first). */
export function getServedCountries(): ServedCountry[] {
  const countries = getStore().settings.servedCountries ?? DEFAULT_SERVED_COUNTRIES;
  return [...countries]
    .filter((country) => country.enabled)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
}

export function findServedCountry(code?: string | null): ServedCountry | null {
  if (!code) return null;
  const normalized = code.trim().toLowerCase();
  const countries = getStore().settings.servedCountries ?? DEFAULT_SERVED_COUNTRIES;
  return (
    countries.find(
      (country) =>
        country.code.toLowerCase() === normalized || country.name.toLowerCase() === normalized
    ) ?? null
  );
}

export function isCountryServed(code?: string | null): boolean {
  const country = findServedCountry(code);
  return Boolean(country?.enabled);
}

export function getDefaultServedCountry(): ServedCountry | null {
  const countries = getStore().settings.servedCountries ?? DEFAULT_SERVED_COUNTRIES;
  const enabled = countries.filter((country) => country.enabled);
  return enabled.find((country) => country.isDefault) ?? enabled[0] ?? null;
}

/**
 * Currencies a studio may bill in: every served market plus the platform's
 * supported/default codes. Keeps the provider dashboard picker in sync with the
 * admin's country catalogue.
 */
export function getProviderCurrencyOptions(): string[] {
  const settings = getStore().settings;
  const codes = new Set<string>();
  for (const country of settings.servedCountries ?? []) {
    if (country?.enabled !== false && country?.currency) codes.add(country.currency.toUpperCase());
  }
  for (const code of settings.supportedCurrencies ?? []) {
    if (code) codes.add(code.toUpperCase());
  }
  if (settings.defaultCurrency) codes.add(settings.defaultCurrency.toUpperCase());
  return [...codes].sort();
}

/**
 * Country → pricing algorithm.
 * Resolves the currency, tax rate and flat platform fee for a market,
 * falling back to global platform settings when the country is unknown.
 */
export function resolveCountryPricing(countryCode?: string | null): {
  countryCode: string;
  currency: string;
  currencySymbol: string;
  taxPercent: number;
  platformFeeCents: number;
} {
  const settings = getStore().settings;
  const country = findServedCountry(countryCode) ?? getDefaultServedCountry();
  return {
    countryCode: country?.code ?? '',
    currency: country?.currency ?? settings.defaultCurrency,
    currencySymbol: country?.currencySymbol ?? '',
    taxPercent:
      typeof country?.taxPercent === 'number' ? country.taxPercent : settings.taxPercent,
    platformFeeCents:
      typeof country?.platformFeeCents === 'number'
        ? country.platformFeeCents
        : settings.defaultPlatformFeeCents,
  };
}

export const DEFAULT_LOCAL_ADDRESSES: LocalAddressEntry[] = [
  {
    id: 'loc-1',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Jackson Square',
  },
  {
    id: 'loc-2',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Pacific Heights',
  },
  {
    id: 'loc-3',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Dogpatch',
  },
  {
    id: 'loc-4',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Marina District',
  },
  {
    id: 'loc-5',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Hayes Valley',
  },
  {
    id: 'loc-6',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'Inner Sunset',
  },
  {
    id: 'loc-7',
    country: 'United States',
    state: 'California',
    district: 'San Francisco',
    landmark: 'SoMa / Civic Center',
  },
  {
    id: 'loc-8',
    country: 'India',
    state: 'Maharashtra',
    district: 'Mumbai',
    landmark: 'Bandra West',
  },
];

function createSeedStore(): ReserveStore {
  const users: UserAccount[] = [
    {
      id: 'user-customer-1',
      name: 'Maya Lin',
      email: 'maya@example.com',
      phone: '+1 (415) 555-0142',
      role: 'customer',
      authProvider: 'password',
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      address: '742 Valencia St, Apt 4B',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 12500,
      savedPaymentMethods: [
        {
          id: 'pm-seed-1',
          type: 'card',
          label: 'Visa ending in 4242',
          last4: '4242',
          expiry: '08/28',
          isDefault: true,
        },
        {
          id: 'pm-seed-2',
          type: 'apple_pay',
          label: 'Apple Pay Express',
          isDefault: false,
        },
      ],
      walletTransactions: [
        {
          id: 'wt-seed-1',
          type: 'topup',
          amountCents: 12500,
          description: 'Initial ReserveMe Wallet Deposit',
          paymentMethodLabel: 'Visa ending in 4242',
          createdAt: '2026-11-10T10:00:00Z',
        },
      ],
      createdAt: '2026-08-12T10:00:00Z',
      lastActiveAt: '2026-11-13T07:10:00Z',
    },
    {
      id: 'user-pro-elena',
      name: 'Elena Vance',
      email: 'elena@ateliervance.com',
      phone: '+1 (415) 555-0191',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_elena.jpg',
      address: '418 Jackson St, Suite 200',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-05-04T09:30:00Z',
      lastActiveAt: '2026-11-13T07:20:00Z',
    },
    {
      id: 'user-pro-marcus',
      name: 'Marcus Reid',
      email: 'marcus@kinetixpt.com',
      phone: '+1 (415) 555-0218',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_marcus.jpg',
      address: '1850 Divisadero St',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-06-11T11:15:00Z',
      lastActiveAt: '2026-11-12T18:45:00Z',
    },
    {
      id: 'user-pro-sophia',
      name: 'Sophia Mercer',
      email: 'sophia@mercerframe.studio',
      phone: '+1 (415) 555-0264',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      address: '550 18th St, Loft 3',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-06-22T14:00:00Z',
      lastActiveAt: '2026-11-12T16:10:00Z',
    },
    {
      id: 'user-pro-david',
      name: 'David Morales',
      email: 'david@formmovement.co',
      phone: '+1 (415) 555-0309',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_david.jpg',
      address: '2140 Chestnut St',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-07-02T08:45:00Z',
      lastActiveAt: '2026-11-13T06:50:00Z',
    },
    {
      id: 'user-pro-priya',
      name: 'Priya Kapoor',
      email: 'priya@solacelab.skin',
      phone: '+1 (415) 555-0375',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_priya.jpg',
      address: '324 Hayes St, Floor 2',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-07-19T12:00:00Z',
      lastActiveAt: '2026-11-12T20:05:00Z',
    },
    {
      id: 'user-pro-lucas',
      name: 'Lucas Bennett',
      email: 'lucas@cedarsound.org',
      phone: '+1 (415) 555-0412',
      role: 'professional',
      authProvider: 'admin_provisioned',
      avatarUrl: '/images/pro_avatar_lucas.jpg',
      address: '912 Irving St',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-08-03T15:20:00Z',
      lastActiveAt: '2026-11-11T19:40:00Z',
    },
    {
      id: 'user-admin-1',
      name: 'Dipendra Kumar',
      email: 'admin@reserveme.org',
      phone: '+1 (415) 555-0100',
      role: 'admin',
      authProvider: 'password',
      avatarUrl: '/images/pro_avatar_marcus.jpg',
      address: '101 Howard St, Suite 400',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: '2026-01-15T08:00:00Z',
      lastActiveAt: '2026-11-13T07:25:00Z',
    },
    {
      id: 'user-customer-2',
      name: 'Jordan Patel',
      email: 'jordan.patel@example.com',
      phone: '+1 (415) 555-0488',
      role: 'customer',
      authProvider: 'password',
      avatarUrl: '/images/pro_avatar_david.jpg',
      address: '410 Folsom St',
      city: 'San Francisco, CA',
      suspended: false,
      walletBalanceCents: 5000,
      savedPaymentMethods: [
        {
          id: 'pm-seed-3',
          type: 'card',
          label: 'Mastercard ending in 8810',
          last4: '8810',
          expiry: '11/27',
          isDefault: true,
        },
      ],
      walletTransactions: [],
      createdAt: '2026-09-09T10:30:00Z',
      lastActiveAt: '2026-11-12T13:15:00Z',
    },
  ];

  const professionals: ProfessionalProfile[] = [
    {
      id: 'pro-elena',
      userId: 'user-pro-elena',
      name: 'Elena Vance',
      businessName: 'Atelier Vance Hair & Color',
      tagline: 'Precision architectural cutting & botanical color studio',
      category: 'Beauty & Grooming',
      description:
        'A quiet, daylight-filled salon in Jackson Square specializing in tailored dry cuts, dimensional balayage, and scalp restoration treatments.',
      avatarUrl: '/images/pro_avatar_elena.jpg',
      coverUrl: '/images/hero_reserve_studio.jpg',
      galleryImages: ['/images/hero_reserve_studio.jpg', '/images/bento_workspace_cockpit.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0191',
      email: 'elena@ateliervance.com',
      website: 'https://ateliervance.example.com',
      address: '418 Jackson St, Suite 200, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Jackson Square',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Jackson Square',
      latitude: 37.7964,
      longitude: -122.4024,
      verified: true,
      bookingEnabled: true,
      establishedYear: 2019,
      staffCount: 4,
      averageRating: 4.9,
      reviewCount: 2,
      startingPriceCents: 9500,
      averageWaitMinutes: 10,
      nextAvailableLabel: 'Today, 2:30 PM',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'cash', 'apple_pay'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-elena-1',
          providerId: 'pro-elena',
          name: 'Signature Architectural Cut & Finish',
          description: 'Tailored consultation, precision dry cut, botanical wash, and blowout.',
          category: 'Beauty & Grooming',
          durationMin: 60,
          priceCents: 13500,
          active: true,
        },
        {
          id: 'srv-elena-2',
          providerId: 'pro-elena',
          name: 'Lived-In Dimensional Balayage',
          description: 'Custom hand-painted gloss and bond-building treatment.',
          category: 'Beauty & Grooming',
          durationMin: 150,
          priceCents: 28000,
          active: true,
        },
        {
          id: 'srv-elena-3',
          providerId: 'pro-elena',
          name: 'Restorative Scalp Ritual',
          description: 'Micro-mist hydration, lymphatic massage, and smoothing mask.',
          category: 'Beauty & Grooming',
          durationMin: 45,
          priceCents: 9500,
          active: true,
        },
      ],
    },
    {
      id: 'pro-marcus',
      userId: 'user-pro-marcus',
      name: 'Marcus Reid',
      businessName: 'Kinetix Sports Rehab & PT',
      tagline: 'One-on-one orthopedic therapy & mobility diagnostics',
      category: 'Health & Wellness',
      description:
        'Evidence-driven physical therapy clinic helping runners, cyclists, and desk professionals resolve chronic pain and build resilient movement.',
      avatarUrl: '/images/pro_avatar_marcus.jpg',
      coverUrl: '/images/hero_reserve_studio.jpg',
      galleryImages: ['/images/hero_reserve_studio.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0218',
      email: 'marcus@kinetixpt.com',
      website: 'https://kinetixpt.example.com',
      address: '1850 Divisadero St, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Pacific Heights',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Pacific Heights',
      latitude: 37.7867,
      longitude: -122.4398,
      verified: true,
      bookingEnabled: true,
      establishedYear: 2020,
      staffCount: 3,
      averageRating: 5.0,
      reviewCount: 1,
      startingPriceCents: 11000,
      averageWaitMinutes: 8,
      nextAvailableLabel: 'Today, 4:00 PM',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'hsa', 'cash'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-marcus-1',
          providerId: 'pro-marcus',
          name: 'Initial Biomechanical Assessment',
          description: '60-minute full-body movement screen, manual therapy, and recovery roadmap.',
          category: 'Health & Wellness',
          durationMin: 60,
          priceCents: 17500,
          active: true,
        },
        {
          id: 'srv-marcus-2',
          providerId: 'pro-marcus',
          name: 'Targeted Manual Therapy Session',
          description: 'Focused joint mobilization, dry needling, and tissue release.',
          category: 'Health & Wellness',
          durationMin: 45,
          priceCents: 13000,
          active: true,
        },
        {
          id: 'srv-marcus-3',
          providerId: 'pro-marcus',
          name: 'Runner Gait & Cadence Tune-Up',
          description: 'Video stride analysis and corrective strength programming.',
          category: 'Health & Wellness',
          durationMin: 45,
          priceCents: 11000,
          active: true,
        },
      ],
    },
    {
      id: 'pro-sophia',
      userId: 'user-pro-sophia',
      name: 'Sophia Mercer',
      businessName: 'Mercer Frame Creative Studio',
      tagline: 'Editorial portraits, brand photography & studio direction',
      category: 'Creative & Photo',
      description:
        'Natural-light loft studio in Dogpatch offering executive headshots, founder brand storytelling, and architectural product campaigns.',
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      coverUrl: '/images/bento_workspace_cockpit.jpg',
      galleryImages: ['/images/bento_workspace_cockpit.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0264',
      email: 'sophia@mercerframe.studio',
      website: 'https://mercerframe.example.com',
      address: '550 18th St, Loft 3, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Dogpatch',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Dogpatch',
      latitude: 37.7629,
      longitude: -122.3885,
      verified: true,
      bookingEnabled: true,
      establishedYear: 2021,
      staffCount: 2,
      averageRating: 4.8,
      reviewCount: 1,
      startingPriceCents: 22000,
      averageWaitMinutes: 15,
      nextAvailableLabel: 'Tomorrow, 10:00 AM',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'invoice'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-sophia-1',
          providerId: 'pro-sophia',
          name: 'Executive Editorial Portrait Session',
          description: '90-minute studio portrait session with 8 retouched high-res selects.',
          category: 'Creative & Photo',
          durationMin: 90,
          priceCents: 34000,
          active: true,
        },
        {
          id: 'srv-sophia-2',
          providerId: 'pro-sophia',
          name: 'Founder Brand Story Half-Day',
          description: 'On-location or loft shoot for website, press, and social assets.',
          category: 'Creative & Photo',
          durationMin: 180,
          priceCents: 68000,
          active: true,
        },
        {
          id: 'srv-sophia-3',
          providerId: 'pro-sophia',
          name: 'Express Studio Headshot',
          description: 'Focused 30-minute portrait shoot with 3 color-graded deliverables.',
          category: 'Creative & Photo',
          durationMin: 30,
          priceCents: 22000,
          active: true,
        },
      ],
    },
    {
      id: 'pro-david',
      userId: 'user-pro-david',
      name: 'David Morales',
      businessName: 'Form & Tempo Movement Lab',
      tagline: 'Private reformer Pilates & athletic conditioning',
      category: 'Fitness & Movement',
      description:
        'Boutique Marina training studio combining precision reformer Pilates with functional kettlebell strength in private and semi-private sessions.',
      avatarUrl: '/images/pro_avatar_david.jpg',
      coverUrl: '/images/hero_reserve_studio.jpg',
      galleryImages: ['/images/hero_reserve_studio.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0309',
      email: 'david@formmovement.co',
      website: 'https://formmovement.example.com',
      address: '2140 Chestnut St, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Marina District',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Marina District',
      latitude: 37.8004,
      longitude: -122.4388,
      verified: true,
      bookingEnabled: true,
      establishedYear: 2022,
      staffCount: 5,
      averageRating: 4.9,
      reviewCount: 0,
      startingPriceCents: 8500,
      averageWaitMinutes: 5,
      nextAvailableLabel: 'Today, 5:15 PM',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'apple_pay', 'cash'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-david-1',
          providerId: 'pro-david',
          name: 'Private Reformer Pilates (1:1)',
          description: 'Customized 55-minute spinal alignment and core conditioning session.',
          category: 'Fitness & Movement',
          durationMin: 55,
          priceCents: 12000,
          active: true,
        },
        {
          id: 'srv-david-2',
          providerId: 'pro-david',
          name: 'Strength & Mobility Hybrid Coaching',
          description: 'Progressive strength blocks paired with thoracic and hip mobility.',
          category: 'Fitness & Movement',
          durationMin: 60,
          priceCents: 11500,
          active: true,
        },
        {
          id: 'srv-david-3',
          providerId: 'pro-david',
          name: 'Posture Reset Intro Session',
          description: 'Diagnostic assessment and guided intro reformer sequence.',
          category: 'Fitness & Movement',
          durationMin: 45,
          priceCents: 8500,
          active: true,
        },
      ],
    },
    {
      id: 'pro-priya',
      userId: 'user-pro-priya',
      name: 'Priya Kapoor',
      businessName: 'Solace Skin & Dermal Lab',
      tagline: 'Clinical barrier facials & LED phototherapy in Hayes Valley',
      category: 'Beauty & Grooming',
      description:
        'Calm, clinical skincare practice focused on barrier repair, lymphatic sculpting, and non-invasive dermal resurfacing.',
      avatarUrl: '/images/pro_avatar_priya.jpg',
      coverUrl: '/images/hero_reserve_studio.jpg',
      galleryImages: ['/images/hero_reserve_studio.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0375',
      email: 'priya@solacelab.skin',
      website: 'https://solacelab.example.com',
      address: '324 Hayes St, Floor 2, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Hayes Valley',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Hayes Valley',
      latitude: 37.7769,
      longitude: -122.4219,
      verified: true,
      bookingEnabled: true,
      establishedYear: 2020,
      staffCount: 3,
      averageRating: 4.9,
      reviewCount: 1,
      startingPriceCents: 14000,
      averageWaitMinutes: 10,
      nextAvailableLabel: 'Tomorrow, 11:30 AM',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'cash'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-priya-1',
          providerId: 'pro-priya',
          name: 'Bespoke Clinical Barrier Facial',
          description: 'Gentle enzymatic exfoliation, ultrasonic extraction, and LED therapy.',
          category: 'Beauty & Grooming',
          durationMin: 75,
          priceCents: 18500,
          active: true,
        },
        {
          id: 'srv-priya-2',
          providerId: 'pro-priya',
          name: 'Sculptural Buccal & Lymphatic Lift',
          description: 'Deep facial fascia release to depuff and restore contour.',
          category: 'Beauty & Grooming',
          durationMin: 60,
          priceCents: 16500,
          active: true,
        },
        {
          id: 'srv-priya-3',
          providerId: 'pro-priya',
          name: 'Express Hydration & LED Glow',
          description: 'Targeted hyaluronic infusion and medical-grade red light session.',
          category: 'Beauty & Grooming',
          durationMin: 40,
          priceCents: 14000,
          active: true,
        },
      ],
    },
    {
      id: 'pro-lucas',
      userId: 'user-pro-lucas',
      name: 'Lucas Bennett',
      businessName: 'Cedar Sound Studio & Lessons',
      tagline: 'Acoustic guitar, songwriting & studio production coaching',
      category: 'Education & Music',
      description:
        'Warm, cedar-lined Inner Sunset teaching studio offering 1-on-1 guitar mastery, ear training, and Ableton production mentorship.',
      avatarUrl: '/images/pro_avatar_lucas.jpg',
      coverUrl: '/images/bento_workspace_cockpit.jpg',
      galleryImages: ['/images/bento_workspace_cockpit.jpg'],
      maxGalleryImages: 6,
      phone: '+1 (415) 555-0412',
      email: 'lucas@cedarsound.org',
      website: 'https://cedarsound.example.com',
      address: '912 Irving St, San Francisco, CA',
      city: 'San Francisco',
      neighborhood: 'Inner Sunset',
      country: 'United States',
      state: 'California',
      district: 'San Francisco',
      landmark: 'Inner Sunset',
      latitude: 37.7638,
      longitude: -122.4677,
      verified: false,
      bookingEnabled: false,
      establishedYear: 2023,
      staffCount: 1,
      averageRating: 4.8,
      reviewCount: 0,
      startingPriceCents: 7500,
      averageWaitMinutes: 20,
      nextAvailableLabel: 'Waitlist Open',
      currency: 'USD',
      platformFeeCents: 500,
      paymentMethods: ['card', 'wallet', 'cash'],
      weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
      services: [
        {
          id: 'srv-lucas-1',
          providerId: 'pro-lucas',
          name: 'Private Acoustic Guitar Coaching',
          description: 'Fingerstyle technique, chord voicing, and repertoire tailored to your level.',
          category: 'Education & Music',
          durationMin: 60,
          priceCents: 8500,
          active: true,
        },
        {
          id: 'srv-lucas-2',
          providerId: 'pro-lucas',
          name: 'Songwriting & Arrangement Workshop',
          description: 'Structure, vocal phrasing, and demo recording in our studio.',
          category: 'Education & Music',
          durationMin: 90,
          priceCents: 12500,
          active: true,
        },
        {
          id: 'srv-lucas-3',
          providerId: 'pro-lucas',
          name: 'Intro Studio Trial Lesson',
          description: '45-minute goal diagnostic and hands-on playing session.',
          category: 'Education & Music',
          durationMin: 45,
          priceCents: 7500,
          active: true,
        },
      ],
    },
  ];

  const today = new Date();
  const fmtDate = (offsetDays: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };

  const bookings: BookingRecord[] = [
    {
      id: 'bk-101',
      providerId: 'pro-elena',
      providerName: 'Elena Vance',
      providerBusinessName: 'Atelier Vance Hair & Color',
      providerAvatarUrl: '/images/pro_avatar_elena.jpg',
      providerAddress: '418 Jackson St, Suite 200, San Francisco, CA',
      serviceId: 'srv-elena-1',
      serviceName: 'Signature Architectural Cut & Finish',
      serviceCategory: 'Beauty & Grooming',
      durationMin: 60,
      lineItems: [
        {
          serviceId: 'srv-elena-1',
          name: 'Signature Architectural Cut & Finish',
          durationMin: 60,
          priceCents: 13500,
          quantity: 1,
        },
      ],
      subtotalCents: 13500,
      platformFeeCents: 500,
      taxCents: 1148,
      currency: 'USD',
      customerId: 'user-customer-1',
      customerName: 'Maya Lin',
      customerEmail: 'maya@example.com',
      customerPhone: '+1 (415) 555-0142',
      date: fmtDate(1),
      time: '14:30',
      status: 'confirmed',
      paymentStatus: 'unpaid',
      paymentMethod: 'card',
      priceCents: 15148,
      queueMinutes: 10,
      queueOrder: 2,
      notes: 'Prefer dry layering around collarbone.',
      createdAt: '2026-11-11T16:12:00Z',
    },
    {
      id: 'bk-102',
      providerId: 'pro-priya',
      providerName: 'Priya Kapoor',
      providerBusinessName: 'Solace Skin & Dermal Lab',
      providerAvatarUrl: '/images/pro_avatar_priya.jpg',
      providerAddress: '324 Hayes St, Floor 2, San Francisco, CA',
      serviceId: 'srv-priya-1',
      serviceName: 'Bespoke Clinical Barrier Facial',
      serviceCategory: 'Beauty & Grooming',
      durationMin: 75,
      lineItems: [
        {
          serviceId: 'srv-priya-1',
          name: 'Bespoke Clinical Barrier Facial',
          durationMin: 75,
          priceCents: 18500,
          quantity: 1,
        },
      ],
      subtotalCents: 18500,
      platformFeeCents: 500,
      taxCents: 1573,
      currency: 'USD',
      customerId: 'user-customer-1',
      customerName: 'Maya Lin',
      customerEmail: 'maya@example.com',
      customerPhone: '+1 (415) 555-0142',
      date: fmtDate(3),
      time: '11:00',
      status: 'pending',
      paymentStatus: 'unpaid',
      paymentMethod: 'card',
      priceCents: 20573,
      queueMinutes: 10,
      queueOrder: 1,
      notes: 'Sensitive skin around cheeks.',
      createdAt: '2026-11-12T09:40:00Z',
    },
    {
      id: 'bk-103',
      providerId: 'pro-marcus',
      providerName: 'Marcus Reid',
      providerBusinessName: 'Kinetix Sports Rehab & PT',
      providerAvatarUrl: '/images/pro_avatar_marcus.jpg',
      providerAddress: '1850 Divisadero St, San Francisco, CA',
      serviceId: 'srv-marcus-1',
      serviceName: 'Initial Biomechanical Assessment',
      serviceCategory: 'Health & Wellness',
      durationMin: 60,
      lineItems: [
        {
          serviceId: 'srv-marcus-1',
          name: 'Initial Biomechanical Assessment',
          durationMin: 60,
          priceCents: 17500,
          quantity: 1,
        },
      ],
      subtotalCents: 17500,
      platformFeeCents: 500,
      taxCents: 1488,
      currency: 'USD',
      customerId: 'user-customer-1',
      customerName: 'Maya Lin',
      customerEmail: 'maya@example.com',
      customerPhone: '+1 (415) 555-0142',
      date: fmtDate(-4),
      time: '10:00',
      status: 'completed',
      paymentStatus: 'paid',
      paymentMethod: 'card',
      priceCents: 19488,
      queueMinutes: 0,
      queueOrder: 1,
      notes: 'Right shoulder mobility check.',
      createdAt: '2026-11-04T13:00:00Z',
    },
    {
      id: 'bk-104',
      providerId: 'pro-elena',
      providerName: 'Elena Vance',
      providerBusinessName: 'Atelier Vance Hair & Color',
      providerAvatarUrl: '/images/pro_avatar_elena.jpg',
      providerAddress: '418 Jackson St, Suite 200, San Francisco, CA',
      serviceId: 'srv-elena-2',
      serviceName: 'Lived-In Dimensional Balayage',
      serviceCategory: 'Beauty & Grooming',
      durationMin: 150,
      lineItems: [
        {
          serviceId: 'srv-elena-2',
          name: 'Lived-In Dimensional Balayage',
          durationMin: 150,
          priceCents: 28000,
          quantity: 1,
        },
      ],
      subtotalCents: 28000,
      platformFeeCents: 500,
      taxCents: 2380,
      currency: 'USD',
      customerId: 'user-customer-2',
      customerName: 'Jordan Patel',
      customerEmail: 'jordan.patel@example.com',
      customerPhone: '+1 (415) 555-0488',
      date: fmtDate(0),
      time: '13:00',
      status: 'checked_in',
      paymentStatus: 'unpaid',
      paymentMethod: 'apple_pay',
      priceCents: 30880,
      queueMinutes: 5,
      queueOrder: 1,
      notes: 'Warm honey tone.',
      createdAt: '2026-11-10T11:20:00Z',
    },
    {
      id: 'bk-105',
      providerId: 'pro-elena',
      providerName: 'Elena Vance',
      providerBusinessName: 'Atelier Vance Hair & Color',
      providerAvatarUrl: '/images/pro_avatar_elena.jpg',
      providerAddress: '418 Jackson St, Suite 200, San Francisco, CA',
      serviceId: 'srv-elena-3',
      serviceName: 'Restorative Scalp Ritual',
      serviceCategory: 'Beauty & Grooming',
      durationMin: 45,
      lineItems: [
        {
          serviceId: 'srv-elena-3',
          name: 'Restorative Scalp Ritual',
          durationMin: 45,
          priceCents: 9500,
          quantity: 1,
        },
      ],
      subtotalCents: 9500,
      platformFeeCents: 500,
      taxCents: 808,
      currency: 'USD',
      customerId: 'user-customer-1',
      customerName: 'Maya Lin',
      customerEmail: 'maya@example.com',
      customerPhone: '+1 (415) 555-0142',
      date: fmtDate(-9),
      time: '15:30',
      status: 'completed',
      paymentStatus: 'paid',
      paymentMethod: 'card',
      priceCents: 10808,
      queueMinutes: 0,
      queueOrder: 1,
      notes: '',
      createdAt: '2026-11-01T14:00:00Z',
    },
    {
      id: 'bk-106',
      providerId: 'pro-elena',
      providerName: 'Elena Vance',
      providerBusinessName: 'Atelier Vance Hair & Color',
      providerAvatarUrl: '/images/pro_avatar_elena.jpg',
      providerAddress: '418 Jackson St, Suite 200, San Francisco, CA',
      serviceId: 'srv-elena-1',
      serviceName: 'Signature Architectural Cut & Finish',
      serviceCategory: 'Beauty & Grooming',
      durationMin: 60,
      lineItems: [
        {
          serviceId: 'srv-elena-1',
          name: 'Signature Architectural Cut & Finish',
          durationMin: 60,
          priceCents: 13500,
          quantity: 1,
        },
      ],
      subtotalCents: 13500,
      platformFeeCents: 500,
      taxCents: 1148,
      currency: 'USD',
      customerId: 'user-customer-ext-1',
      customerName: 'Claire Donovan',
      customerEmail: 'claire.d@example.com',
      customerPhone: '+1 (415) 555-0921',
      date: fmtDate(0),
      time: '16:00',
      status: 'confirmed',
      paymentStatus: 'unpaid',
      paymentMethod: 'cash',
      priceCents: 15148,
      queueMinutes: 15,
      queueOrder: 3,
      notes: 'First visit.',
      createdAt: '2026-11-12T18:00:00Z',
    },
    {
      id: 'bk-107',
      providerId: 'pro-david',
      providerName: 'David Morales',
      providerBusinessName: 'Form & Tempo Movement Lab',
      providerAvatarUrl: '/images/pro_avatar_david.jpg',
      providerAddress: '2140 Chestnut St, San Francisco, CA',
      serviceId: 'srv-david-1',
      serviceName: 'Private Reformer Pilates (1:1)',
      serviceCategory: 'Fitness & Movement',
      durationMin: 55,
      lineItems: [
        {
          serviceId: 'srv-david-1',
          name: 'Private Reformer Pilates (1:1)',
          durationMin: 55,
          priceCents: 12000,
          quantity: 1,
        },
      ],
      subtotalCents: 12000,
      platformFeeCents: 500,
      taxCents: 1020,
      currency: 'USD',
      customerId: 'user-customer-2',
      customerName: 'Jordan Patel',
      customerEmail: 'jordan.patel@example.com',
      customerPhone: '+1 (415) 555-0488',
      date: fmtDate(2),
      time: '09:30',
      status: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'card',
      priceCents: 13520,
      queueMinutes: 5,
      queueOrder: 1,
      notes: '',
      createdAt: '2026-11-11T10:00:00Z',
    },
    {
      id: 'bk-108',
      providerId: 'pro-sophia',
      providerName: 'Sophia Mercer',
      providerBusinessName: 'Mercer Frame Creative Studio',
      providerAvatarUrl: '/images/pro_avatar_sophia.jpg',
      providerAddress: '550 18th St, Loft 3, San Francisco, CA',
      serviceId: 'srv-sophia-1',
      serviceName: 'Executive Editorial Portrait Session',
      serviceCategory: 'Creative & Photo',
      durationMin: 90,
      lineItems: [
        {
          serviceId: 'srv-sophia-1',
          name: 'Executive Editorial Portrait Session',
          durationMin: 90,
          priceCents: 34000,
          quantity: 1,
        },
      ],
      subtotalCents: 34000,
      platformFeeCents: 500,
      taxCents: 2890,
      currency: 'USD',
      customerId: 'user-customer-ext-2',
      customerName: 'Hannah Park',
      customerEmail: 'hannah.park@example.com',
      customerPhone: '+1 (415) 555-0744',
      date: fmtDate(-2),
      time: '11:30',
      status: 'completed',
      paymentStatus: 'paid',
      paymentMethod: 'card',
      priceCents: 37390,
      queueMinutes: 0,
      queueOrder: 1,
      notes: 'Press kit portraits.',
      createdAt: '2026-11-07T09:15:00Z',
    },
  ];

  const reviews: ReviewRecord[] = [
    {
      id: 'rev-1',
      providerId: 'pro-elena',
      providerBusinessName: 'Atelier Vance Hair & Color',
      bookingId: 'bk-105',
      serviceName: 'Restorative Scalp Ritual',
      customerId: 'user-customer-1',
      customerName: 'Maya Lin',
      rating: 5,
      comment:
        'Quiet, unhurried studio and the scalp ritual made an immediate difference. Booking and check-in took under a minute.',
      reply:
        'Thank you so much, Maya! Looking forward to seeing you for your architectural cut tomorrow.',
      status: 'published',
      createdAt: '2026-11-02T17:30:00Z',
    },
    {
      id: 'rev-2',
      providerId: 'pro-elena',
      providerBusinessName: 'Atelier Vance Hair & Color',
      serviceName: 'Signature Architectural Cut & Finish',
      customerId: 'user-customer-2',
      customerName: 'Jordan Patel',
      rating: 5,
      comment: 'Best dry cut in San Francisco. Grows out cleanly even two months later.',
      reply: '',
      status: 'published',
      createdAt: '2026-10-28T12:15:00Z',
    },
    {
      id: 'rev-3',
      providerId: 'pro-marcus',
      providerBusinessName: 'Kinetix Sports Rehab & PT',
      serviceName: 'Initial Biomechanical Assessment',
      customerId: 'user-customer-2',
      customerName: 'Jordan Patel',
      rating: 5,
      comment:
        'Marcus pinpointed my ankle mobility bottleneck within 15 minutes and gave a clear 3-week plan.',
      reply: 'Great working with you, Jordan — keep up the calf eccentric progressions!',
      status: 'published',
      createdAt: '2026-11-05T19:00:00Z',
    },
    {
      id: 'rev-4',
      providerId: 'pro-sophia',
      providerBusinessName: 'Mercer Frame Creative Studio',
      serviceName: 'Executive Editorial Portrait Session',
      customerId: 'user-customer-ext-2',
      customerName: 'Hannah Park',
      rating: 5,
      comment:
        'Sophia made the entire shoot feel effortless and delivered crisp natural-light portraits within 48 hours.',
      reply: '',
      status: 'published',
      createdAt: '2026-11-11T16:40:00Z',
    },
    {
      id: 'rev-5',
      providerId: 'pro-priya',
      providerBusinessName: 'Solace Skin & Dermal Lab',
      serviceName: 'Sculptural Buccal & Lymphatic Lift',
      customerId: 'user-customer-ext-1',
      customerName: 'Claire Donovan',
      rating: 5,
      comment:
        'Thoughtful clinical approach without pushy upsells. Skin felt calm and hydrated all week.',
      reply: 'So glad your skin loved the barrier protocol, Claire!',
      status: 'published',
      createdAt: '2026-11-08T14:20:00Z',
    },
  ];

  const settings: PlatformSettings = {
    categories: [
      'Beauty & Grooming',
      'Health & Wellness',
      'Fitness & Movement',
      'Creative & Photo',
      'Education & Music',
      'Home & Consulting',
    ],
    taxPercent: 8.5,
    bookingLeadHours: 2,
    emailRemindersEnabled: true,
    smsRemindersEnabled: true,
    whatsappEnabled: true,
    whatsappSenderNumber: '+1 (415) 555-0100',
    whatsapp: {
      enabled: true,
      provider: 'meta',
      phoneNumberId: '',
      wabaId: '',
      accessToken: '',
      verifyToken: '',
      apiVersion: 'v21.0',
      senderNumber: '+1 (415) 555-0100',
      defaultDialCode: '',
      notificationsEnabled: true,
      queueAlertsEnabled: true,
      marketingEnabled: false,
      marketingTemplateName: '',
      marketingTemplateLang: 'en',
      webhookUrl: '',
    },
    autoNotifyNextQueue: true,
    autoApproveProviders: false,
    customerVerificationMode: 'both',
    defaultCity: 'Kathmandu, Nepal',
    defaultCurrency: 'INR',
    supportedCurrencies: ['INR', 'NPR'],
    defaultPlatformFeeCents: 500,
    maxGalleryImagesPerPro: 6,
    availablePaymentMethods: ['card', 'wallet', 'cash', 'apple_pay', 'upi', 'hsa', 'invoice'],
    twoFactorPolicy: {
      enabled: false,
      methods: { email: true, authenticator: true },
      requireFor: { admin: false, professional: false, customer: false },
    },
    localAddresses: DEFAULT_LOCAL_ADDRESSES,
    mapEnabled: true,
    mobile: {
      enabled: false,
      apiKey: '',
      keyCreatedAt: null,
      keyLabel: 'Mobile app',
      apkFileName: '',
      apkOriginalName: '',
      apkVersion: '',
      apkSizeBytes: 0,
      apkUploadedAt: null,
    },
    servedCountries: DEFAULT_SERVED_COUNTRIES.map((country) => ({ ...country })),
    units: {
      distanceUnit: 'km',
      timeFormat: '12h',
      currencyDisplay: 'symbol',
    },
    smtp: {
      enabled: false,
      host: '',
      port: 587,
      secure: false,
      username: '',
      password: '',
      fromName: 'ReserveMe',
      fromEmail: '',
      replyTo: '',
    },
    sms: {
      enabled: false,
      provider: 'aakashsms',
      authToken: '',
      senderName: 'ReserveMe',
      otpEnabled: true,
      notificationsEnabled: true,
    },
    liveSupport: {
      enabled: true,
      propertyId: '57d436eacccb3b470cdd26a6',
      widgetId: 'default',
      prefillVisitor: true,
      dashboardUrl: 'https://dashboard.tawk.to/',
    },
    turnstile: {
      enabled: false,
      siteKey: '',
      secretKey: '',
    },
    seo: {
      siteTitle: 'ReserveMe — Local Services & Verified Professional Booking Platform',
      siteDescription:
        'Discover verified local professionals on an interactive map, check live wait times and service pricing, and reserve appointments instantly on ReserveMe.',
      keywords: [
        'ReserveMe',
        'local service booking',
        'find local professionals',
        'appointment scheduling',
        'live queue wait time',
        'salon and wellness booking',
        'verified specialists map',
      ],
      siteUrl: 'https://reserveme.org',
      ogImageUrl: '/assets/aistudio/logo_f7b24cd0.png',
      twitterHandle: '',
      googleSiteVerification: '',
      bingSiteVerification: '',
      indexingEnabled: true,
      allowAiCrawlers: true,
      disallowPaths: [
        '/api/',
        '/admin',
        '/dashboard',
        '/customer',
        '/auth/',
        '/login',
        '/signup',
        '/pricing',
      ],
      robotsExtraLines: '',
      sitemapIncludeStaticPages: true,
      sitemapIncludeProviders: true,
      sitemapIncludeBlog: true,
      sitemapChangeFrequency: 'daily',
      sitemapPriority: 0.8,
    },
    social: {
      youtube: '',
      facebook: '',
      x: '',
      tiktok: '',
      instagram: '',
    },
  };

  const defaultDemoHash = hashPassword('Reserve123!');
  const passwordHashes: Record<string, string> = {};
  for (const u of users) {
    passwordHashes[u.id] = defaultDemoHash;
  }

  const emailLogs: EmailLogRecord[] = [
    {
      id: 'mail-seed-1',
      recipientEmail: 'maya@example.com',
      recipientName: 'Maya Lin',
      subject: 'Booking Confirmed: Signature Architectural Cut & Finish',
      template: 'booking_confirmed',
      bodyPreview: 'Your visit with Atelier Vance Hair & Color is confirmed for tomorrow at 2:30 PM.',
      provider: 'smtp',
      deliveryStatus: 'sent',
      createdAt: '2026-11-11T16:12:05Z',
    },
    {
      id: 'mail-seed-2',
      recipientEmail: 'elena@ateliervance.com',
      recipientName: 'Elena Vance',
      subject: 'New Appointment Scheduled — Maya Lin',
      template: 'booking_confirmed',
      bodyPreview: 'Maya Lin reserved Signature Architectural Cut & Finish tomorrow at 2:30 PM.',
      provider: 'smtp',
      deliveryStatus: 'sent',
      createdAt: '2026-11-11T16:12:06Z',
    },
  ];

  const whatsappLogs: WhatsappLogRecord[] = [];

  const blogs: BlogPost[] = [
    {
      id: 'blog-1',
      title: 'Optimizing Salon & Studio Wait Times with ReserveMe POS',
      slug: 'optimizing-salon-wait-times-reserveme-pos',
      category: 'Operations',
      summary: 'Learn how professional stylists and salon owners use ReserveMe point of sale and queue reordering to reduce customer wait times by 35%.',
      content: 'Running a busy studio requires precise time management. With ReserveMe POS terminal, professionals can instantly add ongoing services, calculate itemized totals with flat platform fees and taxes, and automatically notify the next queued customer via Email and WhatsApp.\n\nBy ensuring transparent wait times and instant updates, studios build deep client trust and boost daily revenue.',
      imageFileName: 'studio_detail_1.jpg',
      authorName: 'Elena Vance',
      publishedAt: '2026-11-10T09:00:00Z',
    },
    {
      id: 'blog-2',
      title: 'Why Map Discovery and Verified Badges Matter for Local Specialists',
      slug: 'why-map-discovery-verified-badges-matter',
      category: 'Growth',
      summary: 'Discover how portrait image markers on an interactive map help customers instantly spot available neighborhood professionals.',
      content: 'When customers open ReserveMe, they see verified local specialists pinned on a live map with green and red availability indicators. This real-time visibility bridges the gap between digital discovery and immediate local service bookings.',
      imageFileName: 'bento_workspace_cockpit.jpg',
      authorName: 'Dipendra Kumar',
      publishedAt: '2026-11-08T14:30:00Z',
    },
  ];

  const subscriptionPlans: SubscriptionPlan[] = [
    {
      id: 'plan-starter',
      name: 'Starter',
      priceCentsPerMonth: 0,
      priceCentsPerYear: 0,
      features: ['Verified map pin', 'Up to 3 services', 'Online bookings'],
      limits: {
        staffCount: 1,
        servicesCount: 3,
        bookingVolume: 50,
        reportsEnabled: false,
        smsEnabled: false,
        storageGb: 1,
      },
    },
    {
      id: 'plan-pro',
      name: 'Independent Pro',
      priceCentsPerMonth: 2900,
      priceCentsPerYear: 29000,
      features: ['Unlimited services', 'Deliver Service POS', 'Client CRM', 'Review replies'],
      limits: {
        staffCount: 5,
        servicesCount: 20,
        bookingVolume: 500,
        reportsEnabled: true,
        smsEnabled: true,
        storageGb: 10,
      },
    },
    {
      id: 'plan-studio',
      name: 'Multi-Studio Operator',
      priceCentsPerMonth: 8900,
      priceCentsPerYear: 89000,
      features: ['Multi-provider governance', 'Advanced reports', 'Priority support'],
      limits: {
        staffCount: 25,
        servicesCount: 100,
        bookingVolume: 3000,
        reportsEnabled: true,
        smsEnabled: true,
        storageGb: 100,
      },
    },
  ];

  const providerSubscriptions: ProviderSubscription[] = [
    {
      id: 'sub-elena',
      providerId: 'pro-elena',
      providerBusinessName: 'Atelier Vance Hair & Color',
      planId: 'plan-pro',
      planName: 'Independent Pro',
      billingCycle: 'monthly',
      status: 'active',
      startedAt: '2026-08-01T10:00:00Z',
      renewsAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'sub-marcus',
      providerId: 'pro-marcus',
      providerBusinessName: 'Kinetix Sports Rehab & PT',
      planId: 'plan-pro',
      planName: 'Independent Pro',
      billingCycle: 'yearly',
      status: 'active',
      startedAt: '2026-06-15T10:00:00Z',
      renewsAt: '2027-06-15T10:00:00Z',
    },
    {
      id: 'sub-sophia',
      providerId: 'pro-sophia',
      providerBusinessName: 'Mercer Frame Creative Studio',
      planId: 'plan-starter',
      planName: 'Starter',
      billingCycle: 'monthly',
      status: 'expired',
      startedAt: '2026-07-01T10:00:00Z',
      renewsAt: '2026-08-01T10:00:00Z',
    },
    {
      id: 'sub-david',
      providerId: 'pro-david',
      providerBusinessName: 'Form & Tempo Movement Lab',
      planId: 'plan-pro',
      planName: 'Independent Pro',
      billingCycle: 'monthly',
      status: 'suspended',
      startedAt: '2026-09-01T10:00:00Z',
      renewsAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'sub-priya',
      providerId: 'pro-priya',
      providerBusinessName: 'Solace Skin & Dermal Lab',
      planId: 'plan-studio',
      planName: 'Multi-Studio Operator',
      billingCycle: 'yearly',
      status: 'active',
      startedAt: '2026-10-01T10:00:00Z',
      renewsAt: '2027-10-01T10:00:00Z',
    },
    {
      id: 'sub-lucas',
      providerId: 'pro-lucas',
      providerBusinessName: 'Cedar Sound Studio & Lessons',
      planId: 'plan-starter',
      planName: 'Starter',
      billingCycle: 'monthly',
      status: 'cancelled',
      startedAt: '2026-08-20T10:00:00Z',
      renewsAt: '2026-09-20T10:00:00Z',
    },
  ];

  const auditLogs: AuditLogRecord[] = [];

  const commissionConfigs: ProviderCommissionConfig[] = [
    {
      providerId: 'pro-elena',
      model: 'per_reservation',
      percentBps: 1000,
      perReservationFeeCents: 0,
      monthlyFeeCents: 0,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
    {
      providerId: 'pro-marcus',
      model: 'monthly_rental',
      percentBps: 0,
      perReservationFeeCents: 0,
      monthlyFeeCents: 25000,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
    {
      providerId: 'pro-sophia',
      model: 'per_reservation',
      percentBps: 800,
      perReservationFeeCents: 0,
      monthlyFeeCents: 0,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
    {
      providerId: 'pro-david',
      model: 'per_reservation',
      percentBps: 1200,
      perReservationFeeCents: 0,
      monthlyFeeCents: 0,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
    {
      providerId: 'pro-priya',
      model: 'monthly_rental',
      percentBps: 0,
      perReservationFeeCents: 0,
      monthlyFeeCents: 35000,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
    {
      providerId: 'pro-lucas',
      model: 'per_reservation',
      percentBps: 700,
      perReservationFeeCents: 0,
      monthlyFeeCents: 0,
      currency: 'USD',
      active: true,
      updatedAt: '2026-11-01T09:00:00Z',
    },
  ];

  const commissionCharges: CommissionCharge[] = [];

  return {
    users,
    passwordHashes,
    professionals,
    bookings,
    reviews,
    emailLogs,
    whatsappLogs,
    blogs,
    subscriptionPlans,
    providerSubscriptions,
    auditLogs,
    commissionConfigs,
    commissionCharges,
    cashCounters: [],
    providerClients: [],
    twoFactorSecrets: {},
    savedProvidersByCustomer: {
      'user-customer-1': ['pro-elena', 'pro-priya'],
      'user-customer-2': ['pro-david'],
    },
    settings,
    version: 1,
  };
}

const globalForStore = globalThis as typeof globalThis & {
  __reserveStore?: ReserveStore;
};

function hydrateStore(parsed: ReserveStore): ReserveStore {
  const seed = createSeedStore();

  const servedCountries =
    Array.isArray(parsed.settings?.servedCountries) && parsed.settings.servedCountries.length > 0
      ? parsed.settings.servedCountries
      : seed.settings.servedCountries;

  // Only currencies of served markets are valid for the marketplace.
  const supportedCurrencies = Array.from(
    new Set(servedCountries.map((country) => country.currency))
  );

  const defaultMarket =
    servedCountries.find((country) => country.isDefault) ?? servedCountries[0] ?? null;

  const requestedDefaultCurrency = parsed.settings?.defaultCurrency ?? seed.settings.defaultCurrency;
  const defaultCurrency =
    defaultMarket && !supportedCurrencies.includes(requestedDefaultCurrency)
      ? defaultMarket.currency
      : requestedDefaultCurrency;

  // Two-step secrets are stored outside `users` so they can never leak through an
  // API payload. Older stores kept them inside the user record — migrate on load.
  const twoFactorSecrets: Record<string, TwoFactorSecretRecord> = {
    ...(parsed.twoFactorSecrets ?? {}),
  };

  return {
    ...seed,
    ...parsed,
    passwordHashes: parsed.passwordHashes ?? seed.passwordHashes,
    emailLogs: parsed.emailLogs ?? seed.emailLogs,
    whatsappLogs: parsed.whatsappLogs ?? seed.whatsappLogs,
    blogs: (Array.isArray(parsed.blogs) ? parsed.blogs : seed.blogs).map((post) => ({
      ...post,
      status: post.status === 'draft' ? 'draft' : 'published',
      metaTitle: post.metaTitle ?? '',
      metaDescription: post.metaDescription ?? '',
      metaKeywords: post.metaKeywords ?? '',
      updatedAt: post.updatedAt ?? post.publishedAt,
    })),
    subscriptionPlans:
      Array.isArray(parsed.subscriptionPlans) && parsed.subscriptionPlans.length > 0
        ? parsed.subscriptionPlans
        : seed.subscriptionPlans,
    providerSubscriptions: Array.isArray(parsed.providerSubscriptions)
      ? parsed.providerSubscriptions
      : seed.providerSubscriptions,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : seed.auditLogs,
    commissionConfigs:
      Array.isArray(parsed.commissionConfigs) && parsed.commissionConfigs.length > 0
        ? parsed.commissionConfigs
        : seed.commissionConfigs,
    commissionCharges: Array.isArray(parsed.commissionCharges)
      ? parsed.commissionCharges
      : seed.commissionCharges,
    cashCounters: Array.isArray(parsed.cashCounters)
      ? parsed.cashCounters.map((session) => ({
          ...session,
          movements: Array.isArray(session.movements) ? session.movements : [],
        }))
      : seed.cashCounters,
    providerClients: Array.isArray(parsed.providerClients)
      ? parsed.providerClients
      : seed.providerClients,
    settings: {
      ...seed.settings,
      ...(parsed.settings ?? {}),
      defaultCurrency,
      localAddresses:
        Array.isArray(parsed.settings?.localAddresses) && parsed.settings.localAddresses.length > 0
          ? parsed.settings.localAddresses
          : seed.settings.localAddresses,
      availablePaymentMethods:
        Array.isArray(parsed.settings?.availablePaymentMethods) &&
        parsed.settings.availablePaymentMethods.length > 0
          ? parsed.settings.availablePaymentMethods
          : seed.settings.availablePaymentMethods,
      supportedCurrencies,
      customerVerificationMode:
        parsed.settings?.customerVerificationMode === 'either' ? 'either' : 'both',
      smtp: {
        ...seed.settings.smtp,
        ...(parsed.settings?.smtp ?? {}),
      },
      sms: {
        ...seed.settings.sms,
        ...(parsed.settings?.sms ?? {}),
      },
      liveSupport: {
        ...seed.settings.liveSupport,
        ...(parsed.settings?.liveSupport ?? {}),
      },
      turnstile: {
        ...seed.settings.turnstile,
        ...(parsed.settings?.turnstile ?? {}),
      },
      seo: {
        ...seed.settings.seo,
        ...(parsed.settings?.seo ?? {}),
        keywords: Array.isArray(parsed.settings?.seo?.keywords)
          ? parsed.settings.seo.keywords
          : seed.settings.seo.keywords,
        disallowPaths: Array.isArray(parsed.settings?.seo?.disallowPaths)
          ? parsed.settings.seo.disallowPaths
          : seed.settings.seo.disallowPaths,
      },
      social: {
        ...seed.settings.social,
        ...(parsed.settings?.social ?? {}),
      },
      mobile: {
        ...seed.settings.mobile,
        ...(parsed.settings?.mobile ?? {}),
      },
      whatsapp: {
        ...seed.settings.whatsapp,
        ...(parsed.settings?.whatsapp ?? {}),
      },
      servedCountries,
      units: {
        ...seed.settings.units,
        ...(parsed.settings?.units ?? {}),
      },
      twoFactorPolicy: {
        ...seed.settings.twoFactorPolicy,
        ...(parsed.settings?.twoFactorPolicy ?? {}),
        methods: {
          ...seed.settings.twoFactorPolicy.methods,
          ...(parsed.settings?.twoFactorPolicy?.methods ?? {}),
        },
        requireFor: {
          ...seed.settings.twoFactorPolicy.requireFor,
          ...(parsed.settings?.twoFactorPolicy?.requireFor ?? {}),
        },
      },
    },
    twoFactorSecrets,
    users: (parsed.users ?? seed.users).map((u) => {
      const legacy = u.twoFactor as
        | (UserTwoFactorState & { secret?: string; recoveryCodes?: string[] })
        | null
        | undefined;
      if (legacy?.secret || legacy?.recoveryCodes) {
        twoFactorSecrets[u.id] = {
          secret: legacy.secret ?? twoFactorSecrets[u.id]?.secret,
          recoveryCodes: legacy.recoveryCodes ?? twoFactorSecrets[u.id]?.recoveryCodes,
        };
      }
      // Seeded demo accounts ship pre-verified so the demo booking flow stays open;
      // accounts created after this feature carry explicit verification flags.
      const seeded = seed.users.some((demo) => demo.id === u.id);
      return {
        ...u,
        walletBalanceCents: u.walletBalanceCents ?? (u.role === 'customer' ? 5000 : 0),
        savedPaymentMethods: u.savedPaymentMethods ?? [],
        walletTransactions: u.walletTransactions ?? [],
        countryCode: u.countryCode ?? 'US',
        currency: u.currency ?? 'USD',
        emailVerified: typeof u.emailVerified === 'boolean' ? u.emailVerified : seeded,
        phoneVerified: typeof u.phoneVerified === 'boolean' ? u.phoneVerified : seeded,
        twoFactor: legacy
          ? {
              enabled: Boolean(legacy.enabled),
              method: legacy.method,
              enabledAt: legacy.enabledAt,
            }
          : null,
      };
    }),
    professionals: (parsed.professionals ?? seed.professionals).map((p) => ({
      ...p,
      currency: p.currency ?? 'USD',
      platformFeeCents: p.platformFeeCents ?? 500,
      listed: p.listed !== false,
      taxEnabled: p.taxEnabled !== false,
      maxGalleryImages: p.maxGalleryImages ?? 6,
      galleryImages: p.galleryImages ?? [p.coverUrl],
      videos: Array.isArray(p.videos) ? p.videos.filter(Boolean) : [],
      averageWaitMinutes: p.averageWaitMinutes ?? 10,
      country: p.country ?? 'United States',
      state: p.state ?? 'California',
      district: p.district ?? 'San Francisco',
      landmark: p.landmark ?? p.neighborhood,
    })),
  };
}

function loadPersistedStore(): ReserveStore | null {
  try {
    if (!fs.existsSync(PERSIST_FILE)) return null;
    // Strip a UTF-8 BOM: editors/scripts may add one and JSON.parse rejects it,
    // which would silently reset the whole store back to the seed.
    const raw = fs.readFileSync(PERSIST_FILE, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw) as ReserveStore;
    if (Array.isArray(parsed?.users) && Array.isArray(parsed?.professionals)) {
      return hydrateStore(parsed);
    }
  } catch (error) {
    // Never silently destroy a store we failed to parse: keep a backup copy for recovery
    // before the seed data replaces it on the next write.
    try {
      fs.copyFileSync(PERSIST_FILE, `${PERSIST_FILE}.bak-${Date.now()}`);
    } catch {
      // Ignore backup failures (read-only filesystem, etc.)
    }
    console.error('[store] Failed to load persisted store; falling back to seed data.', error);
  }
  return null;
}

function saveStoreToDisk(store: ReserveStore): void {
  try {
    fs.mkdirSync(path.dirname(PERSIST_FILE), { recursive: true });
    fs.writeFileSync(PERSIST_FILE, JSON.stringify(store), 'utf8');
  } catch {
    // Ignore read-only filesystem errors
  }
}

export function getStore(): ReserveStore {
  if (!globalForStore.__reserveStore) {
    // Hydrate the seed too, so freshly created stores get defaulted fields
    // (e.g. user countryCode/currency, settings.units) exactly like persisted ones.
    globalForStore.__reserveStore = loadPersistedStore() ?? hydrateStore(createSeedStore());
  } else if (
    !globalForStore.__reserveStore.settings.servedCountries ||
    !globalForStore.__reserveStore.settings.units ||
    !globalForStore.__reserveStore.settings.smtp ||
    !globalForStore.__reserveStore.settings.sms ||
    !globalForStore.__reserveStore.settings.liveSupport ||
    !globalForStore.__reserveStore.settings.turnstile ||
    !globalForStore.__reserveStore.settings.seo ||
    !globalForStore.__reserveStore.settings.social ||
    !Array.isArray(globalForStore.__reserveStore.blogs) ||
    !globalForStore.__reserveStore.settings.mobile ||
    !globalForStore.__reserveStore.settings.twoFactorPolicy ||
    !globalForStore.__reserveStore.twoFactorSecrets ||
    !Array.isArray(globalForStore.__reserveStore.commissionConfigs) ||
    !Array.isArray(globalForStore.__reserveStore.commissionCharges) ||
    !Array.isArray(globalForStore.__reserveStore.auditLogs) ||
    !Array.isArray(globalForStore.__reserveStore.subscriptionPlans) ||
    !Array.isArray(globalForStore.__reserveStore.providerSubscriptions) ||
    !Array.isArray(globalForStore.__reserveStore.cashCounters) ||
    !Array.isArray(globalForStore.__reserveStore.providerClients)
  ) {
    // Backfill collections/settings added after this process booted (long-running dev
    // server or an older persisted store) without losing existing data.
    globalForStore.__reserveStore = hydrateStore(globalForStore.__reserveStore);
  }
  return globalForStore.__reserveStore;
}

export function bumpStoreVersion(): number {
  const store = getStore();
  store.version += 1;
  saveStoreToDisk(store);
  return store.version;
}

export function computeBookingTotals(
  lineItems: { priceCents: number; quantity: number }[],
  platformFeeCents: number,
  taxPercent: number,
  options?: { discountCents?: number }
) {
  const subtotalCents = lineItems.reduce(
    (sum, item) => sum + Math.max(0, item.priceCents) * Math.max(1, item.quantity),
    0
  );
  const discountCents = Math.min(
    subtotalCents,
    Math.max(0, Math.round(options?.discountCents ?? 0))
  );
  const taxableCents = subtotalCents - discountCents;
  const taxCents = Math.round((taxableCents * Math.max(0, taxPercent)) / 100);
  const feeCents = Math.max(0, platformFeeCents);
  return {
    subtotalCents,
    discountCents,
    platformFeeCents: feeCents,
    taxCents,
    totalCents: taxableCents + feeCents + taxCents,
  };
}

export function chargeCustomerWallet(
  userId: string,
  amountCents: number,
  description: string
): { ok: boolean; balanceCents: number; error?: string } {
  const store = getStore();
  const user = store.users.find((u) => u.id === userId);
  if (!user) return { ok: false, balanceCents: 0, error: 'Account not found.' };
  if (amountCents <= 0) return { ok: true, balanceCents: user.walletBalanceCents };
  if (user.walletBalanceCents < amountCents) {
    return {
      ok: false,
      balanceCents: user.walletBalanceCents,
      error: `Insufficient ReserveMe Wallet balance (${(user.walletBalanceCents / 100).toFixed(2)} available).`,
    };
  }
  user.walletBalanceCents -= amountCents;
  const tx: WalletTransaction = {
    id: `wt-${Date.now().toString(36)}`,
    type: 'debit',
    amountCents,
    description,
    paymentMethodLabel: 'ReserveMe Wallet',
    createdAt: new Date().toISOString(),
  };
  user.walletTransactions.unshift(tx);
  bumpStoreVersion();
  void syncUserToSupabase(user);
  return { ok: true, balanceCents: user.walletBalanceCents };
}

export function creditCustomerWallet(
  userId: string,
  amountCents: number,
  description: string,
  paymentMethodLabel?: string
): { ok: boolean; balanceCents: number; transaction?: WalletTransaction } {
  const store = getStore();
  const user = store.users.find((u) => u.id === userId);
  if (!user || amountCents <= 0) return { ok: false, balanceCents: user?.walletBalanceCents ?? 0 };
  user.walletBalanceCents += amountCents;
  const tx: WalletTransaction = {
    id: `wt-${Date.now().toString(36)}`,
    type: 'topup',
    amountCents,
    description,
    paymentMethodLabel: paymentMethodLabel || 'Saved Card',
    createdAt: new Date().toISOString(),
  };
  user.walletTransactions.unshift(tx);
  bumpStoreVersion();
  void syncUserToSupabase(user);
  return { ok: true, balanceCents: user.walletBalanceCents, transaction: tx };
}

export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3959;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round((R * c + Number.EPSILON) * 10) / 10;
}

export function recomputeProviderRatings(providerId: string): void {
  const store = getStore();
  const pro = store.professionals.find((p) => p.id === providerId);
  if (!pro) return;
  const published = store.reviews.filter(
    (r) => r.providerId === providerId && r.status === 'published'
  );
  pro.reviewCount = published.length;
  pro.averageRating = published.length
    ? Math.round((published.reduce((sum, r) => sum + r.rating, 0) / published.length) * 10) / 10
    : 5.0;
  const activePrices = pro.services.filter((s) => s.active).map((s) => s.priceCents);
  pro.startingPriceCents = activePrices.length ? Math.min(...activePrices) : 0;
}

/**
 * Providers a visitor is allowed to see: the admin must have left the profile
 * listed, and the provider must be accepting bookings.
 */
export function isProviderPubliclyVisible(provider: {
  listed?: boolean;
  bookingEnabled: boolean;
}): boolean {
  return provider.listed !== false && provider.bookingEnabled;
}

/** Removes a user account and its stored password hash. */
export function removeUserAccount(userId: string): UserAccount | null {
  const store = getStore();
  const index = store.users.findIndex((u) => u.id === userId);
  if (index < 0) return null;
  const [removed] = store.users.splice(index, 1);
  delete store.passwordHashes[userId];
  bumpStoreVersion();
  return removed;
}

/** Permanently removes a provider profile plus its commission configuration. */
export function deleteProfessionalProfile(providerId: string): {
  ok: boolean;
  error?: string;
  businessName?: string;
  userId?: string | null;
  userEmail?: string | null;
} {
  const store = getStore();
  const index = store.professionals.findIndex((p) => p.id === providerId);
  if (index < 0) return { ok: false, error: 'Professional not found.' };

  const [removed] = store.professionals.splice(index, 1);
  store.commissionConfigs = store.commissionConfigs.filter((c) => c.providerId !== providerId);
  store.commissionCharges = store.commissionCharges.filter((c) => c.providerId !== providerId);

  // Keep bookings and reviews for the audit trail, but remove the studio login so
  // the email address is freed for a future provider and the deleted profile can't be reopened.
  const linkedUser = store.users.find((u) => u.id === removed.userId) ?? null;
  if (linkedUser && linkedUser.role === 'professional') {
    removeUserAccount(linkedUser.id);
  }

  bumpStoreVersion();
  return {
    ok: true,
    businessName: removed.businessName,
    userId: linkedUser?.id ?? null,
    userEmail: linkedUser?.email ?? null,
  };
}

export function getDefaultUserForRole(role: UserRole): UserAccount {
  const store = getStore();
  const found = store.users.find((u) => u.role === role);
  return found ?? store.users[0];
}

export function resolveSessionUser(userId?: string | null, role?: UserRole | null): UserAccount {
  const store = getStore();
  if (userId) {
    const byId = store.users.find((u) => u.id === userId);
    if (byId) return byId;
  }
  if (role) {
    return getDefaultUserForRole(role);
  }
  return store.users[0];
}

export function computeAvailableSlots(
  provider: ProfessionalProfile,
  date: string,
  durationMin: number
): string[] {
  const store = getStore();
  const day = new Date(`${date}T12:00:00`);
  const weekday = Number.isNaN(day.getTime()) ? 1 : day.getDay();
  const schedule = provider.weeklyHours.find((w) => w.weekday === weekday);
  if (!schedule || !schedule.enabled) return [];

  const [startH, startM] = schedule.startTime.split(':').map(Number);
  const [endH, endM] = schedule.endTime.split(':').map(Number);
  const startTotal = startH * 60 + startM;
  const endTotal = endH * 60 + endM;

  const taken = new Set(
    store.bookings
      .filter((b) => b.providerId === provider.id && b.date === date && b.status !== 'cancelled')
      .map((b) => b.time)
  );

  const slots: string[] = [];
  for (let mins = startTotal; mins + durationMin <= endTotal; mins += 30) {
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const label = `${hh}:${mm}`;
    if (!taken.has(label)) {
      slots.push(label);
    }
  }
  return slots;
}

export function getProviderCrmClients(providerId: string): ClientCrmRecord[] {
  const store = getStore();
  const byEmail = new Map<string, ClientCrmRecord>();
  for (const b of store.bookings) {
    if (b.providerId !== providerId) continue;
    const key = b.customerEmail.toLowerCase();
    const existing = byEmail.get(key);
    if (!existing) {
      byEmail.set(key, {
        id: `crm-${key}`,
        providerId,
        name: b.customerName,
        email: b.customerEmail,
        phone: b.customerPhone,
        totalVisits: b.status === 'cancelled' ? 0 : 1,
        totalSpentCents: b.paymentStatus === 'paid' ? b.priceCents : 0,
        lastVisitDate: b.date,
        notes: b.notes || '',
      });
    } else {
      if (b.status !== 'cancelled') existing.totalVisits += 1;
      if (b.paymentStatus === 'paid') existing.totalSpentCents += b.priceCents;
      if (b.date > existing.lastVisitDate) existing.lastVisitDate = b.date;
      if (b.notes && !existing.notes) existing.notes = b.notes;
    }
  }
  // Overlay provider-managed customers (added/edited from the Clients CRM or POS).
  for (const client of store.providerClients.filter((c) => c.providerId === providerId)) {
    const key = client.email.toLowerCase();
    const existing = byEmail.get(key);
    if (existing) {
      existing.clientId = client.id;
      existing.name = client.name || existing.name;
      existing.phone = client.phone || existing.phone;
      if (client.notes) existing.notes = client.notes;
    } else {
      byEmail.set(key, {
        id: `crm-${key}`,
        providerId,
        clientId: client.id,
        name: client.name,
        email: client.email,
        phone: client.phone,
        totalVisits: 0,
        totalSpentCents: 0,
        lastVisitDate: '',
        notes: client.notes || '',
      });
    }
  }
  return Array.from(byEmail.values()).sort((a, b) =>
    b.lastVisitDate.localeCompare(a.lastVisitDate)
  );
}

export function createProviderClient(
  providerId: string,
  input: { name: string; email: string; phone?: string; notes?: string }
): { ok: boolean; client?: ProviderClientRecord; error?: string } {
  const store = getStore();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return { ok: false, error: 'Customer name is required.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid customer email address.' };
  }
  const existing = store.providerClients.find(
    (c) => c.providerId === providerId && c.email.toLowerCase() === email
  );
  if (existing) {
    return { ok: false, error: 'A customer with this email already exists in your directory.' };
  }
  const now = new Date().toISOString();
  const client: ProviderClientRecord = {
    id: `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    providerId,
    name,
    email,
    phone: (input.phone ?? '').trim(),
    notes: (input.notes ?? '').trim(),
    createdAt: now,
    updatedAt: now,
  };
  store.providerClients.push(client);
  bumpStoreVersion();
  return { ok: true, client };
}

export function updateProviderClient(
  providerId: string,
  patch: {
    clientId?: string | null;
    lookupEmail?: string | null;
    name?: string;
    email?: string;
    phone?: string;
    notes?: string;
  }
): { ok: boolean; client?: ProviderClientRecord; error?: string } {
  const store = getStore();
  const lookup = (patch.lookupEmail ?? '').trim().toLowerCase();
  const existing = patch.clientId
    ? store.providerClients.find((c) => c.id === patch.clientId && c.providerId === providerId)
    : lookup
      ? store.providerClients.find(
          (c) => c.providerId === providerId && c.email.toLowerCase() === lookup
        )
      : undefined;
  const previousEmail = (existing ? existing.email : lookup).toLowerCase();

  let client: ProviderClientRecord;
  if (existing) {
    client = existing;
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) return { ok: false, error: 'Customer name is required.' };
      client.name = name;
    }
    if (patch.email !== undefined) {
      const email = patch.email.trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: 'Enter a valid customer email address.' };
      }
      const duplicate = store.providerClients.find(
        (c) => c.providerId === providerId && c.id !== client.id && c.email.toLowerCase() === email
      );
      if (duplicate) {
        return { ok: false, error: 'Another customer already uses this email address.' };
      }
      client.email = email;
    }
    if (patch.phone !== undefined) client.phone = patch.phone.trim();
    if (patch.notes !== undefined) client.notes = patch.notes.trim();
    client.updatedAt = new Date().toISOString();
  } else {
    // Customers coming from bookings have no registry record yet — materialise one.
    if (!lookup) return { ok: false, error: 'Customer not found.' };
    const created = createProviderClient(providerId, {
      name: patch.name ?? '',
      email: patch.email ?? lookup,
      phone: patch.phone,
      notes: patch.notes,
    });
    if (!created.ok || !created.client) {
      return { ok: false, error: created.error ?? 'Could not save the customer.' };
    }
    client = created.client;
  }

  // Keep this provider's bookings in sync with the edited customer identity.
  const nextEmail = client.email.toLowerCase();
  for (const booking of store.bookings) {
    if (booking.providerId !== providerId) continue;
    if (booking.customerEmail.toLowerCase() !== previousEmail) continue;
    booking.customerEmail = nextEmail;
    booking.customerName = client.name;
    booking.customerPhone = client.phone;
    void syncBookingToSupabase(booking);
  }

  bumpStoreVersion();
  return { ok: true, client };
}

export function getActiveCashCounter(providerId: string): CashCounterSession | null {
  return (
    getStore().cashCounters.find(
      (session) => session.providerId === providerId && session.status === 'open'
    ) ?? null
  );
}

export function getProviderCashCounters(providerId: string, limit = 10): CashCounterSession[] {
  return getStore()
    .cashCounters.filter((session) => session.providerId === providerId)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
    .slice(0, limit);
}

export function openCashCounter(
  providerId: string,
  providerBusinessName: string,
  openingFloatCents: number,
  openedBy: string
): { ok: boolean; session?: CashCounterSession; error?: string } {
  const store = getStore();
  if (getActiveCashCounter(providerId)) {
    return { ok: false, error: 'A cash counter is already open. Close it before opening a new one.' };
  }
  const session: CashCounterSession = {
    id: `cc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    providerId,
    providerBusinessName,
    status: 'open',
    openingFloatCents: Math.max(0, Math.round(openingFloatCents)),
    openedAt: new Date().toISOString(),
    openedBy,
    movements: [],
  };
  store.cashCounters.unshift(session);
  bumpStoreVersion();
  return { ok: true, session };
}

export function addCashCounterMovement(
  providerId: string,
  input: { type: 'in' | 'out'; amountCents: number; reason?: string; bookingId?: string }
): { ok: boolean; session?: CashCounterSession; movement?: CashCounterMovement; error?: string } {
  const session = getActiveCashCounter(providerId);
  if (!session) {
    return { ok: false, error: 'Open the cash counter before recording cash in/out.' };
  }
  const amountCents = Math.round(input.amountCents);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return { ok: false, error: 'Enter a cash amount greater than zero.' };
  }
  const movement: CashCounterMovement = {
    id: `ccm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    type: input.type === 'out' ? 'out' : 'in',
    amountCents,
    reason: (input.reason ?? '').trim() || (input.type === 'out' ? 'Cash out' : 'Cash in'),
    createdAt: new Date().toISOString(),
    bookingId: input.bookingId ?? null,
  };
  session.movements.push(movement);
  bumpStoreVersion();
  return { ok: true, session, movement };
}

export function closeCashCounter(
  providerId: string,
  closingCountedCents: number,
  closedBy: string,
  notes?: string
): { ok: boolean; session?: CashCounterSession; error?: string } {
  const session = getActiveCashCounter(providerId);
  if (!session) return { ok: false, error: 'No open cash counter to close.' };
  session.status = 'closed';
  session.closedAt = new Date().toISOString();
  session.closedBy = closedBy;
  session.closingCountedCents = Math.max(0, Math.round(closingCountedCents));
  session.closingNotes = (notes ?? '').trim();
  bumpStoreVersion();
  return { ok: true, session };
}

export function buildSevenDaySeries(bookings: BookingRecord[]) {
  const today = new Date();
  const series: { day: string; bookings: number; revenueDollars: number }[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const dayBookings = bookings.filter((b) => b.date === key && b.status !== 'cancelled');
    const revenueDollars = Math.round(
      dayBookings.reduce((sum, b) => sum + b.priceCents, 0) / 100
    );
    series.push({
      day: label,
      bookings: dayBookings.length,
      revenueDollars,
    });
  }
  return series;
}

export function findProfessionalByUserId(userId: string): ProfessionalProfile | undefined {
  return getStore().professionals.find((p) => p.userId === userId);
}

export function addServiceToProvider(
  providerId: string,
  payload: Omit<ServiceItem, 'id' | 'providerId'>
): ServiceItem | null {
  const store = getStore();
  const pro = store.professionals.find((p) => p.id === providerId);
  if (!pro) return null;
  const item: ServiceItem = {
    ...payload,
    id: `srv-${Date.now().toString(36)}`,
    providerId,
  };
  pro.services.unshift(item);
  recomputeProviderRatings(providerId);
  bumpStoreVersion();
  return item;
}

export function updateBookingStatus(
  bookingId: string,
  status: BookingStatus,
  extras?: { paymentStatus?: 'paid' | 'unpaid'; paymentMethod?: string; date?: string; time?: string }
): BookingRecord | null {
  const store = getStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking) return null;
  booking.status = status;
  if (extras?.paymentStatus) booking.paymentStatus = extras.paymentStatus;
  if (extras?.paymentMethod) booking.paymentMethod = extras.paymentMethod;
  if (extras?.date) booking.date = extras.date;
  if (extras?.time) booking.time = extras.time;
  bumpStoreVersion();
  void syncBookingToSupabase(booking);
  return booking;
}

export function appendEmailLog(record: EmailLogRecord): void {
  const store = getStore();
  store.emailLogs.unshift(record);
  if (store.emailLogs.length > 200) {
    store.emailLogs.length = 200;
  }
  bumpStoreVersion();
}

export function appendWhatsappLog(record: WhatsappLogRecord): void {
  const store = getStore();
  store.whatsappLogs.unshift(record);
  if (store.whatsappLogs.length > 200) {
    store.whatsappLogs.length = 200;
  }
  bumpStoreVersion();
}

export function appendAuditLog(entry: {
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  ip?: string;
  userAgent?: string;
}): AuditLogRecord {
  const store = getStore();
  const record: AuditLogRecord = {
    id: `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    summary: entry.summary,
    ip: entry.ip || '',
    userAgent: entry.userAgent || '',
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(record);
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
  bumpStoreVersion();
  return record;
}

export function updateProviderSubscriptionStatus(
  subscriptionId: string,
  status: SubscriptionStatus
): ProviderSubscription | null {
  const store = getStore();
  const subscription = store.providerSubscriptions.find((s) => s.id === subscriptionId);
  if (!subscription) return null;
  subscription.status = status;
  bumpStoreVersion();
  return subscription;
}

/* --------------------------------------------------------------------------
 * Provider commission ledger
 * ------------------------------------------------------------------------ */

export function getCommissionConfig(providerId: string): ProviderCommissionConfig | null {
  return getStore().commissionConfigs.find((config) => config.providerId === providerId) ?? null;
}

export function upsertCommissionConfig(
  providerId: string,
  patch: Partial<Omit<ProviderCommissionConfig, 'providerId' | 'updatedAt'>>
): ProviderCommissionConfig | null {
  const store = getStore();
  const provider = store.professionals.find((p) => p.id === providerId);
  if (!provider) return null;

  const existing = store.commissionConfigs.find((config) => config.providerId === providerId);
  if (existing) {
    Object.assign(existing, patch, { updatedAt: new Date().toISOString() });
    bumpStoreVersion();
    return existing;
  }

  const created: ProviderCommissionConfig = {
    providerId,
    model: patch.model ?? 'per_reservation',
    percentBps: patch.percentBps ?? 1000,
    perReservationFeeCents: patch.perReservationFeeCents ?? 0,
    monthlyFeeCents: patch.monthlyFeeCents ?? 0,
    currency: patch.currency ?? provider.currency ?? store.settings.defaultCurrency,
    active: patch.active ?? true,
    updatedAt: new Date().toISOString(),
  };
  store.commissionConfigs.push(created);
  bumpStoreVersion();
  return created;
}

function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Creates the recurring monthly platform charge for a provider if their
 * commission model is `monthly_rental` and this month's charge is missing.
 */
export function ensureMonthlyCommissionCharge(
  providerId: string,
  date = new Date()
): CommissionCharge | null {
  const store = getStore();
  const config = getCommissionConfig(providerId);
  if (!config || !config.active || config.model !== 'monthly_rental') return null;
  if (!config.monthlyFeeCents || config.monthlyFeeCents <= 0) return null;

  const provider = store.professionals.find((p) => p.id === providerId);
  if (!provider) return null;

  const periodKey = monthKey(date);
  const existing = store.commissionCharges.find(
    (charge) =>
      charge.providerId === providerId && charge.type === 'monthly' && charge.periodKey === periodKey
  );
  if (existing) return existing;

  const charge: CommissionCharge = {
    id: `comm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    providerId,
    providerBusinessName: provider.businessName,
    providerName: provider.name,
    type: 'monthly',
    periodKey,
    description: `Monthly platform rental — ${periodKey}`,
    amountCents: config.monthlyFeeCents,
    currency: config.currency,
    status: 'due',
    createdAt: new Date().toISOString(),
  };
  store.commissionCharges.unshift(charge);
  bumpStoreVersion();
  return charge;
}

/** Ensures monthly charges exist for every provider on a rental plan. */
export function ensureAllMonthlyCommissionCharges(date = new Date()): void {
  for (const config of getStore().commissionConfigs) {
    if (config.model === 'monthly_rental' && config.active) {
      ensureMonthlyCommissionCharge(config.providerId, date);
    }
  }
}

/**
 * Records the platform commission for a completed reservation.
 * Called when a professional settles a POS checkout / marks a booking completed.
 */
export function recordReservationCommission(booking: BookingRecord): CommissionCharge | null {
  const store = getStore();
  const config = getCommissionConfig(booking.providerId);
  if (!config || !config.active || config.model !== 'per_reservation') return null;

  const existing = store.commissionCharges.find(
    (charge) => charge.type === 'reservation' && charge.periodKey === booking.id
  );
  if (existing) return existing;

  const percentAmount =
    config.percentBps > 0
      ? Math.round((booking.priceCents * config.percentBps) / 10000)
      : 0;
  const amountCents = Math.max(percentAmount, config.perReservationFeeCents, 0);
  if (amountCents <= 0) return null;

  const percentLabel = `${(config.percentBps / 100).toFixed(config.percentBps % 100 === 0 ? 0 : 2)}%`;
  const charge: CommissionCharge = {
    id: `comm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    providerId: booking.providerId,
    providerBusinessName: booking.providerBusinessName,
    providerName: booking.providerName,
    type: 'reservation',
    bookingId: booking.id,
    periodKey: booking.id,
    description:
      config.percentBps > 0
        ? `Commission ${percentLabel} on ${booking.serviceName}`
        : `Per-reservation platform fee — ${booking.serviceName}`,
    amountCents,
    currency: booking.currency || config.currency,
    status: 'due',
    createdAt: new Date().toISOString(),
  };
  store.commissionCharges.unshift(charge);
  bumpStoreVersion();
  return charge;
}

export function getProviderCommissionCharges(providerId: string): CommissionCharge[] {
  ensureAllMonthlyCommissionCharges();
  return getStore()
    .commissionCharges.filter((charge) => charge.providerId === providerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getCommissionTotals(charges: CommissionCharge[]) {
  const totals = { dueCents: 0, pendingCents: 0, settledCents: 0, collectedThisMonthCents: 0 };
  const currentMonth = new Date().toISOString().slice(0, 7);

  for (const charge of charges) {
    if (charge.status === 'due') totals.dueCents += charge.amountCents;
    else if (charge.status === 'pending_confirmation') totals.pendingCents += charge.amountCents;
    else if (charge.status === 'settled') {
      totals.settledCents += charge.amountCents;
      if ((charge.settledAt ?? charge.createdAt).startsWith(currentMonth)) {
        totals.collectedThisMonthCents += charge.amountCents;
      }
    }
  }
  return totals;
}

/** Provider declares a payment for one or many charges (awaiting admin confirmation). */
export function requestCommissionPayment(
  providerId: string,
  chargeIds: string[],
  paymentMethod: string,
  paymentReference?: string
): { updated: number; amountCents: number } {
  const store = getStore();
  let updated = 0;
  let amountCents = 0;

  for (const id of chargeIds) {
    const charge = store.commissionCharges.find(
      (c) => c.id === id && c.providerId === providerId
    );
    if (!charge || charge.status !== 'due') continue;
    charge.status = 'pending_confirmation';
    charge.paymentMethod = paymentMethod;
    charge.paymentReference = paymentReference?.trim() || '';
    charge.paidAt = new Date().toISOString();
    updated += 1;
    amountCents += charge.amountCents;
  }

  if (updated > 0) bumpStoreVersion();
  return { updated, amountCents };
}

/** Admin confirms receipt of payment (or marks settled directly). */
export function settleCommissionCharge(
  chargeId: string,
  options?: { paymentMethod?: string; settledBy?: string }
): CommissionCharge | null {
  const store = getStore();
  const charge = store.commissionCharges.find((c) => c.id === chargeId);
  if (!charge) return null;
  charge.status = 'settled';
  charge.settledAt = new Date().toISOString();
  charge.settledBy = options?.settledBy || 'admin';
  if (options?.paymentMethod) charge.paymentMethod = options.paymentMethod;
  bumpStoreVersion();
  return charge;
}

export function settleAllProviderCharges(
  providerId: string,
  options?: { paymentMethod?: string; settledBy?: string }
): number {
  const store = getStore();
  let count = 0;
  for (const charge of store.commissionCharges) {
    if (charge.providerId !== providerId) continue;
    if (charge.status === 'settled') continue;
    charge.status = 'settled';
    charge.settledAt = new Date().toISOString();
    charge.settledBy = options?.settledBy || 'admin';
    if (options?.paymentMethod) charge.paymentMethod = options.paymentMethod;
    count += 1;
  }
  if (count > 0) bumpStoreVersion();
  return count;
}

export function getCommissionOverview() {
  ensureAllMonthlyCommissionCharges();
  const store = getStore();

  return store.professionals.map((provider) => {
    const config =
      getCommissionConfig(provider.id) ??
      null;
    const charges = store.commissionCharges.filter((c) => c.providerId === provider.id);
    const totals = getCommissionTotals(charges);
    return {
      providerId: provider.id,
      providerBusinessName: provider.businessName,
      providerName: provider.name,
      currency: provider.currency || store.settings.defaultCurrency,
      config,
      totals,
      chargeCount: charges.length,
    };
  });
}

export function setUserPassword(userId: string, plainPassword: string): void {
  const store = getStore();
  store.passwordHashes[userId] = hashPassword(plainPassword);
  bumpStoreVersion();
}

export function verifyUserPassword(userId: string, plainPassword: string): boolean {
  const store = getStore();
  const hash = store.passwordHashes[userId];
  if (!hash) return false;
  return verifyPassword(plainPassword, hash);
}

export function ensureProfessionalProfileForUser(
  user: UserAccount,
  overrides?: {
    businessName?: string;
    category?: string;
    neighborhood?: string;
    tagline?: string;
    verified?: boolean;
    currency?: string;
    platformFeeCents?: number;
    paymentMethods?: string[];
    country?: string;
    state?: string;
    district?: string;
    landmark?: string;
  }
): ProfessionalProfile {
  const store = getStore();
  const existing = store.professionals.find((p) => p.userId === user.id);
  if (existing) {
    if (overrides?.verified !== undefined) existing.verified = overrides.verified;
    if (overrides?.businessName) existing.businessName = overrides.businessName;
    if (overrides?.category) existing.category = overrides.category;
    if (overrides?.currency) existing.currency = overrides.currency;
    if (typeof overrides?.platformFeeCents === 'number') {
      existing.platformFeeCents = overrides.platformFeeCents;
    }
    if (Array.isArray(overrides?.paymentMethods) && overrides.paymentMethods.length > 0) {
      existing.paymentMethods = overrides.paymentMethods;
    }
    if (overrides?.country) existing.country = overrides.country;
    if (overrides?.state) existing.state = overrides.state;
    if (overrides?.district) existing.district = overrides.district;
    if (overrides?.landmark) existing.landmark = overrides.landmark;
    bumpStoreVersion();
    void syncProfessionalToSupabase(existing);
    return existing;
  }

  const proId = `pro-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const category = overrides?.category || store.settings.categories[0] || 'Beauty & Grooming';
  const businessName = overrides?.businessName?.trim() || `${user.name} Studio`;
  const created: ProfessionalProfile = {
    id: proId,
    userId: user.id,
    name: user.name,
    businessName,
    tagline: overrides?.tagline?.trim() || 'Admin-verified specialist studio accepting online bookings',
    category,
    description: `${businessName} is led by ${user.name} and available for instant online appointments.`,
    avatarUrl: user.avatarUrl || '/images/pro_avatar_elena.jpg',
    coverUrl: '/images/hero_reserve_studio.jpg',
    galleryImages: ['/images/hero_reserve_studio.jpg'],
    maxGalleryImages: store.settings.maxGalleryImagesPerPro || 6,
    phone: user.phone || '+1 (415) 555-0199',
    email: user.email,
    website: '',
    address: user.address ? `${user.address}, ${user.city}` : '500 Market St, San Francisco, CA',
    city: overrides?.district || 'San Francisco',
    neighborhood: overrides?.landmark || overrides?.neighborhood?.trim() || 'Downtown',
    country: overrides?.country || 'United States',
    state: overrides?.state || 'California',
    district: overrides?.district || 'San Francisco',
    landmark: overrides?.landmark || overrides?.neighborhood?.trim() || 'SoMa / Civic Center',
    latitude: 37.784 + (Math.random() - 0.5) * 0.025,
    longitude: -122.415 + (Math.random() - 0.5) * 0.025,
    verified: overrides?.verified ?? true,
    bookingEnabled: true,
    listed: true,
    taxEnabled: true,
    establishedYear: 2026,
    staffCount: 1,
    averageRating: 5.0,
    reviewCount: 0,
    startingPriceCents: 9000,
    averageWaitMinutes: 10,
    nextAvailableLabel: 'Tomorrow, 10:00 AM',
    currency: overrides?.currency || store.settings.defaultCurrency || 'USD',
    platformFeeCents: overrides?.platformFeeCents ?? store.settings.defaultPlatformFeeCents ?? 500,
    paymentMethods: overrides?.paymentMethods?.length ? overrides.paymentMethods : ['card', 'wallet', 'cash'],
    weeklyHours: DEFAULT_HOURS.map((slot) => ({ ...slot })),
    services: [
      {
        id: `srv-${Date.now().toString(36)}`,
        providerId: proId,
        name: 'Initial Consultation & Session',
        description: '60-minute tailored specialist consultation and treatment.',
        category,
        durationMin: 60,
        priceCents: 9000,
        active: true,
      },
    ],
  };

  store.professionals.push(created);
  bumpStoreVersion();
  void syncProfessionalToSupabase(created);
  return created;
}

export async function syncUserToSupabase(user: UserAccount): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const store = getStore();
  try {
    await supabase.from('profiles').upsert({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      auth_provider: user.authProvider ?? 'password',
      password_hash: store.passwordHashes[user.id] ?? null,
      avatar_url: user.avatarUrl,
      address: user.address,
      city: user.city,
      suspended: user.suspended,
      wallet_balance_cents: user.walletBalanceCents,
      saved_payment_methods: user.savedPaymentMethods,
      wallet_transactions: user.walletTransactions,
      created_at: user.createdAt,
      last_active_at: user.lastActiveAt,
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function syncProfessionalToSupabase(pro: ProfessionalProfile): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    await supabase.from('professionals').upsert({
      id: pro.id,
      user_id: pro.userId,
      name: pro.name,
      business_name: pro.businessName,
      tagline: pro.tagline,
      category: pro.category,
      description: pro.description,
      avatar_url: pro.avatarUrl,
      cover_url: pro.coverUrl,
      gallery_images: pro.galleryImages,
      max_gallery_images: pro.maxGalleryImages,
      phone: pro.phone,
      email: pro.email,
      website: pro.website,
      address: pro.address,
      city: pro.city,
      neighborhood: pro.neighborhood,
      country: pro.country,
      state: pro.state,
      district: pro.district,
      landmark: pro.landmark,
      latitude: pro.latitude,
      longitude: pro.longitude,
      verified: pro.verified,
      booking_enabled: pro.bookingEnabled,
      established_year: pro.establishedYear,
      staff_count: pro.staffCount,
      average_rating: pro.averageRating,
      review_count: pro.reviewCount,
      starting_price_cents: pro.startingPriceCents,
      average_wait_minutes: pro.averageWaitMinutes,
      next_available_label: pro.nextAvailableLabel,
      currency: pro.currency,
      platform_fee_cents: pro.platformFeeCents,
      payment_methods: pro.paymentMethods,
      weekly_hours: pro.weeklyHours,
    });
    if (pro.services.length > 0) {
      await supabase.from('services').upsert(
        pro.services.map((s) => ({
          id: s.id,
          provider_id: pro.id,
          name: s.name,
          description: s.description,
          category: s.category,
          duration_min: s.durationMin,
          price_cents: s.priceCents,
          active: s.active,
        }))
      );
    }
  } catch {
    // Non-fatal fallback
  }
}

export async function syncBookingToSupabase(booking: BookingRecord): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    await supabase.from('bookings').upsert({
      id: booking.id,
      provider_id: booking.providerId,
      provider_name: booking.providerName,
      provider_business_name: booking.providerBusinessName,
      provider_avatar_url: booking.providerAvatarUrl,
      provider_address: booking.providerAddress,
      service_id: booking.serviceId,
      service_name: booking.serviceName,
      service_category: booking.serviceCategory,
      duration_min: booking.durationMin,
      line_items: booking.lineItems,
      subtotal_cents: booking.subtotalCents,
      platform_fee_cents: booking.platformFeeCents,
      tax_cents: booking.taxCents,
      currency: booking.currency,
      customer_id: booking.customerId,
      customer_name: booking.customerName,
      customer_email: booking.customerEmail,
      customer_phone: booking.customerPhone,
      date: booking.date,
      time: booking.time,
      status: booking.status,
      payment_status: booking.paymentStatus,
      payment_method: booking.paymentMethod,
      price_cents: booking.priceCents,
      queue_minutes: booking.queueMinutes,
      queue_order: booking.queueOrder,
      notes: booking.notes,
      created_at: booking.createdAt,
    });
  } catch {
    // Non-fatal fallback
  }
}
