'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Building2,
  CalendarCheck,
  Check,
  Copy,
  Edit3,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareWarning,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { formatDateLabel, formatMoney, formatTime12h } from '@/lib/format';
import type {
  BookingRecord,
  BookingStatus,
  EmailLogRecord,
  LocalAddressEntry,
  PlatformSettings,
  ProfessionalProfile,
  ReviewRecord,
  UserAccount,
  UserRole,
  WhatsappLogRecord,
} from '@/lib/types';

interface IssuedCredentials {
  email: string;
  temporaryPassword: string;
  role: UserRole;
  businessName: string | null;
}

interface AdminPayload {
  user: UserAccount;
  isAuthorizedAdmin: boolean;
  backend: {
    configured: boolean;
    url: string | null;
    hasServiceRole: boolean;
  };
  metrics: {
    totalUsers: number;
    totalProfessionals: number;
    activeProvidersCount: number;
    pendingVerificationCount: number;
    totalBookings: number;
    gmvCents: number;
    paidCents: number;
    flaggedReviewsCount: number;
    emailsSentCount: number;
    whatsappSentCount?: number;
  };
  sevenDaySeries: { day: string; bookings: number; revenueDollars: number }[];
  professionals: ProfessionalProfile[];
  users: UserAccount[];
  bookings: BookingRecord[];
  reviews: ReviewRecord[];
  emailLogs: EmailLogRecord[];
  whatsappLogs: WhatsappLogRecord[];
  localAddresses: LocalAddressEntry[];
  settings: PlatformSettings;
}

function generateReadablePassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let out = 'Pro!';
  for (let i = 4; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export default function AdminDashboardPage() {
  const { switchRole } = useAppSession();
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [provisionMode, setProvisionMode] = useState<'professional' | 'account'>('professional');
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState(() => generateReadablePassword());
  const [newUserRole, setNewUserRole] = useState<'customer' | 'admin'>('customer');
  const [newProBusinessName, setNewProBusinessName] = useState('');
  const [newProCategory, setNewProCategory] = useState('Beauty & Grooming');
  const [newProNeighborhood, setNewProNeighborhood] = useState('SoMa');
  const [sendCredentialsEmail, setSendCredentialsEmail] = useState(true);
  const [issuedCreds, setIssuedCreds] = useState<IssuedCredentials | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit User Modal state
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserAddress, setEditUserAddress] = useState('');
  const [editUserCity, setEditUserCity] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('customer');
  const [editUserPassword, setEditUserPassword] = useState('');

  // Configure Professional Modal state
  const [editingPro, setEditingPro] = useState<ProfessionalProfile | null>(null);
  const [proCurrency, setProCurrency] = useState('USD');
  const [proFeeDollars, setProFeeDollars] = useState('3');
  const [proGalleryCap, setProGalleryCap] = useState('6');
  const [proWaitMins, setProWaitMins] = useState('15');
  const [proPaymentMethods, setProPaymentMethods] = useState<string[]>(['card', 'wallet', 'cash']);
  const [proCountry, setProCountry] = useState('');
  const [proState, setProState] = useState('');
  const [proDistrict, setProDistrict] = useState('');
  const [proLandmark, setProLandmark] = useState('');

  // Notifications view tab
  const [notifSubTab, setNotifSubTab] = useState<'email' | 'whatsapp'>('email');
  const [testEmailAddress, setTestEmailAddress] = useState('admin@reserveme.org');

  // Settings drafts
  const [newCategory, setNewCategory] = useState('');
  const [taxDraft, setTaxDraft] = useState('8.5');
  const [leadDraft, setLeadDraft] = useState('2');
  const [defaultCurrencyDraft, setDefaultCurrencyDraft] = useState('USD');
  const [defaultFeeDraft, setDefaultFeeDraft] = useState('3');
  const [galleryCapDraft, setGalleryCapDraft] = useState('6');
  const [whatsappSenderDraft, setWhatsappSenderDraft] = useState('+14155550100');

  // Cascading Local Address registry drafts
  const [addrCountry, setAddrCountry] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');

  const applyPayload = useCallback((data: AdminPayload) => {
    setError(null);
    setPayload(data);
    setTaxDraft(String(data.settings.taxPercent));
    setLeadDraft(String(data.settings.bookingLeadHours));
    setDefaultCurrencyDraft(data.settings.defaultCurrency || 'USD');
    setDefaultFeeDraft(String((data.settings.defaultPlatformFeeCents || 0) / 100));
    setGalleryCapDraft(String(data.settings.maxGalleryImagesPerPro || 6));
    setWhatsappSenderDraft(data.settings.whatsappSenderNumber || '+14155550100');
    if (data.settings.categories.length > 0) {
      setNewProCategory((prev) =>
        data.settings.categories.includes(prev) ? prev : data.settings.categories[0]
      );
    }
  }, []);

  const loadData = useCallback(
    async (force = false) => {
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
    },
    [applyPayload]
  );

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
    setTimeout(() => setNotice(null), 4000);
  };

  const runAdminMutation = async <T = Record<string, unknown>>(
    body: unknown,
    successMsg?: string
  ): Promise<T | null> => {
    try {
      setError(null);
      const result = await mutateApi<T>('/api/dashboard/admin', 'POST', body, [
        '/api/dashboard/admin',
        '/api/professionals',
        '/api/dashboard/professional',
      ]);
      if (successMsg) showNotice(successMsg);
      await loadData(true);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
      return null;
    }
  };

  const handleActivateAdminSession = async () => {
    await switchRole('admin');
    await loadData(true);
    showNotice('Switched to Administrator session.');
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setEditUserName(u.name);
    setEditUserEmail(u.email);
    setEditUserPhone(u.phone);
    setEditUserAddress(u.address);
    setEditUserCity(u.city);
    setEditUserRole(u.role);
    setEditUserPassword('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const res = await runAdminMutation(
      {
        action: 'update_user',
        userId: editingUser.id,
        name: editUserName,
        email: editUserEmail,
        phone: editUserPhone,
        address: editUserAddress,
        city: editUserCity,
        role: editUserRole,
        password: editUserPassword.trim() || undefined,
      },
      `Updated ${editUserName}'s account & permissions.`
    );
    if (res) setEditingUser(null);
  };

  const openConfigurePro = (pro: ProfessionalProfile) => {
    setEditingPro(pro);
    setProCurrency(pro.currency || payload?.settings.defaultCurrency || 'USD');
    setProFeeDollars(String((pro.platformFeeCents ?? 300) / 100));
    setProGalleryCap(String(pro.maxGalleryImages ?? payload?.settings.maxGalleryImagesPerPro ?? 6));
    setProWaitMins(String(pro.averageWaitMinutes ?? 15));
    setProPaymentMethods(
      pro.paymentMethods && pro.paymentMethods.length > 0 ? pro.paymentMethods : ['card', 'wallet', 'cash']
    );
    setProCountry(pro.country || '');
    setProState(pro.state || '');
    setProDistrict(pro.district || '');
    setProLandmark(pro.landmark || '');
  };

  const handleSaveProConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPro) return;
    const res = await runAdminMutation(
      {
        action: 'update_provider_config',
        providerId: editingPro.id,
        currency: proCurrency,
        platformFeeCents: Math.round(Number(proFeeDollars || 0) * 100),
        maxGalleryImages: Number(proGalleryCap || 6),
        averageWaitMinutes: Number(proWaitMins || 15),
        paymentMethods: proPaymentMethods,
        country: proCountry || undefined,
        state: proState || undefined,
        district: proDistrict || undefined,
        landmark: proLandmark || undefined,
      },
      `Saved billing, currency & location settings for ${editingPro.businessName}.`
    );
    if (res) setEditingPro(null);
  };

  const handleProvisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isPro = provisionMode === 'professional';
    const result = await runAdminMutation<{
      issuedCredentials?: IssuedCredentials;
      message?: string;
    }>(
      isPro
        ? {
            action: 'create_professional_login',
            name: newUserName,
            email: newUserEmail,
            password: newUserPassword,
            businessName: newProBusinessName,
            category: newProCategory,
            neighborhood: newProNeighborhood,
            sendCredentialsEmail,
          }
        : {
            action: 'create_user',
            name: newUserName,
            email: newUserEmail,
            password: newUserPassword,
            role: newUserRole,
            sendCredentialsEmail,
          },
      isPro ? 'Professional login details created.' : 'Account created.'
    );

    if (result) {
      if (result.issuedCredentials) {
        setIssuedCreds(result.issuedCredentials);
        setCopiedCreds(false);
      }
      setNewUserName('');
      setNewUserEmail('');
      setNewProBusinessName('');
      setNewUserPassword(generateReadablePassword());
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCreds) return;
    const text = `ReserveMe ${issuedCreds.role === 'professional' ? 'Professional Studio' : issuedCreds.role} Login\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.temporaryPassword}${issuedCreds.businessName ? `\nStudio: ${issuedCreds.businessName}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // Ignore clipboard failures in restricted browsers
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
      id: 'emails',
      label: 'Notifications Log',
      icon: Mail,
      badgeCount: (payload?.metrics.emailsSentCount ?? 0) + (payload?.whatsappLogs?.length ?? 0),
    },
    {
      id: 'reviews',
      label: 'Reviews Moderation',
      icon: MessageSquareWarning,
      badgeCount: payload?.metrics.flaggedReviewsCount,
    },
    { id: 'settings', label: 'Settings', icon: Settings2 },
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

  // Cascading local address options for Professional modal
  const addrEntries = useMemo(() => payload?.localAddresses ?? [], [payload]);
  const proCountries = useMemo(
    () => Array.from(new Set(addrEntries.map((a) => a.country))).sort(),
    [addrEntries]
  );
  const proStates = useMemo(
    () =>
      Array.from(
        new Set(addrEntries.filter((a) => !proCountry || a.country === proCountry).map((a) => a.state))
      ).sort(),
    [addrEntries, proCountry]
  );
  const proDistricts = useMemo(
    () =>
      Array.from(
        new Set(
          addrEntries
            .filter(
              (a) => (!proCountry || a.country === proCountry) && (!proState || a.state === proState)
            )
            .map((a) => a.district)
        )
      ).sort(),
    [addrEntries, proCountry, proState]
  );
  const proLandmarks = useMemo(
    () =>
      Array.from(
        new Set(
          addrEntries
            .filter(
              (a) =>
                (!proCountry || a.country === proCountry) &&
                (!proState || a.state === proState) &&
                (!proDistrict || a.district === proDistrict)
            )
            .map((a) => a.landmark)
        )
      ).sort(),
    [addrEntries, proCountry, proState, proDistrict]
  );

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
      {payload && !payload.isAuthorizedAdmin && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <div className="flex items-center gap-2.5">
            <Lock className="size-4 shrink-0 text-amber-700" />
            <span>
              You are viewing this page while signed in as{' '}
              <strong className="font-semibold">
                {payload.user.name} ({payload.user.role})
              </strong>
              . Switch to an Administrator session to edit users, fees, currencies, or settings.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleActivateAdminSession()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
          >
            <ShieldCheck className="size-3.5" />
            <span>Switch to Admin Session</span>
          </button>
        </div>
      )}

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
                  <p className="text-xs font-medium text-slate-500">Email &amp; WhatsApp Alerts</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                    {payload.metrics.emailsSentCount} · {payload.whatsappLogs.length}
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
                  Professionals: Currency, Platform Fee, Payment Methods &amp; Local Address
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Configure per-professional currency, flat platform fee per reservation, allowed checkout methods, gallery limit, and map status.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Studio &amp; Specialist</th>
                      <th className="px-5 py-3">Region / Category</th>
                      <th className="px-5 py-3">Currency &amp; Flat Fee</th>
                      <th className="px-5 py-3">Payments &amp; Gallery</th>
                      <th className="px-5 py-3">Map Status</th>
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
                                {pro.name} · {pro.verified ? 'Verified' : 'Unverified'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          <p className="font-medium text-[#0A1628]">{pro.category}</p>
                          <p className="text-slate-500">
                            {pro.landmark || pro.neighborhood}, {pro.district || pro.city}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                          <p className="font-semibold text-[#0A1628]">{pro.currency || 'USD'}</p>
                          <p className="text-slate-500">
                            Fee: {formatMoney(pro.platformFeeCents ?? 300, pro.currency || 'USD')}/res
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          <p className="capitalize">
                            {(pro.paymentMethods ?? ['card']).map((m) => m.replace('_', ' ')).join(', ')}
                          </p>
                          <p className="text-slate-400">
                            Gallery: {pro.galleryImages?.length ?? 0}/{pro.maxGalleryImages ?? 6} photos
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`size-2 rounded-full ${
                                pro.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                              }`}
                            />
                            <span className={pro.bookingEnabled ? 'text-emerald-700' : 'text-red-700'}>
                              {pro.bookingEnabled ? 'Accepting' : 'Paused'}
                            </span>
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openConfigurePro(pro)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#0E63B0]/30 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#0E63B0] hover:bg-sky-100"
                            >
                              <SlidersHorizontal className="size-3" />
                              <span>Configure</span>
                            </button>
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
                          {formatMoney(bk.priceCents, bk.currency || 'USD')}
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
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      User Management, Account Edits &amp; Role Control
                    </h2>
                    <p className="text-xs text-slate-500">
                      Self-signup is Customer-only. Edit any user account, update role, reset password, or provision Professionals.
                    </p>
                  </div>
                  <div className="relative w-60">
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
                        <th className="px-5 py-3">Wallet / State</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-semibold text-[#0A1628]">{u.name}</p>
                            <p className="text-xs text-slate-500">
                              {u.email}
                              {u.authProvider ? (
                                <span className="ml-1.5 text-[11px] text-slate-400">
                                  · {u.authProvider.replace('_', ' ')}
                                </span>
                              ) : null}
                            </p>
                          </td>
                          <td className="px-5 py-3">
                            <select
                              value={u.role}
                              aria-label={`Change role for ${u.email}`}
                              onChange={(e) =>
                                void runAdminMutation(
                                  {
                                    action: 'update_user_role',
                                    userId: u.id,
                                    role: e.target.value as UserRole,
                                  },
                                  e.target.value === 'professional'
                                    ? `${u.name} promoted to Professional & notified.`
                                    : 'Role updated.'
                                )
                              }
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold capitalize"
                            >
                              <option value="customer">customer</option>
                              <option value="professional">professional</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <p className={u.suspended ? 'font-semibold text-red-600' : 'font-semibold text-[#0D9488]'}>
                              {u.suspended ? 'Suspended' : 'Active'}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              Wallet: {formatMoney(u.walletBalanceCents ?? 0)}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditUser(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                              >
                                <Edit3 className="size-3" />
                                <span>Edit</span>
                              </button>
                              {u.role === 'customer' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAdminMutation(
                                      {
                                        action: 'update_user_role',
                                        userId: u.id,
                                        role: 'professional',
                                      },
                                      `${u.name} promoted from Customer to Professional & emailed.`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                >
                                  <ArrowUpRight className="size-3" />
                                  <span>Make Pro</span>
                                </button>
                              )}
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
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="space-y-4 self-start">
                {issuedCreds && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <KeyRound className="size-4 shrink-0" />
                        <h3 className="text-sm font-semibold">Issued Login Credentials</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIssuedCreds(null)}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-white p-3 font-mono text-xs space-y-1 text-[#0A1628]">
                      <p>
                        <span className="text-slate-500">Role:</span> {issuedCreds.role}
                      </p>
                      {issuedCreds.businessName && (
                        <p>
                          <span className="text-slate-500">Studio:</span> {issuedCreds.businessName}
                        </p>
                      )}
                      <p>
                        <span className="text-slate-500">Email:</span> {issuedCreds.email}
                      </p>
                      <p>
                        <span className="text-slate-500">Password:</span>{' '}
                        {issuedCreds.temporaryPassword}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCredentials()}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      {copiedCreds ? (
                        <>
                          <Check className="size-3.5" />
                          <span>Copied to Clipboard</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          <span>Copy Login Credentials</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleProvisionSubmit}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Provision Account &amp; Login
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Create verified Professional studio credentials or admin/customer logins.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setProvisionMode('professional')}
                      className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                        provisionMode === 'professional'
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Professional Login
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvisionMode('account')}
                      className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                        provisionMode === 'account'
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Customer / Admin
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                    <input
                      type="text"
                      required
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Login Email
                    </label>
                    <input
                      type="email"
                      required
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="alex@studio.com"
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-600">
                        Temporary / Initial Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewUserPassword(generateReadablePassword())}
                        className="text-[11px] font-semibold text-[#0E63B0] hover:underline"
                      >
                        Generate
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                    />
                  </div>

                  {provisionMode === 'professional' ? (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Studio / Business Name
                        </label>
                        <input
                          type="text"
                          required
                          value={newProBusinessName}
                          onChange={(e) => setNewProBusinessName(e.target.value)}
                          placeholder="Rivera Wellness Studio"
                          className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Category
                          </label>
                          <select
                            value={newProCategory}
                            onChange={(e) => setNewProCategory(e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                          >
                            {payload.settings.categories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Neighborhood
                          </label>
                          <input
                            type="text"
                            value={newProNeighborhood}
                            onChange={(e) => setNewProNeighborhood(e.target.value)}
                            placeholder="SoMa"
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Role</label>
                      <select
                        value={newUserRole}
                        onChange={(e) => setNewUserRole(e.target.value as 'customer' | 'admin')}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm capitalize"
                      >
                        <option value="customer">customer</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={sendCredentialsEmail}
                      onChange={(e) => setSendCredentialsEmail(e.target.checked)}
                    />
                    <span>Send login credentials email upon creation</span>
                  </label>

                  <button
                    type="submit"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <UserPlus className="size-4" />
                    <span>
                      {provisionMode === 'professional'
                        ? 'Create Professional Login'
                        : 'Create Account'}
                    </span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'emails' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    Supabase Custom Email &amp; WhatsApp Notification Logs
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tracks transactional emails via Supabase Custom Email Provider and automatic WhatsApp queue updates sent when studios advance reservations.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setNotifSubTab('email')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        notifSubTab === 'email' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      <Mail className="size-3.5" />
                      <span>Email Outbox ({payload.emailLogs.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifSubTab('whatsapp')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                        notifSubTab === 'whatsapp' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      <MessageCircle className="size-3.5 text-emerald-600" />
                      <span>WhatsApp Alerts ({payload.whatsappLogs.length})</span>
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAdminMutation(
                        { action: 'send_test_email', email: testEmailAddress },
                        `Test email dispatched to ${testEmailAddress}.`
                      );
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="email"
                      required
                      value={testEmailAddress}
                      onChange={(e) => setTestEmailAddress(e.target.value)}
                      placeholder="recipient@example.com"
                      className="h-9 w-52 rounded-lg border border-slate-200 px-3 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      <Send className="size-3.5" />
                      <span>Send Test Email</span>
                    </button>
                  </form>
                </div>
              </div>

              {notifSubTab === 'email' ? (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Recipient</th>
                          <th className="px-5 py-3">Subject &amp; Preview</th>
                          <th className="px-5 py-3">Template</th>
                          <th className="px-5 py-3">Transport</th>
                          <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payload.emailLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5 align-top">
                              <p className="font-semibold text-[#0A1628]">{log.recipientName}</p>
                              <p className="text-xs text-slate-500">{log.recipientEmail}</p>
                            </td>
                            <td className="px-5 py-3.5 max-w-md align-top">
                              <p className="font-medium text-[#0A1628]">{log.subject}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                                {log.bodyPreview}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 align-top font-mono text-xs text-slate-600">
                              {log.template}
                            </td>
                            <td className="px-5 py-3.5 align-top text-xs font-medium text-slate-600">
                              {log.provider === 'supabase_smtp'
                                ? 'Supabase SMTP'
                                : log.provider === 'supabase'
                                  ? 'Supabase Email'
                                  : 'Supabase Outbox'}
                            </td>
                            <td className="px-5 py-3.5 align-top text-right text-xs font-semibold">
                              <span
                                className={
                                  log.deliveryStatus === 'sent'
                                    ? 'text-[#0D9488]'
                                    : log.deliveryStatus === 'queued_preview'
                                      ? 'text-[#0E63B0]'
                                      : 'text-red-600'
                                }
                              >
                                {log.deliveryStatus === 'queued_preview' ? 'Logged' : log.deliveryStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Customer &amp; Phone</th>
                          <th className="px-5 py-3">Queue Notification Message</th>
                          <th className="px-5 py-3">Gateway</th>
                          <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payload.whatsappLogs.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-5 py-8 text-center text-sm text-slate-500">
                              No WhatsApp queue notifications dispatched yet. They trigger automatically when a Professional completes a POS reservation.
                            </td>
                          </tr>
                        ) : (
                          payload.whatsappLogs.map((w) => (
                            <tr key={w.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3.5 align-top">
                                <p className="font-semibold text-[#0A1628]">{w.recipientName}</p>
                                <p className="font-mono text-xs text-slate-500">{w.recipientPhone}</p>
                              </td>
                              <td className="px-5 py-3.5 max-w-lg text-xs text-slate-700">
                                {w.message}
                              </td>
                              <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                                {w.provider}
                              </td>
                              <td className="px-5 py-3.5 text-right text-xs font-semibold text-emerald-700">
                                {w.deliveryStatus === 'queued_preview' ? 'Dispatched (Log)' : w.deliveryStatus}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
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
            <div className="space-y-6">
              <div className="grid gap-6 lg:grid-cols-2">
                {/* 1. Tax, Currency, Default Flat Fee, Gallery Cap & Notifications */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAdminMutation(
                      {
                        action: 'update_settings',
                        taxPercent: Number(taxDraft),
                        bookingLeadHours: Number(leadDraft),
                        defaultCurrency: defaultCurrencyDraft,
                        defaultPlatformFeeCents: Math.round(Number(defaultFeeDraft || 0) * 100),
                        maxGalleryImagesPerPro: Number(galleryCapDraft || 6),
                        whatsappSenderNumber: whatsappSenderDraft,
                      },
                      'Tax, currency, platform charge & notification settings saved.'
                    );
                  }}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
                >
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Tax, Default Currency, Platform Fee &amp; Notifications
                    </h2>
                    <p className="text-xs text-slate-500">
                      Global defaults for platform reservation charges, tax calculation, photo limits, and notification gateways.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                      <label className="block text-xs font-semibold text-slate-600">Lead Time (hrs)</label>
                      <input
                        type="number"
                        value={leadDraft}
                        onChange={(e) => setLeadDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Default Currency</label>
                      <select
                        value={defaultCurrencyDraft}
                        onChange={(e) => setDefaultCurrencyDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-sm"
                      >
                        {(payload.settings.supportedCurrencies ?? ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD']).map(
                          (curr) => (
                            <option key={curr} value={curr}>
                              {curr}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Default Platform Charge ($)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        value={defaultFeeDraft}
                        onChange={(e) => setDefaultFeeDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        Gallery Image Cap / Pro
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={galleryCapDraft}
                        onChange={(e) => setGalleryCapDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        WhatsApp Sender #
                      </label>
                      <input
                        type="text"
                        value={whatsappSenderDraft}
                        onChange={(e) => setWhatsappSenderDraft(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Notification &amp; Automation Setup
                    </p>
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
                      <span>Supabase Custom Email appointment confirmations &amp; alerts</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.whatsappEnabled}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            whatsappEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>WhatsApp queue &amp; wait-time notifications</span>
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
                      <span>SMS reminders</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={payload.settings.autoNotifyNextQueue}
                        onChange={(e) =>
                          void runAdminMutation({
                            action: 'update_settings',
                            autoNotifyNextQueue: e.target.checked,
                          })
                        }
                      />
                      <span>Auto-notify next queued customer on POS checkout completion</span>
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
                      <span>Auto-verify admin-provisioned professionals</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                  >
                    Save Global Settings
                  </button>
                </form>

                {/* 2. Global Payment Methods & Service Categories */}
                <div className="space-y-6">
                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Global Payment Methods
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Enable or disable payment methods available across studios and ReserveMe Wallet.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {['card', 'wallet', 'cash', 'apple_pay', 'upi', 'hsa', 'invoice'].map((pm) => {
                        const enabled = (payload.settings.availablePaymentMethods ?? []).includes(pm);
                        return (
                          <button
                            key={pm}
                            type="button"
                            onClick={() => {
                              const current = new Set(payload.settings.availablePaymentMethods ?? []);
                              if (enabled && current.size > 1) {
                                current.delete(pm);
                              } else {
                                current.add(pm);
                              }
                              void runAdminMutation(
                                {
                                  action: 'update_settings',
                                  availablePaymentMethods: Array.from(current),
                                },
                                'Global payment methods updated.'
                              );
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                              enabled
                                ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                                : 'border-slate-200 bg-white text-slate-500'
                            }`}
                          >
                            {pm.replace('_', ' ')} {enabled ? '✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="rounded-xl border border-slate-200 bg-white p-6">
                    <h2 className="text-base font-semibold text-[#0A1628]">Service Categories</h2>
                    <div className="mt-3 divide-y divide-slate-100">
                      {payload.settings.categories.map((cat) => (
                        <div key={cat} className="flex items-center justify-between py-2 text-sm">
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
                </div>
              </div>

              {/* 3. Cascading Local Address Setup (Country -> State -> District -> Landmark) */}
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                      <MapPin className="size-4 text-[#0E63B0]" />
                      <span>Local Address Registry (Country → State → District → Landmark)</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Powers cascading location dropdowns in Find a Pro search and Professional Studio profiles.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runAdminMutation(
                      {
                        action: 'add_local_address',
                        country: addrCountry,
                        state: addrState,
                        district: addrDistrict,
                        landmark: addrLandmark,
                      },
                      'Local address hierarchy added.'
                    ).then((res) => {
                      if (res) {
                        setAddrLandmark('');
                      }
                    });
                  }}
                  className="mt-4 grid gap-3 sm:grid-cols-5"
                >
                  <input
                    type="text"
                    required
                    value={addrCountry}
                    onChange={(e) => setAddrCountry(e.target.value)}
                    placeholder="Country (e.g. United States)"
                    className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={addrState}
                    onChange={(e) => setAddrState(e.target.value)}
                    placeholder="State (e.g. California)"
                    className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={addrDistrict}
                    onChange={(e) => setAddrDistrict(e.target.value)}
                    placeholder="District / City (e.g. San Francisco)"
                    className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={addrLandmark}
                    onChange={(e) => setAddrLandmark(e.target.value)}
                    placeholder="Landmark / Area (e.g. Mission District)"
                    className="h-9 rounded-lg border border-slate-200 px-3 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <Plus className="size-3.5" />
                    <span>Add Address</span>
                  </button>
                </form>

                <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Country</th>
                        <th className="px-4 py-2.5">State</th>
                        <th className="px-4 py-2.5">District</th>
                        <th className="px-4 py-2.5">Landmark</th>
                        <th className="px-4 py-2.5 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payload.localAddresses.map((loc) => (
                        <tr key={loc.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-medium text-[#0A1628]">{loc.country}</td>
                          <td className="px-4 py-2.5 text-slate-600">{loc.state}</td>
                          <td className="px-4 py-2.5 text-slate-600">{loc.district}</td>
                          <td className="px-4 py-2.5 font-semibold text-[#0E63B0]">{loc.landmark}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                void runAdminMutation(
                                  { action: 'remove_local_address', localAddressId: loc.id },
                                  'Address removed.'
                                )
                              }
                              aria-label={`Remove ${loc.landmark}`}
                              className="inline-flex items-center text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-600">
                <p className="font-semibold text-[#0A1628]">Supabase Backend &amp; Custom Email</p>
                <p>
                  Supabase Project:{' '}
                  <span className="font-mono font-semibold text-[#0A1628]">
                    {payload.backend.configured ? 'Connected' : 'Local Server Store Active'}
                  </span>
                </p>
                <p>
                  Configure <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{' '}
                  <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>, and{' '}
                  <code className="font-mono">SUPABASE_EMAIL_FUNCTION</code> to route database writes, Google OAuth, and emails directly through Supabase.
                </p>
              </section>
            </div>
          )}
        </>
      ) : null}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">Edit User Account</h3>
                <p className="text-xs text-slate-500">
                  Update profile fields, switch role, or set a new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Full Name</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  value={editUserEmail}
                  onChange={(e) => setEditUserEmail(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Phone</label>
                <input
                  type="text"
                  value={editUserPhone}
                  onChange={(e) => setEditUserPhone(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Role</label>
                <select
                  value={editUserRole}
                  onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm capitalize"
                >
                  <option value="customer">customer</option>
                  <option value="professional">professional</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Address</label>
                <input
                  type="text"
                  value={editUserAddress}
                  onChange={(e) => setEditUserAddress(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">City</label>
                <input
                  type="text"
                  value={editUserCity}
                  onChange={(e) => setEditUserCity(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Reset Password (optional, leave blank to keep existing)
              </label>
              <input
                type="text"
                minLength={6}
                value={editUserPassword}
                onChange={(e) => setEditUserPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
              >
                Save User Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Configure Professional Billing / Currency / Location Modal */}
      {editingPro && payload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={handleSaveProConfig}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#0A1628]">
                  Configure {editingPro.businessName}
                </h3>
                <p className="text-xs text-slate-500">
                  Currency, flat platform reservation fee, allowed payment methods, gallery limit &amp; local address.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPro(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Studio Currency</label>
                <select
                  value={proCurrency}
                  onChange={(e) => setProCurrency(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm"
                >
                  {(payload.settings.supportedCurrencies ?? ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD']).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Flat Platform Fee / Reservation ({proCurrency})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={proFeeDollars}
                  onChange={(e) => setProFeeDollars(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Gallery Image Limit
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={proGalleryCap}
                  onChange={(e) => setProGalleryCap(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Average Wait Time (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={proWaitMins}
                  onChange={(e) => setProWaitMins(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Allowed Payment Methods
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {(payload.settings.availablePaymentMethods ?? ['card', 'wallet', 'cash', 'apple_pay']).map(
                  (pm) => {
                    const checked = proPaymentMethods.includes(pm);
                    return (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => {
                          setProPaymentMethods((prev) => {
                            if (prev.includes(pm)) {
                              return prev.length > 1 ? prev.filter((item) => item !== pm) : prev;
                            }
                            return [...prev, pm];
                          });
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize ${
                          checked
                            ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                            : 'border-slate-200 text-slate-500'
                        }`}
                      >
                        {pm.replace('_', ' ')} {checked ? '✓' : ''}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs font-semibold text-slate-600 mb-2">
                Assign Cascading Local Address (Country → State → District → Landmark)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <select
                  value={proCountry}
                  onChange={(e) => {
                    setProCountry(e.target.value);
                    setProState('');
                    setProDistrict('');
                    setProLandmark('');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select Country</option>
                  {proCountries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={proState}
                  onChange={(e) => {
                    setProState(e.target.value);
                    setProDistrict('');
                    setProLandmark('');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select State</option>
                  {proStates.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={proDistrict}
                  onChange={(e) => {
                    setProDistrict(e.target.value);
                    setProLandmark('');
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select District</option>
                  {proDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={proLandmark}
                  onChange={(e) => setProLandmark(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Select Landmark</option>
                  {proLandmarks.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPro(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
              >
                Save Professional Config
              </button>
            </div>
          </form>
        </div>
      )}
    </WorkspaceShell>
  );
}
