import { Suspense } from 'react';
import { getServedCountries } from '@/lib/store.server';
import { SignupForm, type PublicCountry } from './signup-form';

// The country list is admin-configured, so it must be read per request instead
// of being baked into the build.
export const dynamic = 'force-dynamic';

export default function SignupPage() {
  const countries: PublicCountry[] = getServedCountries().map((country) => ({
    code: country.code,
    name: country.name,
    currency: country.currency,
    currencySymbol: country.currencySymbol,
    dialCode: country.dialCode,
    isDefault: country.isDefault,
  }));

  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <SignupForm
        countries={countries}
        defaultCountry={
          countries.find((country) => country.isDefault)?.code ?? countries[0]?.code ?? null
        }
      />
    </Suspense>
  );
}
