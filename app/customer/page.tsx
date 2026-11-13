'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutGrid,
  MapPin,
  Search,
  Star,
  UserRound,
} from 'lucide-react';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { formatDateLabel, formatMoney, formatTime12h } from '@/lib/format';
import type { BookingRecord, ProfessionalProfile, ReviewRecord, UserAccount } from '@/lib/types';

interface CustomerPayload {
  user: UserAccount;
  metrics: {
    upcomingCount: number;
    completedCount: number;
    pendingReviewCount: number;
    totalSpentCents: number;
  };
  bookings: BookingRecord[];
  savedProfessionals: ProfessionalProfile[];
  pendingReviewBookings: BookingRecord[];
  reviews: ReviewRecord[];
}

export default function CustomerDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<CustomerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [bookingFilter, setBookingFilter] = useState<'all' | 'upcoming' | 'completed' | 'cancelled'>('all');
  const [rescheduleTarget, setRescheduleTarget] = useState<BookingRecord | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('14:00');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reviewBookingId, setReviewBookingId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileCity, setProfileCity] = useState('');

  const applyPayload = useCallback((data: CustomerPayload) => {
    setError(null);
    setPayload(data);
    setProfileName(data.user.name);
    setProfilePhone(data.user.phone);
    setProfileAddress(data.user.address);
    setProfileCity(data.user.city);
    if (data.pendingReviewBookings.length > 0) {
      setReviewBookingId((prev) => prev || data.pendingReviewBookings[0].id);
    }
  }, []);

  const loadData = useCallback(async (force = false) => {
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
  }, [applyPayload]);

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
    setTimeout(() => setNotice(null), 3500);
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
          city: profileCity,
        },
        ['/api/dashboard/customer']
      );
      showNotice('Profile details updated.');
      await loadData(true);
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
      label: 'My Bookings',
      icon: CalendarDays,
      badgeCount: payload?.metrics.upcomingCount,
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
    { id: 'profile', label: 'Profile & Address', icon: UserRound },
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
              {/* Metrics Row */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
                  <p className="text-xs font-medium text-slate-500">Reviews Pending</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                    {payload.metrics.pendingReviewCount}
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
                {/* Next Scheduled Visit */}
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#0A1628]">Next Scheduled Visit</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('bookings')}
                      className="text-xs font-semibold text-[#0E63B0] hover:underline"
                    >
                      View all bookings →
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

                {/* Customer Action Tasks */}
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Your Action Items</h2>
                  <div className="mt-4 divide-y divide-slate-100">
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
                    <div className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">
                          Saved neighborhood specialists
                        </p>
                        <p className="text-xs text-slate-500">
                          {payload.savedProfessionals.length} bookmarked studios for quick rebooking
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('saved')}
                        className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'bookings' && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">Appointment History &amp; Tasks</h2>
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
                        <th className="px-5 py-3">Service &amp; Specialist</th>
                        <th className="px-5 py-3">Date &amp; Time</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Amount</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredBookings.map((bk) => {
                        const canModify =
                          bk.status === 'confirmed' || bk.status === 'pending';
                        return (
                          <tr key={bk.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-[#0A1628]">{bk.serviceName}</p>
                              <p className="text-xs text-slate-500">{bk.providerBusinessName}</p>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                              {formatDateLabel(bk.date)} · {formatTime12h(bk.time)}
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
                              {formatMoney(bk.priceCents)}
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
            <form
              onSubmit={handleSaveProfile}
              className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#0A1628]">
                Customer Profile &amp; Contact Details
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Phone</label>
                  <input
                    type="text"
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Street Address</label>
                  <input
                    type="text"
                    value={profileAddress}
                    onChange={(e) => setProfileAddress(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">City</label>
                  <input
                    type="text"
                    value={profileCity}
                    onChange={(e) => setProfileCity(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busyId === 'profile'}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
              >
                <CheckCircle2 className="size-4" />
                <span>Save Changes</span>
              </button>
            </form>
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
