import { NextResponse } from 'next/server';
import { generateTemporaryPassword } from '@/lib/auth-crypto.server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { getSupabaseServerAnon } from '@/lib/supabase.server';
import { bumpStoreVersion, getStore, setUserPassword, syncUserToSupabase } from '@/lib/store.server';
import type { UserAccount } from '@/lib/types';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const origin = url.origin;

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_oauth_code`);
  }

  const supabase = getSupabaseServerAnon();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login?error=supabase_not_configured`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user?.email) {
    return NextResponse.redirect(`${origin}/login?error=oauth_exchange_failed`);
  }

  const email = data.user.email.toLowerCase();
  const fullName =
    (data.user.user_metadata?.full_name as string) ||
    (data.user.user_metadata?.name as string) ||
    email.split('@')[0];
  const avatarUrl =
    (data.user.user_metadata?.avatar_url as string) || '/images/pro_avatar_sophia.jpg';

  const store = getStore();
  let user = store.users.find((u) => u.email.toLowerCase() === email);

  if (!user) {
    const userId = `user-${data.user.id}`;
    user = {
      id: userId,
      name: fullName,
      email,
      phone: '+1 (415) 555-0180',
      role: 'customer',
      authProvider: 'google',
      avatarUrl,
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

    await sendTransactionalEmail({
      to: user.email,
      recipientName: user.name,
      subject: 'Welcome to ReserveMe (Google Account)',
      template: 'welcome',
      text: `Hi ${user.name},\n\nYour Google account is now linked to ReserveMe (${user.email}).`,
    });
  } else {
    user.lastActiveAt = new Date().toISOString();
    bumpStoreVersion();
    void syncUserToSupabase(user);
  }

  const targetPath =
    user.role === 'admin' ? '/admin' : user.role === 'professional' ? '/dashboard' : '/customer';

  const res = NextResponse.redirect(`${origin}${targetPath}`);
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
  return res;
}
