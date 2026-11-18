import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { getStore } from '@/lib/store.server';

/** Connectivity + configuration probe for the mobile client. */
export async function GET(request: Request) {
  const guard = authorizeMobileRequest(request);
  if (!guard.ok) return guard.response;

  const store = getStore();
  return NextResponse.json(
    {
      ok: true,
      apiVersion: 'v1',
      appName: 'ReserveMe',
      currency: store.settings.defaultCurrency,
      mapEnabled: store.settings.mapEnabled !== false,
      time: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
