'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, Globe, MapPin, Phone, Star } from 'lucide-react';
import { fastFetch } from '@/lib/api-client';
import { formatDuration, formatMoney } from '@/lib/format';
import type { ProfessionalProfile, ReviewRecord } from '@/lib/types';

export default function ProviderProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [provider, setProvider] = useState<ProfessionalProfile | null>(null);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fastFetch<{ professional: ProfessionalProfile; reviews: ReviewRecord[] }>(
      `/api/professionals/${encodeURIComponent(id)}`
    )
      .then(({ data }) => {
        setProvider(data.professional);
        setReviews(data.reviews ?? []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200" />
      </div>
    );
  }

  if (!provider) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#0A1628]">
          Specialist not found
        </h1>
        <Link
          href="/find-pro"
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#0E63B0] px-5 text-sm font-semibold text-white"
        >
          Return to Map Directory
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] pb-16">
      <div className="relative h-56 w-full overflow-hidden border-b border-slate-200 bg-slate-200 sm:h-72">
        <img
          src={provider.coverUrl}
          alt={provider.businessName}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A1628]/60 via-transparent to-transparent"
        />
      </div>

      <div className="mx-auto -mt-14 max-w-5xl px-4 lg:px-6">
        <div className="relative rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <img
                src={provider.avatarUrl}
                alt={provider.name}
                referrerPolicy="no-referrer"
                className="size-20 shrink-0 rounded-2xl object-cover border-2 border-white shadow-md"
              />
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#0A1628] sm:text-3xl">
                  {provider.businessName}
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {provider.name} · {provider.category} · {provider.neighborhood}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0A1628]">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    {provider.averageRating.toFixed(1)} ({provider.reviewCount} reviews)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={provider.bookingEnabled ? 'text-[#0D9488] font-medium' : 'text-amber-600 font-medium'}>
                    {provider.bookingEnabled ? 'Accepting Online Bookings' : 'Currently Paused'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/find-pro?focus=${provider.id}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
              >
                <MapPin className="size-3.5 text-[#0E63B0]" />
                <span>Locate on Map</span>
              </Link>
              {provider.bookingEnabled && (
                <Link
                  href={`/book?provider=${provider.id}`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                >
                  <Calendar className="size-3.5" />
                  <span>Book Appointment</span>
                </Link>
              )}
            </div>
          </div>

          <p className="mt-5 text-sm leading-6 text-slate-600">{provider.description}</p>

          <div className="mt-5 grid gap-3 border-t border-slate-100 pt-5 text-xs text-slate-600 sm:grid-cols-3">
            <span className="inline-flex items-center gap-2">
              <MapPin className="size-4 text-slate-400" />
              {provider.address}
            </span>
            <span className="inline-flex items-center gap-2">
              <Phone className="size-4 text-slate-400" />
              {provider.phone}
            </span>
            {provider.website && (
              <span className="inline-flex items-center gap-2">
                <Globe className="size-4 text-slate-400" />
                {provider.website}
              </span>
            )}
          </div>
        </div>

        {/* Services List */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-[#0A1628]">Services</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {provider.services.map((srv) => (
              <div key={srv.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">{srv.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{srv.description}</p>
                  <p className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-slate-500 tabular-nums">
                    <Clock className="size-3" />
                    {formatDuration(srv.durationMin)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                    {formatMoney(srv.priceCents)}
                  </span>
                  {provider.bookingEnabled && (
                    <Link
                      href={`/book?provider=${provider.id}&service=${srv.id}`}
                      className="inline-flex h-9 items-center rounded-lg bg-[#0A1628] px-3.5 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                    >
                      Book Now
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Reviews */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-[#0A1628]">Client Reviews</h2>
          {reviews.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No published reviews yet.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {reviews.map((rev) => (
                <div key={rev.id} className="border-b border-slate-100 pb-4 last:border-0">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-[#0A1628]">{rev.customerName}</p>
                    <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                      {rev.rating}.0 ★
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{rev.comment}</p>
                  {rev.reply && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <strong>Studio Reply:</strong> {rev.reply}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
