import React from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, CheckCircle2, Clock, MapPin, Percent, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';

export const dynamic = 'force-dynamic';

export default function AboutPage() {
  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 lg:px-6 space-y-16">
        {/* Hero Section */}
        <div className="mx-auto max-w-3xl text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1 text-xs font-semibold text-[#0E63B0]">
            <Sparkles className="size-3.5" />
            <span>About ReserveMe (reserveme.org)</span>
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#0A1628] sm:text-5xl lg:text-6xl">
            Helping You Reserve Local Services, Save Time &amp; Unlock Real-Time Offers
          </h1>
          <p className="text-base leading-relaxed text-slate-600 sm:text-lg">
            ReserveMe is a next-generation startup transforming how communities connect with verified local professionals. Whether you need beauty &amp; grooming, wellness therapy, fitness coaching, or professional consulting, we make discovery, real-time queuing, and instant discounts effortless.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              href="/find-pro"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0A1628] px-6 text-sm font-semibold text-white shadow-md transition-all hover:bg-[#0E63B0]"
            >
              <span>Explore Live Map</span>
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex h-11 items-center rounded-xl border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Contact Our Team
            </Link>
          </div>
        </div>

        {/* Core Value Pillars */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
            <div className="flex size-12 items-center justify-center rounded-xl bg-sky-50 text-[#0E63B0]">
              <Clock className="size-6" />
            </div>
            <h2 className="mt-6 font-display text-lg font-semibold text-[#0A1628]">
              Save Valuable Time
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Skip endless phone calls and waiting rooms. Our live availability tracking and instant queue scheduling let you lock in appointments at your exact convenience.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
            <div className="flex size-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Percent className="size-6" />
            </div>
            <h2 className="mt-6 font-display text-lg font-semibold text-[#0A1628]">
              Real-Time Discounted Offers
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Discover exclusive flash discounts and special rates published directly by local service providers during off-peak hours, helping you get top-tier care for less.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs sm:col-span-2 lg:col-span-1">
            <div className="flex size-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <ShieldCheck className="size-6" />
            </div>
            <h2 className="mt-6 font-display text-lg font-semibold text-[#0A1628]">
              Verified Professionals
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Every professional studio on ReserveMe is vetted with verified credentials, customer reviews, and transparent pricing with zero hidden fees.
            </p>
          </div>
        </div>

        {/* Story & Mission Section */}
        <div className="grid gap-10 lg:grid-cols-2 items-center rounded-3xl border border-slate-200 bg-white p-8 lg:p-12 shadow-xs">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              Our Mission
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#0A1628] sm:text-3xl">
              Bridging the Gap Between Neighborhood Businesses &amp; Modern Clients
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Founded with a vision to empower local economies, ReserveMe (reserveme.org) provides independent businesses—from boutique salons to specialized coaching studios—with state-of-the-art POS terminals, queue management, and WhatsApp &amp; Email automated notifications.
            </p>
            <ul className="space-y-3 text-sm text-slate-700">
              <li className="flex items-center gap-3">
                <CheckCircle2 className="size-5 text-[#0D9488] shrink-0" />
                <span>Interactive map discovery with portrait photo markers &amp; green/red availability dots.</span>
              </li>
              <li className="flex items-center gap-3">
                <CheckCircle2 className="size-5 text-[#0D9488] shrink-0" />
                <span>Multi-currency support and flexible flat platform fees set by administrators.</span>
              </li>
              <li className="flex items-center gap-3">
                <CheckCircle2 className="size-5 text-[#0D9488] shrink-0" />
                <span>Automated instant WhatsApp &amp; Email notifications for queues and average wait times.</span>
              </li>
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 space-y-6">
            <div className="flex items-center gap-3">
              <BrandLogo size={42} />
              <div>
                <p className="font-display font-bold text-[#0A1628]">ReserveMe Operations</p>
                <p className="text-xs text-slate-500">Global Headquarter &amp; Regional Presence</p>
              </div>
            </div>
            <div className="space-y-4 text-sm text-slate-600 border-t border-slate-200 pt-6">
              <div className="flex items-start gap-3">
                <MapPin className="size-5 text-[#0E63B0] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#0A1628]">Head Branch: Kathmandu, Nepal</p>
                  <p className="text-xs text-slate-500">New Baneshwar, Kathmandu 44600</p>
                  <p className="text-xs font-mono text-slate-600 mt-0.5">+977-9802608547</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="size-5 text-[#0E63B0] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#0A1628]">Regional Office: Gorakhpur, India</p>
                  <p className="text-xs text-slate-500">Uttar Pradesh, India</p>
                  <p className="text-xs font-mono text-slate-600 mt-0.5">+91-9956198406</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* CTA Footer Banner */}
        <div className="rounded-3xl bg-[#0A1628] px-8 py-12 text-center text-white space-y-6 shadow-xl">
          <h2 className="font-display text-2xl font-bold sm:text-3xl">
            Ready to Experience Effortless Local Booking?
          </h2>
          <p className="mx-auto max-w-xl text-sm text-slate-300">
            Join thousands of satisfied customers saving time and discovering trusted professionals on reserveme.org today.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link
              href="/find-pro"
              className="inline-flex h-11 items-center rounded-xl bg-white px-6 text-sm font-semibold text-[#0A1628] hover:bg-slate-100"
            >
              Find Pros on Map
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-11 items-center rounded-xl border border-slate-700 bg-transparent px-6 text-sm font-semibold text-white hover:bg-white/10"
            >
              Create Free Account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
