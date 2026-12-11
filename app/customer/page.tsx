'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  LayoutGrid,
  Mail,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { AccountSecurity } from '@/components/security/account-security';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { makeMoneyFormatter } from '@/lib/currency';
import { formatMoney as formatAmount, formatDateLabel, formatTime12h } from '@/lib/format';
import type {
  BookingRecord,
  ProfessionalProfile,
  ReviewRecord,
  SavedPaymentMethod,
  UserAccount,
  WalletTransaction,
} from '@/lib/types';

interface CustomerVerificationSummary {
  email: { value: string; verified: boolean };
  phone: { value: string; verified: boolean };
  bothVerified: boolean;
  satisfied: boolean;
  mode: 'either' | 'both';
  emailDeliveryConfigured: boolean;
  smsConfigured: boolean;
  smsEnabled: boolean;
}

interface CustomerCountryOption {
  code: string;
  name: string;
  dialCode: string;
  currency: string;
}

interface CustomerPayload {
  user: UserAccount;
  walletBalanceCents: number;
  savedPaymentMethods: SavedPaymentMethod[];
  walletTransactions: WalletTransaction[];
  metrics: {
    upcomingCount: number;
    completedCount: number;
    pendingReviewCount: number;
    totalSpentCents: number;
    walletBalanceCents: number;
  };
  bookings: BookingRecord[];
  savedProfessionals: ProfessionalProfile[];
  pendingReviewBookings: BookingRecord[];
  reviews: ReviewRecord[];
  /** Platform default currency — every dashboard figure is shown in this currency. */
  defaultCurrency: string;
  verification: CustomerVerificationSummary;
  countries: CustomerCountryOption[];
}

