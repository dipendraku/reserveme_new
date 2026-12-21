import { getStore } from './store.server';
import type {
  LiveSupportConfigSource,
  LiveSupportPublicConfig,
  LiveSupportSettings,
} from './types';

/**
 * Tawk.to live support.
 *
 * The visitor widget is loaded on every page from
 * `https://embed.tawk.to/<propertyId>/<widgetId>`; agents answer from the
 * tawk.to dashboard, which the admin console embeds in the Live Support tab.
 *
 * Admin-console values win; `TAWKTO_*` environment variables are the fallback
 * so a deployment can be configured without opening the console.
 */

export const TAWKTO_DEFAULT_WIDGET_ID = 'default';
export const TAWKTO_DEFAULT_DASHBOARD_URL = 'https://dashboard.tawk.to/';

function env(...names: string[]): string {
  for (const name of names) {
    const value = (process.env[name] ?? '').trim();
    if (value) return value;
  }
  return '';
}

/** A blank console value means "not set here", so the environment takes over. */
function pick(stored: string | undefined, ...envNames: string[]): string {
  const value = (stored ?? '').trim();
  return value || env(...envNames);
}

export interface ResolvedLiveSupportConfig {
  settings: LiveSupportSettings;
  source: LiveSupportConfigSource;
  configured: boolean;
  embedUrl: string;
}

export function resolveLiveSupportConfig(): ResolvedLiveSupportConfig {
  const stored = getStore().settings.liveSupport;

  const propertyId = pick(
    stored?.propertyId,
    'TAWKTO_PROPERTY_ID',
    'NEXT_PUBLIC_TAWKTO_PROPERTY_ID'
  );
  const widgetId =
    pick(stored?.widgetId, 'TAWKTO_WIDGET_ID', 'NEXT_PUBLIC_TAWKTO_WIDGET_ID') ||
    TAWKTO_DEFAULT_WIDGET_ID;
  const dashboardUrl =
    pick(stored?.dashboardUrl, 'TAWKTO_DASHBOARD_URL') || TAWKTO_DEFAULT_DASHBOARD_URL;

  const envEnabled = env('TAWKTO_ENABLED', 'NEXT_PUBLIC_TAWKTO_ENABLED');
  const enabled = envEnabled
    ? envEnabled !== 'false'
    : stored
      ? stored.enabled !== false
      : Boolean(propertyId);

  const settings: LiveSupportSettings = {
    enabled,
    propertyId,
    widgetId,
    prefillVisitor: stored?.prefillVisitor !== false,
    dashboardUrl,
  };

  const source: LiveSupportConfigSource = (stored?.propertyId ?? '').trim()
    ? 'custom'
    : propertyId
      ? 'environment'
      : 'none';

  const configured = propertyId.length > 0 && widgetId.length > 0;
  const embedUrl = configured ? `https://embed.tawk.to/${propertyId}/${widgetId}` : '';

  return { settings, source, configured, embedUrl };
}

export function getLiveSupportPublicConfig(): LiveSupportPublicConfig {
  const { settings, source, configured, embedUrl } = resolveLiveSupportConfig();
  return {
    enabled: settings.enabled,
    configured,
    provider: 'tawkto',
    source,
    propertyId: settings.propertyId,
    widgetId: settings.widgetId,
    prefillVisitor: settings.prefillVisitor,
    embedUrl,
    dashboardUrl: settings.dashboardUrl,
  };
}
