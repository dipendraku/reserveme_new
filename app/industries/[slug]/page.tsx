import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Scissors, HeartPulse, Dumbbell, Sparkles, Music, Briefcase, MapPin } from 'lucide-react';
import { getStore } from '@/lib/store.server';

export const dynamic = 'force-dynamic';

const INDUSTRY_META: Record<string, { title: string; subtitle: string; icon: any; desc: string; benefits: string[] }> = {
  'beauty-grooming': {
    title: 'Beauty & Grooming Specialists',
    subtitle: 'Salons, independent stylists, hair colorists & dermal suites',
    icon: Scissors,
    desc: 'ReserveMe powers top-tier salons and grooming studios with live map discovery, transparent pricing, automated wait-time updates, and zero-friction appointment booking.',
    benefits: [
      'Portrait icon markers on Google Map with Green/Red availability status',
      'Point of Sale terminal to modify billing and add retail items during ongoing visits',
      'Automatic email & WhatsApp queue notifications for waiting clients',
    ],
  },
  'health-wellness': {
    title: 'Health & Wellness Practitioners',
    subtitle: 'Physical therapy, chiropractic care & clinical wellness',
    icon: HeartPulse,
    desc: 'Clinical practices and rehabilitation specialists use ReserveMe to manage patient visit flows, coordinate multi-service therapy sessions, and secure payments seamlessly.',
    benefits: [
      'Itemized service billing with integrated tax and flat platform charges',
      'Client CRM history tracking total visits and lifetime spend',
      'Custom Supabase Custom Email notifications for visit reminders and updates',
    ],
  },
  'fitness-movement': {
    title: 'Fitness & Movement Studios',
    subtitle: 'Personal trainers, pilates instructors & mobility coaches',
    icon: Dumbbell,
    desc: 'Movement specialists leverage ReserveMe to publish class schedules, manage recurring client appointments, and accept instant wallet or card payments.',
    benefits: [
      'Weekly availability hours with custom shift slots',
      'ReserveMe Wallet top-ups for instant prepaid bookings',
      'Verified reviews and client reputation management',
    ],
  },
  'creative-photo': {
    title: 'Creative & Photography Studios',
    subtitle: 'Portrait photographers, brand visual artists & recording lofts',
    icon: Sparkles,
    desc: 'Creative professionals showcase their portfolios in admin-capped photo galleries, display studio currency pricing, and accept bookings with zero hassle.',
    benefits: [
      'Service photo galleries capped by platform administrators',
      'Custom currency support (USD, INR, EUR, GBP, CAD, AUD)',
      'Direct map pins with GPS precision',
    ],
  },
  'education-music': {
    title: 'Education & Music Coaching',
    subtitle: 'Private tutors, instrumental instructors & academic mentors',
    icon: Music,
    desc: 'Educators and music instructors use ReserveMe to organize student coaching slots, track lesson history, and automate billing.',
    benefits: [
      'Easy rescheduling and cancellation workflows',
      'Automated email notifications for lesson confirmations',
      'Client directory and engagement tracking',
    ],
  },
  'home-consulting': {
    title: 'Home & Professional Consulting',
    subtitle: 'Advisors, legal specialists & home expert consultants',
    icon: Briefcase,
    desc: 'Consultants and advisory experts manage client appointments, secure payment methods, and maintain professional web presence on ReserveMe.',
    benefits: [
      'Secure payment methods including cards, UPI, and Apple Pay',
      'Dedicated Professional Cockpit to manage upcoming client queues',
      'Search engine optimized public profiles for high discovery',
    ],
  },
};

export async function generateStaticParams() {
  return Object.keys(INDUSTRY_META).map((slug) => ({ slug }));
}

export default async function IndustryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const info = INDUSTRY_META[slug] || {
    title: 'Professional Specialists',
    subtitle: 'Local service providers on ReserveMe',
    icon: Briefcase,
    desc: 'Discover verified professionals using ReserveMe for seamless appointment booking and queue management.',
    benefits: ['Interactive map discovery', 'Instant bookings', 'Secure payment settlement'],
  };

  const store = getStore();
  const matchedPros = store.professionals.filter(
    (p) => p.category.toLowerCase().includes(info.title.toLowerCase().split(' ')[0]) || p.verified
  );

  const IconComponent = info.icon;

  return (
    <div className="bg-[#F8FAFC] pb-16">
      <div className="bg-[#0A1628] py-16 text-white">
        <div className="mx-auto max-w-5xl px-4 lg:px-6 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-sky-300">
            <IconComponent className="size-4" />
            <span>ReserveMe Industry Solutions</span>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{info.title}</h1>
          <p className="max-w-2xl text-sm text-slate-300">{info.subtitle}</p>
        </div>
      </div>

      <div className="mx-auto -mt-6 max-w-5xl px-4 lg:px-6 space-y-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm space-y-6">
          <h2 className="font-display text-xl font-semibold text-[#0A1628]">
            How {info.title} Use ReserveMe
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">{info.desc}</p>

          <div className="space-y-3 pt-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Key Platform Advantages
            </p>
            {info.benefits.map((b, idx) => (
              <div key={idx} className="flex items-start gap-3 text-xs text-slate-700">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#0D9488]" />
                <span>{b}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-4">
            <Link
              href="/find-pro"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0E63B0] px-5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
            >
              <MapPin className="size-3.5" />
              <span>Browse {info.title} on Map</span>
            </Link>
            <Link
              href="/contact"
              className="inline-flex h-10 items-center rounded-xl border border-slate-200 px-5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
            >
              Request Enterprise Setup
            </Link>
          </div>
        </div>

        {/* Featured Pros in this Category */}
        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#0A1628]">
            Featured Specialists in this Sector
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {matchedPros.slice(0, 3).map((pro) => (
              <div
                key={pro.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start gap-3.5">
                  <img
                    src={pro.avatarUrl}
                    alt={pro.name}
                    referrerPolicy="no-referrer"
                    className="size-13 rounded-xl object-cover border border-slate-200"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0A1628]">{pro.businessName}</p>
                    <p className="text-xs text-slate-500">
                      {pro.name} · {pro.landmark || pro.neighborhood}
                    </p>
                    <p className="mt-1 font-mono text-xs font-semibold text-amber-600">
                      {pro.averageRating.toFixed(1)} ★ ({pro.reviewCount} reviews)
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="font-mono text-xs text-slate-500">
                    ~{pro.averageWaitMinutes} min wait
                  </span>
                  <Link
                    href={`/provider/${pro.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                  >
                    <span>View Profile</span>
                    <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
