import { NextResponse } from 'next/server';
import { getServedCountries } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

/**
 * Public list of countries this marketplace serves.
 * Drives the registration country selector and the country→currency mapping.
 * Only enabled served countries are returned.
 */
export async function GET() {
  const countries = getServedCountries().map((country) => ({
    code: country.code,
    name: country.name,
    currency: country.currency,
    currencySymbol: country.currencySymbol,
    dialCode: country.dialCode,
    timezone: country.timezone,
    isDefault: country.isDefault,
  }));

  return NextResponse.json(
    { countries, defaultCountry: countries.find((c) => c.isDefault)?.code ?? countries[0]?.code ?? null },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
