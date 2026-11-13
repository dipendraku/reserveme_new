'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, Mail, Send, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          submitted
            ? { action: 'reset_password', email, code, newPassword }
            : { action: 'forgot_password', email }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reset instructions.');
      if (submitted) {
        setResetComplete(true);
      } else {
        setSubmitted(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process password reset.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm space-y-6">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={32} />
            <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Reset Password</h1>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            Enter your account email to receive a 6-digit reset code.
          </p>
        </div>

        {resetComplete ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-3 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <ShieldCheck className="size-6" />
            </div>
            <h2 className="text-sm font-semibold text-emerald-950">Password Updated</h2>
            <p className="text-xs text-emerald-800">Your password has been reset successfully.</p>
            <Link
              href="/login"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
            >
              Return to Sign In
            </Link>
          </div>
        ) : submitted ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-600">If an account exists for <strong>{email}</strong>, a reset code has been sent.</p>
            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
            <label className="block text-xs font-semibold text-slate-600">6-digit reset code</label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={6} className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm" />
            </div>
            <label className="block text-xs font-semibold text-slate-600">New password</label>
            <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={6} autoComplete="new-password" className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
            <button type="submit" disabled={loading} className="h-10 w-full rounded-lg bg-[#0E63B0] text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Updating...' : 'Reset Password'}</button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600">Account Email</label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
              <span>{loading ? 'Sending Reset Code...' : 'Send Password Reset OTP'}</span>
            </button>

            <div className="text-center pt-2">
              <Link href="/login" className="text-xs font-semibold text-[#0E63B0] hover:underline">
                ← Back to Sign In
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
