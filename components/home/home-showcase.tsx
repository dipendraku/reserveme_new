'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  Clock,
  LayoutDashboard,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  UserRound,
} from 'lucide-react';
import { fastFetch, prefetchUrl } from '@/lib/api-client';
import { formatPriceForViewer, resolvePriceView } from '@/lib/currency';
import { useAppSession } from '@/components/app-providers';
import type { ProfessionalProfile, UserRole } from '@/lib/types';

const PROOF_STRIP = [
  { metric: '140+', label: 'Verified local specialists' },
  { metric: '98.4%', label: 'On-time appointment starts' },
  { metric: '35s', label: 'Average booking confirmation' },
  { metric: '3', label: 'Dedicated role dashboards' },
];

const WORKSPACE_TABS: {
  role: UserRole;
  label: string;
  href: string;
  headline: string;
  summary: string;
  tasks: string[];
  cta: string;
}[] = [
  {
    role: 'customer',
    label: 'Customer Dashboard',
    href: '/customer',
    headline: 'Keep every upcoming visit, receipt, and review in one place.',
    summary:
      'Customers manage upcoming appointments, reschedule open slots without phone tag, save favorite specialists from the map, and publish verified post-visit reviews.',
    tasks: [
      'Instant reschedule or cancellation with live slot availability',
      'Saved specialists shortlist synced to your neighborhood map',
      'Completed visit review queue and digital payment receipts',
    ],
    cta: 'Open Customer Dashboard',
  },
  {
    role: 'professional',
    label: 'Professional Cockpit',
    href: '/dashboard',
    headline: 'Run your studio queue, services, and calendar without spreadsheets.',
    summary:
      'Professionals manage incoming appointments, check in arriving clients, collect card or wallet payments in Deliver Service, update their map pin, and reply to reviews.',
    tasks: [
      'Live daily queue & 1-click Deliver Service checkout',
      'Service catalog pricing, duration, and active/pause controls',
      'Weekly hours, client CRM history, and map coordinate editor',
    ],
    cta: 'Open Professional Cockpit',
  },
  {
    role: 'admin',
    label: 'Admin Console',
    href: '/admin',
    headline: 'Govern platform trust, provider verification, and bookings at scale.',
    summary:
      'Administrators verify onboarding specialists before they appear on the map, monitor platform GMV and appointment health, moderate reviews, and manage user roles.',
    tasks: [
      'Provider verification queue and booking availability controls',
      'Platform-wide booking monitor, GMV metrics, and 7-day volume',
      'Role-based user management, review moderation, and categories',
    ],
    cta: 'Open Admin Console',
  },
];

const OUTCOMES = [
  {
    quote:
      'Moving our three stylists onto ReserveMe cut front-desk rescheduling calls by half within three weeks, and new neighborhood clients find us directly from the map pin.',
    author: 'Elena Vance',
    role: 'Creative Director, Atelier Vance Hair & Color',
    result: '42% fewer scheduling calls',
  },
  {
    quote:
      'Having Deliver Service checkout and weekly availability in one screen means I finish every physical therapy session on time without evening admin work.',
    author: 'Marcus Reid',
    role: 'Founder, Kinetix Sports Rehab & PT',
    result: '18 min saved per client',
  },
];

