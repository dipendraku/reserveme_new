import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The mobile app talks to the key-protected API surface documented in
 * `mobile api Guide.md`. Values can be baked in at build time (EXPO_PUBLIC_*) or
 * overridden at runtime from the in-app "API connection" screen, which is handy
 * for QA builds and for pointing a device at a LAN dev server.
 */
export const MOBILE_API_PREFIX = '/api/mobile/v1';

const envOrigin = process.env.EXPO_PUBLIC_API_ORIGIN?.trim() ?? '';

const fallbackOrigin = Platform.select({
  android: 'http://10.0.2.2:3000',
  ios: 'http://localhost:3000',
  default: 'http://localhost:3000',
}) as string;

export const DEFAULT_API_ORIGIN = (envOrigin || fallbackOrigin).replace(/\/+$/, '');
export const DEFAULT_API_KEY = process.env.EXPO_PUBLIC_MOBILE_API_KEY?.trim() ?? '';

export const APP_NAME = 'ReserveMe';
export const APP_TAGLINE = 'Local services, verified & bookable';
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

export const SUPPORT_EMAIL = 'support@reserveme.org';

/** Password shared by the seeded demo accounts on the web app. */
export const DEMO_PASSWORD_HINT = 'Reserve123!';

/** Demo accounts seeded by the web app — shown as a hint on the sign-in screen. */
export const DEMO_ACCOUNTS = [
  { role: 'Customer', email: 'maya@example.com' },
  { role: 'Professional', email: 'elena@ateliervance.com' },
  { role: 'Admin', email: 'admin@reserveme.org' },
] as const;
