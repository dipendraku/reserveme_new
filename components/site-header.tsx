'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  ChevronDown,
  Dumbbell,
  HeartPulse,
  LayoutDashboard,
  Menu,
  Music,
  Scissors,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { prefetchUrl } from '@/lib/api-client';
import type { UserRole } from '@/lib/types';

const INDUSTRY_ITEMS = [
  { name: 'Beauty & Grooming', desc: 'Salons, stylists & dermal suites', icon: Scissors },
  { name: 'Health & Wellness', desc: 'Physical therapy & clinical care', icon: HeartPulse },
  { name: 'Fitness & Movement', desc: 'Pilates, strength & mobility labs', icon: Dumbbell },
  { name: 'Creative & Photo', desc: 'Portrait & brand photography lofts', icon: Sparkles },
  { name: 'Education & Music', desc: 'Private coaching & studio lessons', icon: Music },
  { name: 'Home & Consulting', desc: 'Advisory & specialist sessions', icon: Briefcase },
];

const WORKSPACE_ITEMS: {
  role: UserRole;
  title: string;
  desc: string;
  href: string;
  icon: typeof UserRound;
}[] = [
  {
    role: 'customer',
    title: 'Customer Dashboard',
    desc: 'Upcoming bookings, rescheduling & reviews',
    href: '/customer',
    icon: UserRound,
  },
  {
    role: 'professional',
    title: 'Professional Cockpit',
    desc: 'Queue, appointments, services & map pin',
    href: '/dashboard',
    icon: LayoutDashboard,
  },
  {
    role: 'admin',
    title: 'Admin Console',
    desc: 'Provider verification, users & governance',
    href: '/admin',
    icon: ShieldCheck,
  },
];

