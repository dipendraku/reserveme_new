import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { generateTemporaryPassword } from '@/lib/auth-crypto.server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseAdmin, getSupabaseBackendStatus, getSupabaseServerAnon } from '@/lib/supabase.server';
import {
  bumpStoreVersion,
  getDefaultUserForRole,
  getStore,
  resolveSessionUser,
  setUserPassword,
  syncUserToSupabase,
  verifyUserPassword,
} from '@/lib/store.server';
import type { UserAccount, UserRole } from '@/lib/types';

const VALID_ROLES = new Set<UserRole>(['customer', 'professional', 'admin']);

function setSessionCookies(res: NextResponse, user: UserAccount) {
  res.cookies.set('reserveme_uid', user.id, {
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    sameSite: 'lax',
  });
  res.cookies.set('reserveme_role', user.role, {
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    sameSite: 'lax',
  });
}

export async function GET() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  const role = roleCookie && VALID_ROLES.has(roleCookie) ? roleCookie : 'customer';

  const user = resolveSessionUser(uid, role);
  const store = getStore();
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
    action?: 'switch_role' | 'login' | 'signup' | 'google_oauth';
    role?: UserRole;
    email?: string;
    password?: string;
    name?: string;
    phone?: string;
    city?: string;
    address?: string;
    avatarUrl?: string;
  };

  const store = getStore();
  const cookieStore = await cookies();

  if (body.action === 'switch_role') {
    const targetRole = body.role && VALID_ROLES.has(body.role) ? body.role : 'customer';
    const user = getDefaultUserForRole(targetRole);
    const res = NextResponse.json({ user, switched: true });
    setSessionCookies(res, user);
    return res;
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
        { error: 'This account is currently suspended.' },
        { status: 403 }
      );
    }

    // Verify password locally (or via Supabase if user has no local hash yet)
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
        { error: 'Incorrect password. Please check your credentials and try again.' },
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

    // Security policy: Public signup strictly creates Customer accounts only.
    // Only Admins can create Professional login details or promote Customer -> Professional.
    if (body.role && body.role !== 'customer') {
      return NextResponse.json(
        {
          error:
            'Public signup is restricted to Customer accounts. Only an Admin can provision Professional accounts or upgrade roles.',
        },
        { status: 403 }
      );
    }

    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    // Sync to Supabase Auth if configured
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
      address: body.address?.trim() || '500 Market St',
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
      subject: 'Welcome to ReserveMe — Your Customer Account is Ready',
      template: 'welcome',
      text: `Hi ${newUser.name},\n\nWelcome to ReserveMe! Your customer account (${newUser.email}) is active. Browse verified local specialists on the map and manage all bookings from your Customer Dashboard.`,
    });

    const res = NextResponse.json({ user: newUser, emailSent: emailLog }, { status: 201 });
    setSessionCookies(res, newUser);
    return res;
  }

  if (body.action === 'google_oauth') {
    const email = (body.email ?? '').trim().toLowerCase();
    const name = (body.name ?? '').trim();
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Valid Google email is required.' }, { status: 400 });
    }

    let user = store.users.find((u) => u.email.toLowerCase() === email);
    let isNew = false;

    if (!user) {
      isNew = true;
      const userId = `user-google-${Date.now().toString(36)}`;
      user = {
        id: userId,
        name: name || email.split('@')[0],
        email,
        phone: '+1 (415) 555-0180',
        role: 'customer', // New Google sign-ins always start as Customer
        authProvider: 'google',
        avatarUrl: body.avatarUrl || '/images/pro_avatar_sophia.jpg',
        address: 'San Francisco, CA',
        city: 'San Francisco, CA',
        suspended: false,
        walletBalanceCents: 0,
        savedPaymentMethods: [],
        walletTransactions: [],
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
      };
      store.users.push(user);
      setUserPassword(userId, generateTemporaryPassword(16));
      void syncUserToSupabase(user);
    } else {
      if (user.suspended) {
        return NextResponse.json(
          { error: 'This account is currently suspended.' },
          { status: 403 }
        );
      }
      user.lastActiveAt = new Date().toISOString();
      if (!user.authProvider) user.authProvider = 'google';
      bumpStoreVersion();
      void syncUserToSupabase(user);
    }

    let emailLog = null;
    if (isNew) {
      emailLog = await sendTransactionalEmail({
        to: user.email,
        recipientName: user.name,
        subject: 'Welcome to ReserveMe (Google Sign-In)',
        template: 'welcome',
        text: `Hi ${user.name},\n\nYou signed in with Google as a ReserveMe Customer (${user.email}). Explore local specialists on the map and manage bookings in your Customer Dashboard.`,
      });
    }

    const res = NextResponse.json({ user, isNew, emailSent: emailLog });
    setSessionCookies(res, user);
    return res;
  }

  const currentUid = cookieStore.get('reserveme_uid')?.value;
  return NextResponse.json({ user: resolveSessionUser(currentUid, 'customer') });
}

export async function DELETE() {
  const res = NextResponse.json({ signedOut: true });
  res.cookies.delete('reserveme_uid');
  res.cookies.delete('reserveme_role');
  return res;
}
