'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import type { MobileAppRelease, SocialLinks } from '@/lib/types';

/** Android robot glyph (lucide has no brand icons). */
function AndroidIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.6 9.48l1.84-3.18a.4.4 0 0 0-.15-.55.4.4 0 0 0-.55.15l-1.86 3.22A11.4 11.4 0 0 0 12 8.06c-1.77 0-3.44.4-4.88 1.06L5.26 5.9a.4.4 0 0 0-.55-.15.4.4 0 0 0-.15.55L6.4 9.48A10.2 10.2 0 0 0 1.5 17.2h21a10.2 10.2 0 0 0-4.9-7.72M7 14.6a.94.94 0 1 1 0-1.88.94.94 0 0 1 0 1.88m10 0a.94.94 0 1 1 0-1.88.94.94 0 0 1 0 1.88" />
    </svg>
  );
}

const SOCIAL_META: Array<{ key: keyof SocialLinks; label: string }> = [
  { key: 'youtube', label: 'YouTube' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'x', label: 'X (Twitter)' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'instagram', label: 'Instagram' },
];

function SocialIcon({ network, className }: { network: keyof SocialLinks; className?: string }) {
  switch (network) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M24 12.1C24 5.4 18.6 0 12 0S0 5.4 0 12.1C0 18.1 4.4 23.1 10.1 24v-8.4H7.1v-3.5h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9v2.3h3.4l-.5 3.5h-2.9V24C19.6 23.1 24 18.1 24 12.1Z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M18.9 2h3.7l-8.1 9.3L24 22h-7.4l-5.8-7.6L4.1 22H.4l8.7-9.9L0 2h7.6l5.2 6.9L18.9 2Zm-1.3 17.9h2L6.5 4H4.4l13.2 15.9Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M16.6 0h-3.4v14.4a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V8.1a6.6 6.6 0 0 0-.9-.1 6.4 6.4 0 1 0 6.4 6.4V7.7a8.1 8.1 0 0 0 4.8 1.6V5.9a4.9 4.9 0 0 1-4.9-4.9V0Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
          className={className}
        >
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
          <circle cx="12" cy="12" r="4.2" />
          <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );
  }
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

let siteConfigPromise: Promise<{ socialLinks?: SocialLinks } | null> | null = null;

function fetchSiteConfig(): Promise<{ socialLinks?: SocialLinks } | null> {
  siteConfigPromise ??= fetch('/api/site-config', { cache: 'no-store' })
    .then((res) => (res.ok ? (res.json() as Promise<{ socialLinks?: SocialLinks }>) : null))
    .catch(() => null);
  return siteConfigPromise;
}

export function SiteFooter({
  androidApp,
  socialLinks,
}: {
  androidApp?: MobileAppRelease;
  socialLinks?: SocialLinks;
}) {
  // The server value covers dynamic pages instantly; this keeps statically
  // rendered pages correct after an admin publishes a new build.
  const [release, setRelease] = useState<MobileAppRelease | null>(androidApp ?? null);
  const [social, setSocial] = useState<SocialLinks | null>(socialLinks ?? null);

  useEffect(() => {
    let active = true;
    void fetchRelease().then((data) => {
      if (active && data) setRelease(data);
    });
    void fetchSiteConfig().then((data) => {
      if (active && data?.socialLinks) setSocial(data.socialLinks);
    });
    return () => {
      active = false;
    };
  }, []);

  const app = release ?? androidApp;
  const links = social ?? socialLinks;
  const activeSocial = links
    ? SOCIAL_META.filter((item) => Boolean(links[item.key]))
    : [];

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

          {activeSocial.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                Follow ReserveMe
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {activeSocial.map((item) => (
                  <a
                    key={item.key}
                    href={links?.[item.key]}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`ReserveMe on ${item.label}`}
                    title={item.label}
                    className="inline-flex size-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#0E63B0] hover:bg-[#0E63B0] hover:text-white"
                  >
                    <SocialIcon network={item.key} className="size-4" />
                  </a>
                ))}
              </div>
            </div>
          )}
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
          <p>
            Developed and Managed by{' '}
            <a
              href="https://licomanagement.com/"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[#0E63B0] transition-colors hover:text-[#0A4A8A]"
            >
              Lico Management Team
            </a>
          </p>
          <p>Real-time local service scheduling &amp; interactive map directory</p>
        </div>
      </div>
    </footer>
  );
}
