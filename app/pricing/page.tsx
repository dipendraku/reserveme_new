import Link from 'next/link';
import { Check } from 'lucide-react';

const PLANS = [
  {
    name: 'For Customers',
    price: '$0',
    cadence: 'Always free',
    desc: 'Discover specialists on the map, reserve time slots, and manage every booking.',
    items: [
      'Interactive Google Map discovery',
      'Instant rescheduling & cancellation',
      'Saved specialists shortlist',
      'Verified post-visit reviews',
    ],
    href: '/find-pro',
    cta: 'Find a Specialist',
    featured: false,
  },
  {
    name: 'For Independent Pros',
    price: '$29',
    cadence: 'per month',
    desc: 'Full studio cockpit with portrait map pin, Deliver Service checkout, and CRM.',
    items: [
      'Verified portrait icon on Google Map',
      'Unlimited services & weekly hours',
      'Deliver Service payment settlement',
      'Client CRM & review responses',
    ],
    href: '/dashboard',
    cta: 'Open Pro Cockpit',
    featured: true,
  },
  {
    name: 'For Multi-Studio Operators',
    price: '$89',
    cadence: 'per month',
    desc: 'Centralized Admin Console for verification, multi-provider scheduling, and governance.',
    items: [
      'Dedicated Admin Governance Console',
      'Provider verification & status controls',
      'Platform-wide booking & GMV analytics',
      'Category, tax & reminder configuration',
    ],
    href: '/admin',
    cta: 'Open Admin Console',
    featured: false,
  },
];

export default function PricingPage() {
  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">Pricing</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0A1628] sm:text-4xl">
            Transparent plans by workspace role
          </h1>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-7 ${
                plan.featured ? 'border-[#0E63B0] ring-2 ring-[#0E63B0]/15' : 'border-slate-200'
              }`}
            >
              <div>
                <h2 className="font-display text-lg font-semibold text-[#0A1628]">{plan.name}</h2>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-semibold text-[#0A1628] tabular-nums">
                    {plan.price}
                  </span>
                  <span className="text-xs text-slate-500">{plan.cadence}</span>
                </div>
                <p className="mt-3 text-sm text-slate-600">{plan.desc}</p>
                <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-center gap-2 text-sm text-slate-700">
                      <Check className="size-4 shrink-0 text-[#0D9488]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={plan.href}
                className={`mt-7 inline-flex h-10 items-center justify-center rounded-xl text-xs font-semibold transition-colors ${
                  plan.featured
                    ? 'bg-[#0E63B0] text-white hover:bg-[#0A4A8A]'
                    : 'bg-[#0A1628] text-white hover:bg-[#0E63B0]'
                }`}
              >
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
