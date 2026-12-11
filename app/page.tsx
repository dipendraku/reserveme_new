import { cookies } from 'next/headers';
import { HomeShowcase } from '@/components/home/home-showcase';
import { getStore, isProviderPubliclyVisible } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const store = getStore();
  const uid = (await cookies()).get('reserveme_uid')?.value ?? null;
  const viewer = uid ? store.users.find((user) => user.id === uid) ?? null : null;

  // Only studios accepting bookings, and never one an admin has hidden.
  const initialProfessionals = store.professionals
    .filter(isProviderPubliclyVisible)
    .map((pro) => ({
      ...pro,
      services: pro.services.filter((s) => s.active),
    }));

  return (
    <HomeShowcase
      initialProfessionals={initialProfessionals}
      defaultCurrency={store.settings.defaultCurrency}
      servedCountries={store.settings.servedCountries.map((country) => ({
        code: country.code,
        name: country.name,
      }))}
      viewerCountry={viewer?.countryCode ?? null}
      viewerCurrency={viewer?.currency ?? null}
    />
  );
}
