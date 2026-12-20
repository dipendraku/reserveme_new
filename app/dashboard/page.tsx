'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  Briefcase,
  CalendarCheck2,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Edit3,
  ImagePlus,
  LayoutDashboard,
  LocateFixed,
  MapPin,
  MessageCircle,
  MessageSquare,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { WorkspaceShell, type WorkspaceNavItem } from '@/components/dashboard/workspace-shell';
import { BookingQrCard } from '@/components/qr-code';
import { AccountSecurity } from '@/components/security/account-security';
import { fastFetch, mutateApi } from '@/lib/api-client';
import { downloadCsv } from '@/lib/csv';
import { makeMoneyFormatter } from '@/lib/currency';
import { formatDateLabel, formatDuration, formatTime12h } from '@/lib/format';
import type {
  BookingRecord,
  BookingStatus,
  CashCounterSession,
  ClientCrmRecord,
  CommissionCharge,
  LocalAddressEntry,
  ProfessionalProfile,
  ProviderCommissionConfig,
  ReviewRecord,
  ServedCountry,
  ServiceItem,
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
  cashCounter?: {
    active: CashCounterSession | null;
    recent: CashCounterSession[];
  };
  reviews: ReviewRecord[];
  categories: string[];
  localAddresses: LocalAddressEntry[];
  servedCountries: ServedCountry[];
  mapEnabled: boolean;
  maxVideos: number;
  /** Platform default currency, used only before the studio picks its own. */
  defaultCurrency: string;
  /** Currencies the studio may bill in (served markets + platform codes). */
  supportedCurrencies: string[];
  pricingConfig: {
    taxPercent: number;
    defaultPlatformFeeCents: number;
    maxGalleryImagesPerPro: number;
  };
  commission?: {
    config: ProviderCommissionConfig | null;
    charges: CommissionCharge[];
    totals: {
      dueCents: number;
      pendingCents: number;
      settledCents: number;
      collectedThisMonthCents: number;
    };
    paymentMethods: string[];
  };
}

interface QueueAlertSummary {
  customerName: string;
  queuePosition: number;
  estimatedWaitMinutes: number;
  emailSent: boolean;
  whatsappSent: boolean;
}

const PRESET_GALLERY_PHOTOS = [
  '/images/studio_detail_1.jpg',
  '/images/studio_detail_2.jpg',
  '/images/pro_avatar_elena.jpg',
  '/images/pro_avatar_marcus.jpg',
  '/images/pro_avatar_aria.jpg',
  '/images/pro_avatar_devon.jpg',
];

