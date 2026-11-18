import { NextResponse } from 'next/server';
import { authorizeMobileRequest, issueMobileToken } from '@/lib/mobile-auth.server';
import { getStore } from '@/lib/store.server';
import { verifyUserPassword } from '@/lib/store.server';
import { isCustomerVerified } from '@/lib/verification.server';

/** Email + password sign-in that returns a bearer token for the mobile app. */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request);
  if (!guard.ok) return guard.response;

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };
  const email = (body.email ?? '').trim().toLowerCase();
  const password = body.password ?? '';

  if (!email || !password) {
    return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 });
  }

  const store = getStore();
  const user = store.users.find((candidate) => candidate.email.toLowerCase() === email) ?? null;
  if (!user || !verifyUserPassword(user.id, password)) {
    return NextResponse.json({ error: 'Incorrect email or password.' }, { status: 401 });
  }
  if (user.suspended) {
    return NextResponse.json(
      { error: 'This account is suspended. Please contact support@reserveme.org.' },
      { status: 403 }
    );
  }

  const apiKey = store.settings.mobile.apiKey;
  const token = issueMobileToken(user, apiKey);
  user.lastActiveAt = new Date().toISOString();

  return NextResponse.json({
    token,
    tokenType: 'Bearer',
    expiresInDays: 30,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      avatarUrl: user.avatarUrl,
      walletBalanceCents: user.walletBalanceCents,
      emailVerified: user.emailVerified === true,
      phoneVerified: user.phoneVerified === true,
      verificationRequired: user.role === 'customer' ? !isCustomerVerified(user) : false,
    },
  });
}
