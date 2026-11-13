'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  APIProvider,
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { Calendar, Clock, MapPin, Phone, ShieldCheck, Star, Users } from 'lucide-react';
import { formatDuration, formatMoney } from '@/lib/format';
import type { ProfessionalProfile } from '@/lib/types';

const Z_INDEX_SELECTED = 1000;
const Z_INDEX_HOVER = 999;

interface MarkerItemProps {
  provider: ProfessionalProfile;
  baseZIndex: number;
  isSelected: boolean;
  isHovered: boolean;
  onHover: (id: string | null) => void;
  onSelect: (provider: ProfessionalProfile, marker: google.maps.marker.AdvancedMarkerElement) => void;
  onMarkerActive: (marker: google.maps.marker.AdvancedMarkerElement) => void;
}

function ProfessionalImageMarker({
  provider,
  baseZIndex,
  isSelected,
  isHovered,
  onHover,
  onSelect,
  onMarkerActive,
}: MarkerItemProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  useEffect(() => {
    if (isSelected && marker) {
      onMarkerActive(marker);
    }
  }, [isSelected, marker, onMarkerActive]);

  const zIndex = isSelected
    ? Z_INDEX_SELECTED
    : isHovered
      ? Z_INDEX_HOVER
      : baseZIndex;

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: provider.latitude, lng: provider.longitude }}
      anchorPoint={AdvancedMarkerAnchorPoint.BOTTOM}
      zIndex={zIndex}
      title={`${provider.businessName} — ${provider.name} (${provider.bookingEnabled ? 'Available' : 'Not Accepting'})`}
      onMouseEnter={() => onHover(provider.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => {
        if (marker) {
          onSelect(provider, marker);
        }
      }}
    >
      {/* Custom Business/Profile Image Icon Marker with Green/Red Availability Dot */}
      <div className="group flex flex-col items-center cursor-pointer select-none">
        <div
          className={`relative rounded-full p-0.5 transition-transform duration-150 ${
            isSelected
              ? 'scale-115 bg-[#0E63B0] shadow-[0_10px_24px_rgba(14,99,176,0.45)]'
              : isHovered
                ? 'scale-110 bg-[#0A1628] shadow-[0_8px_20px_rgba(10,22,40,0.3)]'
                : 'bg-white shadow-[0_6px_16px_rgba(10,22,40,0.22)]'
          }`}
        >
          <div className="size-11 overflow-hidden rounded-full border-2 border-white bg-slate-200">
            <img
              src={provider.avatarUrl}
              alt={provider.businessName}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          {/* Live Availability Indicator Dot: Green = Accepting, Red = Not Accepting */}
          <span
            title={
              provider.bookingEnabled
                ? 'Accepting Reservations'
                : 'Currently Not Accepting Reservations'
            }
            className={`absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-white shadow-xs ${
              provider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
            }`}
          />
          {provider.verified && (
            <span
              title="Verified Professional"
              className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full border border-white bg-[#0D9488] text-[9px] font-bold text-white"
            >
              ✓
            </span>
          )}
        </div>

        {/* Crisp compact business/pro tag under portrait icon */}
        <div
          className={`mt-1 flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-sm whitespace-nowrap transition-colors ${
            isSelected
              ? 'border-[#0E63B0] bg-[#0E63B0] text-white'
              : 'border-slate-200 bg-white text-[#0A1628]'
          }`}
        >
          <span
            className={`inline-block size-2 rounded-full ${
              provider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
            }`}
            aria-hidden="true"
          />
          <span>{provider.businessName.split(' ').slice(0, 2).join(' ')}</span>
          <span aria-hidden="true" className={isSelected ? 'text-sky-200' : 'text-slate-300'}>
            ·
          </span>
          <span className="tabular-nums">{provider.averageRating.toFixed(1)}★</span>
        </div>

        {/* Pin stem */}
        <div
          className={`h-2 w-0.5 ${isSelected ? 'bg-[#0E63B0]' : 'bg-[#0A1628]/70'}`}
          aria-hidden="true"
        />
      </div>
    </AdvancedMarker>
  );
}

function MapCameraController({
  focusProvider,
  userLocation,
}: {
  focusProvider: ProfessionalProfile | null;
  userLocation: { lat: number; lng: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !focusProvider) return;
    map.panTo({ lat: focusProvider.latitude, lng: focusProvider.longitude });
    const zoom = map.getZoom();
    if (!zoom || zoom < 13) {
      map.setZoom(14);
    }
  }, [map, focusProvider]);

  useEffect(() => {
    if (!map || !userLocation) return;
    map.panTo(userLocation);
    map.setZoom(13);
  }, [map, userLocation]);

  return null;
}

