'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import type { MobileAppRelease } from '@/lib/types';

/** Android robot glyph (lucide has no brand icons). */
function AndroidIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.6 9.48l1.84-3.18a.4.4 0 0 0-.15-.55.4.4 0 0 0-.55.15l-1.86 3.22A11.4 11.4 0 0 0 12 8.06c-1.77 0-3.44.4-4.88 1.06L5.26 5.9a.4.4 0 0 0-.55-.15.4.4 0 0 0-.15.55L6.4 9.48A10.2 10.2 0 0 0 1.5 17.2h21a10.2 10.2 0 0 0-4.9-7.72M7 14.6a.94.94 0 1 1 0-1.88.94.94 0 0 1 0 1.88m10 0a.94.94 0 1 1 0-1.88.94.94 0 0 1 0 1.88" />
    </svg>
  );
}

const FOOTER_GROUPS = [
  {
    heading: 'Marketplace',
    links: [
      { label: 'Find Professionals', href: '/find-pro' },
      { label: 'Industries', href: '/industries' },
      { label: 'Book Appointment', href: '/book' },
    ],
  },
  {
    heading: 'Company & Support',
    links: [
      { label: 'About Us', href: '/about' },
      { label: 'Blog & Articles', href: '/blog' },
      { label: 'Contact Us', href: '/contact' },
      { label: 'Customer Sign Up', href: '/signup' },
      { label: 'Sign In', href: '/login' },
    ],
  },
];

/** One request per page load; client-side navigations reuse the promise. */
let releasePromise: Promise<MobileAppRelease | null> | null = null;

function fetchRelease(): Promise<MobileAppRelease | null> {
  releasePromise ??= fetch('/api/app-release', { cache: 'no-store' })
    .then((res) => (res.ok ? (res.json() as Promise<MobileAppRelease>) : null))
    .catch(() => null);
  return releasePromise;
}

export function SiteFooter({ androidApp }: { androidApp?: MobileAppRelease }) {
  // The server value covers dynamic pages instantly; this keeps statically
  // rendered pages correct after an admin publishes a new build.
  const [release, setRelease] = useState<MobileAppRelease | null>(androidApp ?? null);

  useEffect(() => {
    let active = true;
    void fetchRelease().then((data) => {
      if (active && data) setRelease(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const app = release ?? androidApp;

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-[1.6fr_repeat(2,1fr)] lg:px-6">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0A1628]"
          >
            <BrandLogo size={28} />
            <span>ReserveMe</span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-6 text-slate-600">
            Local service discovery and real-time queue booking at{' '}
            <span className="font-medium text-[#0A1628]">reserveme.org</span>. Find verified
            specialists on the live map and reserve instantly to save time and unlock offers.
          </p>

          {app?.available ? (
            <a
              href={app.url}
              className="mt-5 inline-flex items-center gap-3 rounded-xl border border-[#0A1628]/15 bg-[#0A1628] px-4 py-2.5 text-white transition-colors hover:bg-[#0E63B0]"
              aria-label={`Download the ReserveMe Android app${app.version ? ` version ${app.version}` : ''}`}
            >
              <AndroidIcon className="size-6 shrink-0" />
              <span className="leading-tight">
                <span className="block text-[10px] font-semibold tracking-wider text-white/70 uppercase">
                  Get the app
                </span>
                <span className="block text-sm font-semibold">
                  Download for Android
                  {app.version ? ` · v${app.version}` : ''}
                </span>
              </span>
            </a>
          ) : null}
        </div>

        {FOOTER_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              {group.heading}
            </p>
            <ul className="mt-3 space-y-2.5">
              {group.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-sm text-slate-600 transition-colors hover:text-[#0A1628]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-100">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs text-slate-500 lg:px-6">
          <p>© 2026 ReserveMe (reserveme.org). All rights reserved.</p>
          <p>Real-time local service scheduling &amp; interactive map directory</p>
        </div>
      </div>
    </footer>
  );
}
