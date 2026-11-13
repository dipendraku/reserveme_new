'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  CalendarCheck,
  LayoutDashboard,
  MessageSquareWarning,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { formatDateLabel, formatMoney, formatTime12h } from '@/lib/format';
import type {
  BookingRecord,
  BookingStatus,
  PlatformSettings,
  ProfessionalProfile,
  ReviewRecord,
  UserAccount,
  UserRole,
} from '@/lib/types';

interface AdminPayload {
  user: UserAccount;
  metrics: {
    totalUsers: number;
    totalProfessionals: number;
    activeProvidersCount: number;
    pendingVerificationCount: number;
    totalBookings: number;
    gmvCents: number;
    paidCents: number;
    flaggedReviewsCount: number;
  };
  sevenDaySeries: { day: string; bookings: number; revenueDollars: number }[];
  professionals: ProfessionalProfile[];
  users: UserAccount[];
  bookings: BookingRecord[];
  reviews: ReviewRecord[];
  settings: PlatformSettings;
}

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('professional');

  const [newCategory, setNewCategory] = useState('');
  const [taxDraft, setTaxDraft] = useState('8.5');
  const [leadDraft, setLeadDraft] = useState('2');

  const applyPayload = useCallback((data: AdminPayload) => {
    setError(null);
    setPayload(data);
    setTaxDraft(String(data.settings.taxPercent));
    setLeadDraft(String(data.settings.bookingLeadHours));
  }, []);

  const loadData = useCallback(async (force = false) => {
    try {
      const { data } = await fastFetch<AdminPayload>('/api/dashboard/admin', {
        forceRefresh: force,
      });
      applyPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [applyPayload]);

  useEffect(() => {
    let active = true;
    fastFetch<AdminPayload>('/api/dashboard/admin')
      .then(({ data }) => {
        if (active) applyPayload(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load admin console.');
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

  const runAdminMutation = async (body: unknown, successMsg?: string) => {
    try {
      await mutateApi('/api/dashboard/admin', 'POST', body, [
        '/api/dashboard/admin',
        '/api/professionals',
        '/api/dashboard/professional',
      ]);
      if (successMsg) showNotice(successMsg);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const navItems: WorkspaceNavItem[] = [
    { id: 'overview', label: 'Platform Overview', icon: LayoutDashboard },
    {
      id: 'providers',
      label: 'Professionals',
      icon: Building2,
      badgeCount: payload?.metrics.pendingVerificationCount,
    },
    {
      id: 'bookings',
      label: 'All Bookings',
      icon: CalendarCheck,
      badgeCount: payload?.metrics.totalBookings,
    },
    { id: 'users', label: 'Users & Roles', icon: Users, badgeCount: payload?.metrics.totalUsers },
    {
      id: 'reviews',
      label: 'Reviews Moderation',
      icon: MessageSquareWarning,
      badgeCount: payload?.metrics.flaggedReviewsCount,
    },
    { id: 'settings', label: 'Platform Settings', icon: Settings2 },
  ];

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = payload?.users ?? [];
    if (!q) return list;
    return list.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [payload, userSearch]);

  const maxChartRev = useMemo(() => {
    const vals = (payload?.sevenDaySeries ?? []).map((d) => d.revenueDollars);
    return Math.max(100, ...vals);
  }, [payload]);

  return (
    <WorkspaceShell
      role="admin"
      roleTitle="Admin Console"
      userName={payload?.user.name ?? 'Administrator'}
      userSubtitle={payload?.user.email ?? 'Platform Operations'}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      primaryAction={
        <Link
          href="/find-pro"
          className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
        >
          Inspect Live Map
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
                  <p className="text-xs font-medium text-slate-500">Platform GMV</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.gmvCents)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Total Bookings</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0E63B0] tabular-nums">
                    {payload.metrics.totalBookings}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Active Professionals</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.metrics.activeProvidersCount} / {payload.metrics.totalProfessionals}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">Pending Verification</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 tabular-nums">
                    {payload.metrics.pendingVerificationCount}
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    7-Day Marketplace Volume
                  </h2>
                  <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-slate-100 pb-3">
                    {payload.sevenDaySeries.map((pt) => {
                      const heightPct = Math.max(8, Math.round((pt.revenueDollars / maxChartRev) * 100));
                      return (
                        <div key={pt.day} className="flex h-full flex-col items-center justify-end gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            ${pt.revenueDollars}
                          </span>
                          <div
                            className="w-full max-w-[36px] rounded-t-md bg-[#0A1628]"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-xs font-medium text-slate-600">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Admin Governance Queue</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    {payload.professionals
                      .filter((p) => !p.verified)
                      .map((pro) => (
                        <div key={pro.id} className="flex items-center justify-between gap-3 py-3">
                          <div>
                            <p className="text-sm font-semibold text-[#0A1628]">
                              {pro.businessName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {pro.name} · {pro.category}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void runAdminMutation(
                                { action: 'verify_provider', providerId: pro.id, verified: true },
                                `${pro.businessName} verified.`
                              )
                            }
                            className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Approve
                          </button>
                        </div>
                      ))}
                    {payload.metrics.pendingVerificationCount === 0 && (
                      <p className="py-4 text-sm text-slate-500">
                        All listed professionals are currently verified.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'providers' && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">
                  Professionals &amp; Map Directory Controls
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Studio &amp; Specialist</th>
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3">Verification</th>
                      <th className="px-5 py-3">Booking Status</th>
                      <th className="px-5 py-3 text-right">Services</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payload.professionals.map((pro) => (
                      <tr key={pro.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <img
                              src={pro.avatarUrl}
                              alt={pro.name}
                              referrerPolicy="no-referrer"
                              className="size-10 rounded-full object-cover border border-slate-200"
                            />
                            <div>
                              <p className="font-semibold text-[#0A1628]">{pro.businessName}</p>
                              <p className="text-xs text-slate-500">
                                {pro.name} · {pro.neighborhood}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">{pro.category}</td>
                        <td className="px-5 py-3.5 text-xs font-semibold">
                          <span className={pro.verified ? 'text-[#0D9488]' : 'text-amber-600'}>
                            {pro.verified ? 'Verified' : 'Pending Review'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold">
                          <span
                            className={pro.bookingEnabled ? 'text-[#0E63B0]' : 'text-slate-400'}
                          >
                            {pro.bookingEnabled ? 'Live on Map' : 'Paused'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums">
                          {pro.services.length}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'verify_provider', providerId: pro.id },
                                  'Verification state updated.'
                                )
                              }
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                            >
                              {pro.verified ? 'Unverify' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'toggle_provider_booking', providerId: pro.id },
                                  'Booking visibility updated.'
                                )
                              }
                              className="rounded-md bg-[#0A1628] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                            >
                              {pro.bookingEnabled ? 'Pause' : 'Enable'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'bookings' && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 p-5">
                <h2 className="text-base font-semibold text-[#0A1628]">All Platform Bookings</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Professional &amp; Service</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3 text-right">Status Override</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payload.bookings.map((bk) => (
                      <tr key={bk.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#0A1628]">{bk.customerName}</p>
                          <p className="text-xs text-slate-500">{bk.customerEmail}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#0A1628]">{bk.providerBusinessName}</p>
                          <p className="text-xs text-slate-500">{bk.serviceName}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-700">
                          {formatDateLabel(bk.date)} · {formatTime12h(bk.time)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatMoney(bk.priceCents)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <select
                            value={bk.status}
                            aria-label={`Change status for ${bk.id}`}
                            onChange={(e) =>
                              void runAdminMutation(
                                {
                                  action: 'update_booking_status',
                                  bookingId: bk.id,
                                  status: e.target.value as BookingStatus,
                                },
                                'Booking status updated.'
                              )
                            }
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold capitalize"
                          >
                            <option value="pending">pending</option>
                            <option value="confirmed">confirmed</option>
                            <option value="checked_in">checked in</option>
                            <option value="completed">completed</option>
                            <option value="cancelled">cancelled</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'users' && (
            <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                  <h2 className="text-base font-semibold text-[#0A1628]">User Accounts</h2>
                  <div className="relative w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter name, email, role..."
                      className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                      <tr>
                        <th className="px-5 py-3">User</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3">State</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0A1628]">{u.name}</p>
                            <p className="text-xs text-slate-500">{u.email}</p>
                          </td>
                          <td className="px-5 py-3">
                            <select
                              value={u.role}
                              onChange={(e) =>
                                void runAdminMutation(
                                  {
                                    action: 'update_user_role',
                                    userId: u.id,
                                    role: e.target.value as UserRole,
                                  },
                                  'Role updated.'
                                )
                              }
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold capitalize"
                            >
                              <option value="customer">customer</option>
                              <option value="professional">professional</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-xs font-semibold">
                            <span className={u.suspended ? 'text-red-600' : 'text-[#0D9488]'}>
                              {u.suspended ? 'Suspended' : 'Active'}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'toggle_user_suspend', userId: u.id },
                                  u.suspended ? 'User restored.' : 'User suspended.'
                                )
                              }
                              className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              {u.suspended ? 'Restore' : 'Suspend'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAdminMutation(
                    {
                      action: 'create_user',
                      name: newUserName,
                      email: newUserEmail,
                      role: newUserRole,
                    },
                    'New account created.'
                  ).then(() => {
                    setNewUserName('');
                    setNewUserEmail('');
                  });
                }}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 self-start"
              >
                <h2 className="text-base font-semibold text-[#0A1628]">Invite / Add Account</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Email</label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm capitalize"
                  >
                    <option value="customer">customer</option>
                    <option value="professional">professional</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] text-xs font-semibold text-white hover:bg-[#0E63B0]"
                >
                  <ShieldCheck className="size-4" />
                  <span>Create Account</span>
                </button>
              </form>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-4 max-w-3xl">
              {payload.reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0A1628]">
                        {rev.customerName} → {rev.providerBusinessName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {rev.serviceName} ·{' '}
                        <span
                          className={
                            rev.status === 'published' ? 'text-[#0D9488]' : 'text-amber-600'
                          }
                        >
                          {rev.status}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminMutation(
                          {
                            action: 'moderate_review',
                            reviewId: rev.id,
                            reviewStatus: rev.status === 'published' ? 'flagged' : 'published',
                          },
                          'Review moderation updated.'
                        )
                      }
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      {rev.status === 'published' ? 'Flag / Hide' : 'Restore Published'}
                    </button>
                  </div>
                  <p className="mt-2 text-sm text-slate-700">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="grid gap-6 lg:grid-cols-2 max-w-4xl">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">Service Categories</h2>
                <div className="mt-4 divide-y divide-slate-100">
                  {payload.settings.categories.map((cat) => (
                    <div key={cat} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="font-medium text-[#0A1628]">{cat}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runAdminMutation({ action: 'remove_category', category: cat })
                        }
                        className="text-xs text-slate-500 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCategory.trim()) return;
                    void runAdminMutation(
                      { action: 'add_category', category: newCategory },
                      'Category added.'
                    ).then(() => setNewCategory(''));
                  }}
                  className="mt-4 flex gap-2"
                >
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="New category..."
                    className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white"
                  >
                    <Plus className="size-3.5" />
                    <span>Add</span>
                  </button>
                </form>
              </section>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAdminMutation(
                    {
                      action: 'update_settings',
                      taxPercent: Number(taxDraft),
                      bookingLeadHours: Number(leadDraft),
                    },
                    'Platform rules saved.'
                  );
                }}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 self-start"
              >
                <h2 className="text-base font-semibold text-[#0A1628]">
                  Booking &amp; Notification Rules
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Tax Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={taxDraft}
                      onChange={(e) => setTaxDraft(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Lead Time (hrs)
                    </label>
                    <input
                      type="number"
                      value={leadDraft}
                      onChange={(e) => setLeadDraft(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-2 pt-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={payload.settings.emailRemindersEnabled}
                      onChange={(e) =>
                        void runAdminMutation({
                          action: 'update_settings',
                          emailRemindersEnabled: e.target.checked,
                        })
                      }
                    />
                    <span>Email appointment reminders</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={payload.settings.smsRemindersEnabled}
                      onChange={(e) =>
                        void runAdminMutation({
                          action: 'update_settings',
                          smsRemindersEnabled: e.target.checked,
                        })
                      }
                    />
                    <span>SMS queue notifications</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={payload.settings.autoApproveProviders}
                      onChange={(e) =>
                        void runAdminMutation({
                          action: 'update_settings',
                          autoApproveProviders: e.target.checked,
                        })
                      }
                    />
                    <span>Auto-verify new professionals on signup</span>
                  </label>
                </div>
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white"
                >
                  Save Rules
                </button>
              </form>
            </div>
          )}
        </>
      ) : null}
    </WorkspaceShell>
  );
}
