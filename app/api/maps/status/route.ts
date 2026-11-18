import { NextResponse } from 'next/server';

/**
 * Preflight for the browser Maps JavaScript key.
 *
 * The Maps JS SDK only reports a rejected key inside the map (a grey
 * "This page can't load Google Maps correctly" overlay), which cannot be
 * detected programmatically. A cheap Static Maps probe tells us up-front
 * whether the key is billable and authorised, so the UI can fall back to
 * OpenStreetMap instead of rendering a broken map.
 */
const PROBE_TTL_MS = 10 * 60 * 1000;

interface ProbeResult {
  enabled: boolean;
  reason: string;
  checkedAt: number;
}

const globalForMapsProbe = globalThis as typeof globalThis & {
  __reservemeMapsProbe?: ProbeResult;
};

function readKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
}

async function probeKey(apiKey: string): Promise<ProbeResult> {
  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/staticmap?center=0,0&zoom=1&size=10x10&key=${encodeURIComponent(apiKey)}`,
      { cache: 'no-store', signal: AbortSignal.timeout(8000) }
    );
    const body = await res.text();
    if (res.ok || res.headers.get('content-type')?.startsWith('image/')) {
      return { enabled: true, reason: 'Google Maps key is active.', checkedAt: Date.now() };
    }
    if (/enable Billing/i.test(body)) {
      return {
        enabled: false,
        reason:
          'The Google Maps API key project does not have billing enabled. Enable billing in Google Cloud Console to use Google Maps.',
        checkedAt: Date.now(),
      };
    }
    if (/REQUEST_DENIED|invalid/i.test(body)) {
      return {
        enabled: false,
        reason: 'The Google Maps API key was rejected. Check key restrictions and enabled APIs.',
        checkedAt: Date.now(),
      };
    }
    return { enabled: true, reason: 'Google Maps key accepted.', checkedAt: Date.now() };
  } catch {
    // Network hiccup: assume the key is fine and let the browser try.
    return { enabled: true, reason: 'Key status could not be verified.', checkedAt: Date.now() };
  }
}

export async function GET() {
  const apiKey = readKey();
  if (!apiKey) {
    return NextResponse.json(
      { configured: false, enabled: false, reason: 'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not set.' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const cached = globalForMapsProbe.__reservemeMapsProbe;
  if (cached && Date.now() - cached.checkedAt < PROBE_TTL_MS) {
    return NextResponse.json(
      { configured: true, enabled: cached.enabled, reason: cached.reason },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const result = await probeKey(apiKey);
  globalForMapsProbe.__reservemeMapsProbe = result;

  return NextResponse.json(
    { configured: true, enabled: result.enabled, reason: result.reason },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
