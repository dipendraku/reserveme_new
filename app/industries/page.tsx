import Link from 'next/link';
import { ArrowRight, Briefcase, Dumbbell, HeartPulse, Music, Scissors, Sparkles } from 'lucide-react';

const INDUSTRIES = [
  {
    name: 'Beauty & Grooming',
    desc: 'Salons, colorists, estheticians, and skincare specialists managing repeat bookings and product add-ons.',
    icon: Scissors,
  },
  {
    name: 'Health & Wellness',
    desc: 'Physical therapists, wellness practitioners, and bodyworkers needing structured intake and scheduling.',
    icon: HeartPulse,
  },
  {
    name: 'Fitness & Movement',
    desc: 'Reformer Pilates labs, mobility coaches, and 1:1 personal trainers organizing recurring sessions.',
    icon: Dumbbell,
  },
  {
    name: 'Creative & Photo',
    desc: 'Portrait studios, brand photographers, and creative consultants booking fixed-block studio shoots.',
    icon: Sparkles,
  },
  {
    name: 'Education & Music',
    desc: 'Guitar instructors, vocal coaches, and private tutors tracking recurring student lesson progress.',
    icon: Music,
  },
  {
    name: 'Home & Consulting',
    desc: 'Advisory professionals, organizers, and local service specialists coordinating neighborhood visits.',
    icon: Briefcase,
  },
];

export default function IndustriesPage() {
  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
            Industries
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0A1628] sm:text-4xl">
            Built for independent studios and local service teams
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Select any category below to filter verified specialists directly on the interactive Google Map.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {INDUSTRIES.map((ind) => {
            const Icon = ind.icon;
            return (
              <Link
                key={ind.name}
                href={`/find-pro?category=${encodeURIComponent(ind.name)}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-colors hover:border-[#0E63B0]"
              >
                <div>
                  <span className="inline-flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#0E63B0]">
                    <Icon className="size-5" />
                  </span>
                  <h2 className="mt-4 font-display text-lg font-semibold text-[#0A1628]">
                    {ind.name}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{ind.desc}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E63B0]">
                  <span>View Specialists on Map</span>
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
