import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isEmailConfigured, sendTransactionalEmail } from '@/lib/email.server';
import { bumpStoreVersion, getStore, setUserPassword, verifyUserPassword } from '@/lib/store.server';
import {
  completeEnrolment,
  disableTwoFactor,
  getPendingEnrolment,
  getRecoveryCodeCount,
  getTwoFactorPolicy,
  isTwoFactorRequiredFor,
  regenerateRecoveryCodes,
  startEnrolment,
} from '@/lib/two-factor.server';
import { getSupabaseAdmin } from '@/lib/supabase.server';
import type { TwoFactorMethod, UserAccount } from '@/lib/types';

async function getSessionUser(): Promise<UserAccount | null> {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  if (!uid) return null;
  const store = getStore();
  const user = store.users.find((candidate) => candidate.id === uid) ?? null;
  if (!user || user.suspended) return null;
  return user;
}

/** Shape sent to the browser — never leaks the TOTP seed. */
function buildSecurityStatus(user: UserAccount) {
  const policy = getTwoFactorPolicy();
  return {
    policy,
    required: isTwoFactorRequiredFor(user, policy),
    hasPassword: Boolean(getStore().passwordHashes[user.id]),
    emailDeliveryConfigured: isEmailConfigured(),
    twoFactor: {
      enabled: Boolean(user.twoFactor?.enabled),
      method: user.twoFactor?.method ?? null,
      enabledAt: user.twoFactor?.enabledAt ?? null,
      recoveryCodeCount: getRecoveryCodeCount(user.id),
    },
  };
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  return NextResponse.json(buildSecurityStatus(user), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const store = getStore();
  const body = (await request.json().catch(() => ({}))) as {
    action?:
      | 'change_password'
      | 'start_two_factor'
      | 'enable_two_factor'
      | 'disable_two_factor'
      | 'regenerate_recovery_codes';
    currentPassword?: string;
    newPassword?: string;
    method?: TwoFactorMethod;
    code?: string;
    password?: string;
  };

  if (body.action === 'change_password') {
    const newPassword = (body.newPassword ?? '').trim();
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: 'New password must be at least 6 characters.' },
        { status: 400 }
      );
    }
    const hasHash = Boolean(store.passwordHashes[user.id]);
    if (hasHash && !verifyUserPassword(user.id, body.currentPassword ?? '')) {
      return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
    }
    setUserPassword(user.id, newPassword);

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      await supabaseAdmin.auth.admin
        .listUsers()
        .then(({ data }) => {
          const match = data?.users?.find(
            (candidate) => candidate.email?.toLowerCase() === user.email.toLowerCase()
          );
          if (match) {
            return supabaseAdmin.auth.admin.updateUserById(match.id, { password: newPassword });
          }
          return undefined;
        })
        .catch(() => undefined);
    }

    void sendTransactionalEmail({
      to: user.email,
      recipientName: user.name,
      subject: 'Your ReserveMe password was changed',
      template: 'password_reset',
      text: `Hi ${user.name},\n\nYour ReserveMe password was just changed from your account settings. If this wasn't you, reset your password immediately with "Forgot password".`,
    }).catch(() => undefined);

    return NextResponse.json({ message: 'Password updated successfully.' });
  }

  if (body.action === 'start_two_factor') {
    const policy = getTwoFactorPolicy();
    const method: TwoFactorMethod = body.method === 'authenticator' ? 'authenticator' : 'email';
    if (!policy.enabled) {
      return NextResponse.json(
        { error: 'Two-step authentication is currently disabled by the administrator.' },
        { status: 400 }
      );
    }
    if (!policy.methods[method]) {
      return NextResponse.json(
        {
          error: `The ${
            method === 'email' ? 'email code' : 'authenticator app'
          } method is not allowed.`,
        },
        { status: 400 }
      );
    }
    if (method === 'email' && !isEmailConfigured()) {
      return NextResponse.json(
        { error: 'Email delivery is not configured, so email codes cannot be sent.' },
        { status: 503 }
      );
    }

    const { secret, otpauthUrl, code } = startEnrolment(user, method);

    if (method === 'email' && code) {
      const sent = await sendTransactionalEmail({
        to: user.email,
        recipientName: user.name,
        subject: 'Your ReserveMe two-step verification code',
        template: 'password_reset',
        text: `Your ReserveMe two-step verification setup code is ${code}. It expires in 15 minutes.`,
      });
      if (sent.deliveryStatus !== 'sent') {
        return NextResponse.json(
          {
            error:
              'The verification code could not be delivered. Try the authenticator app instead.',
          },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      method,
      secret: secret ?? null,
      otpauthUrl: otpauthUrl ?? null,
      message:
        method === 'email'
          ? `A 6-digit code was emailed to ${user.email}.`
          : 'Add the secret to your authenticator app, then enter the 6-digit code.',
    });
  }

  if (body.action === 'enable_two_factor') {
    if (!getPendingEnrolment(user.id)) {
      return NextResponse.json(
        { error: 'Start the setup again — this session expired.' },
        { status: 400 }
      );
    }
    const result = completeEnrolment(user, body.code ?? '');
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

    bumpStoreVersion();
    return NextResponse.json({
      recoveryCodes: result.recoveryCodes,
      status: buildSecurityStatus(user),
      message: 'Two-step authentication is now enabled for your account.',
    });
  }

  if (body.action === 'disable_two_factor') {
    if (store.passwordHashes[user.id] && !verifyUserPassword(user.id, body.password ?? '')) {
      return NextResponse.json(
        { error: 'Enter your current password to continue.' },
        { status: 401 }
      );
    }
    disableTwoFactor(user);
    bumpStoreVersion();
    return NextResponse.json({
      status: buildSecurityStatus(user),
      message: 'Two-step authentication disabled for your account.',
    });
  }

  if (body.action === 'regenerate_recovery_codes') {
    if (!user.twoFactor?.enabled) {
      return NextResponse.json({ error: 'Enable two-step authentication first.' }, { status: 400 });
    }
    if (store.passwordHashes[user.id] && !verifyUserPassword(user.id, body.password ?? '')) {
      return NextResponse.json(
        { error: 'Enter your current password to continue.' },
        { status: 401 }
      );
    }
    const codes = regenerateRecoveryCodes(user);
    bumpStoreVersion();
    return NextResponse.json({ recoveryCodes: codes, message: 'New recovery codes generated.' });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
