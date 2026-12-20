'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Clock, Search } from 'lucide-react';

export interface ProviderServiceRow {
  id: string;
  name: string;
  description: string;
  category: string;
  durationLabel: string;
  waitLabel: string;
  priceLabel: string;
  priceCents: number;
  durationMin: number;
  bookHref: string | null;
}

interface ProviderServicesListProps {
  services: ProviderServiceRow[];
  currency: string;
  providerCurrency: string;
  converted: boolean;
  acceptedPayments: string;
}

type ServiceSort = 'default' | 'price_asc' | 'price_desc' | 'duration_asc';

export function ProviderServicesList({
  services,
  currency,
  providerCurrency,
  converted,
  acceptedPayments,
}: ProviderServicesListProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sortBy, setSortBy] = useState<ServiceSort>('default');

  const categories = useMemo(
    () => Array.from(new Set(services.map((srv) => srv.category).filter(Boolean))).sort(),
    [services]
  );

  const visibleServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = services.filter((srv) => {
      if (category !== 'all' && srv.category !== category) return false;
      if (!q) return true;
      return [srv.name, srv.description, srv.category].join(' ').toLowerCase().includes(q);
    });
    if (sortBy === 'default') return filtered;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceCents - b.priceCents;
      if (sortBy === 'price_desc') return b.priceCents - a.priceCents;
      return a.durationMin - b.durationMin;
    });
  }, [services, query, category, sortBy]);

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-[#0A1628]">
          Services &amp; Pricing ({currency})
        </h2>
        <span className="text-xs text-slate-500">Accepted: {acceptedPayments}</span>
      </div>
      {converted && (
        <p className="mt-1 text-[11px] text-slate-500">
          Converted estimate from the studio&apos;s {providerCurrency} rate (studio rate shown in
          brackets).
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search services…"
            aria-label="Search services"
            className="h-9 w-56 rounded-lg border border-slate-200 pl-8 pr-3 text-xs"
          />
        </div>
        {categories.length > 0 && (
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter services by category"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
          >
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        )}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as ServiceSort)}
          aria-label="Sort services"
          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600"
        >
          <option value="default">Default order</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="duration_asc">Duration: short to long</option>
        </select>
        <span className="ml-auto text-xs text-slate-500 tabular-nums">
          {visibleServices.length} of {services.length} service{services.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="mt-4 divide-y divide-slate-100">
        {visibleServices.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">
            No services match your search or filter.
          </p>
        )}
        {visibleServices.map((srv) => (
          <div key={srv.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <p className="text-sm font-semibold text-[#0A1628]">{srv.name}</p>
              <p className="mt-0.5 text-xs text-slate-500">{srv.description}</p>
              <p className="mt-1 inline-flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 tabular-nums">
                {srv.category && (
                  <>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-sans text-[10px] font-semibold text-slate-600">
                      {srv.category}
                    </span>
                    <span>·</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3" />
                  {srv.durationLabel}
                </span>
                <span>·</span>
                <span>{srv.waitLabel}</span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-semibold text-[#0A1628] tabular-nums">
                {srv.priceLabel}
              </span>
              {srv.bookHref && (
                <Link
                  href={srv.bookHref}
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
  );
}
