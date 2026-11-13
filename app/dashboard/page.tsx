'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  CreditCard,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { formatDateLabel, formatDuration, formatMoney, formatTime12h } from '@/lib/format';
import type {
  BookingRecord,
  BookingStatus,
  ClientCrmRecord,
  ProfessionalProfile,
  ReviewRecord,
  UserAccount,
  WeeklySlot,
} from '@/lib/types';

interface ProfessionalPayload {
  user: UserAccount;
  provider: ProfessionalProfile;
  metrics: {
    activeQueueCount: number;
    completedCount: number;
    totalRevenueCents: number;
    clientCount: number;
    pendingCount: number;
    unrespondedReviews: number;
    averageRating: number;
  };
  sevenDaySeries: { day: string; bookings: number; revenueDollars: number }[];
  appointments: BookingRecord[];
  clients: ClientCrmRecord[];
  reviews: ReviewRecord[];
  categories: string[];
}

export default function ProfessionalDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<ProfessionalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [selectedCheckoutId, setSelectedCheckoutId] = useState<string | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState('card');

  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServiceDuration, setNewServiceDuration] = useState('60');
  const [newServicePrice, setNewServicePrice] = useState('120');

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [hoursDraft, setHoursDraft] = useState<WeeklySlot[]>([]);

  const [bizName, setBizName] = useState('');
  const [bizTagline, setBizTagline] = useState('');
  const [bizCategory, setBizCategory] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizAddress, setBizAddress] = useState('');
  const [bizNeighborhood, setBizNeighborhood] = useState('');
  const [bizLat, setBizLat] = useState('');
  const [bizLng, setBizLng] = useState('');

  const applyPayload = useCallback((data: ProfessionalPayload) => {
    setError(null);
    setPayload(data);
    setHoursDraft(data.provider.weeklyHours);
    setBizName(data.provider.businessName);
    setBizTagline(data.provider.tagline);
    setBizCategory(data.provider.category);
    setBizPhone(data.provider.phone);
    setBizAddress(data.provider.address);
    setBizNeighborhood(data.provider.neighborhood);
    setBizLat(String(data.provider.latitude));
    setBizLng(String(data.provider.longitude));
  }, []);

  const loadData = useCallback(async (force = false) => {
    try {
      const { data } = await fastFetch<ProfessionalPayload>('/api/dashboard/professional', {
        forceRefresh: force,
      });
      applyPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load professional cockpit.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    fastFetch<ProfessionalPayload>('/api/dashboard/professional')
      .then(({ data }) => {
        if (active) applyPayload(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load professional cockpit.');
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

  const runMutation = async (body: unknown, successMsg?: string) => {
    await mutateApi('/api/dashboard/professional', 'POST', body, [
      '/api/dashboard/professional',
      '/api/professionals',
      '/api/dashboard/admin',
      '/api/dashboard/customer',
    ]);
    if (successMsg) showNotice(successMsg);
    await loadData(true);
  };

  const navItems: WorkspaceNavItem[] = [
    { id: 'overview', label: 'Cockpit Overview', icon: LayoutDashboard },
    {
      id: 'appointments',
      label: 'Appointments & Tasks',
      icon: CalendarCheck2,
      badgeCount: payload?.metrics.activeQueueCount,
    },
    {
      id: 'deliver',
      label: 'Deliver Service',
      icon: CreditCard,
      badgeCount: payload?.appointments.filter(
        (a) => a.status === 'confirmed' || a.status === 'checked_in'
      ).length,
    },
    {
      id: 'services',
      label: 'Services Catalog',
      icon: Briefcase,
      badgeCount: payload?.provider.services.length,
    },
    { id: 'availability', label: 'Availability Hours', icon: Clock },
    { id: 'clients', label: 'Clients CRM', icon: Users, badgeCount: payload?.clients.length },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: MessageSquare,
      badgeCount: payload?.metrics.unrespondedReviews,
    },
    { id: 'profile', label: 'Profile & Map Pin', icon: MapPin },
  ];

  const filteredAppointments = useMemo(() => {
    const list = payload?.appointments ?? [];
    if (statusFilter === 'all') return list;
    return list.filter((a) => a.status === statusFilter);
  }, [payload, statusFilter]);

  const deliverableQueue = useMemo(
    () =>
      (payload?.appointments ?? []).filter(
        (a) => a.status === 'confirmed' || a.status === 'checked_in' || a.status === 'pending'
      ),
    [payload]
  );

  const selectedDeliverable = useMemo(
    () => deliverableQueue.find((a) => a.id === selectedCheckoutId) ?? deliverableQueue[0] ?? null,
    [deliverableQueue, selectedCheckoutId]
  );

  const maxChartRev = useMemo(() => {
    const vals = (payload?.sevenDaySeries ?? []).map((d) => d.revenueDollars);
    return Math.max(100, ...vals);
  }, [payload]);

  return (
    <WorkspaceShell
      role="professional"
      roleTitle="Professional Cockpit"
      userName={payload?.provider.businessName ?? 'Studio'}
      userSubtitle={payload?.provider.name ?? 'Loading workspace...'}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      primaryAction={
        payload && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void runMutation(
                  { action: 'toggle_booking_enabled' },
                  payload.provider.bookingEnabled
                    ? 'New bookings paused.'
                    : 'Bookings are now live on the map.'
                )
              }
              className={`inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                payload.provider.bookingEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {payload.provider.bookingEnabled ? 'Accepting Bookings' : 'Bookings Paused'}
            </button>
            <Link
              href={`/find-pro?focus=${payload.provider.id}`}
              className="inline-flex h-9 items-center rounded-lg bg-[#0A1628] px-3.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#0E63B0]"
            >
              View Map Pin
            </Link>
          </div>
        )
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
                  <p className="text-xs font-medium text-slate-500">Settled Revenue</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.totalRevenueCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Active Queue</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                    {payload.metrics.activeQueueCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Completed Visits</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.completedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Client Rating</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.averageRating.toFixed(1)} ★
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                {/* 7-Day Booking Revenue Chart */}
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-semibold text-[#0A1628]">
                        7-Day Scheduled Volume
                      </h2>
                      <p className="text-xs text-slate-500">
                        Daily revenue &amp; appointment counts
                      </p>
                    </div>
                  </div>
                  <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-slate-100 pb-3">
                    {payload.sevenDaySeries.map((pt) => {
                      const heightPct = Math.max(8, Math.round((pt.revenueDollars / maxChartRev) * 100));
                      return (
                        <div key={pt.day} className="flex h-full flex-col items-center justify-end gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            ${pt.revenueDollars}
                          </span>
                          <div
                            className="w-full max-w-[36px] rounded-t-md bg-[#0E63B0]/85 transition-all"
                            style={{ height: `${heightPct}%` }}
                            title={`${pt.day}: ${pt.bookings} bookings · $${pt.revenueDollars}`}
                          />
                          <span className="text-xs font-medium text-slate-600">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Studio Task Checklist */}
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Daily Studio Tasks</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">
                          Deliver active queue
                        </p>
                        <p className="text-xs text-slate-500">
                          {deliverableQueue.length} client{deliverableQueue.length === 1 ? '' : 's'} ready for check-in or checkout
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('deliver')}
                        className="rounded-lg bg-[#0E63B0] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Open
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">
                          Reply to client reviews
                        </p>
                        <p className="text-xs text-slate-500">
                          {payload.metrics.unrespondedReviews} awaiting studio response
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('reviews')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628]"
                      >
                        Respond
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">
                          Map icon &amp; coordinates
                        </p>
                        <p className="text-xs text-slate-500">
                          {payload.provider.neighborhood} · {payload.provider.latitude.toFixed(4)}, {payload.provider.longitude.toFixed(4)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628]"
                      >
                        Edit Pin
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'appointments' && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">All Appointments</h2>
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['all', 'pending', 'confirmed', 'checked_in', 'completed', 'cancelled'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                          statusFilter === st
                            ? 'bg-white text-[#0A1628] shadow-xs'
                            : 'text-slate-600 hover:text-[#0A1628]'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Client</th>
                      <th className="px-5 py-3">Service</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3 text-right">Workflow Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAppointments.map((bk) => (
                      <tr key={bk.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#0A1628]">{bk.customerName}</p>
                          <p className="text-xs text-slate-500">{bk.customerEmail}</p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">{bk.serviceName}</td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-700">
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
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatMoney(bk.priceCents)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex gap-1.5">
                            {bk.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'update_booking_status',
                                      bookingId: bk.id,
                                      status: 'confirmed',
                                    },
                                    'Booking confirmed.'
                                  )
                                }
                                className="rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Confirm
                              </button>
                            )}
                            {bk.status === 'confirmed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'update_booking_status',
                                      bookingId: bk.id,
                                      status: 'checked_in',
                                    },
                                    'Client checked in.'
                                  )
                                }
                                className="rounded-md bg-[#0A1628] px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Check In
                              </button>
                            )}
                            {(bk.status === 'confirmed' || bk.status === 'checked_in') && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'deliver_service',
                                      bookingId: bk.id,
                                      paymentMethod: bk.paymentMethod || 'card',
                                    },
                                    'Completed & marked paid.'
                                  )
                                }
                                className="rounded-md bg-[#0D9488] px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Complete
                              </button>
                            )}
                            {bk.status !== 'completed' && bk.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'update_booking_status',
                                      bookingId: bk.id,
                                      status: 'cancelled',
                                    },
                                    'Appointment cancelled.'
                                  )
                                }
                                className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'deliver' && (
            <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Active Service Queue</h2>
                {deliverableQueue.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    All scheduled appointments have been delivered.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {deliverableQueue.map((bk) => {
                      const active = selectedDeliverable?.id === bk.id;
                      return (
                        <button
                          key={bk.id}
                          type="button"
                          onClick={() => setSelectedCheckoutId(bk.id)}
                          className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition-colors ${
                            active
                              ? 'border-[#0E63B0] bg-sky-50/50'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#0A1628]">
                              {bk.customerName} · {bk.serviceName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              {formatDateLabel(bk.date)} at {formatTime12h(bk.time)} ·{' '}
                              <span className="capitalize">{bk.status.replace('_', ' ')}</span>
                            </p>
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                            {formatMoney(bk.priceCents)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Checkout &amp; Settlement</h2>
                {selectedDeliverable ? (
                  <div className="mt-4 space-y-4">
                    <div className="border-b border-slate-100 pb-4">
                      <p className="text-sm font-semibold text-[#0A1628]">
                        {selectedDeliverable.serviceName}
                      </p>
                      <p className="text-xs text-slate-500">
                        Client: {selectedDeliverable.customerName}
                      </p>
                      <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                        {formatMoney(selectedDeliverable.priceCents)}
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Payment Method
                      </label>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {(['card', 'apple_pay', 'cash'] as const).map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setCheckoutMethod(method)}
                            className={`rounded-lg border py-2 text-xs font-semibold capitalize ${
                              checkoutMethod === method
                                ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                                : 'border-slate-200 text-slate-600'
                            }`}
                          >
                            {method.replace('_', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runMutation(
                          {
                            action: 'deliver_service',
                            bookingId: selectedDeliverable.id,
                            paymentMethod: checkoutMethod,
                          },
                          'Service marked delivered & payment settled.'
                        )
                      }
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 text-sm font-semibold text-white hover:bg-[#0f766e]"
                    >
                      <CheckCircle2 className="size-4" />
                      <span>Complete &amp; Collect Payment</span>
                    </button>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">Select an appointment to check out.</p>
                )}
              </section>
            </div>
          )}

          {activeTab === 'services' && (
            <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Active Service Catalog</h2>
                <div className="mt-4 divide-y divide-slate-100">
                  {payload.provider.services.map((srv) => (
                    <div key={srv.id} className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-sm font-semibold text-[#0A1628]">{srv.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{srv.description}</p>
                        <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                          {formatDuration(srv.durationMin)} · {formatMoney(srv.priceCents)} ·{' '}
                          {srv.active ? 'Visible on Map' : 'Hidden'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void runMutation({ action: 'toggle_service', serviceId: srv.id })
                          }
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628]"
                        >
                          {srv.active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${srv.name}`}
                          onClick={() =>
                            void runMutation(
                              { action: 'delete_service', serviceId: srv.id },
                              'Service removed.'
                            )
                          }
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:text-red-600"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(
                    {
                      action: 'create_service',
                      name: newServiceName,
                      description: newServiceDesc,
                      durationMin: Number(newServiceDuration),
                      priceCents: Math.round(Number(newServicePrice) * 100),
                    },
                    'New service added.'
                  ).then(() => {
                    setNewServiceName('');
                    setNewServiceDesc('');
                  });
                }}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 self-start"
              >
                <h2 className="text-base font-semibold text-[#0A1628]">Add New Service</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Service Name</label>
                  <input
                    type="text"
                    required
                    value={newServiceName}
                    onChange={(e) => setNewServiceName(e.target.value)}
                    placeholder="e.g., Gloss & Trim Refresh"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Description</label>
                  <textarea
                    rows={2}
                    value={newServiceDesc}
                    onChange={(e) => setNewServiceDesc(e.target.value)}
                    placeholder="Short description of what is included..."
                    className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Duration (min)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={300}
                      value={newServiceDuration}
                      onChange={(e) => setNewServiceDuration(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Price ($)</label>
                    <input
                      type="number"
                      min={0}
                      value={newServicePrice}
                      onChange={(e) => setNewServicePrice(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-mono"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0E63B0] text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                >
                  <Plus className="size-4" />
                  <span>Add Service</span>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'availability' && (
            <section className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#0A1628]">Weekly Booking Hours</h2>
                <button
                  type="button"
                  onClick={() =>
                    void runMutation(
                      { action: 'update_hours', weeklyHours: hoursDraft },
                      'Weekly schedule saved.'
                    )
                  }
                  className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                >
                  Save Schedule
                </button>
              </div>
              <div className="mt-5 divide-y divide-slate-100">
                {hoursDraft.map((slot, idx) => (
                  <div
                    key={slot.weekday}
                    className="flex flex-wrap items-center justify-between gap-4 py-3"
                  >
                    <label className="flex w-36 items-center gap-2.5 text-sm font-medium text-[#0A1628]">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) => {
                          const next = [...hoursDraft];
                          next[idx] = { ...slot, enabled: e.target.checked };
                          setHoursDraft(next);
                        }}
                        className="size-4 rounded border-slate-300"
                      />
                      <span>{slot.label}</span>
                    </label>
                    {slot.enabled ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) => {
                            const next = [...hoursDraft];
                            next[idx] = { ...slot, startTime: e.target.value };
                            setHoursDraft(next);
                          }}
                          className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                        />
                        <span className="text-xs text-slate-400">to</span>
                        <input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) => {
                            const next = [...hoursDraft];
                            next[idx] = { ...slot, endTime: e.target.value };
                            setHoursDraft(next);
                          }}
                          className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Closed</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === 'clients' && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">Clients Directory</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Client</th>
                      <th className="px-5 py-3">Phone</th>
                      <th className="px-5 py-3 text-right">Visits</th>
                      <th className="px-5 py-3 text-right">Lifetime Spend</th>
                      <th className="px-5 py-3 text-right">Last Visit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payload.clients.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#0A1628]">{c.name}</p>
                          <p className="text-xs text-slate-500">{c.email}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{c.phone}</td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums">
                          {c.totalVisits}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatMoney(c.totalSpentCents)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatDateLabel(c.lastVisitDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-4 max-w-3xl">
              {payload.reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-[#0A1628]">
                      {rev.customerName} · <span className="font-normal text-slate-500">{rev.serviceName}</span>
                    </p>
                    <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                      {rev.rating}.0 ★
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-700">{rev.comment}</p>
                  {rev.reply ? (
                    <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <strong>Your Reply:</strong> {rev.reply}
                    </p>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[rev.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                        }
                        placeholder="Write a public response..."
                        className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            {
                              action: 'reply_review',
                              reviewId: rev.id,
                              reply: replyDrafts[rev.id] ?? '',
                            },
                            'Reply published.'
                          )
                        }
                        className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white"
                      >
                        Post Reply
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'profile' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runMutation(
                  {
                    action: 'update_profile',
                    businessName: bizName,
                    tagline: bizTagline,
                    category: bizCategory,
                    phone: bizPhone,
                    address: bizAddress,
                    neighborhood: bizNeighborhood,
                    latitude: Number(bizLat),
                    longitude: Number(bizLng),
                  },
                  'Business profile & Google Map coordinates updated.'
                );
              }}
              className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                <img
                  src={payload.provider.avatarUrl}
                  alt={payload.provider.name}
                  referrerPolicy="no-referrer"
                  className="size-16 rounded-full object-cover border-2 border-[#0E63B0]"
                />
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    Studio Profile &amp; Map Pin Coordinates
                  </h2>
                  <p className="text-xs text-slate-500">
                    Your portrait image appears directly as your icon pin on the Google Map.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Business Name</label>
                  <input
                    type="text"
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Category</label>
                  <select
                    value={bizCategory}
                    onChange={(e) => setBizCategory(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  >
                    {payload.categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600">Tagline</label>
                  <input
                    type="text"
                    value={bizTagline}
                    onChange={(e) => setBizTagline(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Address</label>
                  <input
                    type="text"
                    value={bizAddress}
                    onChange={(e) => setBizAddress(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Neighborhood</label>
                  <input
                    type="text"
                    value={bizNeighborhood}
                    onChange={(e) => setBizNeighborhood(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Map Latitude
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={bizLat}
                    onChange={(e) => setBizLat(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Map Longitude
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    value={bizLng}
                    onChange={(e) => setBizLng(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex h-10 items-center rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
              >
                Save Map Pin &amp; Profile
              </button>
            </form>
          )}
        </>
      ) : null}
    </WorkspaceShell>
  );
}
