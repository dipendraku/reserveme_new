'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { BrandLogo } from '@/components/brand-logo';
import { readMobileAuthParams, withMobileAuth } from '@/lib/mobile-handoff';
import { withLoading } from '@/lib/loading-bus';

const OTP_LENGTH = 6;

function OtpField({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);

  const handleChange = (index: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '');
    const next = [...value];

    if (!digitsOnly) {
      next[index] = '';
      onChange(next);
      return;
    }

    if (digitsOnly.length > 1) {
      digitsOnly
        .slice(0, OTP_LENGTH - index)
        .split('')
        .forEach((digit, offset) => {
          next[index + offset] = digit;
        });
      onChange(next);
      refs.current[Math.min(OTP_LENGTH - 1, index + digitsOnly.length)]?.focus();
      return;
    }

    next[index] = digitsOnly;
    onChange(next);
    if (index < OTP_LENGTH - 1) refs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = [...value];
      if (next[index]) {
        next[index] = '';
        onChange(next);
      } else if (index > 0) {
        next[index - 1] = '';
        onChange(next);
        refs.current[index - 1]?.focus();
      }
      return;
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    }
    if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    const next = Array.from({ length: OTP_LENGTH }, () => '');
    pasted.split('').forEach((digit, index) => {
      next[index] = digit;
    });
    onChange(next);
    refs.current[Math.min(OTP_LENGTH - 1, pasted.length - 1)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2">
      {Array.from({ length: OTP_LENGTH }).map((_, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={value[index] ?? ''}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          disabled={disabled}
          aria-label={`Reset code digit ${index + 1}`}
          className="h-12 w-full min-w-0 rounded-lg border border-slate-200 text-center font-mono text-lg font-semibold text-[#0A1628] focus:border-[#0E63B0] focus:outline-none disabled:opacity-60"
        />
      ))}
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}

function ResetPasswordContent() {
  // Keep the mobile app hand-off params alive across "back to sign in" links.
  const searchParams = useSearchParams();
  const mobileAuth = readMobileAuthParams(searchParams);
  const signInHref = withMobileAuth('/login', mobileAuth);
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: OTP_LENGTH }, () => ''));
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expiresInMinutes, setExpiresInMinutes] = useState(15);
  const [resendSeconds, setResendSeconds] = useState(60);

  useEffect(() => {
    if (step !== 'code') return;
    const timer = window.setInterval(() => {
      setResendSeconds((seconds) => (seconds > 0 ? seconds - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const requestCode = async (isResend = false) => {
    if (!email.trim()) {
      setError('Enter the email address for your account.');
      return;
    }

    setError(null);
    setNotice(null);
    if (isResend) setResending(true);
    else setLoading(true);

    try {
      const res = await withLoading(() =>
        fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'forgot_password', email: email.trim() }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reset code.');

      setStep('code');
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      setNewPassword('');
      setConfirmPassword('');
      setExpiresInMinutes(Number(data.expiresInMinutes) || 15);
      setResendSeconds(Number(data.resendAfterSeconds) || 60);
      if (isResend) setNotice('A new 6-digit code has been sent to your email.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setLoading(false);
      setResending(false);
    }
  };

  const handleReset = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = digits.join('');

    if (code.length !== OTP_LENGTH) {
      setError('Enter all 6 digits from your email.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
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
          body: JSON.stringify({
            action: 'reset_password',
            email: email.trim(),
            code,
            newPassword,
          }),
        })
      );
      const data = await res.json();
      if (!res.ok) {
        if (typeof data.attemptsRemaining === 'number' && data.attemptsRemaining === 0) {
          setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
        }
        throw new Error(data.error || 'Unable to reset password.');
      }
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  const startOver = () => {
    setStep('email');
    setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setNotice(null);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={32} />
            <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Reset Password</h1>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            {step === 'email'
              ? 'Enter your account email to receive a 6-digit verification code.'
              : step === 'code'
                ? `Enter the 6-digit code sent to ${email}.`
                : 'Your password has been updated.'}
          </p>
        </div>

        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {step === 'done' && (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <ShieldCheck className="size-6" />
            </div>
            <h2 className="text-sm font-semibold text-emerald-950">Password Updated</h2>
            <p className="text-xs text-emerald-800">
              Your password has been reset successfully. You can now sign in.
            </p>
            <Link
              href={signInHref}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
            >
              Return to Sign In
            </Link>
          </div>
        )}

        {step === 'email' && (
          <form onSubmit={(event) => { event.preventDefault(); void requestCode(false); }} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Account Email</label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
            >
              <Send className="size-4" />
              <span>{loading ? 'Sending Code…' : 'Send 6-Digit Code'}</span>
            </button>

            <div className="pt-2 text-center">
              <Link href={signInHref} className="text-xs font-semibold text-[#0E63B0] hover:underline">
                <span className="inline-flex items-center gap-1">
                  <ArrowLeft className="size-3.5" />
                  Back to Sign In
                </span>
              </Link>
            </div>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleReset} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600">6-digit code</label>
              <div className="mt-2">
                <OtpField value={digits} onChange={setDigits} disabled={loading} />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                The code expires in {expiresInMinutes} minutes. Check your spam folder if you do not
                see it.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">New password</label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="Min. 6 characters"
                    className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((value) => !value)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
                  >
                    {showNewPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Confirm password</label>
                <div className="relative mt-1">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Re-enter password"
                    className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((value) => !value)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
            >
              <ShieldCheck className="size-4" />
              <span>{loading ? 'Updating Password…' : 'Verify Code & Reset Password'}</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
              <button
                type="button"
                onClick={() => void requestCode(true)}
                disabled={resending || resendSeconds > 0}
                className="inline-flex items-center gap-1.5 font-semibold text-[#0E63B0] disabled:text-slate-400"
              >
                <RefreshCw className={`size-3.5 ${resending ? 'animate-spin' : ''}`} />
                <span>
                  {resending
                    ? 'Resending…'
                    : resendSeconds > 0
                      ? `Resend code in ${resendSeconds}s`
                      : 'Resend code'}
                </span>
              </button>
              <button
                type="button"
                onClick={startOver}
                className="font-semibold text-slate-500 hover:text-[#0A1628]"
              >
                Use a different email
              </button>
            </div>

            <div className="text-center">
              <Link href={signInHref} className="text-xs font-semibold text-[#0E63B0] hover:underline">
                <span className="inline-flex items-center gap-1">
                  <ArrowLeft className="size-3.5" />
                  Back to Sign In
                </span>
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
