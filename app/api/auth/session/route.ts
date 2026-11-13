import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { randomInt } from 'node:crypto';
import { sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseAdmin, getSupabaseBackendStatus, getSupabaseServerAnon } from '@/lib/supabase.server';
import {
  bumpStoreVersion,
  getStore,
  setUserPassword,
  syncUserToSupabase,
  verifyUserPassword,
} from '@/lib/store.server';
import type { UserAccount, UserRole } from '@/lib/types';

const passwordResetCodes = new Map<string, { userId: string; code: string; expiresAt: number }>();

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

export async function GET() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;

  if (!uid) {
    return NextResponse.json(
      {
        user: null,
        providerId: null,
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
    action?: 'login' | 'signup' | 'forgot_password' | 'reset_password';
    role?: UserRole;
    email?: string;
    password?: string;
    name?: string;
    phone?: string;
    city?: string;
    address?: string;
    avatarUrl?: string;
    code?: string;
    newPassword?: string;
  };

  const store = getStore();

  if (body.action === 'forgot_password') {
    const email = (body.email ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Enter a valid account email.' }, { status: 400 });
    }

    const user = store.users.find((account) => account.email.toLowerCase() === email);
    if (user && !user.suspended) {
      const code = randomInt(100000, 1000000).toString();
      passwordResetCodes.set(email, {
        userId: user.id,
        code,
        expiresAt: Date.now() + 15 * 60 * 1000,
      });
      await sendTransactionalEmail({
        to: user.email,
        recipientName: user.name,
        subject: 'Your ReserveMe password reset code',
        template: 'password_reset',
        text: `Your ReserveMe password reset code is ${code}. It expires in 15 minutes. If you did not request this, you can ignore this email.`,
      });
    }

    return NextResponse.json({ message: 'If that account exists, a reset code has been sent.' });
  }

  if (body.action === 'reset_password') {
    const email = (body.email ?? '').trim().toLowerCase();
    const code = (body.code ?? '').trim();
    const newPassword = body.newPassword ?? '';
    const reset = passwordResetCodes.get(email);
    if (!reset || reset.expiresAt < Date.now() || reset.code !== code) {
      passwordResetCodes.delete(email);
      return NextResponse.json({ error: 'Reset code is invalid or expired. Request a new code.' }, { status: 400 });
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
          };
          store.users.push(newUser);
          setUserPassword(newUser.id, password);
          void syncUserToSupabase(newUser);
          const res = NextResponse.json({ user: newUser });
          setSessionCookies(res, newUser);
          return res;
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

    existing.lastActiveAt = new Date().toISOString();
    bumpStoreVersion();
    void syncUserToSupabase(existing);

    const res = NextResponse.json({ user: existing });
    setSessionCookies(res, existing);
    return res;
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

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin
        .createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: name, role: 'customer' },
        })
        .catch(() => undefined);
    }

    const userId = `user-${Date.now().toString(36)}`;
    const newUser: UserAccount = {
      id: userId,
      name,
      email,
      phone: body.phone?.trim() || '+1 (415) 555-0199',
      role: 'customer',
      authProvider: 'password',
      avatarUrl: '/images/pro_avatar_sophia.jpg',
      address: body.address?.trim() || 'San Francisco, CA',
      city: body.city?.trim() || 'San Francisco, CA',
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
