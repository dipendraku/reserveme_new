'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, CheckCircle2, Clock, MapPin, ShieldAlert, Wallet } from 'lucide-react';
import { fastFetch, invalidateCache } from '@/lib/api-client';
import { formatDateLabel, formatDuration, formatMoney, formatTime12h } from '@/lib/format';
import { useAppSession } from '@/components/app-providers';
import type { BookingRecord, ProfessionalProfile } from '@/lib/types';

function paymentLabel(method: string): string {
  switch (method) {
    case 'card':
      return 'Credit / Debit Card';
    case 'wallet':
      return 'ReserveMe Wallet';
    case 'apple_pay':
      return 'Apple Pay';
    case 'cash':
      return 'Pay at Studio (Cash)';
    case 'upi':
      return 'UPI Instant Pay';
    case 'hsa':
      return 'HSA / FSA Card';
    case 'invoice':
      return 'Corporate Invoice';
    default:
      return method.replace('_', ' ');
  }
}

function BookContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, verification, isSessionLoading } = useAppSession();

  const initialProviderId = searchParams.get('provider') ?? 'pro-elena';
  const initialServiceId = searchParams.get('service') ?? '';

  const [providers, setProviders] = useState<ProfessionalProfile[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState(initialProviderId);
  const [selectedServiceId, setSelectedServiceId] = useState(initialServiceId);
  const [date, setDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [selectedTime, setSelectedTime] = useState('');
  const [paymentMethodDraft, setPaymentMethodDraft] = useState<string | null>(null);
  const [taxPercent, setTaxPercent] = useState(8.5);
  const [customerNameDraft, setCustomerNameDraft] = useState<string | null>(null);
  const [customerEmailDraft, setCustomerEmailDraft] = useState<string | null>(null);
  const [customerPhoneDraft, setCustomerPhoneDraft] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  const customerName = customerNameDraft ?? user?.name ?? '';
  const customerEmail = customerEmailDraft ?? user?.email ?? '';
  const customerPhone = customerPhoneDraft ?? user?.phone ?? '';

  useEffect(() => {
    let active = true;
    fastFetch<{ professionals: ProfessionalProfile[] }>('/api/professionals?bookable=true')
      .then(({ data }) => {
        if (active) setProviders(data.professionals ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const currentProvider = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) ?? providers[0] ?? null,
    [providers, selectedProviderId]
  );

  const allowedPaymentMethods = useMemo(
    () =>
      currentProvider?.paymentMethods?.length
        ? currentProvider.paymentMethods
        : ['card', 'wallet', 'cash'],
    [currentProvider]
  );

  const paymentMethod =
    paymentMethodDraft && allowedPaymentMethods.includes(paymentMethodDraft)
      ? paymentMethodDraft
      : allowedPaymentMethods[0] ?? 'card';

  const effectiveServiceId = useMemo(() => {
    if (!currentProvider) return selectedServiceId;
    return currentProvider.services.some((s) => s.id === selectedServiceId)
      ? selectedServiceId
      : currentProvider.services[0]?.id ?? '';
  }, [currentProvider, selectedServiceId]);

  // Only customers must verify, and the admin decides whether one verified
  // contact (email OR mobile) is enough or both are required. Never re-derive
  // this from the raw flags — `verification.satisfied` carries the policy.
  const verificationMissing =
    Boolean(user) && user?.role === 'customer' && verification?.satisfied === false;
  const returnTo = `/book?provider=${encodeURIComponent(selectedProviderId)}&service=${encodeURIComponent(effectiveServiceId || selectedServiceId)}`;
  const verifyHref = `/verify?next=${encodeURIComponent(returnTo)}`;
  const signInHref = `/login?next=${encodeURIComponent(returnTo)}`;

  useEffect(() => {
    if (!selectedProviderId || !effectiveServiceId || !date) return;
    let active = true;
    fastFetch<{
      availableSlots: string[];
      pricingConfig?: { taxPercent: number };
    }>(
      `/api/professionals/${encodeURIComponent(selectedProviderId)}?date=${encodeURIComponent(date)}&serviceId=${encodeURIComponent(effectiveServiceId)}`,
      { forceRefresh: true }
    )
      .then(({ data }) => {
        if (!active) return;
        const slots = data.availableSlots ?? [];
        setAvailableSlots(slots);
        setSelectedTime((prev) => (slots.includes(prev) ? prev : slots[0] ?? ''));
        if (typeof data.pricingConfig?.taxPercent === 'number') {
          setTaxPercent(data.pricingConfig.taxPercent);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [selectedProviderId, effectiveServiceId, date]);

  const currentService = useMemo(
    () => currentProvider?.services.find((s) => s.id === effectiveServiceId) ?? null,
    [currentProvider, effectiveServiceId]
  );

  const billingPreview = useMemo(() => {
    const subtotalCents = currentService?.priceCents ?? 0;
    const platformFeeCents = currentProvider?.platformFeeCents ?? 500;
    const taxCents = Math.round((subtotalCents * taxPercent) / 100);
    return {
      subtotalCents,
      platformFeeCents,
      taxCents,
      totalCents: subtotalCents + platformFeeCents + taxCents,
    };
  }, [currentService, currentProvider, taxPercent]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProvider || !currentService || !selectedTime) {
      setError('Please select a service, date, and open time slot.');
      return;
    }
    if (isSessionLoading) return;
    if (!user) {
      router.push(signInHref);
      return;
    }
    if (verificationMissing) {
      router.push(verifyHref);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: currentProvider.id,
          serviceId: currentService.id,
          date,
          time: selectedTime,
          customerName,
          customerEmail,
          customerPhone,
          paymentMethod,
          notes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        booking?: BookingRecord;
        error?: string;
        verificationRequired?: boolean;
        loginRequired?: boolean;
      };

      if (!res.ok) {
        if (data.verificationRequired) {
          router.push(verifyHref);
          return;
        }
        if (data.loginRequired) {
          router.push(signInHref);
          return;
        }
        throw new Error(data.error || 'Unable to confirm booking.');
      }

      invalidateCache('/api/dashboard/customer');
      invalidateCache('/api/dashboard/professional');
      invalidateCache('/api/dashboard/admin');
      invalidateCache('/api/auth/session');
      if (data.booking) setConfirmedBooking(data.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm booking.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedBooking) {
    const currency = confirmedBooking.currency || 'USD';
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-[#0D9488]">
            <CheckCircle2 className="size-7" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-[#0A1628]">
            Appointment Confirmed
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {confirmedBooking.serviceName} at {confirmedBooking.providerBusinessName}
          </p>
          <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm tabular-nums space-y-1">
            <p className="font-semibold text-[#0A1628]">
              {formatDateLabel(confirmedBooking.date)} at {formatTime12h(confirmedBooking.time)}
            </p>
            <p className="text-xs text-slate-500">
              Queue #{confirmedBooking.queueOrder} · Avg wait ~{confirmedBooking.queueMinutes} min
            </p>
            <p className="text-xs text-slate-500">{confirmedBooking.providerAddress}</p>
            <p className="pt-2 font-mono text-sm font-semibold text-[#0E63B0]">
              Total {formatMoney(confirmedBooking.priceCents, currency)} · {confirmedBooking.paymentStatus} ({paymentLabel(confirmedBooking.paymentMethod)})
            </p>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/customer"
              className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
            >
              Manage in Customer Dashboard
            </Link>
            <Link
              href="/find-pro"
              className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-5 text-xs font-semibold text-[#0A1628]"
            >
              Back to Map
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const studioCurrency = currentProvider?.currency || 'USD';

  return (
    <div className="bg-[#F8FAFC] py-10 lg:py-14">
      <div className="mx-auto max-w-5xl px-4 lg:px-6">
        <div className="mb-8">
          <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
            Instant Scheduling
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#0A1628]">
            Reserve your appointment
          </h1>
        </div>

        <form onSubmit={handleConfirm} className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
            {!isSessionLoading && (!user || verificationMissing) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <span className="flex items-center gap-2">
                  <ShieldAlert className="size-4 shrink-0" />
                  {user
                    ? verification?.mode === 'either'
                      ? 'Verify your email address or your mobile number to book a service.'
                      : 'Verify both your email and mobile number to book a service.'
                    : 'Sign in to your verified ReserveMe account to book a service.'}
                </span>
                <Link
                  href={user ? verifyHref : signInHref}
                  className="inline-flex h-8 items-center rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                >
                  {user ? 'Verify now' : 'Sign in'}
                </Link>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Specialist</label>
                <select
                  value={selectedProviderId}
                  onChange={(e) => setSelectedProviderId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.businessName} ({p.name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Service</label>
                <select
                  value={effectiveServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                >
                  {(currentProvider?.services ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatMoney(s.priceCents, studioCurrency)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Preferred Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 h-10 w-full max-w-xs rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Available Time Slots
              </label>
              {availableSlots.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No open slots on this date. Please choose another day.
                </p>
              ) : (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {availableSlots.slice(0, 15).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedTime(slot)}
                      className={`h-9 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors ${
                        selectedTime === slot
                          ? 'border-[#0E63B0] bg-[#0E63B0] text-white'
                          : 'border-slate-200 bg-white text-[#0A1628] hover:border-[#0E63B0]'
                      }`}
                    >
                      {formatTime12h(slot)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Your Name</label>
                <input
                  type="text"
                  required
                  readOnly={Boolean(user)}
                  value={customerName}
                  onChange={(e) => setCustomerNameDraft(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm read-only:bg-slate-50 read-only:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  readOnly={Boolean(user)}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmailDraft(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm read-only:bg-slate-50 read-only:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Mobile (SMS queue alerts)</label>
                <input
                  type="text"
                  readOnly={Boolean(user)}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhoneDraft(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm read-only:bg-slate-50 read-only:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Studio Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethodDraft(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                >
                  {allowedPaymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {paymentLabel(m)}
                      {m === 'wallet'
                        ? ` (${formatMoney(user?.walletBalanceCents ?? 0, studioCurrency)} avail)`
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">
                  Notes for Specialist
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any preferences or goals for this session..."
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Summary Card */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-6 self-start space-y-5">
            {currentProvider && (
              <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4">
                <img
                  src={currentProvider.avatarUrl}
                  alt={currentProvider.name}
                  referrerPolicy="no-referrer"
                  className="size-14 rounded-full object-cover border border-slate-200"
                />
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">
                    {currentProvider.businessName}
                  </p>
                  <p className="text-xs text-slate-500">{currentProvider.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="size-3 text-[#0E63B0]" />
                    {currentProvider.landmark || currentProvider.neighborhood}
                  </p>
                </div>
              </div>
            )}

            {currentService && (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium text-[#0A1628]">{currentService.name}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(billingPreview.subtotalCents, studioCurrency)}
                  </span>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="size-3.5" />
                  {formatDuration(currentService.durationMin)} · Avg wait ~
                  {currentProvider?.averageWaitMinutes || 10} min
                </p>
                <p className="flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                  <CalendarDays className="size-3.5 text-[#0E63B0]" />
                  {formatDateLabel(date)} {selectedTime ? `· ${formatTime12h(selectedTime)}` : ''}
                </p>

                <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Service Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(billingPreview.subtotalCents, studioCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Platform Fee (Flat)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(billingPreview.platformFeeCents, studioCurrency)}
                    </span>
                  </div>
                  {taxPercent > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Tax ({taxPercent}%)</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(billingPreview.taxCents, studioCurrency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-semibold text-[#0A1628]">
                    <span>Total Due ({studioCurrency})</span>
                    <span className="font-mono text-[#0E63B0] tabular-nums">
                      {formatMoney(billingPreview.totalCents, studioCurrency)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {paymentMethod === 'wallet' && (
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#0A1628]">
                  <Wallet className="size-3.5 text-[#0E63B0]" />
                  ReserveMe Wallet
                </span>
                <span className="font-mono font-semibold text-[#0D9488] tabular-nums">
                  {formatMoney(user?.walletBalanceCents ?? 0, studioCurrency)}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedTime}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-50"
            >
              {submitting ? 'Confirming...' : 'Confirm Appointment'}
            </button>
          </aside>
        </form>
      </div>
    </div>
  );
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-[70vh] bg-[#F8FAFC]" />}>
      <BookContent />
    </Suspense>
  );
}
