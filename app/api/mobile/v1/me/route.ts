import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { bumpStoreVersion, getStore, syncUserToSupabase } from '@/lib/store.server';
import { clearVerificationCode, getVerificationSummary } from '@/lib/verification.server';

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

/** Updates the profile fields a customer is allowed to change from the app. */
export async function PATCH(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const store = getStore();
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    district?: string;
    avatarUrl?: string;
  };

  if (body.name !== undefined && !body.name.trim()) {
    return NextResponse.json({ error: 'Your name cannot be empty.' }, { status: 400 });
  }
  if (body.name !== undefined) user.name = body.name.trim();

  if (body.phone !== undefined) {
    const nextPhone = body.phone.trim();
    if (nextPhone !== user.phone) {
      // A changed number must be re-verified before booking is unlocked again.
      user.phone = nextPhone;
      user.phoneVerified = false;
      user.phoneVerifiedAt = undefined;
      clearVerificationCode(user.id, 'phone');
    }
  }
  if (body.address !== undefined) user.address = body.address.trim();
  if (body.city !== undefined) user.city = body.city.trim();
  if (body.state !== undefined) user.state = body.state.trim();
  if (body.district !== undefined) user.district = body.district.trim();

  if (body.avatarUrl !== undefined) {
    const avatar = body.avatarUrl.trim();
    if (avatar && !/^(https?:\/\/|\/)/.test(avatar)) {
      return NextResponse.json({ error: 'Invalid avatar URL.' }, { status: 400 });
    }
    user.avatarUrl = avatar;
  }

  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json({
    user,
    verification: getVerificationSummary(user),
    message: 'Profile updated.',
  });
}
