import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { getStore } from '@/lib/store.server';
import { getVerificationSummary } from '@/lib/verification.server';

/** Profile of the signed-in mobile user (token required). */
export async function GET(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const store = getStore();
  const linkedProvider =
    store.professionals.find((provider) => provider.userId === user.id) ?? null;

  return NextResponse.json(
    {
      user,
      verification: getVerificationSummary(user),
      providerId: linkedProvider?.id ?? null,
      wallet: {
        balanceCents: user.walletBalanceCents ?? 0,
        paymentMethods: user.savedPaymentMethods ?? [],
      },
      flags: {
        mapEnabled: store.settings.mapEnabled !== false,
        defaultCurrency: store.settings.defaultCurrency,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
