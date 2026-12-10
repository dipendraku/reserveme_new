import { HomeShowcase } from '@/components/home/home-showcase';
import { getStore, isProviderPubliclyVisible } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const store = getStore();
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
    />
  );
}
