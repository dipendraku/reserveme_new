'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Calendar, MapPin, ShieldCheck, Star, Users } from 'lucide-react';
import type { ProfessionalProfile } from '@/lib/types';

export interface FindProMapProps {
  providers: ProfessionalProfile[];
  selectedProviderId: string | null;
  hoveredProviderId: string | null;
  userLocation: { lat: number; lng: number } | null;
  verifiedOnly?: boolean;
  onVerifiedOnlyChange?: (verifiedOnly: boolean) => void;
  onSelectProvider: (provider: ProfessionalProfile | null) => void;
  onHoverProvider: (id: string | null) => void;
}

export function FindProMap({
  providers,
  selectedProviderId,
  verifiedOnly,
  onVerifiedOnlyChange,
  onSelectProvider,
}: FindProMapProps) {
  const [internalVerifiedOnly, setInternalVerifiedOnly] = useState(false);
  const isVerifiedOnly = verifiedOnly ?? internalVerifiedOnly;
  const visibleProviders = useMemo(
    () => (isVerifiedOnly ? providers.filter((provider) => provider.verified) : providers),
    [providers, isVerifiedOnly]
  );
  const selectedProvider =
    visibleProviders.find((provider) => provider.id === selectedProviderId) ?? null;
  const center = selectedProvider ?? visibleProviders[0];
  const latitude = center?.latitude ?? 37.781;
  const longitude = center?.longitude ?? -122.425;
  const delta = 0.025;
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - delta}%2C${latitude - delta}%2C${longitude + delta}%2C${latitude + delta}&layer=mapnik&marker=${latitude}%2C${longitude}`;

  const toggleVerified = (nextValue: boolean) => {
    if (verifiedOnly === undefined) setInternalVerifiedOnly(nextValue);
    onVerifiedOnlyChange?.(nextValue);
    if (nextValue && selectedProvider && !selectedProvider.verified) {
      onSelectProvider(null);
    }
  };

  return (
    <div className="relative h-full min-h-[500px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
      <iframe
        key={mapUrl}
        title="OpenStreetMap showing nearby professionals"
        src={mapUrl}
        className="absolute inset-0 h-full w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer"
      />

      <div className="absolute inset-x-0 top-3 z-10 flex justify-center px-3">
        <div role="group" aria-label="Filter professionals by verification" className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg">
          <button type="button" aria-pressed={!isVerifiedOnly} onClick={() => toggleVerified(false)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${!isVerifiedOnly ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            <Users className="size-3.5" /> All ({providers.length})
          </button>
          <button type="button" aria-pressed={isVerifiedOnly} onClick={() => toggleVerified(true)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${isVerifiedOnly ? 'bg-[#0D9488] text-white' : 'text-slate-700 hover:bg-emerald-50'}`}>
            <ShieldCheck className="size-3.5" /> Verified ({providers.filter((provider) => provider.verified).length})
          </button>
        </div>
      </div>

      {visibleProviders.length > 0 && (
        <div className="absolute bottom-3 left-3 right-3 z-10 flex max-h-40 gap-2 overflow-x-auto pb-1">
          {visibleProviders.slice(0, 8).map((provider) => (
            <button
              key={provider.id}
              type="button"
              onClick={() => onSelectProvider(provider)}
              className={`flex min-w-48 items-center gap-2 rounded-xl border p-2 text-left shadow-md ${selectedProviderId === provider.id ? 'border-[#0E63B0] bg-white' : 'border-slate-200 bg-white/95'}`}
            >
              <img src={provider.avatarUrl} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-[#0A1628]">{provider.businessName}</span>
                <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                  <Star className="size-3 fill-amber-400 text-amber-400" /> {provider.averageRating.toFixed(1)} · {provider.bookingEnabled ? 'Available' : 'Bookings paused'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedProvider && (
        <div className="absolute left-3 top-16 z-10 w-[min(21rem,calc(100%-1.5rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
          <div className="flex items-start gap-3">
            <img src={selectedProvider.avatarUrl} alt="" className="size-12 rounded-lg object-cover" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#0A1628]">{selectedProvider.businessName}</p>
              <p className="text-xs text-slate-500">{selectedProvider.name} · {selectedProvider.category}</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><MapPin className="size-3.5" />{selectedProvider.address}</p>
            </div>
            <button type="button" aria-label="Clear selected professional" onClick={() => onSelectProvider(null)} className="text-slate-400 hover:text-slate-700">×</button>
          </div>
          <div className="mt-3 flex gap-2">
            <Link href={`/provider/${selectedProvider.id}`} className="inline-flex h-8 flex-1 items-center justify-center rounded-lg border border-slate-200 text-xs font-semibold text-[#0A1628]">Business Profile</Link>
            {selectedProvider.bookingEnabled && <Link href={`/book?provider=${selectedProvider.id}`} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0E63B0] text-xs font-semibold text-white"><Calendar className="size-3" /> Book</Link>}
          </div>
        </div>
      )}

      {visibleProviders.length === 0 && (
        <div className="absolute inset-0 z-[1] flex items-center justify-center bg-white/70 p-6 text-center text-sm text-slate-600">No professionals match this filter.</div>
      )}
    </div>
  );
}