export default function ProfessionalDashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [payload, setPayload] = useState<ProfessionalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queueAlert, setQueueAlert] = useState<QueueAlertSummary | null>(null);

  // Appointments filters (including old/past reservations by status)
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'active' | 'past'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');

  // POS terminal state
  const [selectedCheckoutId, setSelectedCheckoutId] = useState<string | null>(null);
  const [checkoutMethod, setCheckoutMethod] = useState('card');
  const [checkoutStatus, setCheckoutStatus] = useState<BookingStatus>('completed');
  const [posAddServiceId, setPosAddServiceId] = useState('');
  const [posDiscountDraft, setPosDiscountDraft] = useState<{
    id: string;
    value: string;
  } | null>(null);
  const [posSplitMode, setPosSplitMode] = useState(false);
  const [posSplitRows, setPosSplitRows] = useState<Array<{ method: string; amount: string }>>([]);
  const [posTenderInput, setPosTenderInput] = useState('');

  // POS customer picker / quick customer form
  const [posCustomerPickerOpen, setPosCustomerPickerOpen] = useState(false);
  const [posCustomerSearch, setPosCustomerSearch] = useState('');
  const [posCustomerForm, setPosCustomerForm] = useState<{
    clientId?: string | null;
    lookupEmail?: string | null;
    name: string;
    email: string;
    phone: string;
  } | null>(null);

  // Cash counter state
  const [cashOpenFloat, setCashOpenFloat] = useState('');
  const [cashMoveType, setCashMoveType] = useState<'in' | 'out'>('in');
  const [cashMoveAmount, setCashMoveAmount] = useState('');
  const [cashMoveReason, setCashMoveReason] = useState('');
  const [cashCloseCount, setCashCloseCount] = useState('');
  const [cashCloseNotes, setCashCloseNotes] = useState('');
  const [cashBusy, setCashBusy] = useState(false);

  // Clients CRM controls
  const [clientSearch, setClientSearch] = useState('');
  const [clientForm, setClientForm] = useState<{
    clientId?: string | null;
    lookupEmail?: string | null;
    name: string;
    email: string;
    phone: string;
    notes: string;
  } | null>(null);

  // Service creation & editing
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServiceDuration, setNewServiceDuration] = useState('60');
  const [newServicePrice, setNewServicePrice] = useState('120');
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [editSrvName, setEditSrvName] = useState('');
  const [editSrvDesc, setEditSrvDesc] = useState('');
  const [editSrvDuration, setEditSrvDuration] = useState('60');
  const [editSrvPrice, setEditSrvPrice] = useState('100');

  // Reviews reply & edit state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);

  // Commission settlement state
  const [selectedCommissionIds, setSelectedCommissionIds] = useState<string[]>([]);
  const [commissionMethod, setCommissionMethod] = useState('cash');
  const [commissionReference, setCommissionReference] = useState('');

  // Weekly hours
  const [hoursDraft, setHoursDraft] = useState<WeeklySlot[]>([]);

  // Profile, GPS & Cascading Local Address state
  const [bizName, setBizName] = useState('');
  const [bizTagline, setBizTagline] = useState('');
  const [bizCategory, setBizCategory] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizAddress, setBizAddress] = useState('');
  const [bizCountry, setBizCountry] = useState('');
  const [bizState, setBizState] = useState('');
  const [bizDistrict, setBizDistrict] = useState('');
  const [bizLandmark, setBizLandmark] = useState('');
  const [bizWaitMins, setBizWaitMins] = useState('15');
  const [bizLat, setBizLat] = useState('');
  const [bizLng, setBizLng] = useState('');
  const [bizTaxEnabled, setBizTaxEnabled] = useState(true);
  const [bizCurrency, setBizCurrency] = useState('USD');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [bizDescription, setBizDescription] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const applyPayload = useCallback((data: ProfessionalPayload) => {
    setError(null);
    setPayload(data);
    setHoursDraft(data.provider.weeklyHours);
    setBizName(data.provider.businessName);
    setBizTagline(data.provider.tagline);
    setBizDescription(data.provider.description ?? '');
    setBizCategory(data.provider.category);
    setBizPhone(data.provider.phone);
    setBizAddress(data.provider.address);
    setBizCountry(data.provider.country || '');
    setBizState(data.provider.state || '');
    setBizDistrict(data.provider.district || '');
    setBizLandmark(data.provider.landmark || data.provider.neighborhood || '');
    setBizWaitMins(String(data.provider.averageWaitMinutes ?? 15));
    setBizLat(String(data.provider.latitude));
    setBizLng(String(data.provider.longitude));
    setBizTaxEnabled(data.provider.taxEnabled !== false);
    setBizCurrency(data.provider.currency || data.defaultCurrency || 'USD');
    if (data.provider.paymentMethods?.length > 0) {
      setCheckoutMethod((prev) =>
        data.provider.paymentMethods.includes(prev) ? prev : data.provider.paymentMethods[0]
      );
    }
    if (data.provider.services?.length > 0) {
      setPosAddServiceId((prev) =>
        data.provider.services.some((s) => s.id === prev) ? prev : data.provider.services[0].id
      );
    }
  }, []);

  const loadData = useCallback(
    async (force = false) => {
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
    },
    [applyPayload]
  );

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
    setTimeout(() => setNotice(null), 4500);
  };

  const runMutation = async <T = Record<string, unknown>>(
    body: unknown,
    successMsg?: string
  ): Promise<T | null> => {
    try {
      setError(null);
      const res = await mutateApi<T>('/api/dashboard/professional', 'POST', body, [
        '/api/dashboard/professional',
        '/api/professionals',
        '/api/dashboard/admin',
        '/api/dashboard/customer',
      ]);
      if (successMsg) showNotice(successMsg);
      await loadData(true);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
      return null;
    }
  };

  // Reset POS drafts/inputs whenever a different reservation is opened.
  const resetPosDrafts = () => {
    setPosDiscountDraft(null);
    setPosSplitMode(false);
    setPosSplitRows([]);
    setPosTenderInput('');
    setPosCustomerPickerOpen(false);
    setPosCustomerForm(null);
    setPosCustomerSearch('');
  };

  const openPosForBooking = (bookingId: string) => {
    resetPosDrafts();
    setSelectedCheckoutId(bookingId);
    setActiveTab('deliver');
  };

  const startService = async (bookingId: string) => {
    await runMutation(
      { action: 'start_service', bookingId },
      'Service started — client is in the chair.'
    );
  };

  const completeService = async (bookingId: string) => {
    const res = await runMutation(
      { action: 'complete_service', bookingId },
      'Service completed — collect payment in POS.'
    );
    if (res) {
      openPosForBooking(bookingId);
    }
  };

  const applyPosBilling = async (
    bookingId: string,
    body: { discountCents?: number; taxEnabled?: boolean }
  ) => {
    const res = await runMutation<{ booking?: BookingRecord }>(
      { action: 'pos_update_billing', bookingId, ...body },
      'Bill totals updated.'
    );
    if (res?.booking) {
      setPosDiscountDraft(null);
    }
  };

  const submitClientForm = async (
    form: {
      clientId?: string | null;
      lookupEmail?: string | null;
      name: string;
      email: string;
      phone: string;
      notes?: string;
    } | null,
    onSaved?: (client: { id?: string; name: string; email: string; phone: string }) => void
  ) => {
    if (!form) return;
    const isEdit = Boolean(form.clientId || form.lookupEmail);
    const res = await runMutation<{
      client?: { id: string; name: string; email: string; phone: string };
    }>(
      isEdit
        ? {
            action: 'update_provider_client',
            clientId: form.clientId ?? undefined,
            lookupEmail: form.lookupEmail ?? undefined,
            name: form.name,
            email: form.email,
            phone: form.phone,
            notes: form.notes ?? '',
          }
        : {
            action: 'create_provider_client',
            name: form.name,
            email: form.email,
            phone: form.phone,
            notes: form.notes ?? '',
          },
      isEdit ? 'Customer updated.' : 'Customer added.'
    );
    if (res?.client) onSaved?.(res.client);
  };

  const submitOpenCashCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    setCashBusy(true);
    try {
      const res = await runMutation(
        {
          action: 'open_cash_counter',
          openingFloatCents: Math.round(Number(cashOpenFloat || 0) * 100),
        },
        'Cash counter opened.'
      );
      if (res) setCashOpenFloat('');
    } finally {
      setCashBusy(false);
    }
  };

  const submitCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = Math.round(Number(cashMoveAmount || 0) * 100);
    if (!amountCents || amountCents <= 0) {
      setError('Enter a cash amount greater than zero.');
      return;
    }
    setCashBusy(true);
    try {
      const res = await runMutation(
        {
          action: 'cash_counter_movement',
          movementType: cashMoveType,
          amountCents,
          reason: cashMoveReason.trim(),
        },
        cashMoveType === 'in' ? 'Cash in recorded.' : 'Cash out recorded.'
      );
      if (res) {
        setCashMoveAmount('');
        setCashMoveReason('');
      }
    } finally {
      setCashBusy(false);
    }
  };

  const submitCloseCashCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    const closingCountedCents = Math.round(Number(cashCloseCount || 0) * 100);
    if (!cashCloseCount.trim() || !Number.isFinite(closingCountedCents) || closingCountedCents < 0) {
      setError('Enter the counted cash in the drawer before closing the counter.');
      return;
    }
    setCashBusy(true);
    try {
      const res = await runMutation(
        {
          action: 'close_cash_counter',
          closingCountedCents,
          notes: cashCloseNotes.trim(),
        },
        'Cash counter closed.'
      );
      if (res) {
        setCashCloseCount('');
        setCashCloseNotes('');
      }
    } finally {
      setCashBusy(false);
    }
  };

  const uploadFile = async (file: File): Promise<string> => {
    const body = new FormData();
    body.append('file', file);
    const res = await fetch('/api/uploads', { method: 'POST', body });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) throw new Error(data.error || 'Upload failed.');
    return data.url;
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setMediaError(null);
    setAvatarUploading(true);
    try {
      const url = await uploadFile(file);
      await runMutation({ action: 'update_avatar', avatarUrl: url }, 'Profile photo updated.');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to upload the photo.');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleCoverUpload = async (file: File | null) => {
    if (!file) return;
    setMediaError(null);
    setCoverUploading(true);
    try {
      const url = await uploadFile(file);
      await runMutation({ action: 'update_cover', coverUrl: url }, 'Cover photo updated.');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to upload the cover photo.');
    } finally {
      setCoverUploading(false);
    }
  };

  const handleVideoUpload = async (file: File | null) => {
    if (!file) return;
    setMediaError(null);
    setVideoUploading(true);
    try {
      const url = await uploadFile(file);
      await runMutation({ action: 'add_video', videoUrl: url }, 'Showcase video added.');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to upload the video.');
    } finally {
      setVideoUploading(false);
    }
  };

  const handleGetCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Geolocation is not supported in this browser.');
      return;
    }
    setGpsStatus('Fetching live GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setBizLat(String(lat));
        setBizLng(String(lng));
        setGpsStatus(`Locked GPS pin: ${lat}, ${lng}. Click Save Profile to update your map location.`);
      },
      (err) => {
        setGpsStatus(`Location access unavailable (${err.message}). You can enter coordinates manually.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const openEditService = (srv: ServiceItem) => {
    setEditingService(srv);
    setEditSrvName(srv.name);
    setEditSrvDesc(srv.description);
    setEditSrvDuration(String(srv.durationMin));
    setEditSrvPrice(String((srv.priceCents / 100).toFixed(2).replace(/\.00$/, '')));
  };

  const currency = payload?.provider.currency || 'USD';
  // The studio's own currency drives every figure: service rates, POS bills and
  // invoices are shown exactly as the provider entered them (no conversion).
  const displayCurrency = currency;
  const formatMoney = useMemo(() => makeMoneyFormatter(displayCurrency), [displayCurrency]);
  const navItems: WorkspaceNavItem[] = [
    { id: 'overview', label: 'Cockpit Overview', icon: LayoutDashboard },
    {
      id: 'appointments',
      label: 'Reservations & Queue',
      icon: CalendarCheck2,
      badgeCount: payload?.metrics.activeQueueCount,
    },
    {
      id: 'deliver',
      label: 'Point of Sale (POS)',
      icon: CreditCard,
      badgeCount: payload?.appointments.filter(
        (a) => a.status === 'pending' || a.status === 'confirmed' || a.status === 'checked_in'
      ).length,
    },
    {
      id: 'commission',
      label: 'Commission & Settlement',
      icon: Wallet,
      badgeCount: (payload?.commission?.charges ?? []).filter((c) => c.status === 'due').length,
    },
    {
      id: 'services',
      label: 'Services & Charges',
      icon: Briefcase,
      badgeCount: payload?.provider.services.length,
    },
    { id: 'availability', label: 'Availability Hours', icon: Clock },
    { id: 'clients', label: 'Clients CRM', icon: Users, badgeCount: payload?.clients.length },
    {
      id: 'reviews',
      label: 'Reviews & Replies',
      icon: MessageSquare,
      badgeCount: payload?.metrics.unrespondedReviews,
    },
    { id: 'profile', label: 'Profile, GPS & Gallery', icon: MapPin },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ];

  const filteredAppointments = useMemo(() => {
    const list = payload?.appointments ?? [];
    return list.filter((a) => {
      if (timelineFilter === 'active') {
        if (a.status !== 'pending' && a.status !== 'confirmed' && a.status !== 'checked_in') {
          return false;
        }
      } else if (timelineFilter === 'past') {
        if (a.status !== 'completed' && a.status !== 'cancelled') {
          return false;
        }
      }
      if (statusFilter !== 'all' && a.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [payload, timelineFilter, statusFilter]);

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

  const activeCashCounter = payload?.cashCounter?.active ?? null;
  const recentCashCounters = payload?.cashCounter?.recent ?? [];
  const paymentMethods =
    payload?.provider.paymentMethods && payload.provider.paymentMethods.length > 0
      ? payload.provider.paymentMethods
      : ['card', 'wallet', 'cash'];
  const serviceTaxPercent =
    payload?.provider.taxEnabled === false ? 0 : payload?.pricingConfig.taxPercent ?? 0;

  const summarizeCashCounter = (session: CashCounterSession) => {
    let cashIn = 0;
    let cashOut = 0;
    let cashSales = 0;
    for (const movement of session.movements ?? []) {
      if (movement.type === 'in') {
        cashIn += movement.amountCents;
        if (movement.bookingId) cashSales += movement.amountCents;
      } else {
        cashOut += movement.amountCents;
      }
    }
    return {
      cashSales,
      cashIn,
      cashOut,
      expectedCents: session.openingFloatCents + cashIn - cashOut,
    };
  };
  const activeCounterTotals = activeCashCounter ? summarizeCashCounter(activeCashCounter) : null;

  const maxChartRev = useMemo(() => {
    const vals = (payload?.sevenDaySeries ?? []).map((d) => d.revenueDollars);
    return Math.max(100, ...vals);
  }, [payload]);

  // Cascading local address options for Profile tab. Country options come from
  // the admin's served markets; local addresses supply the lower levels.
  const addrEntries = useMemo(() => payload?.localAddresses ?? [], [payload]);
  const servedCountries = useMemo(
    () => (payload?.servedCountries ?? []).filter((country) => country.enabled),
    [payload]
  );
  const countries = useMemo(
    () =>
      servedCountries.length > 0
        ? servedCountries.map((country) => country.name)
        : Array.from(new Set(addrEntries.map((a) => a.country))).sort(),
    [servedCountries, addrEntries]
  );
  const states = useMemo(
    () =>
      Array.from(
        new Set(addrEntries.filter((a) => !bizCountry || a.country === bizCountry).map((a) => a.state))
      ).sort(),
    [addrEntries, bizCountry]
  );
  const districts = useMemo(
    () =>
      Array.from(
        new Set(
          addrEntries
            .filter((a) => (!bizCountry || a.country === bizCountry) && (!bizState || a.state === bizState))
            .map((a) => a.district)
        )
      ).sort(),
    [addrEntries, bizCountry, bizState]
  );
  const landmarks = useMemo(
    () =>
      Array.from(
        new Set(
          addrEntries
            .filter(
              (a) =>
                (!bizCountry || a.country === bizCountry) &&
                (!bizState || a.state === bizState) &&
                (!bizDistrict || a.district === bizDistrict)
            )
            .map((a) => a.landmark)
        )
      ).sort(),
    [addrEntries, bizCountry, bizState, bizDistrict]
  );

  // POS billing helpers
  const posSubtotalCents = selectedDeliverable?.subtotalCents ?? 0;
  const posDiscountCents = selectedDeliverable?.discountCents ?? 0;
  const posTaxEnabled = selectedDeliverable?.taxEnabled ?? true;
  const posDiscountValue =
    selectedDeliverable && posDiscountDraft?.id === selectedDeliverable.id
      ? posDiscountDraft.value
      : posDiscountCents
        ? String(posDiscountCents / 100)
        : '';
  const posPlatformFeeCents = selectedDeliverable?.platformFeeCents ?? 0;
  const posTaxCents = selectedDeliverable?.taxCents ?? 0;
  const posTotalDueCents = selectedDeliverable?.priceCents ?? 0;
  const posSplitAllocatedCents = posSplitRows.reduce(
    (sum, row) => sum + Math.round(Number(row.amount || 0) * 100),
    0
  );
  const posSplitRemainingCents = posTotalDueCents - posSplitAllocatedCents;
  const posCashPortionCents = posSplitMode
    ? posSplitRows
        .filter((row) => row.method === 'cash')
        .reduce((sum, row) => sum + Math.round(Number(row.amount || 0) * 100), 0)
    : checkoutMethod === 'cash'
      ? posTotalDueCents
      : 0;
  const posTenderCents = posTenderInput.trim() ? Math.round(Number(posTenderInput) * 100) : 0;
  const posChangeDueCents =
    posCashPortionCents > 0 ? Math.max(0, posTenderCents - posCashPortionCents) : 0;
  const posClientQuery = posCustomerSearch.trim().toLowerCase();
  const posClientsFiltered = (payload?.clients ?? []).filter((client) => {
    if (!posClientQuery) return true;
    return [client.name, client.email, client.phone].join(' ').toLowerCase().includes(posClientQuery);
  });
  const crmClientsFiltered = (payload?.clients ?? []).filter((client) => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return true;
    return [client.name, client.email, client.phone, client.notes]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const assignPosCustomer = async (client: {
    clientId?: string | null;
    name: string;
    email: string;
    phone: string;
  }) => {
    if (!selectedDeliverable) return;
    const res = await runMutation(
      {
        action: 'pos_set_customer',
        bookingId: selectedDeliverable.id,
        clientId: client.clientId ?? undefined,
        name: client.name,
        email: client.email,
        phone: client.phone,
      },
      `Customer set to ${client.name}.`
    );
    if (res) {
      setPosCustomerPickerOpen(false);
      setPosCustomerForm(null);
      setPosCustomerSearch('');
    }
  };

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
                    ? 'Reservations paused (Red dot shown on Map).'
                    : 'Accepting reservations (Green dot shown on Map).'
                )
              }
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                payload.provider.bookingEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  payload.provider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                }`}
              />
              <span>{payload.provider.bookingEnabled ? 'Accepting Reservations' : 'Not Accepting'}</span>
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
      {queueAlert && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-[#0A1628]">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="size-4 shrink-0 text-[#0E63B0]" />
            <span>
              Auto-notified next customer <strong>{queueAlert.customerName}</strong> (Queue #
              {queueAlert.queuePosition}, ~{queueAlert.estimatedWaitMinutes} min wait) via{' '}
              {queueAlert.emailSent ? 'Email' : ''}
              {queueAlert.emailSent && queueAlert.whatsappSent ? ' & ' : ''}
              {queueAlert.whatsappSent ? 'WhatsApp' : ''}.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQueueAlert(null)}
            className="text-xs font-semibold text-[#0E63B0] hover:underline"
          >
            Dismiss
          </button>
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
                  <p className="text-xs font-medium text-slate-500">Settled Revenue ({displayCurrency})</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(payload.metrics.totalRevenueCents, currency)}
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
                  <p className="text-xs font-medium text-slate-500">Avg Wait / Rating</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                    {payload.provider.averageWaitMinutes}m · {payload.metrics.averageRating.toFixed(1)} ★
                  </p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">7-Day Scheduled Volume</h2>
                  <p className="text-xs text-slate-500">
                    Daily revenue ({displayCurrency}) &amp; appointment counts
                  </p>
                  <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-slate-100 pb-3">
                    {payload.sevenDaySeries.map((pt) => {
                      const heightPct = Math.max(8, Math.round((pt.revenueDollars / maxChartRev) * 100));
                      return (
                        <div key={pt.day} className="flex h-full flex-col items-center justify-end gap-2">
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatMoney(Math.round(pt.revenueDollars * 100), 'USD')}
                          </span>
                          <div
                            className="w-full max-w-[36px] rounded-t-md bg-[#0E63B0]/85 transition-all"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-xs font-medium text-slate-600">{pt.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Daily Studio Tasks</h2>
                  <div className="mt-4 divide-y divide-slate-100">
                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">Open Point of Sale (POS)</p>
                        <p className="text-xs text-slate-500">
                          {deliverableQueue.length} client{deliverableQueue.length === 1 ? '' : 's'} in active queue
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('deliver')}
                        className="rounded-lg bg-[#0E63B0] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Open POS
                      </button>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium text-[#0A1628]">Reply to client reviews</p>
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
                        <p className="text-sm font-medium text-[#0A1628]">GPS Location &amp; Gallery</p>
                        <p className="text-xs text-slate-500">
                          {payload.provider.galleryImages?.length ?? 0}/{payload.provider.maxGalleryImages ?? 6} photos ·{' '}
                          {payload.provider.latitude.toFixed(4)}, {payload.provider.longitude.toFixed(4)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628]"
                      >
                        Edit Studio
                      </button>
                    </div>
                  </div>
                </section>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Active Queue &amp; Service Workflow
                    </h2>
                    <p className="text-xs text-slate-500">
                      Start the service when the client is seated, mark it complete, then collect
                      payment in POS.
                    </p>
                  </div>
                  <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#0E63B0]">
                    {deliverableQueue.length} active
                  </span>
                </div>
                {deliverableQueue.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">
                    No active queued reservations right now.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {deliverableQueue.map((bk) => {
                      const started = Boolean(bk.serviceStartedAt);
                      const serviceDone = Boolean(bk.serviceCompletedAt);
                      return (
                        <div
                          key={bk.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0A1628]">
                              <span className="mr-2 font-mono text-xs text-[#0E63B0]">
                                #{bk.queueOrder || 1}
                              </span>
                              {bk.customerName}
                            </p>
                            <p className="text-xs text-slate-600">
                              {bk.serviceName} · {formatMoney(bk.priceCents, bk.currency || currency)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {serviceDone
                                ? 'Service complete — ready for POS billing'
                                : started
                                  ? 'In service (in chair)'
                                  : `Waiting · ${bk.status.replace('_', ' ')}`}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!started && (
                              <button
                                type="button"
                                onClick={() => void startService(bk.id)}
                                className="rounded-lg bg-[#0A1628] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                              >
                                Start Service
                              </button>
                            )}
                            {started && !serviceDone && (
                              <button
                                type="button"
                                onClick={() => void completeService(bk.id)}
                                className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0f766e]"
                              >
                                Service Complete
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPosForBooking(bk.id)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                            >
                              {serviceDone ? 'Go to POS' : 'Open in POS'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'appointments' && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A1628]">
                    Reservation Orders, Queue &amp; Past History
                  </h2>
                  <p className="text-xs text-slate-500">
                    Filter active or old reservations by status, adjust queue order, or jump straight to POS billing.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {(['all', 'active', 'past'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTimelineFilter(t)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                          timelineFilter === t ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {t === 'past' ? 'Old / Past' : t}
                      </button>
                    ))}
                  </div>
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
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Queue</th>
                      <th className="px-5 py-3">Client</th>
                      <th className="px-5 py-3">Service</th>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                      <th className="px-5 py-3 text-right">Workflow Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAppointments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                          No reservations match this status filter.
                        </td>
                      </tr>
                    ) : (
                      filteredAppointments.map((bk) => {
                        const isActive =
                          bk.status === 'pending' || bk.status === 'confirmed' || bk.status === 'checked_in';
                        return (
                          <tr key={bk.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              {isActive ? (
                                <div className="inline-flex items-center gap-1">
                                  <span className="rounded bg-sky-50 px-2 py-0.5 font-mono text-xs font-semibold text-[#0E63B0]">
                                    #{bk.queueOrder || 1}
                                  </span>
                                  <button
                                    type="button"
                                    title="Move up in queue"
                                    onClick={() =>
                                      void runMutation({
                                        action: 'reorder_queue',
                                        bookingId: bk.id,
                                        direction: 'up',
                                      })
                                    }
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0A1628]"
                                  >
                                    <ArrowUp className="size-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Move down in queue"
                                    onClick={() =>
                                      void runMutation({
                                        action: 'reorder_queue',
                                        bookingId: bk.id,
                                        direction: 'down',
                                      })
                                    }
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#0A1628]"
                                  >
                                    <ArrowDown className="size-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-[#0A1628]">{bk.customerName}</p>
                              <p className="text-xs text-slate-500">{bk.customerPhone}</p>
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
                              {formatMoney(bk.priceCents, bk.currency || currency)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                {isActive && (
                                  <button
                                    type="button"
                                    onClick={() => openPosForBooking(bk.id)}
                                    className="rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                  >
                                    Open in POS
                                  </button>
                                )}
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
                                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628]"
                                  >
                                    Confirm
                                  </button>
                                )}
                                {isActive && !bk.serviceStartedAt && (
                                  <button
                                    type="button"
                                    onClick={() => void startService(bk.id)}
                                    className="rounded-md bg-[#0A1628] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                                  >
                                    Start Service
                                  </button>
                                )}
                                {isActive && bk.serviceStartedAt && !bk.serviceCompletedAt && (
                                  <button
                                    type="button"
                                    onClick={() => void completeService(bk.id)}
                                    className="rounded-md bg-[#0D9488] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0f766e]"
                                  >
                                    Service Complete
                                  </button>
                                )}
                                {isActive && (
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
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'deliver' && (
            <>
              {/* Cash Counter */}
              <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                      <Banknote className="size-4 text-[#0E63B0]" />
                      <span>Cash Counter</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Open a counter for your shift to track cash sales, cash in/out movements and
                      the closing count.
                    </p>
                  </div>
                  {!activeCashCounter && (
                    <form
                      onSubmit={(e) => void submitOpenCashCounter(e)}
                      className="flex flex-wrap items-end gap-2"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Opening Float ({currency})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={cashOpenFloat}
                          onChange={(e) => setCashOpenFloat(e.target.value)}
                          placeholder="0.00"
                          className="mt-1 h-9 w-32 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={cashBusy}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0A1628] px-3.5 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60"
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>{cashBusy ? 'Opening…' : 'Open Cash Counter'}</span>
                      </button>
                    </form>
                  )}
                </div>

                {activeCashCounter && activeCounterTotals ? (
                  <div className="mt-4 space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Opened
                        </p>
                        <p className="mt-1 text-xs font-semibold text-[#0A1628]">
                          {new Date(activeCashCounter.openedAt).toLocaleString()}
                        </p>
                        <p className="text-[10px] text-slate-500">{activeCashCounter.openedBy}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Opening Float
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                          {formatMoney(activeCashCounter.openingFloatCents, currency)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Cash Sales
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                          {formatMoney(activeCounterTotals.cashSales, currency)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Cash In
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                          {formatMoney(activeCounterTotals.cashIn, currency)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Cash Out
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold text-red-700 tabular-nums">
                          {formatMoney(activeCounterTotals.cashOut, currency)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Expected in Drawer
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                          {formatMoney(activeCounterTotals.expectedCents, currency)}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-3 lg:grid-cols-2">
                      <form
                        onSubmit={(e) => void submitCashMovement(e)}
                        className="rounded-xl border border-slate-200 p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCashMoveType('in')}
                            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                              cashMoveType === 'in'
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            Cash In
                          </button>
                          <button
                            type="button"
                            onClick={() => setCashMoveType('out')}
                            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                              cashMoveType === 'out'
                                ? 'bg-red-600 text-white'
                                : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            Cash Out
                          </button>
                        </div>
                        <div className="grid grid-cols-[1fr_120px] gap-2">
                          <input
                            type="text"
                            value={cashMoveReason}
                            onChange={(e) => setCashMoveReason(e.target.value)}
                            placeholder="Reason (e.g. Petty cash, float top-up)"
                            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cashMoveAmount}
                            onChange={(e) => setCashMoveAmount(e.target.value)}
                            placeholder="Amount"
                            className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={cashBusy}
                          className="h-9 w-full rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60"
                        >
                          Record Cash {cashMoveType === 'in' ? 'In' : 'Out'}
                        </button>
                      </form>

                      <form
                        onSubmit={(e) => void submitCloseCashCounter(e)}
                        className="rounded-xl border border-slate-200 p-3.5 space-y-2.5"
                      >
                        <p className="text-xs font-semibold text-[#0A1628]">Close Cash Counter</p>
                        <div className="grid grid-cols-[1fr_140px] gap-2">
                          <input
                            type="text"
                            value={cashCloseNotes}
                            onChange={(e) => setCashCloseNotes(e.target.value)}
                            placeholder="Closing notes (optional)"
                            className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cashCloseCount}
                            onChange={(e) => setCashCloseCount(e.target.value)}
                            placeholder="Counted cash"
                            className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={cashBusy}
                          className="h-9 w-full rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          Close &amp; Reconcile
                        </button>
                        <p className="text-[11px] text-slate-500">
                          Expected in drawer:{' '}
                          <span className="font-mono font-semibold text-[#0A1628]">
                            {formatMoney(activeCounterTotals.expectedCents, currency)}
                          </span>{' '}
                          — the difference is calculated when you close.
                        </p>
                      </form>
                    </div>

                    {activeCashCounter.movements.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Counter Movements
                        </p>
                        <div className="mt-2 max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                          {[...activeCashCounter.movements]
                            .reverse()
                            .slice(0, 20)
                            .map((mv) => (
                              <div
                                key={mv.id}
                                className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                              >
                                <div>
                                  <span
                                    className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      mv.type === 'in'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-red-50 text-red-700'
                                    }`}
                                  >
                                    {mv.type === 'in' ? 'IN' : 'OUT'}
                                  </span>
                                  <span className="text-slate-700">{mv.reason}</span>
                                  <span className="ml-1.5 text-[10px] text-slate-400">
                                    {new Date(mv.createdAt).toLocaleTimeString()}
                                  </span>
                                </div>
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    mv.type === 'in' ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {mv.type === 'in' ? '+' : '−'}
                                  {formatMoney(mv.amountCents, currency)}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  recentCashCounters.filter((session) => session.status === 'closed').length > 0 && (
                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Recent Closed Counters
                      </p>
                      {recentCashCounters
                        .filter((session) => session.status === 'closed')
                        .slice(0, 3)
                        .map((session) => {
                          const summary = summarizeCashCounter(session);
                          const counted = session.closingCountedCents ?? 0;
                          const difference = counted - summary.expectedCents;
                          return (
                            <div
                              key={session.id}
                              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-2 text-xs"
                            >
                              <span className="text-slate-600">
                                {new Date(session.closedAt || session.openedAt).toLocaleString()} ·{' '}
                                {session.closedBy}
                              </span>
                              <span className="font-mono tabular-nums text-slate-600">
                                Expected {formatMoney(summary.expectedCents, currency)} · Counted{' '}
                                {formatMoney(counted, currency)} ·{' '}
                                <span
                                  className={`font-semibold ${
                                    difference === 0
                                      ? 'text-emerald-700'
                                      : difference > 0
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                  }`}
                                >
                                  {difference === 0
                                    ? 'Balanced'
                                    : `${difference > 0 ? 'Over' : 'Short'} ${formatMoney(Math.abs(difference), currency)}`}
                                </span>
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  )
                )}
              </section>

              <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
                {/* Left: Active Queued Reservations */}
                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Active Reservation Queue</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Select an ongoing reservation to modify services in Point of Sale and collect payment.
                  </p>
                  {deliverableQueue.length === 0 ? (
                    <p className="mt-4 text-sm text-slate-500">
                      All scheduled appointments have been delivered.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {deliverableQueue.map((bk) => {
                        const active = selectedDeliverable?.id === bk.id;
                        const started = Boolean(bk.serviceStartedAt);
                        const serviceDone = Boolean(bk.serviceCompletedAt);
                        return (
                          <div
                            key={bk.id}
                            className={`rounded-xl border p-4 text-left transition-colors ${
                              active
                                ? 'border-[#0E63B0] bg-sky-50/60'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => openPosForBooking(bk.id)}
                              className="flex w-full items-center justify-between gap-3 text-left"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#0A1628]">
                                  <span className="mr-2 font-mono text-xs text-[#0E63B0]">
                                    #{bk.queueOrder || 1}
                                  </span>
                                  {bk.customerName}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-slate-600">
                                  {bk.serviceName}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                  {formatDateLabel(bk.date)} at {formatTime12h(bk.time)} ·{' '}
                                  <span className="capitalize">
                                    {serviceDone
                                      ? 'service complete'
                                      : started
                                        ? 'in service'
                                        : bk.status.replace('_', ' ')}
                                  </span>{' '}
                                  · ~{bk.queueMinutes}m wait
                                </p>
                              </div>
                              <span className="shrink-0 font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                                {formatMoney(bk.priceCents, bk.currency || currency)}
                              </span>
                            </button>
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {!started && (
                                <button
                                  type="button"
                                  onClick={() => void startService(bk.id)}
                                  className="rounded-lg bg-[#0A1628] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                                >
                                  Start Service
                                </button>
                              )}
                              {started && !serviceDone && (
                                <button
                                  type="button"
                                  onClick={() => void completeService(bk.id)}
                                  className="rounded-lg bg-[#0D9488] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0f766e]"
                                >
                                  Service Complete
                                </button>
                              )}
                              {serviceDone && (
                                <span className="inline-flex items-center rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                                  Ready for billing
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Right: Dedicated Point of Sale Terminal */}
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Point of Sale (POS) &amp; Queue Alert Checkout
                    </h2>
                    <p className="text-xs text-slate-500">
                      Add/remove services to adjust billing, pick payment method, and notify the next queued customer automatically.
                    </p>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-[#0A1628]">
                    Billed in {currency} · rate as entered
                  </span>
                </div>

                {selectedDeliverable ? (
                  <div className="mt-4 space-y-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3.5 text-xs">
                        <div>
                          <p className="font-semibold text-[#0A1628]">
                            {selectedDeliverable.customerName}
                          </p>
                          <p className="text-slate-500">
                            {selectedDeliverable.customerEmail} · {selectedDeliverable.customerPhone}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-white px-2 py-1 font-semibold capitalize text-[#0E63B0] border border-slate-200">
                            {selectedDeliverable.status.replace('_', ' ')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPosCustomerPickerOpen((prev) => !prev);
                              setPosCustomerForm(null);
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-100"
                          >
                            {posCustomerPickerOpen ? 'Close' : 'Change / New Customer'}
                          </button>
                        </div>
                      </div>

                      {posCustomerPickerOpen && (
                        <div className="rounded-xl border border-slate-200 p-3.5 space-y-3 text-xs">
                          {posCustomerForm ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const form = posCustomerForm;
                                void submitClientForm(form, async (client) => {
                                  if (!client.id) return;
                                  await assignPosCustomer({
                                    clientId: client.id,
                                    name: client.name,
                                    email: client.email,
                                    phone: client.phone,
                                  });
                                });
                              }}
                              className="space-y-2.5"
                            >
                              <p className="font-semibold text-[#0A1628]">
                                {posCustomerForm.clientId || posCustomerForm.lookupEmail
                                  ? 'Edit Customer'
                                  : 'New Customer'}
                              </p>
                              <div className="grid gap-2 sm:grid-cols-3">
                                <input
                                  required
                                  type="text"
                                  placeholder="Name"
                                  value={posCustomerForm.name}
                                  onChange={(e) =>
                                    setPosCustomerForm({ ...posCustomerForm, name: e.target.value })
                                  }
                                  className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                                />
                                <input
                                  required
                                  type="email"
                                  placeholder="Email"
                                  value={posCustomerForm.email}
                                  onChange={(e) =>
                                    setPosCustomerForm({ ...posCustomerForm, email: e.target.value })
                                  }
                                  className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                                />
                                <input
                                  type="text"
                                  placeholder="Phone"
                                  value={posCustomerForm.phone}
                                  onChange={(e) =>
                                    setPosCustomerForm({ ...posCustomerForm, phone: e.target.value })
                                  }
                                  className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                                />
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  className="h-8 rounded-lg bg-[#0E63B0] px-3 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                >
                                  Save &amp; use customer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPosCustomerForm(null)}
                                  className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="relative min-w-[180px] flex-1">
                                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                                  <input
                                    type="search"
                                    value={posCustomerSearch}
                                    onChange={(e) => setPosCustomerSearch(e.target.value)}
                                    placeholder="Search customers by name, email or phone…"
                                    className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2.5 text-xs"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPosCustomerForm({ name: '', email: '', phone: '' })
                                  }
                                  className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                                >
                                  <UserPlus className="size-3.5" />
                                  <span>New Customer</span>
                                </button>
                              </div>
                              <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                                {posClientsFiltered.length === 0 && (
                                  <p className="px-3 py-3 text-slate-500">
                                    No customers match your search.
                                  </p>
                                )}
                                {posClientsFiltered.slice(0, 20).map((client) => (
                                  <div
                                    key={client.id}
                                    className="flex items-center justify-between gap-2 px-3 py-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[#0A1628]">{client.name}</p>
                                      <p className="truncate text-slate-500">
                                        {client.email}
                                        {client.phone ? ` · ${client.phone}` : ''}
                                      </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void assignPosCustomer({
                                            clientId: client.clientId ?? null,
                                            name: client.name,
                                            email: client.email,
                                            phone: client.phone,
                                          })
                                        }
                                        className="rounded-md bg-[#0E63B0] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                                      >
                                        Use
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPosCustomerForm({
                                            clientId: client.clientId ?? null,
                                            lookupEmail: client.email,
                                            name: client.name,
                                            email: client.email,
                                            phone: client.phone,
                                          })
                                        }
                                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                                      >
                                        Edit
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Itemized Services on Bill */}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Bill Line Items
                      </p>
                      <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {(selectedDeliverable.lineItems?.length
                          ? selectedDeliverable.lineItems
                          : [
                              {
                                serviceId: selectedDeliverable.serviceId,
                                name: selectedDeliverable.serviceName,
                                durationMin: selectedDeliverable.durationMin,
                                priceCents:
                                  selectedDeliverable.subtotalCents || selectedDeliverable.priceCents,
                                quantity: 1,
                              },
                            ]
                        ).map((item) => (
                          <div
                            key={item.serviceId}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-[#0A1628]">
                                {item.name}{' '}
                                {item.quantity > 1 && (
                                  <span className="font-mono text-[#0E63B0]">×{item.quantity}</span>
                                )}
                              </p>
                              <p className="text-slate-500">
                                {formatDuration(item.durationMin)} ·{' '}
                                {formatMoney(item.priceCents, selectedDeliverable.currency || currency)} each
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="mr-2 font-mono font-semibold text-[#0A1628] tabular-nums">
                                {formatMoney(
                                  item.priceCents * item.quantity,
                                  selectedDeliverable.currency || currency
                                )}
                              </span>
                              <button
                                type="button"
                                title="Remove / decrement item"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'pos_remove_service',
                                      bookingId: selectedDeliverable.id,
                                      serviceId: item.serviceId,
                                    },
                                    'Removed service from POS bill.'
                                  )
                                }
                                className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-red-200 hover:text-red-600"
                              >
                                <Minus className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Increment item"
                                onClick={() =>
                                  void runMutation(
                                    {
                                      action: 'pos_add_service',
                                      bookingId: selectedDeliverable.id,
                                      serviceId: item.serviceId,
                                    },
                                    'Added quantity to POS bill.'
                                  )
                                }
                                className="inline-flex size-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-[#0E63B0] hover:text-[#0E63B0]"
                              >
                                <Plus className="size-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Add Extra Service onto ongoing reservation */}
                      <div className="mt-3 flex gap-2">
                        <select
                          value={posAddServiceId}
                          onChange={(e) => setPosAddServiceId(e.target.value)}
                          className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                        >
                          {payload.provider.services.map((srv) => (
                            <option key={srv.id} value={srv.id}>
                              {srv.name} ({formatMoney(srv.priceCents, currency)})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (!posAddServiceId) return;
                            void runMutation(
                              {
                                action: 'pos_add_service',
                                bookingId: selectedDeliverable.id,
                                serviceId: posAddServiceId,
                              },
                              'Service added to POS bill.'
                            );
                          }}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                        >
                          <Plus className="size-3.5" />
                          <span>Add to Bill</span>
                        </button>
                      </div>
                    </div>

                    {/* Discount & Tax */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200 p-3.5">
                        <label className="block text-xs font-semibold text-slate-600">
                          Discount ({currency})
                        </label>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={posDiscountValue}
                            onChange={(e) =>
                              setPosDiscountDraft({
                                id: selectedDeliverable.id,
                                value: e.target.value,
                              })
                            }
                            placeholder="0.00"
                            className="h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              void applyPosBilling(selectedDeliverable.id, {
                                discountCents: Math.round(Number(posDiscountValue || 0) * 100),
                                taxEnabled: posTaxEnabled,
                              })
                            }
                            className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3.5">
                        <label className="block text-xs font-semibold text-slate-600">Tax</label>
                        <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={posTaxEnabled}
                            onChange={(e) => {
                              const next = e.target.checked;
                              void applyPosBilling(selectedDeliverable.id, {
                                discountCents: Math.round(Number(posDiscountValue || 0) * 100),
                                taxEnabled: next,
                              });
                            }}
                          />
                          Apply tax ({serviceTaxPercent}%) to this bill
                        </label>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Tax is calculated on the discounted subtotal.
                        </p>
                      </div>
                    </div>

                    {/* Totals breakdown */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600">
                        <span>Services Subtotal</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(posSubtotalCents, selectedDeliverable.currency || currency)}
                        </span>
                      </div>
                      {posDiscountCents > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>Discount</span>
                          <span className="font-mono tabular-nums">
                            −{formatMoney(posDiscountCents, selectedDeliverable.currency || currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-600">
                        <span>Flat Platform Charge</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(posPlatformFeeCents, selectedDeliverable.currency || currency)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Tax ({posTaxEnabled ? serviceTaxPercent : 0}%)</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(posTaxCents, selectedDeliverable.currency || currency)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-[#0A1628]">
                        <span>Total Due</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(posTotalDueCents, selectedDeliverable.currency || currency)}
                        </span>
                      </div>
                    </div>

                    {/* Payment Methods: single or split, tender & status */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-600">
                          Payment Method
                        </label>
                        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                          <button
                            type="button"
                            onClick={() => setPosSplitMode(false)}
                            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                              !posSplitMode ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                            }`}
                          >
                            Single
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPosSplitMode(true);
                              setPosSplitRows((prev) =>
                                prev.length > 0
                                  ? prev
                                  : [
                                      {
                                        method: checkoutMethod,
                                        amount: (posTotalDueCents / 100).toFixed(2),
                                      },
                                      {
                                        method:
                                          checkoutMethod === 'cash'
                                            ? paymentMethods[0] ?? 'card'
                                            : 'cash',
                                        amount: '',
                                      },
                                    ]
                              );
                            }}
                            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                              posSplitMode ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
                            }`}
                          >
                            Split Payment
                          </button>
                        </div>
                      </div>

                      {!posSplitMode ? (
                        <div className="flex flex-wrap gap-1.5">
                          {paymentMethods.map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => setCheckoutMethod(method)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize ${
                                checkoutMethod === method
                                  ? 'border-[#0E63B0] bg-sky-50 text-[#0E63B0]'
                                  : 'border-slate-200 text-slate-600'
                              }`}
                            >
                              {method.replace('_', ' ')}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                          {posSplitRows.map((row, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <select
                                value={row.method}
                                onChange={(e) =>
                                  setPosSplitRows((rows) =>
                                    rows.map((item, i) =>
                                      i === idx ? { ...item, method: e.target.value } : item
                                    )
                                  )
                                }
                                className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs capitalize"
                              >
                                {paymentMethods.map((method) => (
                                  <option key={method} value={method}>
                                    {method.replace('_', ' ')}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.amount}
                                onChange={(e) =>
                                  setPosSplitRows((rows) =>
                                    rows.map((item, i) =>
                                      i === idx ? { ...item, amount: e.target.value } : item
                                    )
                                  )
                                }
                                placeholder="Amount"
                                className="h-9 w-28 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                              />
                              <button
                                type="button"
                                title="Remove payment row"
                                onClick={() =>
                                  setPosSplitRows((rows) => rows.filter((_, i) => i !== idx))
                                }
                                className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:text-red-600"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          ))}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                setPosSplitRows((rows) => [
                                  ...rows,
                                  { method: paymentMethods[0] ?? 'cash', amount: '' },
                                ])
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-[#0A1628] hover:bg-slate-50"
                            >
                              <Plus className="size-3" />
                              <span>Add payment row</span>
                            </button>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                posSplitRemainingCents === 0
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {posSplitRemainingCents === 0
                                ? 'Fully allocated'
                                : posSplitRemainingCents > 0
                                  ? `Remaining ${formatMoney(posSplitRemainingCents, currency)}`
                                  : `Over by ${formatMoney(Math.abs(posSplitRemainingCents), currency)}`}
                            </span>
                          </div>
                        </div>
                      )}

                      {posCashPortionCents > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                          <label className="block font-semibold text-slate-600">
                            Tender Amount — Cash ({currency})
                          </label>
                          <div className="mt-1.5 flex flex-wrap items-center gap-3">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={posTenderInput}
                              onChange={(e) => setPosTenderInput(e.target.value)}
                              placeholder={(posCashPortionCents / 100).toFixed(2)}
                              className="h-9 w-36 rounded-lg border border-slate-200 px-2.5 font-mono text-xs"
                            />
                            <span className="font-mono font-semibold text-[#0A1628] tabular-nums">
                              Cash due {formatMoney(posCashPortionCents, currency)}
                            </span>
                            {posTenderCents >= posCashPortionCents && (
                              <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                                Change {formatMoney(posChangeDueCents, currency)}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600">
                            Completion Status
                          </label>
                          <select
                            value={checkoutStatus}
                            onChange={(e) => setCheckoutStatus(e.target.value as BookingStatus)}
                            className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                          >
                            <option value="completed">Completed &amp; Paid</option>
                            <option value="checked_in">Checked In (In Chair)</option>
                          </select>
                        </div>
                        <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500">
                          {activeCashCounter
                            ? 'Cash counter open — cash payments are tallied automatically.'
                            : 'No cash counter is open. Open one above to track cash sales.'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        if (posSplitMode) {
                          if (posSplitRemainingCents !== 0) {
                            setError(
                              posSplitRemainingCents > 0
                                ? `Split payments are short by ${formatMoney(posSplitRemainingCents, currency)}.`
                                : `Split payments exceed the total due by ${formatMoney(Math.abs(posSplitRemainingCents), currency)}.`
                            );
                            return;
                          }
                        }
                        if (
                          posCashPortionCents > 0 &&
                          posTenderInput.trim() !== '' &&
                          posTenderCents < posCashPortionCents
                        ) {
                          setError(
                            `Cash tendered is less than the cash due (${formatMoney(posCashPortionCents, currency)}).`
                          );
                          return;
                        }
                        const payments = posSplitMode
                          ? posSplitRows
                              .map((row) => ({
                                method: row.method,
                                amountCents: Math.round(Number(row.amount || 0) * 100),
                              }))
                              .filter((row) => row.amountCents > 0)
                          : undefined;
                        const res = await runMutation<{
                          queueNotification?: {
                            notifiedBooking: BookingRecord | null;
                            queuePosition: number;
                            estimatedWaitMinutes: number;
                            emailSent: boolean;
                            whatsappSent: boolean;
                          };
                          message?: string;
                        }>(
                          {
                            action: 'pos_complete_checkout',
                            bookingId: selectedDeliverable.id,
                            paymentMethod: checkoutMethod,
                            status: checkoutStatus,
                            payments,
                            tenderCents:
                              posCashPortionCents > 0 && posTenderInput.trim() !== ''
                                ? posTenderCents
                                : undefined,
                          },
                          'Billing completed!'
                        );
                        if (res) {
                          resetPosDrafts();
                        }
                        if (res?.queueNotification?.notifiedBooking) {
                          setQueueAlert({
                            customerName: res.queueNotification.notifiedBooking.customerName,
                            queuePosition: res.queueNotification.queuePosition,
                            estimatedWaitMinutes: res.queueNotification.estimatedWaitMinutes,
                            emailSent: res.queueNotification.emailSent,
                            whatsappSent: res.queueNotification.whatsappSent,
                          });
                        }
                      }}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-4 text-sm font-semibold text-white hover:bg-[#0f766e]"
                    >
                      <CheckCircle2 className="size-4" />
                      <span>Complete Billing &amp; Notify Next Queue</span>
                    </button>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">
                    Select an ongoing reservation from the queue to open POS billing.
                  </p>
                )}
                </section>
              </div>
            </>
          )}

          {activeTab === 'commission' && (() => {
            const commission = payload.commission;
            const config = commission?.config ?? null;
            const charges = commission?.charges ?? [];
            const totals = commission?.totals ?? {
              dueCents: 0,
              pendingCents: 0,
              settledCents: 0,
              collectedThisMonthCents: 0,
            };
            const dueCharges = charges.filter((charge) => charge.status === 'due');
            const history = charges.filter((charge) => charge.status !== 'due');
            const methods = commission?.paymentMethods?.length
              ? commission.paymentMethods
              : ['cash', 'card', 'bank'];

            const toggleCharge = (id: string) => {
              setSelectedCommissionIds((previous) =>
                previous.includes(id) ? previous.filter((x) => x !== id) : [...previous, id]
              );
            };

            const selectedTotal = dueCharges
              .filter((charge) => selectedCommissionIds.includes(charge.id))
              .reduce((sum, charge) => sum + charge.amountCents, 0);

            return (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                    <p className="text-xs font-medium text-amber-700">Due to ReserveMe</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-amber-900 tabular-nums">
                      {formatMoney(totals.dueCents, currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50 p-5">
                    <p className="text-xs font-medium text-sky-700">Awaiting confirmation</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-sky-900 tabular-nums">
                      {formatMoney(totals.pendingCents, currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-500">Settled (lifetime)</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#0A1628] tabular-nums">
                      {formatMoney(totals.settledCents, currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-500">Collected this month</p>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#0D9488] tabular-nums">
                      {formatMoney(totals.collectedThisMonthCents, currency)}
                    </p>
                  </div>
                </div>

                <section className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-[#0A1628]">Your Platform Plan</h2>
                  {config ? (
                    <div className="mt-3 grid gap-4 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-slate-500">Billing model</p>
                        <p className="mt-0.5 text-sm font-semibold text-[#0A1628]">
                          {config.model === 'monthly_rental'
                            ? 'Monthly platform rental'
                            : 'Commission per reservation'}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Rate</p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#0A1628]">
                          {config.model === 'monthly_rental'
                            ? `${formatMoney(config.monthlyFeeCents, config.currency)} / month`
                            : config.percentBps > 0
                              ? `${(config.percentBps / 100).toFixed(config.percentBps % 100 === 0 ? 0 : 2)}% of each completed booking`
                              : `${formatMoney(config.perReservationFeeCents, config.currency)} per reservation`}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Status</p>
                        <p className="mt-0.5 text-sm font-semibold text-[#0D9488]">
                          {config.active ? 'Active' : 'Paused'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">
                      No commission plan assigned yet. Contact the platform administrator.
                    </p>
                  )}
                </section>

                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                    <div>
                      <h2 className="text-base font-semibold text-[#0A1628]">
                        Outstanding Commission
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Select charges and declare a payment to ReserveMe. Admin confirms receipt.
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                      {dueCharges.length} due
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="w-10 px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label="Select all due charges"
                              checked={
                                dueCharges.length > 0 &&
                                selectedCommissionIds.length === dueCharges.length
                              }
                              onChange={(e) =>
                                setSelectedCommissionIds(
                                  e.target.checked ? dueCharges.map((c) => c.id) : []
                                )
                              }
                            />
                          </th>
                          <th className="px-4 py-3">Charge</th>
                          <th className="px-4 py-3">Type</th>
                          <th className="px-4 py-3">Created</th>
                          <th className="px-4 py-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dueCharges.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                              All settled — no outstanding commission. 🎉
                            </td>
                          </tr>
                        )}
                        {dueCharges.map((charge) => (
                          <tr key={charge.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                aria-label={`Select ${charge.description}`}
                                checked={selectedCommissionIds.includes(charge.id)}
                                onChange={() => toggleCharge(charge.id)}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#0A1628]">{charge.description}</p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {charge.periodKey}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs capitalize text-slate-600">
                              {charge.type.replace('_', ' ')}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500">
                              {new Date(charge.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-sm font-semibold tabular-nums text-[#0A1628]">
                              {formatMoney(charge.amountCents, charge.currency || currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {dueCharges.length > 0 && (
                    <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 bg-slate-50 p-5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">
                          Payment method
                        </label>
                        <select
                          value={commissionMethod}
                          onChange={(e) => setCommissionMethod(e.target.value)}
                          className="mt-1 h-10 w-44 rounded-lg border border-slate-200 bg-white px-2.5 text-sm capitalize"
                        >
                          {methods.map((method) => (
                            <option key={method} value={method}>
                              {method.replace('_', ' ')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="min-w-48 flex-1">
                        <label className="block text-xs font-semibold text-slate-600">
                          Reference / note (optional)
                        </label>
                        <input
                          type="text"
                          value={commissionReference}
                          onChange={(e) => setCommissionReference(e.target.value)}
                          placeholder="Transaction ID or note"
                          className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={selectedCommissionIds.length === 0}
                        onClick={async () => {
                          const res = await runMutation<{ message?: string }>({
                            action: 'request_commission_payment',
                            chargeIds: selectedCommissionIds,
                            paymentMethod: commissionMethod,
                            paymentReference: commissionReference,
                          });
                          if (res) {
                            setSelectedCommissionIds([]);
                            setCommissionReference('');
                          }
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-3.5" />
                        <span>
                          Declare Payment
                          {selectedTotal > 0 ? ` (${formatMoney(selectedTotal, currency)})` : ''}
                        </span>
                      </button>
                    </div>
                  )}
                </section>

                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Settlements &amp; History
                    </h2>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsv(
                          `commission-${payload.provider.id}`,
                          [
                            { header: 'Description', value: (c) => c.description },
                            { header: 'Type', value: (c) => c.type },
                            { header: 'Period', value: (c) => c.periodKey },
                            { header: 'Amount', value: (c) => (c.amountCents / 100).toFixed(2) },
                            { header: 'Currency', value: (c) => c.currency },
                            { header: 'Status', value: (c) => c.status },
                            { header: 'Method', value: (c) => c.paymentMethod ?? '' },
                            { header: 'Created', value: (c) => c.createdAt },
                            { header: 'Settled', value: (c) => c.settledAt ?? '' },
                          ],
                          charges
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> Export CSV
                    </button>
                  </div>
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Charge</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Method</th>
                          <th className="px-4 py-3">Declared</th>
                          <th className="px-4 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {history.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                              No settlement history yet.
                            </td>
                          </tr>
                        )}
                        {history.map((charge) => (
                          <tr key={charge.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#0A1628]">{charge.description}</p>
                              <p className="font-mono text-[11px] text-slate-400">
                                {charge.periodKey}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">
                              {formatMoney(charge.amountCents, charge.currency || currency)}
                            </td>
                            <td className="px-4 py-3 text-xs capitalize text-slate-600">
                              {(charge.paymentMethod ?? '—').replace('_', ' ')}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500">
                              {charge.paidAt ? new Date(charge.paidAt).toLocaleDateString() : '—'}
                            </td>
                            <td className="px-4 py-3 text-right text-xs font-semibold">
                              <span
                                className={
                                  charge.status === 'settled'
                                    ? 'text-[#0D9488]'
                                    : 'text-amber-600'
                                }
                              >
                                {charge.status === 'pending_confirmation'
                                  ? 'Awaiting admin'
                                  : charge.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            );
          })()}

          {activeTab === 'services' && (
            <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-[#0A1628]">
                  Service Catalog &amp; Charges ({currency} provider currency)
                </h2>
                <div className="mt-4 divide-y divide-slate-100">
                  {payload.provider.services.map((srv) => (
                    <div key={srv.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-sm font-semibold text-[#0A1628]">{srv.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{srv.description}</p>
                        <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                          {formatDuration(srv.durationMin)} · {formatMoney(srv.priceCents, currency)} ·{' '}
                          {srv.active ? 'Visible on Map' : 'Hidden'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditService(srv)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#0E63B0] hover:bg-sky-50"
                        >
                          <Edit3 className="size-3" />
                          <span>Edit Charge</span>
                        </button>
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
                  ).then((res) => {
                    if (res) {
                      setNewServiceName('');
                      setNewServiceDesc('');
                    }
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
                    <label className="block text-xs font-semibold text-slate-600">
                      Price ({currency} provider currency)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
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
              <div className="space-y-4 border-b border-slate-200 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Clients Directory</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Manage your customers — add new ones, edit contact details, and search by
                      name, email or phone.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setClientForm({ name: '', email: '', phone: '', notes: '' })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                  >
                    <UserPlus className="size-3.5" />
                    <span>Add Customer</span>
                  </button>
                </div>
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Search customers by name, email or phone…"
                    aria-label="Search customers"
                    className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
                  />
                </div>
                {clientForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = clientForm;
                      void submitClientForm(form, () => setClientForm(null));
                    }}
                    className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#0A1628]">
                        {clientForm.clientId || clientForm.lookupEmail
                          ? 'Edit Customer'
                          : 'Add New Customer'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setClientForm(null)}
                        aria-label="Close customer form"
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      <input
                        required
                        type="text"
                        placeholder="Name"
                        value={clientForm.name}
                        onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                      />
                      <input
                        required
                        type="email"
                        placeholder="Email"
                        value={clientForm.email}
                        onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Phone"
                        value={clientForm.phone}
                        onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Notes (optional)"
                        value={clientForm.notes}
                        onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setClientForm(null)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                      >
                        {clientForm.clientId || clientForm.lookupEmail
                          ? 'Save Changes'
                          : 'Add Customer'}
                      </button>
                    </div>
                  </form>
                )}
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
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {crmClientsFiltered.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                          No customers match your search.
                        </td>
                      </tr>
                    )}
                    {crmClientsFiltered.map((c) => (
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
                          {formatMoney(c.totalSpentCents, currency)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {c.lastVisitDate ? formatDateLabel(c.lastVisitDate) : '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setClientForm({
                                clientId: c.clientId ?? null,
                                lookupEmail: c.email,
                                name: c.name,
                                email: c.email,
                                phone: c.phone,
                                notes: c.notes,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                          >
                            <Edit3 className="size-3" />
                            <span>Edit</span>
                          </button>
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
              {payload.reviews.map((rev) => {
                const isEditing = editingReplyId === rev.id || !rev.reply;
                return (
                  <div key={rev.id} className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-[#0A1628]">
                        {rev.customerName} ·{' '}
                        <span className="font-normal text-slate-500">{rev.serviceName}</span>
                      </p>
                      <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                        {rev.rating}.0 ★
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{rev.comment}</p>
                    {rev.reply && editingReplyId !== rev.id ? (
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        <p>
                          <strong>Your Reply:</strong> {rev.reply}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReplyId(rev.id);
                            setReplyDrafts((prev) => ({ ...prev, [rev.id]: rev.reply }));
                          }}
                          className="shrink-0 font-semibold text-[#0E63B0] hover:underline"
                        >
                          Edit Reply
                        </button>
                      </div>
                    ) : isEditing ? (
                      <div className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={replyDrafts[rev.id] ?? rev.reply ?? ''}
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
                                reply: replyDrafts[rev.id] ?? rev.reply ?? '',
                              },
                              'Reply published to public profile.'
                            ).then((res) => {
                              if (res) setEditingReplyId(null);
                            })
                          }
                          className="h-9 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white"
                        >
                          {rev.reply ? 'Update Reply' : 'Post Reply'}
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'security' && (
            <div className="mx-auto max-w-3xl">
              <AccountSecurity />
              <p className="mt-3 text-center text-xs text-slate-500">
                Password and two-step authentication changes apply the next time you sign in.
              </p>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runMutation(
                    {
                      action: 'update_profile',
                      businessName: bizName,
                      tagline: bizTagline,
                      descriptionText: bizDescription,
                      category: bizCategory,
                      phone: bizPhone,
                      address: bizAddress,
                      country: bizCountry || undefined,
                      state: bizState || undefined,
                      district: bizDistrict || undefined,
                      landmark: bizLandmark || undefined,
                      neighborhood: bizLandmark || undefined,
                      averageWaitMinutes: Number(bizWaitMins || 15),
                      latitude: Number(bizLat),
                      longitude: Number(bizLng),
                      taxEnabled: bizTaxEnabled,
                      currency: bizCurrency,
                    },
                    'Business profile & live GPS map pin updated.'
                  );
                }}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
              >
                <div className="relative h-40 w-full overflow-hidden rounded-xl border border-slate-200 bg-[#0A1628]">
                  <img
                    src={payload.provider.coverUrl || payload.provider.avatarUrl}
                    alt={`${payload.provider.businessName} cover`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <label
                    title="Upload cover photo"
                    className="absolute right-3 top-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0A1628]/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-[#0A1628]"
                  >
                    <Camera className="size-3.5" />
                    <span>{coverUploading ? 'Uploading cover…' : 'Change Cover Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="sr-only"
                      disabled={coverUploading}
                      onChange={(e) => void handleCoverUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                  <div className="relative">
                    <img
                      src={payload.provider.avatarUrl}
                      alt={payload.provider.name}
                      referrerPolicy="no-referrer"
                      className="size-16 rounded-full object-cover border-2 border-[#0E63B0]"
                    />
                    <label
                      title="Upload profile photo"
                      className="absolute -bottom-1 -right-1 inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-[#0E63B0] text-white shadow-md hover:bg-[#0A4A8A]"
                    >
                      <Camera className="size-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="sr-only"
                        disabled={avatarUploading}
                        onChange={(e) => void handleAvatarUpload(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Studio Profile, Local Address &amp; Live GPS Map Pin
                    </h2>
                    <p className="text-xs text-slate-500">
                      {avatarUploading
                        ? 'Uploading profile photo…'
                        : 'Upload a portrait (JPEG/PNG/WebP, up to 5 MB). It appears on your card, map pin and QR share card.'}
                    </p>
                    {mediaError && <p className="mt-1 text-[11px] text-red-600">{mediaError}</p>}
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
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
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
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600">
                      About Your Business
                    </label>
                    <textarea
                      rows={5}
                      value={bizDescription}
                      onChange={(e) => setBizDescription(e.target.value)}
                      placeholder="Tell customers about your studio, experience, specialities and what to expect."
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Shown in full on your public provider page.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Street Address</label>
                    <input
                      type="text"
                      value={bizAddress}
                      onChange={(e) => setBizAddress(e.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Phone &amp; Avg Wait (min)
                    </label>
                    <div className="mt-1 grid grid-cols-[1fr_92px] gap-2">
                      <input
                        type="text"
                        value={bizPhone}
                        onChange={(e) => setBizPhone(e.target.value)}
                        className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                      />
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={bizWaitMins}
                        onChange={(e) => setBizWaitMins(e.target.value)}
                        title="Average wait time in minutes"
                        className="h-10 rounded-lg border border-slate-200 px-2.5 font-mono text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Cascading Local Address selectors */}
                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold text-slate-600 mb-2">
                    Cascading Local Address (Country → State → District → Landmark)
                  </p>
                  <p className="mb-2 text-[11px] text-slate-500">
                    Countries follow the administrator’s Settings → Countries to Serve list. States,
                    districts and landmarks follow Settings → Local Addresses.
                  </p>
                  {bizCountry && !countries.includes(bizCountry) ? (
                    <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Your saved country ({bizCountry}) is not one the administrator currently serves.
                      Choose a served country to update your address.
                    </p>
                  ) : null}
                  {bizCountry &&
                  countries.includes(bizCountry) &&
                  !addrEntries.some((a) => a.country === bizCountry) ? (
                    <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      No states or districts are configured for {bizCountry} yet. Ask the administrator
                      to add Local Address entries for this country.
                    </p>
                  ) : null}
                  {addrEntries.length === 0 ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      No locations configured yet. Ask the administrator to add entries in Settings →
                      Local Addresses; the dropdowns below are populated from that registry.
                    </p>
                  ) : null}
                  <div className="grid gap-2.5 sm:grid-cols-4">
                    <select
                      value={bizCountry}
                      onChange={(e) => {
                        setBizCountry(e.target.value);
                        setBizState('');
                        setBizDistrict('');
                        setBizLandmark('');
                      }}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="">Country</option>
                      {countries.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={bizState}
                      onChange={(e) => {
                        setBizState(e.target.value);
                        setBizDistrict('');
                        setBizLandmark('');
                      }}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="">State</option>
                      {states.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={bizDistrict}
                      onChange={(e) => {
                        setBizDistrict(e.target.value);
                        setBizLandmark('');
                      }}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="">District</option>
                      {districts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <select
                      value={bizLandmark}
                      onChange={(e) => setBizLandmark(e.target.value)}
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    >
                      <option value="">Landmark</option>
                      {landmarks.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* GPS coordinates — also power the public "Get Direction" link */}
                {payload.mapEnabled === false && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    Map features are disabled by the administrator. Your address and coordinates are
                    still saved, and customers can reach you through the “Get Direction” button,
                    search and filters.
                  </div>
                )}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#0A1628]">Map Coordinates</p>
                      <p className="text-[11px] text-slate-500">
                        Pin your exact storefront. Customers use these coordinates for the
                        “Get Direction” button (Google Maps) on your public page.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleGetCurrentLocation}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      <LocateFixed className="size-3.5" />
                      <span>Get Current Location</span>
                    </button>
                  </div>
                  {gpsStatus && <p className="text-xs font-medium text-[#0E63B0]">{gpsStatus}</p>}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Latitude
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="27.7172"
                        value={bizLat}
                        onChange={(e) => setBizLat(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Longitude
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="85.3240"
                        value={bizLng}
                        onChange={(e) => setBizLng(e.target.value)}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <label className="block text-[11px] font-semibold text-slate-500">
                    Default billing currency
                  </label>
                  <select
                    value={bizCurrency}
                    onChange={(e) => setBizCurrency(e.target.value)}
                    className="mt-1 h-9 w-full max-w-[12rem] rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold"
                  >
                    {(payload?.supportedCurrencies?.length
                      ? payload.supportedCurrencies
                      : [bizCurrency, payload?.defaultCurrency || 'USD']
                    ).map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Service rates, POS bills and invoices stay in this currency exactly as you enter
                    them. Only international customers see a converted estimate.
                  </p>
                </div>

                <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <input
                    type="checkbox"
                    checked={bizTaxEnabled}
                    onChange={(e) => setBizTaxEnabled(e.target.checked)}
                    className="mt-0.5 size-4"
                  />
                  <span className="text-xs">
                    <strong className="block font-semibold text-[#0A1628]">
                      Apply tax to invoices
                    </strong>
                    <span className="mt-0.5 block text-slate-500">
                      {bizTaxEnabled
                        ? `Customers pay ${
                            payload?.pricingConfig.taxPercent ?? 0
                          }% tax on every booking and POS bill.`
                        : 'Tax is switched off: invoices show the service subtotal and platform charge only.'}
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                >
                  Save Profile &amp; Map Pin
                </button>
              </form>

              {/* Service Photo Gallery (Limited by Admin) */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 self-start">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">
                      Video Showcase (max {payload.maxVideos ?? 3})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Upload up to {payload.maxVideos ?? 3} short videos. The showcase section is
                      hidden on your public page until at least one video is published.
                    </p>
                  </div>
                </div>

                {(payload.provider.videos ?? []).length > 0 ? (
                  <div className="grid gap-3">
                    {(payload.provider.videos ?? []).map((video) => (
                      <div
                        key={video}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                      >
                        <video src={video} controls preload="metadata" className="w-full" />
                        <div className="flex items-center justify-between px-3 py-2">
                          <span className="truncate font-mono text-[10px] text-slate-500">
                            {video.split('/').pop()}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void runMutation(
                                { action: 'remove_video', videoUrl: video },
                                'Video removed.'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                          >
                            <Trash2 className="size-3" />
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-500">
                    No videos uploaded yet.
                  </p>
                )}

                {(payload.provider.videos ?? []).length < (payload.maxVideos ?? 3) && (
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50">
                    <ImagePlus className="size-3.5" />
                    <span>{videoUploading ? 'Uploading…' : 'Upload video'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      className="sr-only"
                      disabled={videoUploading}
                      onChange={(e) => void handleVideoUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
              </section>

              {/* Service Photo Gallery (Limited by Admin) */}
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 self-start">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1628]">Service Photo Gallery</h2>
                    <p className="text-xs text-slate-500">
                      Admin limit:{' '}
                      <strong className="font-mono text-[#0A1628]">
                        {payload.provider.galleryImages?.length ?? 0} /{' '}
                        {payload.provider.maxGalleryImages ?? payload.pricingConfig.maxGalleryImagesPerPro}
                      </strong>{' '}
                      photos
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(payload.provider.galleryImages ?? []).map((img) => (
                    <div
                      key={img}
                      className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 aspect-[4/3]"
                    >
                      <img
                        src={img}
                        alt="Studio gallery"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void runMutation(
                            { action: 'remove_gallery_image', imageUrl: img },
                            'Gallery photo removed.'
                          )
                        }
                        aria-label="Remove gallery photo"
                        className="absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-full bg-white/90 text-red-600 shadow-sm hover:bg-red-50"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {(payload.provider.galleryImages?.length ?? 0) <
                (payload.provider.maxGalleryImages ?? payload.pricingConfig.maxGalleryImagesPerPro) ? (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!galleryUrlInput.trim()) return;
                        void runMutation(
                          { action: 'add_gallery_image', imageUrl: galleryUrlInput },
                          'Gallery image added.'
                        ).then((res) => {
                          if (res) setGalleryUrlInput('');
                        });
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={galleryUrlInput}
                        onChange={(e) => setGalleryUrlInput(e.target.value)}
                        placeholder="Paste image URL (/images/studio_detail_1.jpg or https://...)"
                        className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                      />
                      <button
                        type="submit"
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0E63B0] px-3 text-xs font-semibold text-white"
                      >
                        <ImagePlus className="size-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                        Quick-add studio images:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {PRESET_GALLERY_PHOTOS.filter(
                          (url) => !(payload.provider.galleryImages ?? []).includes(url)
                        ).map((url) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() =>
                              void runMutation(
                                { action: 'add_gallery_image', imageUrl: url },
                                'Gallery photo added.'
                              )
                            }
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            + {url.split('/').pop()}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Gallery image cap reached. Remove a photo or ask Admin to raise your limit.
                  </p>
                )}
              </section>

              {/* Booking QR for the storefront / counter */}
              <section className="lg:col-span-2">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="inline-flex items-center gap-2 text-base font-semibold text-[#0A1628]">
                        <QrCode className="size-4 text-[#0E63B0]" />
                        <span>Booking QR Code</span>
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Print this code for your counter, receipts or flyers. Customers scan it, land
                        on your provider page and book directly — sign-in and account verification
                        are enforced before a reservation is accepted.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 max-w-sm">
                    <BookingQrCard
                      path={`/provider/${encodeURIComponent(payload.provider.id)}?src=qr`}
                      title={payload.provider.businessName}
                      subtitle="Scan to view services and book"
                      fileName={`reserveme-${payload.provider.id}-booking-qr`}
                      details={[
                        payload.provider.name,
                        payload.provider.address,
                        payload.provider.phone,
                      ].filter(Boolean)}
                    />
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      ) : null}

      {/* Edit Service Charge Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1628]/45 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runMutation(
                {
                  action: 'update_service',
                  serviceId: editingService.id,
                  name: editSrvName,
                  description: editSrvDesc,
                  durationMin: Number(editSrvDuration),
                  priceCents: Math.round(Number(editSrvPrice || 0) * 100),
                },
                'Service charge & details updated.'
              ).then((res) => {
                if (res) setEditingService(null);
              });
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-[#0A1628]">Edit Service Charge</h3>
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Service Name</label>
              <input
                type="text"
                required
                value={editSrvName}
                onChange={(e) => setEditSrvName(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600">Description</label>
              <textarea
                rows={2}
                value={editSrvDesc}
                onChange={(e) => setEditSrvDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Duration (min)</label>
                <input
                  type="number"
                  min={15}
                  max={300}
                  value={editSrvDuration}
                  onChange={(e) => setEditSrvDuration(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">
                  Charge ({currency} provider currency)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={editSrvPrice}
                  onChange={(e) => setEditSrvPrice(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white"
              >
                Save Charge
              </button>
            </div>
          </form>
        </div>
      )}
    </WorkspaceShell>
  );
}
