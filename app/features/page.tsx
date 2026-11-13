import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

const CAPABILITIES = [
  {
    num: '01',
    title: 'Portrait Image Pins on Google Maps',
    desc: 'Specialists appear on the neighborhood map with their studio portrait icon, live rating, and anchored booking card.',
    href: '/find-pro',
    cta: 'Explore Map',
  },
  {
    num: '02',
    title: 'Single-Roundtrip Cached API',
    desc: 'Consolidated API handlers combine provider profiles, reviews, and geo-distances in one payload with ETag caching.',
    href: '/find-pro',
    cta: 'Try Fast Search',
  },
  {
    num: '03',
    title: 'Dedicated Professional Cockpit',
    desc: 'Manage appointments, Deliver Service checkout, catalog pricing, weekly hours, and map coordinates.',
    href: '/dashboard',
    cta: 'Open Cockpit',
  },
  {
    num: '04',
    title: 'Dedicated Customer & Admin Dashboards',
    desc: 'Customers reschedule or review visits while Admins verify specialists and govern platform bookings.',
    href: '/customer',
    cta: 'Open Customer Portal',
  },
];

export default function FeaturesPage() {
  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">Features</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0A1628] sm:text-4xl">
            Everything needed to discover, book, and operate local services
          </h1>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {CAPABILITIES.map((item) => (
            <div
              key={item.num}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7"
            >
              <div>
                <p className="font-mono text-xs font-semibold text-[#0E63B0]">{item.num}.</p>
                <h2 className="mt-2 font-display text-xl font-semibold text-[#0A1628]">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.desc}</p>
              </div>
              <Link
                href={item.href}
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0E63B0] hover:underline"
              >
                <span>{item.cta}</span>
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