export interface FindProMapProps {
  apiKey: string;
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
  apiKey,
  providers,
  selectedProviderId,
  hoveredProviderId,
  userLocation,
  verifiedOnly: controlledVerifiedOnly,
  onVerifiedOnlyChange,
  onSelectProvider,
  onHoverProvider,
}: FindProMapProps) {
  const [internalVerifiedOnly, setInternalVerifiedOnly] = useState(false);
  const [anchoredMarker, setAnchoredMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const isVerifiedOnly = controlledVerifiedOnly ?? internalVerifiedOnly;

  const verifiedCount = useMemo(
    () => providers.filter((p) => p.verified).length,
    [providers]
  );

  const visibleProviders = useMemo(
    () => (isVerifiedOnly ? providers.filter((p) => p.verified) : providers),
    [providers, isVerifiedOnly]
  );

  const sortedProviders = useMemo(() => {
    return [...visibleProviders].sort((a, b) => b.latitude - a.latitude);
  }, [visibleProviders]);

  const selectedProvider = useMemo(
    () => visibleProviders.find((p) => p.id === selectedProviderId) ?? null,
    [visibleProviders, selectedProviderId]
  );

  const handleToggleVerifiedFilter = useCallback(
    (nextVerifiedOnly: boolean) => {
      if (controlledVerifiedOnly === undefined) {
        setInternalVerifiedOnly(nextVerifiedOnly);
      }
      if (nextVerifiedOnly && selectedProviderId) {
        const currentSelected = providers.find((p) => p.id === selectedProviderId);
        if (currentSelected && !currentSelected.verified) {
          setInfoOpen(false);
          onSelectProvider(null);
        }
      }
      onVerifiedOnlyChange?.(nextVerifiedOnly);
    },
    [controlledVerifiedOnly, onSelectProvider, onVerifiedOnlyChange, providers, selectedProviderId]
  );

  const handleMarkerSelect = useCallback(
    (provider: ProfessionalProfile, marker: google.maps.marker.AdvancedMarkerElement) => {
      onSelectProvider(provider);
      setAnchoredMarker(marker);
      setInfoOpen(true);
    },
    [onSelectProvider]
  );

  const handleMarkerActive = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement) => {
      setAnchoredMarker(marker);
      setInfoOpen(true);
    },
    []
  );

  const floatingFilterMenu = (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3">
      <div
        role="group"
        aria-label="Filter map professionals by verification"
        className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white/95 p-1 shadow-[0_10px_28px_rgba(10,22,40,0.14)] backdrop-blur-md"
      >
        <button
          type="button"
          aria-pressed={!isVerifiedOnly}
          onClick={() => handleToggleVerifiedFilter(false)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
            !isVerifiedOnly
              ? 'bg-[#0A1628] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-[#0A1628]'
          }`}
        >
          <Users className="size-3.5" />
          <span>All</span>
          <span
            className={`font-mono text-[11px] tabular-nums ${
              !isVerifiedOnly ? 'text-slate-300' : 'text-slate-400'
            }`}
          >
            ({providers.length})
          </span>
        </button>

        <button
          type="button"
          aria-pressed={isVerifiedOnly}
          onClick={() => handleToggleVerifiedFilter(true)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all duration-150 whitespace-nowrap ${
            isVerifiedOnly
              ? 'bg-[#0D9488] text-white shadow-xs'
              : 'text-slate-700 hover:bg-emerald-50/70 hover:text-[#0D9488]'
          }`}
        >
          <ShieldCheck
            className={`size-3.5 ${isVerifiedOnly ? 'text-white' : 'text-[#0D9488]'}`}
          />
          <span>Verified</span>
          <span
            className={`font-mono text-[11px] tabular-nums ${
              isVerifiedOnly ? 'text-emerald-100' : 'text-slate-400'
            }`}
          >
            ({verifiedCount})
          </span>
        </button>
      </div>
    </div>
  );

  if (!apiKey) {
    return (
      <div className="relative flex h-full min-h-[500px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-8 text-center">
        {floatingFilterMenu}
        <MapPin className="size-8 text-[#0E63B0]" />
        <p className="mt-3 text-base font-semibold text-[#0A1628]">
          Google Maps API Key Required
        </p>
        <p className="mt-1 max-w-sm text-sm text-slate-600">
          Set <code className="font-mono text-xs">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to display interactive specialist image markers.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['marker']} language="en" region="US">
      <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
        {floatingFilterMenu}
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 37.781, lng: -122.425 }}
          defaultZoom={12.6}
          gestureHandling="greedy"
          disableDefaultUI={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
          onClick={() => {
            setInfoOpen(false);
            onSelectProvider(null);
          }}
        >
          <MapCameraController
            focusProvider={selectedProvider}
            userLocation={userLocation}
          />

          {sortedProviders.map((provider, idx) => (
            <ProfessionalImageMarker
              key={provider.id}
              provider={provider}
              baseZIndex={idx + 1}
              isSelected={selectedProviderId === provider.id}
              isHovered={hoveredProviderId === provider.id}
              onHover={onHoverProvider}
              onSelect={handleMarkerSelect}
              onMarkerActive={handleMarkerActive}
            />
          ))}

          {userLocation && (
            <AdvancedMarker position={userLocation} title="Your location" zIndex={950}>
              <div className="flex size-5 items-center justify-center rounded-full border-2 border-white bg-[#0E63B0] shadow-md">
                <div className="size-2 rounded-full bg-white" />
              </div>
            </AdvancedMarker>
          )}

          {infoOpen && selectedProvider && anchoredMarker && (
            <InfoWindow
              anchor={anchoredMarker}
              pixelOffset={[0, -6]}
              maxWidth={340}
              onCloseClick={() => {
                setInfoOpen(false);
                onSelectProvider(null);
              }}
            >
              <div className="p-1 font-sans text-[#0A1628]">
                <div className="flex items-start gap-3">
                  <div className="relative shrink-0">
                    <img
                      src={selectedProvider.avatarUrl}
                      alt={selectedProvider.businessName}
                      referrerPolicy="no-referrer"
                      className="size-12 rounded-xl object-cover border border-slate-200"
                    />
                    <span
                      className={`absolute -right-1 -bottom-1 size-3.5 rounded-full border-2 border-white ${
                        selectedProvider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-[#0A1628]">
                      {selectedProvider.businessName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {selectedProvider.name} · {selectedProvider.category}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Star className="size-3.5 fill-amber-400 text-amber-400" />
                        <span className="font-semibold">
                          {selectedProvider.averageRating.toFixed(1)}
                        </span>
                        <span className="text-slate-500">
                          ({selectedProvider.reviewCount})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-slate-600">
                        <Clock className="size-3 text-[#0E63B0]" />
                        ~{selectedProvider.averageWaitMinutes || 10}m wait
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Availability Banner */}
                <div
                  className={`mt-2.5 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    selectedProvider.bookingEnabled
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`size-2 rounded-full ${
                        selectedProvider.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    {selectedProvider.bookingEnabled
                      ? 'Accepting Reservations'
                      : 'Currently Not Accepting'}
                  </span>
                  <span className="font-mono text-[10px] opacity-85">
                    {selectedProvider.nextAvailableLabel}
                  </span>
                </div>

                <p className="mt-2.5 flex items-start gap-1.5 text-xs text-slate-600">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#0E63B0]" />
                  <span>{selectedProvider.address}</span>
                </p>

                {selectedProvider.phone && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <Phone className="size-3.5 shrink-0 text-slate-400" />
                    <span>{selectedProvider.phone}</span>
                  </p>
                )}

                {selectedProvider.services.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Services &amp; Wait Time
                    </p>
                    {selectedProvider.services.slice(0, 3).map((srv) => (
                      <div
                        key={srv.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="block truncate font-medium text-slate-700">
                            {srv.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatDuration(srv.durationMin)} · ~{selectedProvider.averageWaitMinutes || 10} min wait
                          </span>
                        </div>
                        <span className="shrink-0 font-mono font-semibold text-[#0E63B0] tabular-nums">
                          {formatMoney(srv.priceCents, selectedProvider.currency || 'USD')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex gap-2 border-t border-slate-100 pt-2.5">
                  <Link
                    href={`/provider/${selectedProvider.id}`}
                    className="inline-flex h-8 flex-1 items-center justify-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
                  >
                    Business Profile
                  </Link>
                  {selectedProvider.bookingEnabled ? (
                    <Link
                      href={`/book?provider=${selectedProvider.id}`}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#0E63B0] px-2.5 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
                    >
                      <Calendar className="size-3" />
                      <span>Book Now</span>
                    </Link>
                  ) : (
                    <span className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-500">
                      Bookings Closed
                    </span>
                  )}
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </APIProvider>
  );
}
