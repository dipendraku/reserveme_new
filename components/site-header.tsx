'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  CalendarCheck,
  ChevronDown,
  Dumbbell,
  HeartPulse,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Music,
  Scissors,
  Sparkles,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { BrandLogo } from '@/components/brand-logo';
import { prefetchUrl } from '@/lib/api-client';

const INDUSTRY_ITEMS = [
  { name: 'Beauty & Grooming', desc: 'Salons, stylists & dermal suites', icon: Scissors },
  { name: 'Health & Wellness', desc: 'Physical therapy & clinical care', icon: HeartPulse },
  { name: 'Fitness & Movement', desc: 'Pilates, strength & mobility labs', icon: Dumbbell },
  { name: 'Creative & Photo', desc: 'Portrait & brand photography lofts', icon: Sparkles },
  { name: 'Education & Music', desc: 'Private coaching & studio lessons', icon: Music },
  { name: 'Home & Consulting', desc: 'Advisory & specialist sessions', icon: Briefcase },
];

type NavKey = 'find-pro' | 'industries' | 'about' | 'blog' | 'contact';

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAppSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<NavKey | null>(null);
  const [openMenu, setOpenMenu] = useState<'industries' | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  // Close menus on route changes
  useEffect(() => {
    // Deferred to avoid a synchronous setState cascade during render commit.
    const timer = setTimeout(() => {
      setAccountMenuOpen(false);
      setOpenMenu(null);
      setMobileOpen(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  // Click outside to close account menu
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    if (accountMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [accountMenuOpen]);

  const activeWorkspaceHref =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'professional'
        ? '/dashboard'
        : '/customer';

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setMobileOpen(false);
    await logout();
    router.push('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 lg:px-6">
        {/* Zone 1: Brand wordmark + custom uploaded logo */}
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0A1628] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E63B0] rounded-md"
        >
          <BrandLogo size={30} />
          <span>ReserveMe</span>
        </Link>

        {/* Zone 2: Clean public navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          {/* Item 1: Find Pros */}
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

          {/* Item 2: Industries */}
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

          {/* Item 3: About Us */}
          <div
            className="relative py-2"
            onMouseEnter={() => setHoveredNav('about')}
            onMouseLeave={() => setHoveredNav((prev) => (prev === 'about' ? null : prev))}
          >
            <Link
              href="/about"
              className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/about' ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'about' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              About Us
            </Link>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'about' || pathname === '/about' ? 1 : 0,
                opacity: hoveredNav === 'about' || pathname === '/about' ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />
          </div>

          {/* Item 4: Blog */}
          <div
            className="relative py-2"
            onMouseEnter={() => setHoveredNav('blog')}
            onMouseLeave={() => setHoveredNav((prev) => (prev === 'blog' ? null : prev))}
          >
            <Link
              href="/blog"
              className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname.startsWith('/blog') ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'blog' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              Blog
            </Link>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'blog' || pathname.startsWith('/blog') ? 1 : 0,
                opacity: hoveredNav === 'blog' || pathname.startsWith('/blog') ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />
          </div>

          {/* Item 5: Contact Us */}
          <div
            className="relative py-2"
            onMouseEnter={() => setHoveredNav('contact')}
            onMouseLeave={() => setHoveredNav((prev) => (prev === 'contact' ? null : prev))}
          >
            <Link
              href="/contact"
              className={`relative inline-flex items-center whitespace-nowrap shrink-0 transition-transform duration-150 ${
                pathname === '/contact' ? 'text-[#0A1628] font-semibold' : 'hover:text-[#0A1628]'
              }`}
              style={{
                transform: hoveredNav === 'contact' ? 'translateY(-1px)' : 'translateY(0)',
              }}
            >
              Contact Us
            </Link>
            <motion.span
              aria-hidden="true"
              initial={false}
              animate={{
                scaleX: hoveredNav === 'contact' || pathname === '/contact' ? 1 : 0,
                opacity: hoveredNav === 'contact' || pathname === '/contact' ? 1 : 0,
              }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0.5 h-[2px] origin-left rounded-full bg-[#0E63B0]"
            />
          </div>
        </nav>

        {/* Zone 3: Account Icon & Menu with Login / Logout Options */}
        <div ref={accountRef} className="hidden md:flex items-center gap-3 shrink-0 relative">
          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen((prev) => !prev);
              setOpenMenu(null);
            }}
            aria-label="Account menu"
            aria-expanded={accountMenuOpen}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 transition-all duration-150 ${
              user
                ? 'border-slate-300 bg-white hover:border-[#0E63B0] hover:shadow-xs'
                : 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#0A1628]'
            }`}
          >
            {user ? (
              <>
                <span className="flex size-7 items-center justify-center rounded-full bg-[#0A1628] text-xs font-semibold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="max-w-[110px] truncate text-xs font-semibold text-[#0A1628]">
                  {user.name.split(' ')[0]}
                </span>
                <ChevronDown className="size-3.5 text-slate-400" />
              </>
            ) : (
              <>
                <span className="flex size-7 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                  <UserRound className="size-4" />
                </span>
                <span className="text-xs font-semibold text-[#0A1628]">Account</span>
                <ChevronDown className="size-3.5 text-slate-400" />
              </>
            )}
          </button>

          <AnimatePresence>
            {accountMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute right-0 top-full pt-2 w-64 z-50"
              >
                <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-[0_14px_38px_rgba(10,22,40,0.12)]">
                  {user ? (
                    <div>
                      <div className="border-b border-slate-100 px-3 py-2.5">
                        <p className="font-semibold text-sm text-[#0A1628] truncate">{user.name}</p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                        <span className="mt-1.5 inline-block rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0E63B0]">
                          {user.role === 'admin'
                            ? 'Platform Admin'
                            : user.role === 'professional'
                              ? 'Professional Studio'
                              : 'Customer'}
                        </span>
                      </div>
                      <div className="py-1">
                        <Link
                          href={activeWorkspaceHref}
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#0A1628] hover:bg-slate-50"
                        >
                          <LayoutDashboard className="size-4 text-[#0E63B0]" />
                          <span>
                            {user.role === 'admin'
                              ? 'Admin Console'
                              : user.role === 'professional'
                                ? 'Studio Cockpit'
                                : 'Customer Dashboard'}
                          </span>
                        </Link>
                        {user.role === 'customer' && (
                          <Link
                            href="/customer"
                            onClick={() => setAccountMenuOpen(false)}
                            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            <CalendarCheck className="size-4 text-slate-400" />
                            <span>My Bookings &amp; Wallet</span>
                          </Link>
                        )}
                      </div>
                      <div className="border-t border-slate-100 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleLogout()}
                          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <LogOut className="size-4" />
                          <span>Log Out</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 p-1">
                      <Link
                        href="/login"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#0A1628] hover:bg-slate-50"
                      >
                        <LogIn className="size-4 text-[#0E63B0]" />
                        <span>Sign In</span>
                      </Link>
                      <Link
                        href="/signup"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <UserPlus className="size-4 text-slate-500" />
                        <span>Create Customer Account</span>
                      </Link>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Menu Trigger */}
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
            className="border-t border-slate-200 bg-white px-4 py-4 md:hidden space-y-4"
          >
            <nav className="flex flex-col gap-1">
              <Link
                href="/find-pro"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Find Pros
              </Link>
              <Link
                href="/industries"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Industries
              </Link>
              <Link
                href="/about"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                About Us
              </Link>
              <Link
                href="/blog"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Blog
              </Link>
              <Link
                href="/contact"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Contact Us
              </Link>
            </nav>

            {/* Mobile Account Section */}
            <div className="border-t border-slate-100 pt-3">
              {user ? (
                <div className="space-y-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="font-semibold text-sm text-[#0A1628]">{user.name}</p>
                    <p className="text-xs text-slate-500">{user.email}</p>
                    <span className="mt-1 inline-block rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-[#0E63B0] uppercase">
                      {user.role}
                    </span>
                  </div>
                  <Link
                    href={activeWorkspaceHref}
                    onClick={() => setMobileOpen(false)}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0A1628] text-xs font-semibold text-white"
                  >
                    <LayoutDashboard className="size-4" />
                    <span>Open Dashboard</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700"
                  >
                    <LogOut className="size-4" />
                    <span>Log Out</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex h-10 items-center justify-center rounded-lg bg-[#0A1628] text-xs font-semibold text-white"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0A1628]"
                  >
                    Register
                  </Link>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