type NavKey = 'find-pro' | 'industries' | 'dashboards' | 'pricing';

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, switchRole } = useAppSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<NavKey | null>(null);
  const [openMenu, setOpenMenu] = useState<'industries' | 'dashboards' | null>(null);

  const activeWorkspaceHref =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'professional'
        ? '/dashboard'
        : '/customer';

  const handleOpenWorkspace = async (role: UserRole, href: string) => {
    setOpenMenu(null);
    setMobileOpen(false);
    await switchRole(role);
    router.push(href);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 lg:px-6">
        {/* Zone 1: Single text-element brand wordmark */}
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0A1628] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E63B0] rounded-md"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 28 28"
            className="size-7 shrink-0 text-[#0E63B0]"
            fill="none"
          >
            <rect x="2" y="2" width="24" height="24" rx="7" fill="currentColor" />
            <path
              d="M9 19V9h5.2c2.1 0 3.5 1.15 3.5 3.1 0 1.4-.8 2.45-2.1 2.85L18.2 19h-2.55l-2.3-3.75H11.3V19H9Zm2.3-5.65h2.7c.95 0 1.5-.48 1.5-1.25s-.55-1.25-1.5-1.25h-2.7v2.5Z"
              fill="#FFFFFF"
            />
          </svg>
          <span>ReserveMe</span>
        </Link>

        {/* Zone 2: 4 single-line nav links with SEPARATE independent hover animations */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          {/* Item 1: Find Pros (independent underline + lift) */}
          <div
            className="relative py-2"
            onMouseEnter={() => {
              setHoveredNav('find-pro');
              setOpenMenu(null);
              prefetchUrl('/api/professionals');
            }}
            onMouseLeave={() => setHoveredNav((prev) => (prev === 'find-pro' ? null : prev))}
          >
            <Link
              href="/find-pro"
              className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/find-pro' ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'find-pro' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              Find Pros
            </Link>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'find-pro' || pathname === '/find-pro' ? 1 : 0,
                opacity: hoveredNav === 'find-pro' || pathname === '/find-pro' ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />
          </div>

          {/* Item 2: Industries (independent underline + separate animated popover) */}
          <div
            className="relative py-2"
            onMouseEnter={() => {
              setHoveredNav('industries');
              setOpenMenu('industries');
            }}
            onMouseLeave={() => {
              setHoveredNav((prev) => (prev === 'industries' ? null : prev));
              setOpenMenu((prev) => (prev === 'industries' ? null : prev));
            }}
          >
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'industries' ? null : 'industries'))}
              aria-expanded={openMenu === 'industries'}
              className={`relative inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/industries' ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'industries' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              <span>Industries</span>
              <motion.span
                animate={{ rotate: openMenu === 'industries' ? 180 : 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex"
              >
                <ChevronDown className="size-3.5 text-slate-400" />
              </motion.span>
            </button>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'industries' || pathname === '/industries' ? 1 : 0,
                opacity: hoveredNav === 'industries' || pathname === '/industries' ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />

            <AnimatePresence>
              {openMenu === 'industries' && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-full pt-2.5 w-[340px] z-50"
                >
                  <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-[0_14px_38px_rgba(10,22,40,0.12)]">
                    <div className="px-3 py-1.5 text-xs font-medium text-slate-400">
                      Browse Specialists by Category
                    </div>
                    <div className="space-y-0.5">
                      {INDUSTRY_ITEMS.map((item, idx) => {
                        const Icon = item.icon;
                        return (
                          <motion.div
                            key={item.name}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: 0.14,
                              delay: idx * 0.025,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                          >
                            <Link
                              href={`/find-pro?category=${encodeURIComponent(item.name)}`}
                              onClick={() => setOpenMenu(null)}
                              className="group/item flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-slate-50"
                            >
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-transform duration-150 group-hover/item:scale-105 group-hover/item:border-[#0E63B0]/30 group-hover/item:text-[#0E63B0]">
                                <Icon className="size-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-medium text-[#0A1628]">
                                  {item.name}
                                </span>
                                <span className="block truncate text-xs text-slate-500">
                                  {item.desc}
                                </span>
                              </span>
                            </Link>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Item 3: Dashboards (independent underline + separate animated workspace switcher) */}
          <div
            className="relative py-2"
            onMouseEnter={() => {
              setHoveredNav('dashboards');
              setOpenMenu('dashboards');
              prefetchUrl('/api/dashboard/customer');
              prefetchUrl('/api/dashboard/professional');
              prefetchUrl('/api/dashboard/admin');
            }}
            onMouseLeave={() => {
              setHoveredNav((prev) => (prev === 'dashboards' ? null : prev));
              setOpenMenu((prev) => (prev === 'dashboards' ? null : prev));
            }}
          >
            <button
              type="button"
              onClick={() => setOpenMenu((prev) => (prev === 'dashboards' ? null : 'dashboards'))}
              aria-expanded={openMenu === 'dashboards'}
              className={`relative inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/customer' || pathname === '/dashboard' || pathname === '/admin'
                  ? 'text-[#0A1628] font-semibold'
                  : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'dashboards' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              <span>Dashboards</span>
              <motion.span
                animate={{ rotate: openMenu === 'dashboards' ? 180 : 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex"
              >
                <ChevronDown className="size-3.5 text-slate-400" />
              </motion.span>
            </button>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX:
                  hoveredNav === 'dashboards' ||
                  pathname === '/customer' ||
                  pathname === '/dashboard' ||
                  pathname === '/admin'
                    ? 1
                    : 0,
                opacity:
                  hoveredNav === 'dashboards' ||
                  pathname === '/customer' ||
                  pathname === '/dashboard' ||
                  pathname === '/admin'
                    ? 1
                    : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />

            <AnimatePresence>
              {openMenu === 'dashboards' && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-full pt-2.5 w-[330px] z-50"
                >
                  <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-[0_14px_38px_rgba(10,22,40,0.12)]">
                    <div className="px-3 py-1.5 text-xs font-medium text-slate-400">
                      Dedicated Role Workspaces
                    </div>
                    <div className="space-y-1">
                      {WORKSPACE_ITEMS.map((item, idx) => {
                        const Icon = item.icon;
                        const isCurrent = pathname === item.href;
                        return (
                          <motion.button
                            key={item.role}
                            type="button"
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: 0.14,
                              delay: idx * 0.03,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            onClick={() => void handleOpenWorkspace(item.role, item.href)}
                            className={`group/ws flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                              isCurrent ? 'bg-sky-50/90 text-[#0E63B0]' : 'hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`flex size-9 shrink-0 items-center justify-center rounded-lg border transition-transform duration-150 group-hover/ws:scale-105 ${
                                isCurrent
                                  ? 'border-[#0E63B0]/30 bg-white text-[#0E63B0]'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 group-hover/ws:border-[#0E63B0]/30 group-hover/ws:text-[#0E63B0]'
                              }`}
                            >
                              <Icon className="size-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-[#0A1628]">
                                {item.title}
                              </span>
                              <span className="block truncate text-xs text-slate-500">
                                {item.desc}
                              </span>
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Item 4: Pricing (independent underline + lift) */}
          <div
            className="relative py-2"
            onMouseEnter={() => {
              setHoveredNav('pricing');
              setOpenMenu(null);
            }}
            onMouseLeave={() => setHoveredNav((prev) => (prev === 'pricing' ? null : prev))}
          >
            <Link
              href="/pricing"
              className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/pricing' ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'pricing' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              Pricing
            </Link>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'pricing' || pathname === '/pricing' ? 1 : 0,
                opacity: hoveredNav === 'pricing' || pathname === '/pricing' ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />
          </div>
        </nav>

        {/* Zone 3: Single primary action CTA */}
        <div className="hidden md:flex items-center shrink-0">
          <Link
            href={activeWorkspaceHref}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-all duration-150 hover:bg-[#0E63B0] active:scale-[0.98]"
          >
            My Workspace
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 md:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
          >
            <nav className="flex flex-col gap-1">
              <Link
                href="/find-pro"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Find Pros
              </Link>
              <Link
                href="/industries"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Industries
              </Link>
              <Link
                href="/pricing"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Pricing
              </Link>
              <div className="my-2 border-t border-slate-100 pt-2">
                <p className="px-3 pb-1 text-xs font-medium text-slate-400">Workspaces</p>
                {WORKSPACE_ITEMS.map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => void handleOpenWorkspace(item.role, item.href)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <item.icon className="size-4 text-[#0E63B0]" />
                    <span>{item.title}</span>
                  </button>
                ))}
              </div>
              <Link
                href={activeWorkspaceHref}
                onClick={() => setMobileOpen(false)}
                className="mt-1 inline-flex h-11 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-sm font-semibold text-white"
              >
                My Workspace
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
