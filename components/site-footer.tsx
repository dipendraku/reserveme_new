import Link from 'next/link';

const FOOTER_GROUPS = [
  {
    heading: 'Marketplace',
    links: [
      { label: 'Find Professionals', href: '/find-pro' },
      { label: 'Industries', href: '/industries' },
      { label: 'Book Appointment', href: '/book' },
      { label: 'Pricing', href: '/pricing' },
    ],
  },
  {
    heading: 'Workspaces',
    links: [
      { label: 'Customer Dashboard', href: '/customer' },
      { label: 'Professional Cockpit', href: '/dashboard' },
      { label: 'Admin Console', href: '/admin' },
      { label: 'Sign In / Switch Role', href: '/login' },
    ],
  },
  {
    heading: 'Platform',
    links: [
      { label: 'Features', href: '/features' },
      { label: 'Interactive Map', href: '/find-pro' },
      { label: 'Provider Onboarding', href: '/signup?type=professional' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-[1.5fr_repeat(3,1fr)] lg:px-6">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[#0A1628]"
          >
            <svg aria-hidden="true" viewBox="0 0 28 28" className="size-6 text-[#0E63B0]" fill="none">
              <rect x="2" y="2" width="24" height="24" rx="7" fill="currentColor" />
              <path
                d="M9 19V9h5.2c2.1 0 3.5 1.15 3.5 3.1 0 1.4-.8 2.45-2.1 2.85L18.2 19h-2.55l-2.3-3.75H11.3V19H9Zm2.3-5.65h2.7c.95 0 1.5-.48 1.5-1.25s-.55-1.25-1.5-1.25h-2.7v2.5Z"
                fill="#FFFFFF"
              />
            </svg>
            <span>ReserveMe</span>
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-6 text-slate-600">
            Local service discovery and appointment management built for customers, independent specialists, and multi-studio operators.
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
          <p>© 2026 ReserveMe. All rights reserved.</p>
          <p>San Francisco Bay Area · Real-time scheduling &amp; map directory</p>
        </div>
      </div>
    </footer>
  );
}
