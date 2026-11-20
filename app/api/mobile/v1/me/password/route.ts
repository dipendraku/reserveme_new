import { NextResponse } from 'next/server';
import { authorizeMobileRequest } from '@/lib/mobile-auth.server';
import { getSupabaseAdmin } from '@/lib/supabase.server';
import { getStore, setUserPassword, verifyUserPassword } from '@/lib/store.server';

/** Changes the signed-in mobile user's password. */
export async function POST(request: Request) {
  const guard = authorizeMobileRequest(request, { requireUser: true });
  if (!guard.ok) return guard.response;

  const user = guard.user!;
  const store = getStore();
  const body = (await request.json().catch(() => ({}))) as {
    currentPassword?: string;
    newPassword?: string;
  };

  const currentPassword = body.currentPassword ?? '';
  const newPassword = (body.newPassword ?? '').trim();

  if (newPassword.length < 6) {
    return NextResponse.json(
      { error: 'New password must be at least 6 characters.' },
      { status: 400 }
    );
  }
  // Accounts created through Google have no password yet — any new one is fine.
  const hasPassword = Boolean(store.passwordHashes[user.id]);
  if (hasPassword && !verifyUserPassword(user.id, currentPassword)) {
    return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
  }
  if (hasPassword && currentPassword === newPassword) {
    return NextResponse.json(
      { error: 'Choose a password you have not used before.' },
      { status: 400 }
    );
  }

  setUserPassword(user.id, newPassword);

  // Keep the Supabase identity in sync so web + app share one password.
  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    await supabaseAdmin.auth.admin
      .listUsers()
      .then(({ data }) => {
        const match = data?.users?.find(
          (candidate) => candidate.email?.toLowerCase() === user.email.toLowerCase()
        );
        return match
          ? supabaseAdmin.auth.admin.updateUserById(match.id, { password: newPassword })
          : undefined;
      })
      .catch(() => undefined);
  }

  return NextResponse.json({ message: 'Password updated successfully.' });
}