export default function CustomerDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<CustomerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Every money figure is rendered in the platform default currency.
  const displayCurrency = payload?.defaultCurrency || 'USD';
  const formatMoney = useMemo(() => makeMoneyFormatter(displayCurrency), [displayCurrency]);

  const [bookingFilter, setBookingFilter] = useState<'all' | 'upcoming' | 'completed' | 'cancelled'>('all');
  const [rescheduleTarget, setRescheduleTarget] = useState<BookingRecord | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('14:00');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reviewBookingId, setReviewBookingId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Profile & contact states
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileState, setProfileState] = useState('');
  const [profileDistrict, setProfileDistrict] = useState('');
  const [profileCountry, setProfileCountry] = useState('');

  // Wallet & payment method states
  const [topupAmountDollars, setTopupAmountDollars] = useState('50');
  const [topupFundingLabel, setTopupFundingLabel] = useState('');
  const [newPmType, setNewPmType] = useState<SavedPaymentMethod['type']>('card');
  const [newPmLabel, setNewPmLabel] = useState('');
  const [newPmLast4, setNewPmLast4] = useState('');
  const [newPmExpiry, setNewPmExpiry] = useState('');

  const applyPayload = useCallback((data: CustomerPayload) => {
    setError(null);
    setPayload(data);
    setProfileName(data.user.name);
    setProfileEmail(data.user.email);
    setProfilePhone(data.user.phone);
    setProfileAddress(data.user.address);
    setProfileState(data.user.state ?? '');
    setProfileDistrict(data.user.district ?? '');
    setProfileCountry(data.user.countryCode ?? '');
    if (data.pendingReviewBookings.length > 0) {
      setReviewBookingId((prev) => prev || data.pendingReviewBookings[0].id);
    }
    if (data.savedPaymentMethods.length > 0) {
      const def = data.savedPaymentMethods.find((p) => p.isDefault) ?? data.savedPaymentMethods[0];
      setTopupFundingLabel((prev) => prev || def.label);
    }
  }, []);

  const loadData = useCallback(
    async (force = false) => {
      try {
        const { data } = await fastFetch<CustomerPayload>('/api/dashboard/customer', {
          forceRefresh: force,
        });
        applyPayload(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load customer dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    let active = true;
    fastFetch<CustomerPayload>('/api/dashboard/customer')
      .then(({ data }) => {
        if (active) applyPayload(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load customer dashboard.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyPayload]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleCancelBooking = async (bookingId: string) => {
    setBusyId(bookingId);
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        { action: 'cancel_booking', bookingId },
        ['/api/dashboard/customer', '/api/dashboard/professional', '/api/dashboard/admin']
      );
      showNotice('Appointment cancelled.');
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !newDate || !newTime) return;
    setBusyId(rescheduleTarget.id);
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        {
          action: 'reschedule_booking',
          bookingId: rescheduleTarget.id,
          date: newDate,
          time: newTime,
        },
        ['/api/dashboard/customer', '/api/dashboard/professional']
      );
      setRescheduleTarget(null);
      showNotice('Appointment rescheduled.');
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSaved = async (providerId: string) => {
    await mutateApi(
      '/api/dashboard/customer',
      'POST',
      { action: 'toggle_saved', providerId },
      ['/api/dashboard/customer']
    );
    await loadData(true);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewBookingId) return;
    setBusyId('review');
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        {
          action: 'submit_review',
          bookingId: reviewBookingId,
          rating: reviewRating,
          comment: reviewComment,
        },
        ['/api/dashboard/customer', '/api/professionals']
      );
      setReviewComment('');
      setReviewBookingId('');
      showNotice('Thank you! Your review has been published.');
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('profile');
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        {
          action: 'update_profile',
          name: profileName,
          phone: profilePhone,
          address: profileAddress,
          state: profileState,
          district: profileDistrict,
          countryCode: profileCountry,
        },
        ['/api/dashboard/customer', '/api/auth/session', '/api/auth/verify']
      );
      showNotice('Profile and contact details updated.');
      await loadData(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleTopupWallet = async (amountDollarsValue: number) => {
    setError(null);
    const amountCents = Math.round(amountDollarsValue * 100);
    if (!Number.isFinite(amountCents) || amountCents < 100) {
      setError('Enter at least $1.00 to load your ReserveMe Wallet.');
      return;
    }
    setBusyId('wallet');
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        {
          action: 'topup_wallet',
          amountCents,
          paymentMethodLabel: topupFundingLabel || 'Saved Card',
        },
        ['/api/dashboard/customer']
      );
      showNotice(`Loaded ${formatMoney(amountCents)} into your ReserveMe Wallet.`);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to top up wallet.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddPaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!newPmLabel.trim()) return;
    setBusyId('add-pm');
    try {
      await mutateApi(
        '/api/dashboard/customer',
        'POST',
        {
          action: 'add_payment_method',
          paymentType: newPmType,
          label: newPmLabel.trim(),
          last4: newPmLast4.trim() || undefined,
          expiry: newPmExpiry.trim() || undefined,
          makeDefault: (payload?.savedPaymentMethods.length ?? 0) === 0,
        },
        ['/api/dashboard/customer']
      );
      setNewPmLabel('');
      setNewPmLast4('');
      setNewPmExpiry('');
      showNotice('Payment method added.');
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save payment method.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredBookings = useMemo(() => {
    const all = payload?.bookings ?? [];
    if (bookingFilter === 'all') return all;
    if (bookingFilter === 'upcoming') {
      return all.filter(
        (b) => b.status === 'confirmed' || b.status === 'pending' || b.status === 'checked_in'
      );
    }
    return all.filter((b) => b.status === bookingFilter);
  }, [payload, bookingFilter]);

  const navItems: WorkspaceNavItem[] = [
    { id: 'overview', label: 'Overview & Tasks', icon: LayoutGrid },
    {
      id: 'bookings',
      label: 'My Orders & Bookings',
      icon: CalendarDays,
      badgeCount: payload?.metrics.upcomingCount,
    },
    {
      id: 'wallet',
      label: 'Wallet & Payments',
      icon: Wallet,
    },
    {
      id: 'saved',
      label: 'Saved Pros',
      icon: Bookmark,
      badgeCount: payload?.savedProfessionals.length,
    },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: Star,
      badgeCount: payload?.metrics.pendingReviewCount,
    },
    { id: 'profile', label: 'Profile & Security', icon: UserRound },
  ];

  const nextUpcoming = useMemo(
    () =>
      payload?.bookings.find(
        (b) => b.status === 'confirmed' || b.status === 'pending' || b.status === 'checked_in'
      ) ?? null,
    [payload]
  );

  return (
    <WorkspaceShell
      role="customer"
      roleTitle="Customer Dashboard"
      userName={payload?.user.name ?? 'Customer'}
      userSubtitle={payload?.user.email ?? 'Loading account...'}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      primaryAction={
        <Link
          href="/find-pro"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#0A4A8A]"
        >
          <Search className="size-3.5" />
          <span>Book a Service</span>
        </Link>
      }
    >
      {notice && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !payload ? (
        <div className="grid gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : payload ? (
        <>
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">ReserveMe Wallet</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {formatMoney(payload.walletBalanceCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Upcoming Appointments</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.upcomingCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Completed Visits</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.completedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Total Paid</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.totalSpentCents)}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#0A1628]">Next Scheduled Visit</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bookings')}
                      className="text-xs font-semibold text-[#0E63B0] hover:underline"
                    >
                      View all orders →
                    </button>
                  </div>

                  {nextUpcoming ? (
                    <div className="mt-5 flex flex-wrap items-start justify-between gap-4 border-t border-slate-100 pt-5">
                      <div className="flex items-start gap-4">
                        <img
                          src={nextUpcoming.providerAvatarUrl}
                          alt={nextUpcoming.providerName}
                          referrerPolicy="no-referrer"
                          className="size-14 rounded-xl object-cover border border-slate-200"
                        />
                        <div>
                          <p className="text-base font-semibold text-[#0A1628]">
                            {nextUpcoming.serviceName}
                          </p>
                          <p className="mt-0.5 text-sm text-slate-600">
                            {nextUpcoming.providerBusinessName} · {nextUpcoming.providerName}
                          </p>
                          <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                            <span className="inline-flex items-center gap-1 font-medium text-[#0A1628]">
                              <CalendarDays className="size-3.5 text-[#0E63B0]" />
                              {formatDateLabel(nextUpcoming.date)} at {formatTime12h(nextUpcoming.time)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="size-3.5 text-slate-400" />
                              {nextUpcoming.providerAddress}
                            </span>
                          </p>
                          <p className="mt-1.5 text-xs text-[#0D9488] font-medium">
                            Queue #{nextUpcoming.queueOrder || 1} · Est. wait ~{nextUpcoming.queueMinutes} min
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleTarget(nextUpcoming);
                            setNewDate(nextUpcoming.date);
                            setNewTime(nextUpcoming.time);
                          }}
                          className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                        >
                          Reschedule
                        </button>
                        <Link
                          href={`/find-pro?focus=${nextUpcoming.providerId}`}
                          className="inline-flex h-9 items-center rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                        >
                          Map Pin
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 border-t border-slate-100 pt-5 text-sm text-slate-600">
                      You have no upcoming appointments. Explore specialists on the map to schedule your next visit.
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Wallet &amp; Action Items</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    <div className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">
                          Load money to ReserveMe Wallet
                        </p>
                        <p className="text-xs text-slate-500">
                          Instant checkout balance: {formatMoney(payload.walletBalanceCents)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('wallet')}
                        className="shrink-0 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Top Up
                      </button>
                    </div>
                    {payload.pendingReviewBookings.map((bk) => (
                      <div key={bk.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#0A1628]">
                            Review {bk.providerBusinessName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {bk.serviceName} · {formatDateLabel(bk.date)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewBookingId(bk.id);
                            setActiveTab('reviews');
                          }}
                          className="shrink-0 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0E63B0] hover:bg-sky-100"
                        >
                          Write Review
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'bookings' && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">My Orders &amp; Reservation History</h2>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setBookingFilter(status)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                        bookingFilter === status
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600 hover:text-[#0A1628]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBookings.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No appointments in this filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Order &amp; Specialist</th>
                        <th className="px-5 py-3">Date &amp; Queue</th>
                        <th className="px-5 py-3">Payment &amp; Breakdown</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Total</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredBookings.map((bk) => {
                        const canModify = bk.status === 'confirmed' || bk.status === 'pending';
                        const curr = bk.currency || 'USD';
                        return (
                          <tr key={bk.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-[#0A1628]">{bk.serviceName}</p>
                              <p className="text-xs text-slate-500">{bk.providerBusinessName}</p>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                              <p>
                                {formatDateLabel(bk.date)} · {formatTime12h(bk.time)}
                              </p>
                              {canModify && (
                                <p className="text-[11px] text-[#0E63B0]">
                                  Queue #{bk.queueOrder || 1} (~{bk.queueMinutes}m wait)
                                </p>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-xs text-slate-600">
                              <p className="capitalize font-medium text-[#0A1628]">
                                {bk.paymentMethod.replace('_', ' ')} ({bk.paymentStatus})
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                Fee: {formatAmount(bk.platformFeeCents ?? 0, curr)} · Tax:{' '}
                                {formatAmount(bk.taxCents ?? 0, curr)}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 text-xs font-semibold capitalize">
                              <span
                                className={
                                  bk.status === 'completed'
                                    ? 'text-[#0D9488]'
                                    : bk.status === 'cancelled'
                                      ? 'text-red-600'
                                      : 'text-[#0E63B0]'
                                }
                              >
                                {bk.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#0A1628] tabular-nums">
                              {formatAmount(bk.priceCents, curr)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                {canModify ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRescheduleTarget(bk);
                                        setNewDate(bk.date);
                                        setNewTime(bk.time);
                                      }}
                                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                                    >
                                      Reschedule
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId === bk.id}
                                      onClick={() => void handleCancelBooking(bk.id)}
                                      className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <Link
                                    href={`/book?provider=${bk.providerId}&service=${bk.serviceId}`}
                                    className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-200"
                                  >
                                    Book Again
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'wallet' && (
            <div className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-2">
                {/* ReserveMe Wallet Load Money Card */}
                <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        ReserveMe Wallet Balance
                      </p>
                      <p className="mt-1 font-mono text-3xl font-bold text-[#0A1628] tabular-nums">
                        {formatMoney(payload.walletBalanceCents)}
                      </p>
                    </div>
                    <div className="flex size-11 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
                      <Wallet className="size-5" />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-600 mb-2">Quick Top-Up</p>
                    <div className="grid grid-cols-3 gap-2">
                      {[25, 50, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={busyId === 'wallet'}
                          onClick={() => void handleTopupWallet(amt)}
                          className="h-10 rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs font-semibold text-[#0A1628] hover:border-[#0D9488] hover:bg-teal-50"
                        >
                          +${amt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleTopupWallet(Number(topupAmountDollars));
                    }}
                    className="space-y-3 border-t border-slate-100 pt-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Custom Amount ($)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="1"
                          required
                          value={topupAmountDollars}
                          onChange={(e) => setTopupAmountDollars(e.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Funding Source
                        </label>
                        <select
                          value={topupFundingLabel}
                          onChange={(e) => setTopupFundingLabel(e.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          {payload.savedPaymentMethods.length === 0 ? (
                            <option value="Debit / Credit Card">Debit / Credit Card</option>
                          ) : (
                            payload.savedPaymentMethods.map((pm) => (
                              <option key={pm.id} value={pm.label}>
                                {pm.label}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={busyId === 'wallet'}
                      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0D9488] text-xs font-semibold text-white hover:bg-[#0f766e]"
                    >
                      <Plus className="size-4" />
                      <span>Load Money to ReserveMe Wallet</span>
                    </button>
                  </form>
                </section>

                {/* Saved Payment Methods Manager */}
                <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                      <CreditCard className="size-4 text-[#0E63B0]" />
                      <span>Saved Payment Methods</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Add cards, UPI IDs, Apple Pay, or bank accounts for faster checkouts and wallet reloads.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {payload.savedPaymentMethods.length === 0 ? (
                      <p className="text-xs text-slate-500">No saved payment methods yet.</p>
                    ) : (
                      payload.savedPaymentMethods.map((pm) => (
                        <div
                          key={pm.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#0A1628]">
                              {pm.label}{' '}
                              {pm.isDefault && (
                                <span className="ml-1.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0E63B0]">
                                  Default
                                </span>
                              )}
                            </p>
                            <p className="text-slate-500 capitalize">
                              {pm.type.replace('_', ' ')}
                              {pm.last4 ? ` · •••• ${pm.last4}` : ''}
                              {pm.expiry ? ` · Exp ${pm.expiry}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {!pm.isDefault && (
                              <button
                                type="button"
                                onClick={() =>
                                  void mutateApi(
                                    '/api/dashboard/customer',
                                    'POST',
                                    { action: 'set_default_payment_method', paymentMethodId: pm.id },
                                    ['/api/dashboard/customer']
                                  ).then(() => loadData(true))
                                }
                                className="font-semibold text-[#0E63B0] hover:underline"
                              >
                                Make Default
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${pm.label}`}
                              onClick={() =>
                                void mutateApi(
                                  '/api/dashboard/customer',
                                  'POST',
                                  { action: 'remove_payment_method', paymentMethodId: pm.id },
                                  ['/api/dashboard/customer']
                                ).then(() => loadData(true))
                              }
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={handleAddPaymentMethod}
                    className="space-y-3 border-t border-slate-100 pt-4"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <select
                        value={newPmType}
                        onChange={(e) =>
                          setNewPmType(e.target.value as SavedPaymentMethod['type'])
                        }
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                      >
                        <option value="card">Credit / Debit Card</option>
                        <option value="upi">UPI ID</option>
                        <option value="apple_pay">Apple Pay</option>
                        <option value="bank">Bank Account</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={newPmLabel}
                        onChange={(e) => setNewPmLabel(e.target.value)}
                        placeholder="Label (e.g. Chase Sapphire)"
                        className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={4}
                        value={newPmLast4}
                        onChange={(e) => setNewPmLast4(e.target.value)}
                        placeholder="Last 4 digits (optional)"
                        className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={newPmExpiry}
                        onChange={(e) => setNewPmExpiry(e.target.value)}
                        placeholder="Expiry MM/YY (optional)"
                        className="h-9 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyId === 'add-pm'}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      <Plus className="size-3.5" />
                      <span>Save Payment Method</span>
                    </button>
                  </form>
                </section>
              </div>

              {/* Wallet Transaction Ledger */}
              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 p-5">
                  <h2 className="text-base font-semibold text-[#0A1628]">Wallet Activity Ledger</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Description</th>
                        <th className="px-5 py-3">Source</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payload.walletTransactions.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                            No wallet transactions yet.
                          </td>
                        </tr>
                      ) : (
                        payload.walletTransactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-5 py-3 font-medium text-[#0A1628]">{tx.description}</td>
                            <td className="px-5 py-3 text-slate-500">
                              {tx.paymentMethodLabel || 'ReserveMe Wallet'}
                            </td>
                            <td className="px-5 py-3 font-mono text-slate-500">
                              {tx.createdAt.slice(0, 10)}
                            </td>
                            <td
                              className={`px-5 py-3 text-right font-mono font-semibold tabular-nums ${
                                tx.type === 'debit' ? 'text-red-600' : 'text-[#0D9488]'
                              }`}
                            >
                              {tx.type === 'debit' ? '-' : '+'}
                              {formatMoney(tx.amountCents)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'saved' && (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {payload.savedProfessionals.length === 0 ? (
                <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <p className="text-sm font-semibold text-[#0A1628]">No saved specialists yet</p>
                  <Link
                    href="/find-pro"
                    className="mt-3 inline-flex h-9 items-center rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white"
                  >
                    Browse Map Directory
                  </Link>
                </div>
              ) : (
                payload.savedProfessionals.map((pro) => (
                  <div
                    key={pro.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div className="flex items-start gap-3.5">
                      <img
                        src={pro.avatarUrl}
                        alt={pro.name}
                        referrerPolicy="no-referrer"
                        className="size-13 rounded-xl object-cover border border-slate-200"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0A1628]">
                          {pro.businessName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {pro.category} · {pro.neighborhood}
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-xs text-slate-600 tabular-nums">
                          <Clock className="size-3 text-[#0D9488]" />
                          {pro.nextAvailableLabel}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleSaved(pro.id)}
                        className="text-xs font-medium text-slate-500 hover:text-red-600"
                      >
                        Remove
                      </button>
                      <div className="flex gap-2">
                        <Link
                          href={`/find-pro?focus=${pro.id}`}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628]"
                        >
                          Map Pin
                        </Link>
                        <Link
                          href={`/book?provider=${pro.id}`}
                          className="rounded-lg bg-[#0E63B0] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Book
                        </Link>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Write a Visit Review</h2>
                {payload.pendingReviewBookings.length === 0 ? (
                  <p className="mt-3 text-sm text-slate-500">
                    All completed bookings have been reviewed. Thank you!
                  </p>
                ) : (
                  <form onSubmit={handleSubmitReview} className="mt-4 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Completed Visit
                      </label>
                      <select
                        value={reviewBookingId}
                        onChange={(e) => setReviewBookingId(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      >
                        {payload.pendingReviewBookings.map((bk) => (
                          <option key={bk.id} value={bk.id}>
                            {bk.providerBusinessName} — {bk.serviceName} ({bk.date})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Rating</label>
                      <div className="mt-1.5 flex gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setReviewRating(n)}
                            aria-label={`Rate ${n} stars`}
                            className="rounded-md p-1 hover:bg-slate-100"
                          >
                            <Star
                              className={`size-5 ${
                                n <= reviewRating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Your Feedback
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Share what stood out about the service and timing..."
                        className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyId === 'review'}
                      className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      Publish Review
                    </button>
                  </form>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Your Published Reviews</h2>
                <div className="mt-4 space-y-4">
                  {payload.reviews.map((rev) => (
                    <div key={rev.id} className="border-b border-slate-100 pb-4 last:border-0">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-[#0A1628]">
                          {rev.providerBusinessName}
                        </p>
                        <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                          {rev.rating}.0 ★
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{rev.serviceName}</p>
                      <p className="mt-2 text-sm text-slate-700">{rev.comment}</p>
                      {rev.reply && (
                        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                          <strong>Studio Reply:</strong> {rev.reply}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                      <ShieldCheck className="size-4 text-[#0E63B0]" />
                      <span>Account Verification</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {payload.verification.mode === 'either'
                        ? 'One verified contact — email address or mobile number — unlocks booking.'
                        : 'Both the email address and mobile number must be verified before booking a service.'}
                    </p>
                  </div>
                  <Link
                    href="/verify"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <ShieldCheck className="size-3.5" />
                    <span>
                      {payload.verification.satisfied ? 'Manage verification' : 'Verify now'}
                    </span>
                  </Link>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-4 py-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <Mail className="size-3" />
                        Email
                      </p>
                      <p className="truncate text-sm font-medium text-[#0A1628]">
                        {payload.user.email || 'Not provided'}
                      </p>
                    </div>
                    {payload.verification.email.verified ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="size-3" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                        Not verified
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 px-4 py-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        <Smartphone className="size-3" />
                        Mobile
                      </p>
                      <p className="truncate text-sm font-medium text-[#0A1628]">
                        {payload.user.phone || 'Not provided'}
                      </p>
                    </div>
                    {payload.verification.phone.verified ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="size-3" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                        Not verified
                      </span>
                    )}
                  </div>
                </div>

                {!payload.verification.satisfied && (
                  <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {payload.verification.mode === 'either'
                      ? 'Booking is locked until at least one contact (email or mobile) is verified.'
                      : 'Booking is locked until both verifications are complete.'}
                  </p>
                )}
              </section>

              <form
                onSubmit={handleSaveProfile}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    Customer Profile &amp; Contact Details
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Keep these details current so bookings, receipts and queue alerts reach you.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                    <input
                      type="text"
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Email</label>
                    <input
                      type="email"
                      value={profileEmail}
                      readOnly
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      {payload.verification.email.verified
                        ? 'Email verified. Contact support to change it.'
                        : 'Change and verify your email on the verification page.'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Contact</label>
                    <input
                      type="tel"
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="98XXXXXXXX"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Changing your number requires SMS re-verification.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Country</label>
                    <select
                      value={profileCountry}
                      onChange={(e) => setProfileCountry(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
                    >
                      <option value="">Select a country</option>
                      {(payload.countries ?? []).map((country) => (
                        <option key={country.code} value={country.code}>
                          {country.name} ({country.dialCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">State</label>
                    <input
                      type="text"
                      value={profileState}
                      onChange={(e) => setProfileState(e.target.value)}
                      placeholder="e.g. Bagmati"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">District</label>
                    <input
                      type="text"
                      value={profileDistrict}
                      onChange={(e) => setProfileDistrict(e.target.value)}
                      placeholder="e.g. Kathmandu"
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600">
                      Full Address
                    </label>
                    <textarea
                      rows={2}
                      value={profileAddress}
                      onChange={(e) => setProfileAddress(e.target.value)}
                      placeholder="Street, landmark, ward, city"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyId === 'profile'}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60"
                >
                  <CheckCircle2 className="size-4" />
                  <span>{busyId === 'profile' ? 'Saving…' : 'Save Profile Changes'}</span>
                </button>
              </form>

              <AccountSecurity />
            </div>
          )}
        </>
      ) : null}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleReschedule}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-[#0A1628]">Reschedule Appointment</h3>
            <p className="mt-1 text-xs text-slate-500">
              {rescheduleTarget.serviceName} with {rescheduleTarget.providerBusinessName}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">New Date</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">New Time</label>
                <input
                  type="time"
                  required
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rescheduleTarget.id}
                className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white"
              >
                Confirm Reschedule
              </button>
            </div>
          </form>
        </div>
      )}
    </WorkspaceShell>
  );
}
