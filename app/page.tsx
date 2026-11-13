import { HomeShowcase } from '@/components/home/home-showcase';
import { getStore } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const store = getStore();
  const initialProfessionals = store.professionals.map((pro) => ({
    ...pro,
    services: pro.services.filter((s) => s.active),
  }));

  return <HomeShowcase initialProfessionals={initialProfessionals} />;
}
