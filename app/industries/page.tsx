import React from 'react';
import Link from 'next/link';
import { ArrowRight, Briefcase, Dumbbell, HeartPulse, Music, Scissors, Sparkles } from 'lucide-react';

export const dynamic = 'force-dynamic';

const INDUSTRIES = [
  { slug: 'beauty-grooming', name: 'Beauty & Grooming', desc: 'Salons, stylists & dermal suites', icon: Scissors },
  { slug: 'health-wellness', name: 'Health & Wellness', desc: 'Physical therapy & clinical care', icon: HeartPulse },
  { slug: 'fitness-movement', name: 'Fitness & Movement', desc: 'Pilates, strength & mobility labs', icon: Dumbbell },
  { slug: 'creative-photo', name: 'Creative & Photo', desc: 'Portrait & brand photography lofts', icon: Sparkles },
  { slug: 'education-music', name: 'Education & Music', desc: 'Private coaching & studio lessons', icon: Music },
  { slug: 'home-consulting', name: 'Home & Consulting', desc: 'Advisory & specialist sessions', icon: Briefcase },
];

export default function IndustriesIndexPage() {
  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0A1628] sm:text-4xl">
            Explore Industries Powered by ReserveMe
          </h1>
          <p className="text-sm text-slate-600">
            Discover how verified professionals across diverse sectors use our interactive map discovery, POS billing, and real-time queue management.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {INDUSTRIES.map((ind) => {
            const Icon = ind.icon;
            return (
              <Link
                key={ind.slug}
                href={`/industries/${ind.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-[#0E63B0] hover:shadow-md"
              >
                <div className="space-y-4">
                  <div className="flex size-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#0E63B0] transition-colors group-hover:bg-[#0E63B0] group-hover:text-white">
                    <Icon className="size-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[#0A1628] group-hover:text-[#0E63B0]">
                      {ind.name}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{ind.desc}</p>
                  </div>
                </div>
                <div className="mt-6 flex items-center gap-1.5 text-xs font-semibold text-[#0E63B0]">
                  <span>Learn how professionals use ReserveMe</span>
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
