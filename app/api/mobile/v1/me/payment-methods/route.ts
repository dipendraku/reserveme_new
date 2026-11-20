import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { bumpStoreVersion, syncUserToSupabase } from '@/lib/store.server';
import type { SavedPaymentMethod } from '@/lib/types';

/** Adds a saved payment method for the signed-in mobile user. */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const body = (await request.json().catch(() => ({}))) as {
    label?: string;
    paymentType?: SavedPaymentMethod['type'];
    last4?: string;
    expiry?: string;
    makeDefault?: boolean;
  };

  const label = (body.label ?? '').trim();
  if (!label) {
    return NextResponse.json({ error: 'Give the payment method a label.' }, { status: 400 });
  }
  const allowed: SavedPaymentMethod['type'][] = ['card', 'apple_pay', 'upi', 'wallet', 'bank'];
  const type = body.paymentType && allowed.includes(body.paymentType) ? body.paymentType : 'card';

  user.savedPaymentMethods = user.savedPaymentMethods ?? [];
  const makeDefault = Boolean(body.makeDefault) || user.savedPaymentMethods.length === 0;
  if (makeDefault) user.savedPaymentMethods.forEach((pm) => (pm.isDefault = false));

  const method: SavedPaymentMethod = {
    id: `pm-${Date.now().toString(36)}`,
    type,
    label,
    last4: body.last4?.trim() || undefined,
    expiry: body.expiry?.trim() || undefined,
    isDefault: makeDefault,
  };
  user.savedPaymentMethods.unshift(method);

  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json(
    { savedPaymentMethods: user.savedPaymentMethods, message: 'Payment method saved.' },
    { status: 201 }
  );
}

/** Marks one saved method as the default. */
export async function PATCH(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const body = (await request.json().catch(() => ({}))) as { methodId?: string };
  const methodId = (body.methodId ?? '').trim();
  if (!methodId) {
    return NextResponse.json({ error: 'Payment method id is required.' }, { status: 400 });
  }

  user.savedPaymentMethods = user.savedPaymentMethods ?? [];
  if (!user.savedPaymentMethods.some((pm) => pm.id === methodId)) {
    return NextResponse.json({ error: 'Payment method not found.' }, { status: 404 });
  }
  user.savedPaymentMethods.forEach((pm) => (pm.isDefault = pm.id === methodId));

  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json({
    savedPaymentMethods: user.savedPaymentMethods,
    message: 'Default payment method updated.',
  });
}

/** Removes a saved payment method (`?methodId=`). */
export async function DELETE(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const { searchParams } = new URL(request.url);
  const methodId = (searchParams.get('methodId') ?? '').trim();
  if (!methodId) {
    return NextResponse.json({ error: 'Payment method id is required.' }, { status: 400 });
  }

  user.savedPaymentMethods = (user.savedPaymentMethods ?? []).filter((pm) => pm.id !== methodId);
  if (
    user.savedPaymentMethods.length > 0 &&
    !user.savedPaymentMethods.some((pm) => pm.isDefault)
  ) {
    user.savedPaymentMethods[0].isDefault = true;
  }

  bumpStoreVersion();
  void syncUserToSupabase(user);

  return NextResponse.json({
    savedPaymentMethods: user.savedPaymentMethods,
    message: 'Payment method removed.',
  });
}
