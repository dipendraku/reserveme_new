'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { BrandLogo } from '@/components/brand-logo';
import { TurnstileWidget } from '@/components/turnstile-widget';
import { withLoading } from '@/lib/loading-bus';
import { isSupabaseClientConfigured } from '@/lib/supabase.client';
import { safeRedirectPath, startGoogleSignIn } from '@/lib/supabase-oauth';
import { takePendingLoginChallenge } from '@/lib/login-challenge-store';
import {
  isHandoffPath,
  mobileHandoffPath,
  readMobileAuthParams,
  rememberMobileAuth,
  withMobileAuth,
} from '@/lib/mobile-handoff';
import type { UserRole } from '@/lib/types';

function GoogleGlyph({ className = 'size-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59A14.5 14.5 0 019.5 24c0-1.61.28-3.16.78-4.59l-7.73-6A23.94 23.94 0 000 24c0 3.77.9 7.33 2.56 10.45l7.97-5.86z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

interface TwoFactorChallenge {
  challengeId: string;
  method: 'email' | 'authenticator';
  maskedEmail: string;
  role: UserRole;
  name: string;
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession } = useAppSession();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [otp, setOtp] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileActive, setTurnstileActive] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // Mobile app hand-off: the app opens this page with ?mobile=1&key=… and expects
  // to be sent to /auth/mobile-handoff once the account is authenticated.
  const mobileAuth = readMobileAuthParams(searchParams);
  const nextParam = safeRedirectPath(searchParams.get('next'));
  const handoffTarget = mobileAuth
    ? mobileHandoffPath(mobileAuth)
    : isHandoffPath(nextParam)
      ? nextParam
      : null;

  // `?google=1` (set by the mobile app) starts Google OAuth straight away so the
  // user taps "Continue with Google" once, not twice.
  const autoGoogle = searchParams.get('google') === '1';
  const googleConfigured = isSupabaseClientConfigured();
  const autoGoogleStarted = useRef(false);

  // Keeps the hand-off intent for this tab so an OAuth return that lands on a
  // different path can still hand the session to the app.
  useEffect(() => {
    rememberMobileAuth(mobileAuth);
  }, [mobileAuth]);

  useEffect(() => {
    if (!autoGoogle || !googleConfigured || autoGoogleStarted.current) return;
    autoGoogleStarted.current = true;
    // Drop the one-shot flag so Back/refresh does not silently redirect again.
    const url = new URL(window.location.href);
    url.searchParams.delete('google');
    window.history.replaceState(window.history.state, '', url.toString());
    startGoogleSignIn(handoffTarget).catch((err) => {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    });
  }, [autoGoogle, googleConfigured, handoffTarget]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // Google sign-in finishes on /auth/callback; when a second factor is required
  // the challenge is handed over here so the code can be entered.
  useEffect(() => {
    const timer = setTimeout(() => {
      const pending = takePendingLoginChallenge();
      if (!pending) return;
      setChallenge({
        challengeId: pending.challengeId,
        method: pending.method,
        maskedEmail: pending.maskedEmail,
        role: pending.role,
        name: pending.name,
      });
      setOtp('');
      setResendIn(60);
      setNotice(pending.message ?? 'Enter your verification code.');
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const finishLogin = async (role: UserRole) => {
    await refreshSession();
    if (handoffTarget) {
      router.replace(handoffTarget);
      return;
    }
    router.push(role === 'admin' ? '/admin' : role === 'professional' ? '/dashboard' : '/customer');
  };

  const handleAuthResponse = async (data: Record<string, unknown>) => {
    if (data.requiresTwoFactor) {
      setChallenge({
        challengeId: String(data.challengeId),
        method: data.method === 'authenticator' ? 'authenticator' : 'email',
        maskedEmail: String(data.maskedEmail ?? ''),
        role: (data.role as UserRole) ?? 'customer',
        name: String(data.name ?? ''),
      });
      setOtp('');
      setResendIn(60);
      setNotice(String(data.message ?? 'Enter your verification code.'));
      return;
    }
    if (data.twoFactorSkipped === 'email_not_configured') {
      setNotice(
        'Two-step authentication is required, but email delivery is not configured — signed in with password only.'
      );
    }
    const role = (data.role as UserRole) ?? (data.user as { role?: UserRole })?.role ?? 'customer';
    await finishLogin(role);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (turnstileActive && !turnstileToken) {
      setError('Please complete the Cloudflare "Verify you are human" check.');
      return;
    }
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await withLoading(() =>
        fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', email, password, turnstileToken }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign in failed.');
      await handleAuthResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    setLoading(true);
    setError(null);
    try {
      const res = await withLoading(() =>
        fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify_two_factor',
            challengeId: challenge.challengeId,
            code: otp,
          }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed.');
      await finishLogin(challenge.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!challenge || resendIn > 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await withLoading(() =>
        fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'resend_two_factor',
            challengeId: challenge.challengeId,
          }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to resend the code.');
      setNotice(data.message ?? 'A new code was sent.');
      setResendIn(60);
      setOtp('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend the code.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    if (!isSupabaseClientConfigured()) {
      setError(
        'Google sign-in is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env and restart the server.'
      );
      return;
    }
    setLoading(true);
    try {
      // Full-page redirect inside this tab — no pop-up window is opened.
      await withLoading(() =>
        startGoogleSignIn(handoffTarget ?? safeRedirectPath(searchParams.get('next')))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setLoading(false);
    }
  };

  const backToCredentials = () => {
    setChallenge(null);
    setOtp('');
    setError(null);
    setNotice(null);
    setPassword('');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={32} />
            <h1 className="font-display text-2xl font-semibold text-[#0A1628]">
              {challenge ? 'Two-Step Verification' : 'Sign In'}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {challenge
              ? challenge.method === 'email'
                ? `Enter the 6-digit code sent to ${challenge.maskedEmail}.`
                : 'Enter the 6-digit code from your authenticator app.'
              : 'Access your ReserveMe bookings, professional studio cockpit, or admin console.'}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {notice && !error && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
            {notice}
          </div>
        )}

        {autoGoogle && !googleConfigured && !error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Google sign-in is not configured for this deployment. Use your email and password, or
            add the Supabase URL and anon key to the server environment.
          </div>
        )}

        {challenge ? (
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                {challenge.method === 'email' ? 'Email verification code' : 'Authenticator code'}
              </label>
              <input
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="••••••"
                className="mt-1 h-12 w-full rounded-lg border border-slate-200 px-3 text-center font-mono text-lg tracking-[0.4em] focus:border-[#0E63B0] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                {challenge.method === 'email'
                  ? 'The code expires in 10 minutes.'
                  : 'You can also paste one of your recovery codes.'}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || otp.length < 6}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60 transition-colors"
            >
              <ShieldCheck className="size-4" />
              <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
            </button>

            <div className="flex items-center justify-between text-xs">
              {challenge.method === 'email' ? (
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendIn > 0 || loading}
                  className="font-semibold text-[#0E63B0] hover:underline disabled:text-slate-400 disabled:no-underline"
                >
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
                </button>
              ) : (
                <span className="text-slate-500">Lost your device? Use a recovery code.</span>
              )}
              <button
                type="button"
                onClick={backToCredentials}
                className="font-medium text-slate-500 hover:underline"
              >
                Back to sign in
              </button>
            </div>
          </form>
        ) : (
          <>
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-600">Password</label>
                  <Link
                    href={withMobileAuth('/forgot-password', mobileAuth)}
                    className="text-xs font-medium text-[#0E63B0] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <TurnstileWidget
                onToken={setTurnstileToken}
                onActive={setTurnstileActive}
                resetKey={turnstileResetKey}
              />

              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60 transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In with Password'}
              </button>
            </form>

            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                or
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0A1628] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <GoogleGlyph className="size-[18px]" />
              <span>Continue with Google</span>
            </button>
          </>
        )}

       

        {!challenge && (
          <p className="text-center text-xs text-slate-500">
            New to ReserveMe?{' '}
            <Link
              href={withMobileAuth('/signup', mobileAuth)}
              className="font-semibold text-[#0E63B0] hover:underline"
            >
              Create a Customer account
            </Link>
          </p>
        )}

        {challenge && (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
            <KeyRound className="size-3.5" />
            <span>Password verified for {challenge.name || 'your account'}.</span>
          </p>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <LoginContent />
    </Suspense>
  );
}
