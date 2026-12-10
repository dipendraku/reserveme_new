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

/**
 * In a dev session the phone reaches Metro at some LAN address; the Next.js API
 * runs on the same machine on port 3000. Reusing Metro's host keeps the app
 * working when DHCP hands the computer a new IP (no `.env` edit, no restart).
 */
function devServerOrigin(): string | null {
  if (!__DEV__) return null;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | undefined)?.debuggerHost ??
    '';
  const host = hostUri.split('/')[0]?.split('?')[0] ?? '';
  const hostname = host.includes(':') ? host.slice(0, host.lastIndexOf(':')) : host;
  if (!hostname) return null;
  return `http://${hostname}:3000`;
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//i, '').split('/')[0]?.split(':')[0]?.toLowerCase() ?? '';
}

/** 10.x, 172.16-31.x, 192.168.x — addresses DHCP reassigns. */
function isPrivateHost(host: string): boolean {
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  const octets = host.split('.').map(Number);
  return (
    octets.length === 4 &&
    octets[0] === 172 &&
    (octets[1] ?? 0) >= 16 &&
    (octets[1] ?? 0) <= 31
  );
}

function resolveDefaultOrigin(): string {
  const metro = devServerOrigin();
  if (!envOrigin) return metro ?? fallbackOrigin;
  // A `.env` LAN address goes stale whenever DHCP moves the machine; the Metro
  // host is by definition reachable from this device, so prefer it in dev.
  if (metro && isPrivateHost(hostOf(envOrigin)) && hostOf(envOrigin) !== hostOf(metro)) {
    return metro;
  }
  return envOrigin;
}

export const DEFAULT_API_ORIGIN = resolveDefaultOrigin().replace(/\/+$/, '');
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
