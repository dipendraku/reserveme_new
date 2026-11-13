export type UserRole = 'customer' | 'professional' | 'admin';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarUrl: string;
  address: string;
  city: string;
  suspended: boolean;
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
  phone: string;
  email: string;
  website: string;
  address: string;
  city: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  verified: boolean;
  bookingEnabled: boolean;
  establishedYear: number;
  staffCount: number;
  averageRating: number;
  reviewCount: number;
  startingPriceCents: number;
  nextAvailableLabel: string;
  paymentMethods: string[];
  weeklyHours: WeeklySlot[];
  services: ServiceItem[];
  distanceMiles?: number;
}

export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled';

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

export interface PlatformSettings {
  categories: string[];
  taxPercent: number;
  bookingLeadHours: number;
  emailRemindersEnabled: boolean;
  smsRemindersEnabled: boolean;
  whatsappEnabled: boolean;
  autoApproveProviders: boolean;
  defaultCity: string;
}

export interface SessionState {
  user: UserAccount;
}
