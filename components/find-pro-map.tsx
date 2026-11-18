'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { APIProvider, AdvancedMarker, Map, useMap } from '@vis.gl/react-google-maps';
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

const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
/** AdvancedMarkerElement requires a Map ID; DEMO_MAP_ID is Google's documented test value. */
const GOOGLE_MAPS_MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';
const DEFAULT_CENTER = { lat: 27.7172, lng: 85.324 };

declare global {
  interface Window {
    /** Called by the Maps JavaScript API when the key is rejected (billing/authorization). */
    gm_authFailure?: () => void;
  }
}

interface Coordinates {
  lat: number;
  lng: number;
}

function osmEmbedUrl(latitude: number, longitude: number): string {
  const delta = 0.025;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - delta}%2C${latitude - delta}%2C${longitude + delta}%2C${latitude + delta}&layer=mapnik&marker=${latitude}%2C${longitude}`;
}

function coordinatesOf(provider: ProfessionalProfile): Coordinates | null {
  if (typeof provider.latitude !== 'number' || typeof provider.longitude !== 'number') return null;
  return { lat: provider.latitude, lng: provider.longitude };
}

/** Pans to the selected professional without hijacking the user's own panning. */
function MapCamera({ focus }: { focus: { position: Coordinates; zoom: number } | null }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !focus) return;
    map.panTo(focus.position);
    map.setZoom(focus.zoom);
  }, [map, focus]);

  return null;
}

export function FindProMap({
  providers,
  selectedProviderId,
  hoveredProviderId,
  userLocation,
  verifiedOnly,
  onVerifiedOnlyChange,
  onSelectProvider,
  onHoverProvider,
}: FindProMapProps) {
  const [internalVerifiedOnly, setInternalVerifiedOnly] = useState(false);
  const [mapsUnavailable, setMapsUnavailable] = useState(false);
  const isVerifiedOnly = verifiedOnly ?? internalVerifiedOnly;
  const visibleProviders = useMemo(
    () => (isVerifiedOnly ? providers.filter((provider) => provider.verified) : providers),
    [providers, isVerifiedOnly]
  );
  const selectedProvider =
    visibleProviders.find((provider) => provider.id === selectedProviderId) ?? null;
  const center = selectedProvider ?? visibleProviders[0];
  const resolvedCenter: Coordinates =
    (center ? coordinatesOf(center) : null) ?? userLocation ?? DEFAULT_CENTER;

  const cameraFocus = useMemo<{ position: Coordinates; zoom: number } | null>(() => {
    const target = selectedProvider ?? visibleProviders[0];
    const position = target ? coordinatesOf(target) : null;
    if (!position) return null;
    // Recenter when the list finishes loading and when a professional is picked.
    return { position, zoom: selectedProvider ? 15 : 12 };
  }, [selectedProvider, visibleProviders]);

  // Google calls gm_authFailure when the key is rejected, but a billing-blocked
  // key only shows an in-map notice. Probe the key on the server as well so the
  // page can fall back to OpenStreetMap instead of rendering a broken map.
  useEffect(() => {
    window.gm_authFailure = () => setMapsUnavailable(true);
    return () => {
      delete window.gm_authFailure;
    };
  }, []);

  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) return;
    let active = true;
    fetch('/api/maps/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { enabled?: boolean } | null) => {
        if (active && data && data.enabled === false) setMapsUnavailable(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const toggleVerified = (nextValue: boolean) => {
    if (verifiedOnly === undefined) setInternalVerifiedOnly(nextValue);
    onVerifiedOnlyChange?.(nextValue);
    if (nextValue && selectedProvider && !selectedProvider.verified) {
      onSelectProvider(null);
    }
  };

  return (
    <div className="relative h-full min-h-[500px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
      {GOOGLE_MAPS_API_KEY && !mapsUnavailable ? (
        <APIProvider apiKey={GOOGLE_MAPS_API_KEY} onError={() => setMapsUnavailable(true)}>
          <Map
            mapId={GOOGLE_MAPS_MAP_ID}
            defaultCenter={resolvedCenter}
            defaultZoom={13}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            className="absolute inset-0 h-full w-full"
            style={{ width: '100%', height: '100%' }}
          >
            <MapCamera focus={cameraFocus} />

            {userLocation && (
              <AdvancedMarker position={userLocation} title="Your location">
                <div className="size-4 rounded-full border-2 border-white bg-[#0E63B0] shadow-md ring-4 ring-[#0E63B0]/25" />
              </AdvancedMarker>
            )}

            {visibleProviders.map((provider) => {
              const position = coordinatesOf(provider);
              if (!position) return null;
              const isSelected = provider.id === selectedProviderId;
              const isHovered = provider.id === hoveredProviderId;
              return (
                <AdvancedMarker
                  key={provider.id}
                  position={position}
                  title={`${provider.businessName} · ${provider.bookingEnabled ? 'Available' : 'Bookings paused'}`}
                  onClick={() => onSelectProvider(provider)}
                  zIndex={isSelected ? 3 : isHovered ? 2 : 1}
                >
                  <button
                    type="button"
                    onMouseEnter={() => onHoverProvider(provider.id)}
                    onMouseLeave={() => onHoverProvider(null)}
                    onFocus={() => onHoverProvider(provider.id)}
                    onBlur={() => onHoverProvider(null)}
                    aria-label={`Select ${provider.businessName}`}
                    className={`flex items-center gap-1.5 rounded-full border-2 bg-white py-1 pl-1 pr-2 shadow-lg transition-transform ${
                      isSelected
                        ? 'scale-110 border-[#0E63B0]'
                        : isHovered
                          ? 'scale-105 border-[#0E63B0]'
                          : 'border-white'
                    }`}
                  >
                    <img
                      src={provider.avatarUrl}
                      alt=""
                      className="size-7 rounded-full object-cover"
                    />
                    <span className="max-w-28 truncate text-[11px] font-semibold text-[#0A1628]">
                      {provider.businessName}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full ${
                        provider.bookingEnabled ? 'bg-emerald-500' : 'bg-rose-400'
                      }`}
                    />
                  </button>
                </AdvancedMarker>
              );
            })}
          </Map>
        </APIProvider>
      ) : mapsUnavailable ? (
        <>
          <iframe
            key={`${resolvedCenter.lat},${resolvedCenter.lng}`}
            title="OpenStreetMap showing nearby professionals"
            src={osmEmbedUrl(resolvedCenter.lat, resolvedCenter.lng)}
            className="absolute inset-0 h-full w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
          <p className="absolute bottom-16 left-3 z-10 max-w-xs rounded-lg border border-amber-200 bg-amber-50/95 px-3 py-2 text-[11px] text-amber-800">
            Google Maps could not be loaded with the configured API key (billing or key
            restrictions). Showing OpenStreetMap instead.
          </p>
        </>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-50 p-8 text-center">
          <MapPin className="size-6 text-[#0E63B0]" />
          <p className="text-sm font-semibold text-[#0A1628]">Google Maps is not configured</p>
          <p className="max-w-sm text-xs text-slate-500">
            Add{' '}
            <code className="rounded bg-white px-1 py-0.5">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to{' '}
            <code className="rounded bg-white px-1 py-0.5">.env</code> and restart the server to show
            the interactive specialists map.
          </p>
        </div>
      )}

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
