import { DEFAULT_API_KEY, DEFAULT_API_ORIGIN, MOBILE_API_PREFIX } from '@/lib/config';
import type {
  Booking,
  BookingsResponse,
  CreateBookingPayload,
  HealthResponse,
  LoginResponse,
  MeResponse,
  MobileUser,
  NewPaymentMethodPayload,
  PaymentMethodsResponse,
  ProfileUpdatePayload,
  ProfileUpdateResponse,
  ProviderDetailResponse,
  ProviderFilters,
  ProvidersResponse,
} from './types';

export type ApiFailureKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'verification'
  | 'notFound'
  | 'slotTaken'
  | 'payment'
  | 'disabled'
  | 'validation'
  | 'unknown';

interface ErrorPayload {
  error?: string;
  loginRequired?: boolean;
  verificationRequired?: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

/** Typed error so screens can branch on the documented status codes. */
export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiFailureKind;
  readonly payload: ErrorPayload;

  constructor(status: number, payload: ErrorPayload, kind: ApiFailureKind) {
    super(payload.error ?? 'Something went wrong. Please try again.');
    this.name = 'ApiError';
    this.status = status;
    this.kind = kind;
    this.payload = payload;
  }
}

function classify(status: number, payload: ErrorPayload): ApiFailureKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return payload.verificationRequired ? 'verification' : 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 409) return 'slotTaken';
  if (status === 402) return 'payment';
  if (status === 503) return 'disabled';
  if (status === 400 || status === 422) return 'validation';
  return 'unknown';
}

interface Credentials {
  origin: string;
  apiKey: string;
  token: string | null;
}

let credentials: Credentials = {
  origin: DEFAULT_API_ORIGIN,
  apiKey: DEFAULT_API_KEY,
  token: null,
};

export function setCredentials(next: Partial<Credentials>): void {
  credentials = { ...credentials, ...next };
}

export function getCredentials(): Credentials {
  return credentials;
}

/** Turn a relative asset path (`/images/x.jpg`) into an absolute URL. */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${credentials.origin}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function webUrl(path: string): string {
  return `${credentials.origin}${path.startsWith('/') ? '' : '/'}${path}`;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Multipart body — sent as-is so the platform sets the boundary header. */
  form?: FormData;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const search = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');

  return `${credentials.origin}${MOBILE_API_PREFIX}${path}${search ? `?${search}` : ''}`;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, form, query, signal } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-api-key': credentials.apiKey,
  };
  // A multipart body must keep the boundary header the platform generates.
  if (!form) headers['Content-Type'] = 'application/json';
  if (credentials.token) headers.Authorization = `Bearer ${credentials.token}`;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal,
    });
  } catch {
    throw new ApiError(
      0,
      {
        error: `Cannot reach ${credentials.origin}. Check the API origin under "API connection settings" and make sure the server is running on a network your device can reach.`,
      },
      'network'
    );
  }

  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = {};
    }
  }

  if (!response.ok) {
    const errorPayload = payload as ErrorPayload;
    throw new ApiError(response.status, errorPayload, classify(response.status, errorPayload));
  }

  return payload as T;
}

export const api = {
  health: () => request<HealthResponse>('/health'),

  login: (email: string, password: string) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: { email, password } }),

  me: () => request<MeResponse>('/me'),

  updateProfile: (payload: ProfileUpdatePayload) =>
    request<ProfileUpdateResponse>('/me', { method: 'PATCH', body: payload }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/me/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),

  /** In-app verification: emails or texts a code that never leaves the app. */
  sendVerificationCode: (channel: 'email' | 'phone' = 'email') =>
    request<MeResponse>('/me/verification', {
      method: 'POST',
      body: { action: 'send_code', channel },
    }),

  confirmVerificationCode: (code: string, channel: 'email' | 'phone' = 'email') =>
    request<MeResponse>('/me/verification', {
      method: 'POST',
      body: { action: 'verify_code', code, channel },
    }),

  /** Multipart upload so a phone photo can become the profile picture. */
  uploadAvatar: (file: { uri: string; name: string; type: string }) => {
    const form = new FormData();
    // React Native accepts this file shape for multipart parts.
    form.append('file', file as unknown as Blob);
    return request<{ avatarUrl: string; user: MobileUser; message: string }>('/me/avatar', {
      method: 'POST',
      form,
    });
  },

  addPaymentMethod: (payload: NewPaymentMethodPayload) =>
    request<PaymentMethodsResponse>('/me/payment-methods', { method: 'POST', body: payload }),

  setDefaultPaymentMethod: (methodId: string) =>
    request<PaymentMethodsResponse>('/me/payment-methods', {
      method: 'PATCH',
      body: { methodId },
    }),

  removePaymentMethod: (methodId: string) =>
    request<PaymentMethodsResponse>('/me/payment-methods', {
      method: 'DELETE',
      query: { methodId },
    }),

  providers: (filters: ProviderFilters) =>
    request<ProvidersResponse>('/providers', {
      query: {
        q: filters.q,
        category: filters.category,
        verified: filters.verified ? true : undefined,
        bookable: filters.bookable ? true : undefined,
        sort: filters.sort,
        limit: filters.limit,
      },
    }),

  provider: (id: string, params: { date?: string; serviceId?: string } = {}) =>
    request<ProviderDetailResponse>(`/providers/${encodeURIComponent(id)}`, { query: params }),

  bookings: (params: { status?: string; providerId?: string } = {}) =>
    request<BookingsResponse>('/bookings', { query: params }),

  createBooking: (payload: CreateBookingPayload) =>
    request<{ booking: Booking; message: string }>('/bookings', {
      method: 'POST',
      body: payload,
    }),

  cancelBooking: (bookingId: string) =>
    request<{ booking: Booking; message: string }>('/bookings', {
      method: 'PATCH',
      body: { bookingId, status: 'cancelled' },
    }),
};
