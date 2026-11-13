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
  suspended: boolean;
  walletBalanceCents: number;
  savedPaymentMethods: SavedPaymentMethod[];
  walletTransactions: WalletTransaction[];
  createdAt: string;
  lastActiveAt: string;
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
    | 'system_test';
  bodyPreview: string;
  provider: 'supabase' | 'supabase_smtp' | 'outbox';
  deliveryStatus: 'sent' | 'queued_preview' | 'failed';
  createdAt: string;
}

export interface WhatsappLogRecord {
  id: string;
  recipientPhone: string;
  recipientName: string;
  message: string;
  provider: 'whatsapp_webhook' | 'whatsapp_outbox';
  deliveryStatus: 'sent' | 'queued_preview' | 'failed';
  createdAt: string;
}

export interface PlatformSettings {
  categories: string[];
  taxPercent: number;
  bookingLeadHours: number;
  emailRemindersEnabled: boolean;
  smsRemindersEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappSenderNumber: string;
  autoNotifyNextQueue: boolean;
  autoApproveProviders: boolean;
  defaultCity: string;
  defaultCurrency: string;
  supportedCurrencies: string[];
  defaultPlatformFeeCents: number;
  maxGalleryImagesPerPro: number;
  availablePaymentMethods: string[];
  twoStepAuthEnabled?: boolean;
  localAddresses: LocalAddressEntry[];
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
