import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';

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

export function SiteFooter() {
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
