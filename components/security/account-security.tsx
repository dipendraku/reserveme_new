'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { TwoFactorMethod, TwoFactorPolicy } from '@/lib/types';
import { QrCodeImage } from '@/components/qr-code';

interface SecurityStatus {
  policy: TwoFactorPolicy;
  required: boolean;
  hasPassword: boolean;
  emailDeliveryConfigured: boolean;
  twoFactor: {
    enabled: boolean;
    method: TwoFactorMethod | null;
    enabledAt: string | null;
    recoveryCodeCount: number;
  };
}

interface AccountSecurityProps {
  /** Hides the outer card chrome when embedded in an existing card. */
  bare?: boolean;
  className?: string;
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  required,
  minLength,
  autoComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative mt-1">
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function AccountSecurity({ bare = false, className = '' }: AccountSecurityProps) {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [method, setMethod] = useState<TwoFactorMethod>('email');
  const [setupStage, setSetupStage] = useState<'idle' | 'confirm'>('idle');
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupOtpAuthUrl, setSetupOtpAuthUrl] = useState<string | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disablePassword, setDisablePassword] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/security', { cache: 'no-store' });
      if (!res.ok) {
        setError(
          res.status === 401
            ? 'Sign in again to manage your security settings.'
            : 'Unable to load your security settings.'
        );
        return;
      }
      const data = (await res.json()) as SecurityStatus;
      setStatus(data);
      if (data.policy.methods.email) setMethod('email');
      else if (data.policy.methods.authenticator) setMethod('authenticator');
    } catch {
      setError('Unable to load your security settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Deferred so the initial fetch never triggers a synchronous setState cascade.
    const timer = setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadStatus]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/auth/security', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed.');
    return data as Record<string, unknown>;
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy('password');
    try {
      const data = await post({
        action: 'change_password',
        currentPassword,
        newPassword,
      });
      setNotice(String(data.message ?? 'Password updated.'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change the password.');
    } finally {
      setBusy(null);
    }
  };

  const handleStartSetup = async () => {
    setError(null);
    setNotice(null);
    setRecoveryCodes([]);
    setBusy('start');
    try {
      const data = await post({ action: 'start_two_factor', method });
      setSetupStage('confirm');
      setSetupCode('');
      setSetupSecret((data.secret as string | null) ?? null);
      setSetupOtpAuthUrl((data.otpauthUrl as string | null) ?? null);
      setNotice(String(data.message ?? 'Enter the 6-digit code to finish setup.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start two-step setup.');
    } finally {
      setBusy(null);
    }
  };

  const handleEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy('enable');
    try {
      const data = await post({ action: 'enable_two_factor', code: setupCode });
      setRecoveryCodes((data.recoveryCodes as string[]) ?? []);
      if (data.status) setStatus(data.status as SecurityStatus);
      setSetupStage('idle');
      setSetupSecret(null);
      setSetupOtpAuthUrl(null);
      setSetupCode('');
      setNotice(String(data.message ?? 'Two-step authentication enabled.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enable two-step authentication.');
    } finally {
      setBusy(null);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy('disable');
    try {
      const data = await post({ action: 'disable_two_factor', password: disablePassword });
      if (data.status) setStatus(data.status as SecurityStatus);
      setDisablePassword('');
      setRecoveryCodes([]);
      setNotice(String(data.message ?? 'Two-step authentication disabled.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disable two-step authentication.');
    } finally {
      setBusy(null);
    }
  };

  const handleRegenerate = async () => {
    setError(null);
    setBusy('recovery');
    try {
      const data = await post({
        action: 'regenerate_recovery_codes',
        password: disablePassword || currentPassword,
      });
      setRecoveryCodes((data.recoveryCodes as string[]) ?? []);
      setNotice(String(data.message ?? 'New recovery codes generated.'));
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate new recovery codes.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard access can be blocked; the value stays selectable.
    }
  };

  const cardClass = bare
    ? className
    : `rounded-xl border border-slate-200 bg-white p-6 space-y-5 ${className}`;

  return (
    <div className={cardClass}>
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
        <div>
          <h2 className="text-base font-semibold text-[#0A1628]">Account Security</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Change your password and manage two-step authentication for this account.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {loading && <p className="text-xs text-slate-500">Loading security settings…</p>}

      {!loading && status && (
        <>
          <form onSubmit={handleChangePassword} className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <KeyRound className="size-3.5 text-[#0E63B0]" />
              <h3 className="text-sm font-semibold text-[#0A1628]">Change Password</h3>
            </div>
            {status.hasPassword && (
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Current Password
                </label>
                <PasswordInput
                  value={currentPassword}
                  onChange={setCurrentPassword}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                />
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">New Password</label>
                <PasswordInput
                  value={newPassword}
                  onChange={setNewPassword}
                  placeholder="Min 6 characters"
                  required
                  minLength={6}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Confirm New Password
                </label>
                <PasswordInput
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Repeat new password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy === 'password' || newPassword.length < 6}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-50"
            >
              <CheckCircle2 className="size-3.5" />
              <span>{busy === 'password' ? 'Updating…' : 'Update Password'}</span>
            </button>
          </form>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="size-3.5 text-[#0E63B0]" />
                <h3 className="text-sm font-semibold text-[#0A1628]">
                  Two-Step Authentication
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  status.twoFactor.enabled
                    ? 'bg-emerald-50 text-emerald-700'
                    : status.required
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {status.twoFactor.enabled
                  ? `Enabled · ${status.twoFactor.method === 'email' ? 'Email code' : 'Authenticator'}`
                  : status.required
                    ? 'Required by admin'
                    : 'Not enabled'}
              </span>
            </div>

            {!status.policy.enabled && (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Two-step authentication is disabled for this platform. An administrator can turn it
                on in Settings → Security.
              </p>
            )}

            {status.policy.enabled && status.required && !status.twoFactor.enabled && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Your administrator requires two-step authentication for this account. You must
                  verify with an emailed code at sign-in until you finish setup below.
                </span>
              </p>
            )}

            {!status.twoFactor.enabled && status.policy.enabled && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {status.policy.methods.email && (
                    <button
                      type="button"
                      onClick={() => setMethod('email')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        method === 'email'
                          ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      <Mail className="size-3.5" /> Email code
                    </button>
                  )}
                  {status.policy.methods.authenticator && (
                    <button
                      type="button"
                      onClick={() => setMethod('authenticator')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                        method === 'authenticator'
                          ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      <Smartphone className="size-3.5" /> Authenticator app
                    </button>
                  )}
                </div>

                {method === 'email' && !status.emailDeliveryConfigured && (
                  <p className="text-[11px] text-amber-700">
                    Email delivery is not configured, so email codes cannot be sent. Choose the
                    authenticator app instead.
                  </p>
                )}

                {setupStage === 'idle' ? (
                  <button
                    type="button"
                    onClick={handleStartSetup}
                    disabled={
                      busy === 'start' ||
                      (method === 'email' && !status.emailDeliveryConfigured)
                    }
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-50"
                  >
                    <ShieldCheck className="size-3.5" />
                    <span>{busy === 'start' ? 'Preparing…' : 'Enable Two-Step'}</span>
                  </button>
                ) : (
                  <form onSubmit={handleEnable} className="space-y-3">
                    {setupSecret && (
                      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Add this key to your authenticator app
                        </p>
                        {method === 'authenticator' && setupOtpAuthUrl && (
                          <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
                            <QrCodeImage value={setupOtpAuthUrl} />
                            <p className="text-center text-[11px] text-slate-500">
                              Scan with Google Authenticator, Microsoft Authenticator, Authy or any
                              TOTP app.
                            </p>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <code className="flex-1 break-all rounded-md bg-white px-2 py-1.5 font-mono text-xs text-[#0A1628]">
                            {setupSecret}
                          </code>
                          <button
                            type="button"
                            onClick={() => copy(setupSecret, 'secret')}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-[#0E63B0]"
                            aria-label="Copy secret"
                          >
                            <Copy className="size-3.5" />
                          </button>
                        </div>
                        {setupOtpAuthUrl && (
                          <p className="break-all font-mono text-[10px] text-slate-400">
                            {setupOtpAuthUrl}
                          </p>
                        )}
                        {copied === 'secret' && (
                          <p className="text-[11px] text-emerald-700">Copied.</p>
                        )}
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Enter the 6-digit code
                      </label>
                      <input
                        inputMode="numeric"
                        maxLength={8}
                        value={setupCode}
                        onChange={(e) => setSetupCode(e.target.value.replace(/[^\d]/g, ''))}
                        className="mt-1 h-10 w-40 rounded-lg border border-slate-200 px-3 text-center font-mono text-sm tracking-[0.3em]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={busy === 'enable' || setupCode.length < 6}
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D9488] px-5 text-xs font-semibold text-white hover:bg-[#0B7C72] disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>{busy === 'enable' ? 'Verifying…' : 'Confirm & Enable'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSetupStage('idle');
                          setSetupSecret(null);
                          setSetupOtpAuthUrl(null);
                          setSetupCode('');
                          setNotice(null);
                        }}
                        className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {status.twoFactor.enabled && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  {status.twoFactor.method === 'email'
                    ? 'A 6-digit code is emailed to you each time you sign in.'
                    : 'A code from your authenticator app is required each time you sign in.'}{' '}
                  {status.twoFactor.recoveryCodeCount > 0
                    ? `${status.twoFactor.recoveryCodeCount} recovery code(s) remaining.`
                    : 'No recovery codes remaining — generate a new set.'}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Confirm with your password
                    </label>
                    <PasswordInput
                      value={disablePassword}
                      onChange={setDisablePassword}
                      placeholder="Current password"
                      autoComplete="current-password"
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      disabled={busy === 'recovery'}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw className="size-3.5" />
                      <span>New recovery codes</span>
                    </button>
                    <form onSubmit={handleDisable}>
                      <button
                        type="submit"
                        disabled={busy === 'disable'}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <AlertTriangle className="size-3.5" />
                        <span>Disable</span>
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            )}

            {recoveryCodes.length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                  Save these recovery codes somewhere safe
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {recoveryCodes.map((code) => (
                    <code
                      key={code}
                      className="rounded-md bg-white px-2 py-1 text-center font-mono text-xs text-[#0A1628]"
                    >
                      {code}
                    </code>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => copy(recoveryCodes.join('\n'), 'recovery')}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 hover:underline"
                >
                  <Copy className="size-3" />
                  {copied === 'recovery' ? 'Copied' : 'Copy all'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
