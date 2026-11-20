/** Shapes returned by `/api/mobile/v1` — see `mobile api Guide.md`. */

export type UserRole = 'customer' | 'professional' | 'admin';

export interface MobileUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarUrl?: string;
  walletBalanceCents?: number;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  verificationRequired?: boolean;
}

export interface HealthResponse {
  ok: boolean;
  apiVersion: string;
  appName: string;
  currency: string;
  mapEnabled: boolean;
  time: string;
}

export interface LoginResponse {
  token: string;
  tokenType: string;
  expiresInDays: number;
  user: MobileUser;
}

export interface VerificationSummary {
  email: { value: string; verified: boolean };
  phone: { value: string; verified: boolean };
  bothVerified: boolean;
  /** True when the customer satisfies the admin's verification policy. */
  satisfied: boolean;
  mode: 'either' | 'both';
  emailDeliveryConfigured: boolean;
  smsConfigured: boolean;
  smsEnabled: boolean;
}

export interface MeResponse {
  user: MobileUser;
  verification: VerificationSummary;
  providerId: string | null;
  wallet: { balanceCents: number; paymentMethods: string[] };
  flags: { mapEnabled: boolean; defaultCurrency: string };
}

export interface ServiceSummary {
  id: string;
  name: string;
  description: string;
  durationMin: number;
  priceCents: number;
  active?: boolean;
}

export interface LocalAddress {
  id: string;
  country: string;
  state: string;
  district: string;
  landmark: string;
}

export interface ProviderSummary {
  id: string;
  businessName: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  avatarUrl: string;
  coverUrl?: string;
  address: string;
  country: string;
  state: string;
  district: string;
  landmark: string;
  latitude: number;
  longitude: number;
  verified: boolean;
  bookingEnabled: boolean;
  averageRating: number;
  reviewCount: number;
  startingPriceCents: number;
  averageWaitMinutes: number;
  queueCount: number;
  currency: string;
  videos: string[];
  services: ServiceSummary[];
}

export interface ProviderDetail extends ProviderSummary {
  galleryImages?: string[];
  phone?: string;
  email?: string;
  website?: string;
  city?: string;
  neighborhood?: string;
  paymentMethods?: string[];
  platformFeeCents?: number;
  establishedYear?: number;
  staffCount?: number;
  nextAvailableLabel?: string;
}

export interface ProviderReview {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  reply: string;
  serviceName: string;
  createdAt: string;
}

export interface ProvidersResponse {
  total: number;
  count: number;
  categories: string[];
  localAddresses: LocalAddress[];
  currency: string;
  mapEnabled: boolean;
  providers: ProviderSummary[];
}

export interface ProviderDetailResponse {
  provider: ProviderDetail;
  selectedServiceId: string | null;
  date: string;
  availableSlots: string[];
  pricing: {
    currency: string;
    taxPercent: number;
    platformFeeCents: number;
  };
  reviews: ProviderReview[];
  mapEnabled: boolean;
}

export interface Booking {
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
  subtotalCents: number;
  platformFeeCents: number;
  taxCents: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  date: string;
  time: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';
  paymentStatus: 'paid' | 'unpaid';
  paymentMethod: string;
  priceCents: number;
  queueMinutes: number;
  queueOrder: number;
  notes: string;
  createdAt: string;
}

export interface BookingsResponse {
  count: number;
  bookings: Booking[];
}

export interface CreateBookingPayload {
  providerId: string;
  serviceId: string;
  date: string;
  time: string;
  paymentMethod?: string;
  notes?: string;
}

export interface ProviderFilters {
  q?: string;
  category?: string;
  verified?: boolean;
  bookable?: boolean;
  sort?: 'rating' | 'price' | 'wait';
  limit?: number;
}