export function HomeShowcase({
  initialProfessionals,
  defaultCurrency = 'USD',
  servedCountries,
  viewerCountry = null,
  viewerCurrency = null,
}: {
  initialProfessionals: ProfessionalProfile[];
  defaultCurrency?: string;
  servedCountries?: Array<{ code: string; name: string }>;
  viewerCountry?: string | null;
  viewerCurrency?: string | null;
}) {
  const router = useRouter();
  const { user } = useAppSession();
  const [searchQuery, setSearchQuery] = useState('');
  const [professionals, setProfessionals] = useState<ProfessionalProfile[]>(initialProfessionals);
  const [activeWorkspace, setActiveWorkspace] = useState<UserRole>('professional');

  useEffect(() => {
    let cancelled = false;
    fastFetch<{ professionals: ProfessionalProfile[] }>('/api/professionals')
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data.professionals)) {
          setProfessionals(data.professionals);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    router.push(q ? `/find-pro?q=${encodeURIComponent(q)}` : '/find-pro');
  };

  const handleEnterWorkspace = (role: UserRole, href: string) => {
    setActiveWorkspace(role);
    router.push(href);
  };

  const currentTab =
    WORKSPACE_TABS.find((t) => t.role === activeWorkspace) ?? WORKSPACE_TABS[1];

  return (
    <div className="bg-[#F8FAFC]">
      {/* Section 1: Editorial Split Hero */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 lg:px-6 lg:py-16">
          <div className="grid items-stretch gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            {/* Left Proposition Column */}
            <div className="flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
                  San Francisco Bay Area · Local Service Marketplace
                </p>
                <h1
                  className="mt-4 max-w-2xl font-display font-semibold tracking-tight text-[#0A1628]"
                  style={{
                    fontSize: 'clamp(2.35rem, 4vw, 3.75rem)',
                    lineHeight: 1.06,
                    textWrap: 'balance',
                  }}
                >
                  Book trusted specialists on the map, manage every visit in one calm system.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 lg:text-[17px]">
                  Browse verified salons, wellness clinics, coaches, and studios by neighborhood pin, compare real-time open slots, and run your business from dedicated dashboards.
                </p>

                {/* Quick Search Form */}
                <form
                  onSubmit={handleSearchSubmit}
                  className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:items-center"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={() => prefetchUrl('/api/professionals')}
                      placeholder="Search service, specialist, or neighborhood..."
                      aria-label="Search service, specialist, or neighborhood"
                      className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-[#0A1628] placeholder:text-slate-400 focus:border-[#0E63B0] focus:outline-none focus:ring-2 focus:ring-[#0E63B0]/15"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0E63B0] px-6 text-sm font-semibold text-white whitespace-nowrap transition-all duration-150 hover:bg-[#0A4A8A] active:scale-[0.98]"
                  >
                    <span>Explore Map</span>
                    <ArrowRight className="size-4" />
                  </button>
                </form>

                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-[#0D9488]" />
                    Instant slot confirmation
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-[#0D9488]" />
                    Photo-verified map pins
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-[#0D9488]" />
                    Customer, Pro &amp; Admin portals
                  </span>
                </div>
              </div>

              {/* Clean Secondary Path */}
              <div className="mt-10 flex flex-wrap items-center gap-6 border-t border-slate-100 pt-6">
                <Link
                  href="/find-pro"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#0A1628] transition-colors hover:text-[#0E63B0]"
                >
                  <MapPin className="size-4 text-[#0E63B0]" />
                  <span>Locate Specialists</span>
                </Link>
                <span aria-hidden="true" className="text-slate-300">/</span>
                <Link
                  href="/about"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition-colors hover:text-[#0A1628]"
                >
                  <UserRound className="size-4 text-slate-500" />
                  <span>How It Works</span>
                </Link>
                <span aria-hidden="true" className="text-slate-300">/</span>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition-colors hover:text-[#0A1628]"
                >
                  <ShieldCheck className="size-4 text-slate-500" />
                  <span>Verified Platform Support</span>
                </Link>
              </div>
            </div>

            {/* Right Architectural Visual Anchor (equal height stretch) */}
            <div className="relative min-h-[340px] lg:min-h-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
              <img
                src="/images/hero_reserve_studio.jpg"
                alt="Sunlit architectural consultation studio interior on ReserveMe"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover lg:h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/80 via-[#0A1628]/20 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-sky-200">
                      Jackson Square · Featured Studio
                    </p>
                    <p className="mt-1 text-xl font-semibold tracking-tight">
                      Atelier Vance Hair &amp; Color
                    </p>
                    <p className="mt-0.5 text-sm text-white/80">
                      Next opening today at 2:30 PM · 4.9 rating
                    </p>
                  </div>
                  <Link
                    href="/find-pro?focus=pro-elena"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-semibold text-[#0A1628] whitespace-nowrap transition-colors hover:bg-sky-50"
                  >
                    <MapPin className="size-3.5 text-[#0E63B0]" />
                    <span>Locate on Map</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Proof Strip below the Hero Split */}
          <div className="mt-10 grid grid-cols-2 gap-6 border-t border-slate-200 pt-8 md:grid-cols-4">
            {PROOF_STRIP.map((item) => (
              <div key={item.label} className="space-y-1">
                <p className="font-mono text-2xl font-semibold tracking-tight text-[#0A1628] tabular-nums lg:text-3xl">
                  {item.metric}
                </p>
                <p className="text-sm text-slate-600">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2: Featured Professionals Directory & Map Bridge */}
      <section className="py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
                Live Directory Snapshot
              </p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#0A1628] sm:text-3xl">
                Specialists ready for booking today
              </h2>
            </div>
            <Link
              href="/find-pro"
              onMouseEnter={() => prefetchUrl('/api/professionals')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0E63B0] hover:text-[#0A4A8A]"
            >
              <span>View all on the map</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {professionals.slice(0, 6).map((pro) => (
              <motion.article
                key={pro.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
              >
                <div>
                  <div className="flex items-start gap-4">
                    <Link
                      href={`/provider/${pro.id}`}
                      aria-label={`View ${pro.businessName} profile`}
                      className="shrink-0"
                    >
                      <img
                        src={pro.avatarUrl}
                        alt={pro.name}
                        referrerPolicy="no-referrer"
                        className="size-14 rounded-xl border border-slate-200 object-cover"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-semibold text-[#0A1628]">
                        <Link
                          href={`/provider/${pro.id}`}
                          className="transition-colors hover:text-[#0E63B0] hover:underline"
                        >
                          {pro.businessName}
                        </Link>
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>{pro.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pro.neighborhood}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                        <Star className="size-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-semibold text-[#0A1628]">
                          {pro.averageRating.toFixed(1)}
                        </span>
                        <span>({pro.reviewCount} reviews)</span>
                        {pro.verified && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#0D9488]">Verified</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-600">
                    {pro.tagline}
                  </p>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      From{' '}
                      {formatPriceForViewer(
                        pro.startingPriceCents,
                        resolvePriceView({
                          providerCountry: pro.country,
                          providerCurrency: pro.currency,
                          viewerCountry: viewerCountry ?? user?.countryCode,
                          viewerCurrency: viewerCurrency ?? user?.currency,
                          platformCurrency: defaultCurrency,
                          servedCountries,
                        })
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[#0A1628]">
                      <Clock className="size-3 text-[#0E63B0]" />
                      {pro.nextAvailableLabel}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <Link
                      href={`/provider/${pro.id}`}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#0E63B0]/30 bg-[#0E63B0]/5 px-3 text-xs font-semibold text-[#0E63B0] transition-colors hover:border-[#0E63B0] hover:bg-[#0E63B0]/10"
                    >
                      View Profile
                      <ArrowRight className="size-3.5" />
                    </Link>
                    <Link
                      href={`/find-pro?focus=${pro.id}`}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
                      aria-label={`${pro.businessName} on the map`}
                    >
                      <MapPin className="size-3.5" />
                    </Link>
                    <Link
                      href={`/book?provider=${pro.id}`}
                      className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0A1628] px-3.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-[#0E63B0]"
                    >
                      Book
                    </Link>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Asymmetric Capabilities Bento */}
      <section className="border-y border-slate-200 bg-white py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
              Platform Architecture
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#0A1628] sm:text-3xl">
              Engineered for fast discovery and zero-friction operations
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {/* Wide Marquee Capability Card (col-span-2) */}
            <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC] md:grid-cols-[1.1fr_0.9fr] lg:col-span-2">
              <div className="flex flex-col justify-between p-7">
                <div>
                  <p className="text-xs font-semibold text-[#0E63B0]">01. Interactive Map Discovery</p>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#0A1628]">
                    Find specialists visually by neighborhood portrait pin
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    Every verified professional appears on the map with a studio portrait, starting service rate, and service preview to make comparing options easier.
                  </p>
                </div>
                <div className="mt-6">
                  <Link
                    href="/find-pro"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#0E63B0] hover:text-[#0A4A8A]"
                  >
                    <span>Open Interactive Map</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
              </div>
              <div className="min-h-[240px] border-t border-slate-200 md:border-l md:border-t-0">
                <img
                  src="/images/bento_workspace_cockpit.jpg"
                  alt="ReserveMe studio scheduling workspace desk"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            {/* Secondary Capability Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7">
              <div>
                <p className="text-xs font-semibold text-[#0E63B0]">02. Single-Roundtrip API</p>
                <h3 className="mt-2 font-display text-xl font-semibold text-[#0A1628]">
                  Cached queries &amp; instant slot validation
                </h3>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                  Consolidated API routes aggregate provider ratings, services, and distance calculations in one call with ETag caching and client-side hover prefetching.
                </p>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-4 font-mono text-xs text-slate-500 tabular-nums">
                GET /api/professionals · ETag cached · Abort-safe search
              </div>
            </div>

            {/* Lower Row Capabilities */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7">
              <div>
                <p className="text-xs font-semibold text-[#0E63B0]">03. Deliver Service Checkout</p>
                <h3 className="mt-2 font-display text-xl font-semibold text-[#0A1628]">
                  Check in, complete &amp; collect payment
                </h3>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                  Professionals transition confirmed visits through check-in and completion while recording card, cash, or digital wallet settlements in one workflow.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleEnterWorkspace('professional', '/dashboard')}
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0A1628] hover:text-[#0E63B0]"
              >
                <span>Preview Deliver Service</span>
                <ArrowRight className="size-4" />
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 lg:col-span-2">
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-[#0E63B0]">04. Role-Dedicated Workspaces</p>
                  <h3 className="mt-2 font-display text-xl font-semibold text-[#0A1628]">
                    Separate dashboards for Customers, Professionals, and Admins
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    Each role gets its own focused command center — no cluttered shared screens or exposed admin controls.
                  </p>
                </div>
                <div className="space-y-3 border-t border-slate-100 pt-4 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-[#0A1628]">Customer Dashboard</span>
                    <Link href="/customer" className="text-xs font-semibold text-[#0E63B0] hover:underline">
                      /customer →
                    </Link>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-[#0A1628]">Professional Cockpit</span>
                    <Link href="/dashboard" className="text-xs font-semibold text-[#0E63B0] hover:underline">
                      /dashboard →
                    </Link>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-[#0A1628]">Admin Console</span>
                    <Link href="/admin" className="text-xs font-semibold text-[#0E63B0] hover:underline">
                      /admin →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Interactive Role Workspaces Explorer + Outcomes */}
      <section className="py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            {/* Left: Interactive Workspace Role Switcher */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#0A1628]">
                  Dedicated Task Workspaces
                </h2>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {WORKSPACE_TABS.map((tab) => (
                    <button
                      key={tab.role}
                      type="button"
                      onClick={() => setActiveWorkspace(tab.role)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        activeWorkspace === tab.role
                          ? 'bg-white text-[#0A1628] shadow-xs'
                          : 'text-slate-600 hover:text-[#0A1628]'
                      }`}
                    >
                      {tab.role === 'customer'
                        ? 'Customer'
                        : tab.role === 'professional'
                          ? 'Professional'
                          : 'Admin'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-6">
                <h3 className="text-lg font-semibold text-[#0A1628]">{currentTab.headline}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{currentTab.summary}</p>
                <ul className="mt-5 space-y-2.5">
                  {currentTab.tasks.map((task) => (
                    <li key={task} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <CalendarCheck className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
                      <span>{task}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-7">
                  <Link
                    href={currentTab.href}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0A1628] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0E63B0]"
                  >
                    <span>{currentTab.cta}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Right: Attributable Outcomes */}
            <div className="space-y-4">
              {OUTCOMES.map((item) => (
                <article
                  key={item.author}
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                >
                  <p className="font-mono text-xs font-semibold text-[#0D9488] tabular-nums">
                    {item.result}
                  </p>
                  <p className="mt-3 text-sm leading-6 text-slate-700">“{item.quote}”</p>
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="text-sm font-semibold text-[#0A1628]">{item.author}</p>
                    <p className="text-xs text-slate-500">{item.role}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Quiet Bottom CTA */}
      <section className="pb-16 lg:pb-20">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-slate-200 bg-[#0A1628] px-7 py-10 text-white sm:px-10">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                Ready to book or list your studio?
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                Explore verified local professionals on our interactive map or open your dedicated role dashboard right away.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/find-pro"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#0E63B0] px-5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0284C7]"
              >
                Explore Professionals Map
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-white/20 bg-white/5 px-5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-white/10"
              >
                Studio Portal Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
