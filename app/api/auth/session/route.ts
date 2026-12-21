import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { isEmailConfigured, sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseAdmin, getSupabaseBackendStatus, getSupabaseServerAnon } from '@/lib/supabase.server';
import {
  bumpStoreVersion,
  getDefaultServedCountry,
  getStore,
  isCountryServed,
  resolveCountryPricing,
  setUserPassword,
  syncUserToSupabase,
  verifyUserPassword,
} from '@/lib/store.server';
import {
  createLoginChallenge,
  getLoginChallenge,
  getTwoFactorPolicy,
  isTwoFactorRequiredFor,
  maskEmail,
  refreshLoginChallengeCode,
  resolveChallengeMethod,
  verifyLoginChallenge,
} from '@/lib/two-factor.server';
import { getVerificationSummary } from '@/lib/verification.server';
import { requestClientIp, verifyTurnstileToken } from '@/lib/turnstile.server';
import type { UserAccount, UserRole } from '@/lib/types';

const passwordResetCodes = new Map<
  string,
  { userId: string; code: string; expiresAt: number; attempts: number }
>();
const resetRequestCooldowns = new Map<string, number>();

const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const RESET_RESEND_COOLDOWN_MS = 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;

function secureCodeEquals(expected: string, actual: string): boolean {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

function pruneResetState(now: number) {
  for (const [email, entry] of passwordResetCodes) {
    if (entry.expiresAt < now) passwordResetCodes.delete(email);
  }
  for (const [email, timestamp] of resetRequestCooldowns) {
    if (now - timestamp > RESET_RESEND_COOLDOWN_MS) resetRequestCooldowns.delete(email);
  }
}

function setSessionCookies(res: NextResponse, user: UserAccount) {
  res.cookies.set('reserveme_uid', user.id, {
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    httpOnly: true,
    sameSite: 'lax',
  });
  res.cookies.set('reserveme_role', user.role, {
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    sameSite: 'lax',
  });
}

function clearSessionCookies(res: NextResponse) {
  res.cookies.set('reserveme_uid', '', { path: '/', maxAge: 0 });
  res.cookies.set('reserveme_role', '', { path: '/', maxAge: 0 });
}

/**
 * Starts the second factor for a password-verified account. Returns the JSON
 * payload the client needs (challenge id + method + masked email) or a plain
 * session response when two-step authentication is not required.
 */
async function beginSessionOrChallenge(user: UserAccount) {
  const policy = getTwoFactorPolicy();
  const method = isTwoFactorRequiredFor(user, policy) ? resolveChallengeMethod(user, policy) : null;

  if (!method) {
    user.lastActiveAt = new Date().toISOString();
    bumpStoreVersion();
    void syncUserToSupabase(user);
    const res = NextResponse.json({ user });
    setSessionCookies(res, user);
    return res;
  }

  if (method === 'email' && !isEmailConfigured()) {
    // Fail open only when nothing else is possible, and tell the client why.
    user.lastActiveAt = new Date().toISOString();
    bumpStoreVersion();
    const res = NextResponse.json({
      user,
      twoFactorSkipped: 'email_not_configured',
    });
    setSessionCookies(res, user);
    return res;
  }

  const { challenge, code } = createLoginChallenge(user, method);

  if (method === 'email' && code) {
    const sent = await sendTransactionalEmail({
      to: user.email,
      recipientName: user.name,
      subject: 'Your ReserveMe sign-in verification code',
      template: 'password_reset',
      text: `Your ReserveMe sign-in verification code is ${code}. It expires in 10 minutes.\n\nIf you did not try to sign in, change your password immediately.`,
    });
    if (sent.deliveryStatus !== 'sent') {
      return NextResponse.json(
        { error: 'We could not send your verification code. Please try again.' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({
    requiresTwoFactor: true,
    challengeId: challenge.id,
    method,
    maskedEmail: maskEmail(user.email),
    role: user.role,
    name: user.name,
    message:
      method === 'email'
        ? `Enter the 6-digit code we emailed to ${maskEmail(user.email)}.`
        : 'Enter the 6-digit code from your authenticator app.',
  });
}

interface GoogleProfile {
  email: string;
  name?: string;
  picture?: string;
}

type GoogleAccountResult = { user: UserAccount } | { response: NextResponse };

/**
 * Finds the local account for a verified Google identity, links the Google
 * provider to an existing password account, or provisions a new customer.
 */
function resolveGoogleAccount(profile: GoogleProfile): GoogleAccountResult {
  const store = getStore();
  const email = profile.email.trim().toLowerCase();
  if (!email) {
    return {
      response: NextResponse.json(
        { error: 'Google did not return an email address.' },
        { status: 401 }
      ),
    };
  }

  let user = store.users.find((candidate) => candidate.email.toLowerCase() === email) ?? null;

  if (user?.suspended) {
    return {
      response: NextResponse.json(
        { error: 'This account is currently suspended. Please contact support@reserveme.org.' },
        { status: 403 }
      ),
    };
  }

  if (!user) {
    const defaultCountry = getDefaultServedCountry();
    const newUser: UserAccount = {
      id: `user-${Date.now().toString(36)}`,
      name: profile.name?.trim() || email.split('@')[0],
      email,
      phone: '',
      role: 'customer',
      authProvider: 'google',
      avatarUrl: profile.picture || '/images/pro_avatar_sophia.jpg',
      address: '',
      city: defaultCountry ? defaultCountry.name : '',
      countryCode: defaultCountry?.code,
      currency: defaultCountry?.currency,
      // Google has already verified ownership of the mailbox.
      emailVerified: true,
      emailVerifiedAt: new Date().toISOString(),
      phoneVerified: false,
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      twoFactor: null,
    };
    store.users.push(newUser);
    bumpStoreVersion();
    void syncUserToSupabase(newUser);
    user = newUser;
  } else if (user.authProvider !== 'google') {
    // Link the Google identity to the existing password account.
    user.authProvider = user.authProvider ?? 'password';
    user.avatarUrl = user.avatarUrl || profile.picture || '';
    user.emailVerified = true;
    user.emailVerifiedAt = user.emailVerifiedAt ?? new Date().toISOString();
    bumpStoreVersion();
  }

  return { user };
}

export async function GET() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;

  if (!uid) {
    return NextResponse.json(
      {
        user: null,
        providerId: null,
        verification: null,
        backend: getSupabaseBackendStatus(),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const store = getStore();
  const user = store.users.find((u) => u.id === uid) ?? null;

  if (!user || user.suspended) {
    const res = NextResponse.json(
      {
        user: null,
        providerId: null,
        verification: null,
        backend: getSupabaseBackendStatus(),
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
    clearSessionCookies(res);
    return res;
  }

  const linkedPro = store.professionals.find((p) => p.userId === user.id) ?? null;

  return NextResponse.json(
    {
      user,
      providerId: linkedPro?.id ?? null,
      // `satisfied` already applies the admin's either/both policy.
      verification: getVerificationSummary(user),
      backend: getSupabaseBackendStatus(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'login'
      | 'signup'
      | 'forgot_password'
      | 'reset_password'
      | 'verify_two_factor'
      | 'resend_two_factor'
      | 'google_login'
      | 'supabase_login';
    role?: UserRole;
    email?: string;
    password?: string;
    name?: string;
    phone?: string;
    city?: string;
    address?: string;
    state?: string;
    district?: string;
    avatarUrl?: string;
    countryCode?: string;
    code?: string;
    newPassword?: string;
    challengeId?: string;
    credential?: string;
    accessToken?: string;
    turnstileToken?: string;
  };

  const store = getStore();

  if (body.action === 'forgot_password') {
    const email = (body.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Enter a valid account email.' }, { status: 400 });
    }

    if (!isEmailConfigured()) {
      return NextResponse.json(
        {
          error:
            'Email delivery is not configured yet. Ask an administrator to set up SMTP in the Admin Console.',
          emailConfigured: false,
        },
        { status: 503 }
      );
    }

    const now = Date.now();
    pruneResetState(now);

    const lastRequest = resetRequestCooldowns.get(email);
    if (lastRequest && now - lastRequest < RESET_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil(
        (RESET_RESEND_COOLDOWN_MS - (now - lastRequest)) / 1000
      );
      return NextResponse.json(
        {
          error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
          retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
      );
    }
    resetRequestCooldowns.set(email, now);

    const user = store.users.find((account) => account.email.toLowerCase() === email);
    if (user && !user.suspended) {
      const code = randomInt(100000, 1000000).toString();
      passwordResetCodes.set(email, {
        userId: user.id,
        code,
        expiresAt: now + RESET_CODE_TTL_MS,
        attempts: 0,
      });

      const emailLog = await sendTransactionalEmail({
        to: user.email,
        recipientName: user.name,
        subject: 'Your ReserveMe verification code',
        template: 'password_reset',
        text: `Your ReserveMe password reset code is ${code}.\n\nEnter this 6-digit code in the password reset form. It expires in 15 minutes. If you did not request this, you can safely ignore this email.`,
      });

      if (emailLog.deliveryStatus !== 'sent') {
        passwordResetCodes.delete(email);
        return NextResponse.json(
          {
            error:
              'The reset code could not be delivered. Please try again or contact the administrator.',
            emailConfigured: true,
          },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      message: 'If that account exists, a 6-digit reset code has been sent.',
      expiresInMinutes: RESET_CODE_TTL_MS / 60_000,
      resendAfterSeconds: RESET_RESEND_COOLDOWN_MS / 1000,
      emailConfigured: true,
    });
  }

  if (body.action === 'reset_password') {
    const email = (body.email ?? '').trim().toLowerCase();
    const code = (body.code ?? '').trim();
    const newPassword = body.newPassword ?? '';

    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: 'Enter the 6-digit code from your email.' },
        { status: 400 }
      );
    }

    const now = Date.now();
    pruneResetState(now);

    const reset = passwordResetCodes.get(email);
    if (!reset) {
      return NextResponse.json(
        { error: 'Reset code is invalid or expired. Request a new code.' },
        { status: 400 }
      );
    }
    if (reset.expiresAt < now) {
      passwordResetCodes.delete(email);
      return NextResponse.json(
        { error: 'Reset code has expired. Request a new code.' },
        { status: 400 }
      );
    }
    if (!secureCodeEquals(reset.code, code)) {
      reset.attempts += 1;
      const attemptsRemaining = Math.max(0, RESET_MAX_ATTEMPTS - reset.attempts);
      if (attemptsRemaining === 0) passwordResetCodes.delete(email);
      return NextResponse.json(
        {
          error:
            attemptsRemaining === 0
              ? 'Too many incorrect attempts. Request a new code.'
              : 'That code does not match. Check your email and try again.',
          attemptsRemaining,
        },
        { status: 400 }
      );
    }
    if (newPassword.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    }

    const user = store.users.find((account) => account.id === reset.userId);
    if (!user || user.suspended) {
      passwordResetCodes.delete(email);
      return NextResponse.json({ error: 'This account cannot reset its password.' }, { status: 400 });
    }

    setUserPassword(user.id, newPassword);
    passwordResetCodes.delete(email);
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        const { data } = await supabaseAdmin.auth.admin.listUsers();
        const match = data.users.find((account) => account.email?.toLowerCase() === email);
        if (match) {
          await supabaseAdmin.auth.admin.updateUserById(match.id, { password: newPassword });
        }
      } catch {
        // Local password reset still succeeds if Supabase Auth is temporarily unavailable.
      }
    }
    void syncUserToSupabase(user);

    await sendTransactionalEmail({
      to: user.email,
      recipientName: user.name,
      subject: 'Your ReserveMe password was changed',
      template: 'password_reset',
      text: `Hi ${user.name},\n\nYour ReserveMe password was updated successfully. If you did not make this change, contact support@reserveme.org immediately.`,
    });

    return NextResponse.json({ message: 'Password updated. You can now sign in.' });
  }

  if (body.action === 'login') {
    const email = (body.email ?? '').trim().toLowerCase();
    const password = body.password ?? '';
    if (!email || !password) {
      return NextResponse.json(
        { error: 'Please enter both email and password.' },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(
      body.turnstileToken,
      requestClientIp(request)
    );
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification failed. Please try again.' },
        { status: 400 }
      );
    }

    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    if (!existing) {
      // Attempt Supabase Auth login if configured
      const supabaseAnon = getSupabaseServerAnon();
      if (supabaseAnon) {
        const { data, error } = await supabaseAnon.auth.signInWithPassword({ email, password });
        if (!error && data.user) {
          const newUser: UserAccount = {
            id: `user-${data.user.id}`,
            name: (data.user.user_metadata?.full_name as string) || email.split('@')[0],
            email,
            phone: '',
            role: 'customer',
            authProvider: 'password',
            avatarUrl: '/images/pro_avatar_sophia.jpg',
            address: '',
            city: 'San Francisco, CA',
            suspended: false,
            walletBalanceCents: 0,
            savedPaymentMethods: [],
            walletTransactions: [],
              createdAt: new Date().toISOString(),
            lastActiveAt: new Date().toISOString(),
              twoFactor: null,
          };
          store.users.push(newUser);
          setUserPassword(newUser.id, password);
          void syncUserToSupabase(newUser);
            return beginSessionOrChallenge(newUser);
        }
      }
      return NextResponse.json(
        { error: 'No account found for that email address.' },
        { status: 401 }
      );
    }

    if (existing.suspended) {
      return NextResponse.json(
        { error: 'This account is currently suspended. Please contact support@reserveme.org.' },
        { status: 403 }
      );
    }

    // Verify password locally or via Supabase
    const hasLocalHash = Boolean(store.passwordHashes[existing.id]);
    let authenticated = hasLocalHash ? verifyUserPassword(existing.id, password) : false;

    if (!authenticated) {
      const supabaseAnon = getSupabaseServerAnon();
      if (supabaseAnon) {
        const { error } = await supabaseAnon.auth.signInWithPassword({ email, password });
        if (!error) {
          authenticated = true;
          setUserPassword(existing.id, password);
        }
      }
    }

    if (!authenticated) {
      return NextResponse.json(
        { error: 'Incorrect password. Please verify your credentials.' },
        { status: 401 }
      );
    }

    return beginSessionOrChallenge(existing);
  }

  if (body.action === 'verify_two_factor') {
    const challengeId = (body.challengeId ?? '').trim();
    const code = (body.code ?? '').trim();
    if (!challengeId || !code) {
      return NextResponse.json(
        { error: 'Enter the 6-digit verification code.' },
        { status: 400 }
      );
    }

    const result = verifyLoginChallenge(challengeId, code);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 401 });

    const user = store.users.find((candidate) => candidate.id === result.userId);
    if (!user || user.suspended) {
      return NextResponse.json({ error: 'Account unavailable.' }, { status: 403 });
    }

    bumpStoreVersion();
    void syncUserToSupabase(user);
    const res = NextResponse.json({ user });
    setSessionCookies(res, user);
    return res;
  }

  if (body.action === 'resend_two_factor') {
    const challengeId = (body.challengeId ?? '').trim();
    const challenge = getLoginChallenge(challengeId);
    if (!challenge || challenge.method !== 'email') {
      return NextResponse.json(
        { error: 'This verification session expired. Sign in again.' },
        { status: 400 }
      );
    }
    if (Date.now() - challenge.lastSentAt < 60_000) {
      const retryAfterSeconds = Math.ceil((60_000 - (Date.now() - challenge.lastSentAt)) / 1000);
      return NextResponse.json(
        { error: `Please wait ${retryAfterSeconds}s before requesting another code.` },
        { status: 429 }
      );
    }

    const user = store.users.find((candidate) => candidate.id === challenge.userId);
    const code = refreshLoginChallengeCode(challengeId);
    if (!user || !code) {
      return NextResponse.json({ error: 'Unable to resend the code.' }, { status: 400 });
    }

    const sent = await sendTransactionalEmail({
      to: user.email,
      recipientName: user.name,
      subject: 'Your ReserveMe sign-in verification code',
      template: 'password_reset',
      text: `Your ReserveMe sign-in verification code is ${code}. It expires in 10 minutes.`,
    });
    if (sent.deliveryStatus !== 'sent') {
      return NextResponse.json({ error: 'The code could not be delivered.' }, { status: 502 });
    }

    return NextResponse.json({
      message: `A new code was sent to ${maskEmail(user.email)}.`,
      resendAfterSeconds: 60,
    });
  }

  if (body.action === 'google_login') {
    const credential = (body.credential ?? '').trim();
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID ?? '';
    if (!clientId) {
      return NextResponse.json(
        { error: 'Google sign-in is not configured for this deployment.' },
        { status: 503 }
      );
    }
    if (!credential) {
      return NextResponse.json({ error: 'Missing Google credential.' }, { status: 400 });
    }

    let profile: { email?: string; emailVerified?: boolean; name?: string; picture?: string } = {};
    try {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
        { cache: 'no-store' }
      );
      if (!verifyRes.ok) {
        return NextResponse.json({ error: 'Google sign-in could not be verified.' }, { status: 401 });
      }
      const tokenInfo = (await verifyRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        picture?: string;
      };
      if (tokenInfo.aud !== clientId) {
        return NextResponse.json(
          { error: 'Google token was issued for another application.' },
          { status: 401 }
        );
      }
      profile = {
        email: tokenInfo.email,
        emailVerified: tokenInfo.email_verified === true || tokenInfo.email_verified === 'true',
        name: tokenInfo.name,
        picture: tokenInfo.picture,
      };
    } catch {
      return NextResponse.json({ error: 'Google sign-in could not be verified.' }, { status: 401 });
    }

    const email = (profile.email ?? '').trim().toLowerCase();
    if (!email || !profile.emailVerified) {
      return NextResponse.json(
        { error: 'Your Google account email is not verified.' },
        { status: 401 }
      );
    }

    const resolved = resolveGoogleAccount({
      email,
      name: profile.name,
      picture: profile.picture,
    });
    if ('response' in resolved) return resolved.response;

    return beginSessionOrChallenge(resolved.user);
  }

  if (body.action === 'supabase_login') {
    const accessToken = (body.accessToken ?? '').trim();
    if (!accessToken) {
      return NextResponse.json({ error: 'Missing Google access token.' }, { status: 400 });
    }

    const supabaseAnon = getSupabaseServerAnon();
    if (!supabaseAnon) {
      return NextResponse.json(
        { error: 'Google sign-in is not configured for this deployment.' },
        { status: 503 }
      );
    }

    const { data, error } = await supabaseAnon.auth.getUser(accessToken);
    const authUser = data?.user;
    if (error || !authUser?.email) {
      return NextResponse.json({ error: 'Google sign-in could not be verified.' }, { status: 401 });
    }

    // A user created with email/password keeps `app_metadata.provider = 'email'`
    // after linking Google, so check every linked identity instead.
    const appMetadata = (authUser.app_metadata ?? {}) as {
      provider?: string;
      providers?: string[];
    };
    const linkedProviders = new Set<string>();
    if (appMetadata.provider) linkedProviders.add(appMetadata.provider);
    for (const linked of appMetadata.providers ?? []) linkedProviders.add(linked);
    for (const identity of authUser.identities ?? []) linkedProviders.add(identity.provider);

    if (!linkedProviders.has('google')) {
      return NextResponse.json(
        { error: 'This session was not created with Google sign-in.' },
        { status: 401 }
      );
    }

    const metadata = (authUser.user_metadata ?? {}) as {
      email_verified?: boolean;
      full_name?: string;
      name?: string;
      avatar_url?: string;
      picture?: string;
    };
    if (metadata.email_verified === false) {
      return NextResponse.json(
        { error: 'Your Google account email is not verified.' },
        { status: 401 }
      );
    }

    const resolved = resolveGoogleAccount({
      email: authUser.email,
      name: metadata.full_name ?? metadata.name,
      picture: metadata.avatar_url ?? metadata.picture,
    });
    if ('response' in resolved) return resolved.response;

    return beginSessionOrChallenge(resolved.user);
  }

  if (body.action === 'signup') {
    const email = (body.email ?? '').trim().toLowerCase();
    const name = (body.name ?? '').trim();
    const password = body.password ?? '';

    if (!email || !name) {
      return NextResponse.json(
        { error: 'Please enter your full name and email address.' },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(
      body.turnstileToken,
      requestClientIp(request)
    );
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification failed. Please try again.' },
        { status: 400 }
      );
    }

    // Security: Public registration creates Customer accounts only.
    // Professional and Admin accounts must be created from Admin Console.
    if (body.role && body.role !== 'customer') {
      return NextResponse.json(
        {
          error:
            'Public registration creates Customer accounts only. Professional and Admin accounts are provisioned exclusively by administrators.',
        },
        { status: 403 }
      );
    }

    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email address already exists. Please sign in.' },
        { status: 409 }
      );
    }

    // Country gating: registration is only allowed for countries the admin serves.
    const requestedCountry = (body.countryCode ?? '').trim().toUpperCase();
    const fallbackCountry = getDefaultServedCountry();
    const countryCode = requestedCountry || fallbackCountry?.code || '';

    if (!countryCode || !isCountryServed(countryCode)) {
      return NextResponse.json(
        {
          error:
            'ReserveMe is not available in that country yet. Please choose one of the supported countries.',
          countryNotServed: true,
        },
        { status: 400 }
      );
    }

    const pricing = resolveCountryPricing(countryCode);

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin
        .createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: name, role: 'customer', country: countryCode },
        })
        .catch(() => undefined);
    }

    const userId = `user-${Date.now().toString(36)}`;
    const newUser: UserAccount = {
      id: userId,
      name,
      email,
      phone: body.phone?.trim() || '',
      role: 'customer',
      authProvider: 'password',
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      address: body.address?.trim() || '',
      city: body.city?.trim() || '',
      state: body.state?.trim() || '',
      district: body.district?.trim() || '',
      countryCode,
      currency: pricing.currency,
      emailVerified: false,
      phoneVerified: false,
      suspended: false,
      walletBalanceCents: 0,
      savedPaymentMethods: [],
      walletTransactions: [],
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    setUserPassword(userId, password);
    void syncUserToSupabase(newUser);

    const emailLog = await sendTransactionalEmail({
      to: newUser.email,
      recipientName: newUser.name,
      subject: 'Welcome to ReserveMe — Your Account is Ready',
      template: 'welcome',
      text: `Hi ${newUser.name},\n\nWelcome to ReserveMe! Your customer account (${newUser.email}) is active. Browse verified local specialists on the map and reserve appointments instantly.`,
    });

    const res = NextResponse.json({ user: newUser, emailSent: emailLog }, { status: 201 });
    setSessionCookies(res, newUser);
    return res;
  }

  return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
}

export async function DELETE() {
  const res = NextResponse.json({ signedOut: true, user: null });
  clearSessionCookies(res);
  return res;
}
