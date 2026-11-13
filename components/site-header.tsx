'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Briefcase,
  ChevronDown,
  Dumbbell,
  HeartPulse,
  Menu,
  Music,
  Scissors,
  Sparkles,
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
  const pathname = usePathname();
  const { user } = useAppSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<NavKey | null>(null);
  const [openMenu, setOpenMenu] = useState<'industries' | null>(null);

  const activeWorkspaceHref =
    user?.role === 'admin'
      ? '/admin'
      : user?.role === 'professional'
        ? '/dashboard'
        : '/customer';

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

        {/* Zone 3: Single primary action CTA */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <Link
            href={user ? activeWorkspaceHref : '/login'}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-all duration-150 hover:bg-[#0E63B0] active:scale-[0.98]"
          >
            {user ? 'My Account' : 'Sign In'}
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
                href="/about"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                About Us
              </Link>
              <Link
                href="/blog"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Blog
              </Link>
              <Link
                href="/contact"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Contact Us
              </Link>
              <Link
                href={user ? activeWorkspaceHref : '/login'}
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex h-11 items-center justify-center rounded-lg bg-[#0A1628] px-4 text-sm font-semibold text-white"
              >
                {user ? 'My Account' : 'Sign In'}
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
