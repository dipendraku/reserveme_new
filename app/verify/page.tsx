'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { BrandLogo } from '@/components/brand-logo';
import { fastFetch } from '@/lib/api-client';
import type { UserAccount } from '@/lib/types';

interface VerificationSummary {
  email: { value: string; verified: boolean };
  phone: { value: string; verified: boolean };
  bothVerified: boolean;
  /** True when the customer satisfies the admin's verification policy. */
  satisfied: boolean;
  mode: 'either' | 'both';
  emailDeliveryConfigured: boolean;
  smsConfigured: boolean;
  smsEnabled: boolean;
}

interface VerifyPayload {
  user: UserAccount;
  verification: VerificationSummary;
}

type Channel = 'email' | 'phone';

function safeNextPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

function StatusChip({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
      <CheckCircle2 className="size-3" />
      Verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
      <AlertTriangle className="size-3" />
      Not verified
    </span>
  );
}

function VerifyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isSessionLoading, refreshSession } = useAppSession();
  const nextPath = useMemo(() => safeNextPath(searchParams.get('next')), [searchParams]);

  const [payload, setPayload] = useState<VerifyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [emailDraft, setEmailDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [resendIn, setResendIn] = useState<{ email: number; phone: number }>({
    email: 0,
    phone: 0,
  });

  const applyPayload = useCallback((data: VerifyPayload) => {
    setPayload(data);
    setEmailDraft((prev) => prev || data.user.email || '');
    setPhoneDraft((prev) => prev || data.user.phone || '');
  }, []);

  useEffect(() => {
    if (isSessionLoading || !user) return;
    let active = true;
    fastFetch<VerifyPayload>('/api/auth/verify', { forceRefresh: true })
      .then(({ data }) => {
        if (active) applyPayload(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load your verification status.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSessionLoading, user, applyPayload]);

  useEffect(() => {
    const timer = setInterval(() => {
      setResendIn((prev) => ({
        email: Math.max(0, prev.email - 1),
        phone: Math.max(0, prev.phone - 1),
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as VerifyPayload & {
      error?: string;
      message?: string;
      retryAfterSeconds?: number;
    };
    if (!res.ok) {
      const failure = new Error(data.error || 'Request failed.') as Error & {
        retryAfterSeconds?: number;
      };
      failure.retryAfterSeconds = data.retryAfterSeconds;
      throw failure;
    }
    return data;
  };

  const saveContact = async (channel: Channel) => {
    setError(null);
    setNotice(null);
    setBusy(`save-${channel}`);
    try {
      const data = await post({
        action: 'update_contact',
        email: emailDraft,
        phone: phoneDraft,
      });
      applyPayload(data);
      await refreshSession();
      setNotice(data.message ?? 'Contact details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your contact details.');
    } finally {
      setBusy(null);
    }
  };

  const sendCode = async (channel: Channel) => {
    setError(null);
    setNotice(null);
    setBusy(`send-${channel}`);
    try {
      const data = await post({ action: 'send_code', channel });
      applyPayload(data);
      setResendIn((prev) => ({ ...prev, [channel]: 60 }));
      setNotice(data.message ?? 'Verification code sent.');
    } catch (err) {
      const retry = (err as Error & { retryAfterSeconds?: number }).retryAfterSeconds;
      if (retry) setResendIn((prev) => ({ ...prev, [channel]: retry }));
      setError(err instanceof Error ? err.message : 'Unable to send the verification code.');
    } finally {
      setBusy(null);
    }
  };

  const submitCode = async (channel: Channel) => {
    setError(null);
    setNotice(null);
    setBusy(`verify-${channel}`);
    try {
      const code = channel === 'email' ? emailCode : phoneCode;
      const data = await post({ action: 'verify_code', channel, code });
      applyPayload(data);
      await refreshSession();
      if (channel === 'email') setEmailCode('');
      else setPhoneCode('');
      setNotice(data.message ?? 'Verified.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(null);
    }
  };

  if (isSessionLoading || (user && loading)) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="flex items-center justify-center gap-2 text-sm text-slate-600">
            <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#0E63B0]" />
            Loading verification status…
          </p>
        </div>
      </div>
    );
  }

  if (!user || !payload) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldCheck className="mx-auto size-8 text-[#0E63B0]" />
          <h1 className="mt-3 font-display text-xl font-semibold text-[#0A1628]">
            Sign in to verify your account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Email and mobile verification protect your bookings.
          </p>
          {error && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
          <Link
            href={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login'}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const emailVerified = payload.verification.email.verified;
  const phoneVerified = payload.verification.phone.verified;
  const satisfied = payload.verification.satisfied;
  const mode = payload.verification.mode ?? 'both';

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 lg:py-16">
      <div className="flex items-center gap-2.5">
        <BrandLogo size={32} />
        <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Account Verification</h1>
      </div>
      <p className="mt-1.5 text-sm text-slate-600">
        {mode === 'either'
          ? 'Verify your email address or your mobile number to book services on ReserveMe.'
          : 'Verify both your email address and mobile number to book services on ReserveMe.'}
      </p>

      {error && (
        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && !error && (
        <div className="mt-5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          {notice}
        </div>
      )}

      {satisfied ? (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="size-5" />
            <span>Your account is verified for booking.</span>
          </div>
          <p className="mt-1 text-xs text-emerald-700">
            {emailVerified && phoneVerified
              ? `Booking is unlocked for ${payload.user.email} and ${payload.user.phone}.`
              : `Booking is unlocked with your verified ${emailVerified ? 'email address' : 'mobile number'}.`}
          </p>
          <button
            type="button"
            onClick={() => router.replace(nextPath ?? '/customer')}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
          >
            {nextPath ? 'Continue' : 'Go to my dashboard'}
          </button>
        </div>
      ) : (
        <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {mode === 'either'
            ? 'Verify at least one contact — your email address or your mobile number — before you can book a service.'
            : 'Both verifications are required before you can book a service.'}
        </p>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0A1628]">
              <Mail className="size-4 text-[#0E63B0]" />
              Email address
            </h2>
            <StatusChip verified={emailVerified} />
          </div>

          <label className="block text-xs font-semibold text-slate-600">Email</label>
          <input
            type="email"
            value={emailDraft}
            disabled={emailVerified}
            onChange={(e) => setEmailDraft(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50 disabled:text-slate-500"
          />

          {!emailVerified && (
            <>
              <button
                type="button"
                onClick={() => void saveContact('email')}
                disabled={
                  busy !== null ||
                  emailDraft.trim().toLowerCase() === payload.user.email.toLowerCase()
                }
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
              >
                Save email
              </button>

              {!payload.verification.emailDeliveryConfigured && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  Email delivery is not configured. Ask the administrator to add SMTP settings.
                </p>
              )}

              <button
                type="button"
                onClick={() => void sendCode('email')}
                disabled={
                  busy !== null ||
                  !payload.verification.emailDeliveryConfigured ||
                  resendIn.email > 0
                }
                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-50"
              >
                {busy === 'send-email'
                  ? 'Sending…'
                  : resendIn.email > 0
                    ? `Resend in ${resendIn.email}s`
                    : 'Send email code'}
              </button>

              <div className="flex gap-2">
                <input
                  inputMode="numeric"
                  maxLength={8}
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="6-digit code"
                  className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-center font-mono text-sm tracking-[0.3em]"
                />
                <button
                  type="button"
                  onClick={() => void submitCode('email')}
                  disabled={busy !== null || emailCode.length < 4}
                  className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-50"
                >
                  Verify
                </button>
              </div>
            </>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0A1628]">
              <Smartphone className="size-4 text-[#0E63B0]" />
              Mobile number
            </h2>
            <StatusChip verified={phoneVerified} />
          </div>

          <label className="block text-xs font-semibold text-slate-600">Contact number</label>
          <input
            type="tel"
            value={phoneDraft}
            disabled={phoneVerified}
            onChange={(e) => setPhoneDraft(e.target.value)}
            placeholder="98XXXXXXXX"
            className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-50 disabled:text-slate-500"
          />
          <p className="text-[11px] text-slate-500">
            Aakash SMS delivers to 10-digit Nepali mobile numbers.
          </p>

          {!phoneVerified && (
            <>
              <button
                type="button"
                onClick={() => void saveContact('phone')}
                disabled={busy !== null || phoneDraft.trim() === payload.user.phone}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
              >
                Save number
              </button>

              {!payload.verification.smsConfigured && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  {payload.verification.smsEnabled
                    ? 'Mobile OTP is turned off for this platform. Ask the administrator to enable it in SMS & OTP settings.'
                    : 'SMS is not configured yet. Ask the administrator to add Aakash SMS credentials in Admin Console → Settings → SMS & OTP.'}
                </p>
              )}

              <button
                type="button"
                onClick={() => void sendCode('phone')}
                disabled={
                  busy !== null ||
                  !payload.verification.smsConfigured ||
                  resendIn.phone > 0
                }
                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-50"
              >
                {busy === 'send-phone'
                  ? 'Sending…'
                  : resendIn.phone > 0
                    ? `Resend in ${resendIn.phone}s`
                    : 'Send SMS code'}
              </button>

              <div className="flex gap-2">
                <input
                  inputMode="numeric"
                  maxLength={8}
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="6-digit code"
                  className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-center font-mono text-sm tracking-[0.3em]"
                />
                <button
                  type="button"
                  onClick={() => void submitCode('phone')}
                  disabled={busy !== null || phoneCode.length < 4}
                  className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-50"
                >
                  Verify
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      <p className="mt-6 text-center text-xs text-slate-500">
        <Link href="/customer" className="font-semibold text-[#0E63B0] hover:underline">
          Back to my dashboard
        </Link>
      </p>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <VerifyContent />
    </Suspense>
  );
}
