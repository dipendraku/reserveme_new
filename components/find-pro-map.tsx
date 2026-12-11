'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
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

/** Free OpenStreetMap raster tiles - no API key, no billing account. */
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_CENTER = { lat: 27.7172, lng: 85.324 };
const PIN_WIDTH = 168;
const PIN_HEIGHT = 40;

interface Coordinates {
  lat: number;
  lng: number;
}

function coordinatesOf(provider: ProfessionalProfile): Coordinates | null {
  if (typeof provider.latitude !== 'number' || typeof provider.longitude !== 'number') return null;
  return { lat: provider.latitude, lng: provider.longitude };
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return (value ?? '').replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

function pinHtml(provider: ProfessionalProfile): string {
  const dot = provider.bookingEnabled ? '#10B981' : '#FB7185';
  return `
    <div style="display:flex;justify-content:center;width:${PIN_WIDTH}px;">
      <button type="button" style="display:inline-flex;align-items:center;gap:6px;max-width:${PIN_WIDTH}px;padding:4px 10px 4px 4px;border-radius:999px;background:#fff;border:2px solid #fff;box-shadow:0 6px 16px rgba(10,22,40,.2);cursor:pointer;transform:scale(1);transition:transform .15s ease,border-color .15s ease;font-family:inherit;">
        <img src="${escapeHtml(provider.avatarUrl)}" alt="" style="width:28px;height:28px;border-radius:999px;object-fit:cover;flex:0 0 auto;background:#E2E8F0;" />
        <span style="max-width:104px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:600;line-height:1.2;color:#0A1628;">${escapeHtml(provider.businessName)}</span>
        <span style="width:8px;height:8px;border-radius:999px;background:${dot};flex:0 0 auto;"></span>
      </button>
    </div>`;
}

function userDotHtml(): string {
  return '<div style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;"><span style="width:16px;height:16px;border-radius:999px;background:#0E63B0;border:2px solid #fff;box-shadow:0 0 0 5px rgba(14,99,176,.25);"></span></div>';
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
  const isVerifiedOnly = verifiedOnly ?? internalVerifiedOnly;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, Leaflet.Marker>>(new Map());
  const userMarkerRef = useRef<Leaflet.Marker | null>(null);
  const handlersRef = useRef({ onSelectProvider, onHoverProvider });
  handlersRef.current = { onSelectProvider, onHoverProvider };
  const [ready, setReady] = useState(false);

  const visibleProviders = useMemo(
    () => (isVerifiedOnly ? providers.filter((provider) => provider.verified) : providers),
    [providers, isVerifiedOnly]
  );
  const selectedProvider =
    visibleProviders.find((provider) => provider.id === selectedProviderId) ?? null;

  // Mount the map once; Leaflet is imported lazily so it never runs during SSR.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      const map = L.map(containerRef.current, {
        center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
        zoom: 12,
        zoomControl: true,
        scrollWheelZoom: true,
      });
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    })();

    return () => {
      cancelled = true;
      markersRef.current.clear();
      userMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Keep the canvas sized to its container (sidebar/layout changes, window resizes).
  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => mapRef.current?.invalidateSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      const L = (await import('leaflet')).default;
      const layer = layerRef.current;
      if (cancelled || !layer) return;

      layer.clearLayers();
      markersRef.current.clear();

      for (const provider of visibleProviders) {
        const position = coordinatesOf(provider);
        if (!position) continue;
        const icon = L.divIcon({
          html: pinHtml(provider),
          className: 'reserveme-map-pin',
          iconSize: [PIN_WIDTH, PIN_HEIGHT],
          iconAnchor: [PIN_WIDTH / 2, PIN_HEIGHT / 2],
        });
        const marker = L.marker([position.lat, position.lng], {
          icon,
          keyboard: false,
          title: `${provider.businessName} · ${provider.bookingEnabled ? 'Available' : 'Bookings paused'}`,
        }).addTo(layer);
        marker.on('click', () => handlersRef.current.onSelectProvider(provider));
        marker.on('mouseover', () => handlersRef.current.onHoverProvider(provider.id));
        marker.on('mouseout', () => handlersRef.current.onHoverProvider(null));
        markersRef.current.set(provider.id, marker);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, visibleProviders]);

  // Highlight the selected / hovered pin without rebuilding markers (no hover flicker).
  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const button = marker.getElement()?.querySelector('button') as HTMLElement | null;
      if (!button) return;
      const isSelected = id === selectedProviderId;
      const isHovered = id === hoveredProviderId;
      button.style.transform = isSelected ? 'scale(1.1)' : isHovered ? 'scale(1.05)' : 'scale(1)';
      button.style.borderColor = isSelected || isHovered ? '#0E63B0' : '#FFFFFF';
      marker.setZIndexOffset(isSelected ? 1000 : isHovered ? 500 : 0);
    });
  }, [selectedProviderId, hoveredProviderId, ready, visibleProviders]);

  // Camera: focus the picked professional, otherwise frame everyone in view.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      const L = (await import('leaflet')).default;
      const map = mapRef.current;
      if (cancelled || !map) return;

      const focus = selectedProvider ? coordinatesOf(selectedProvider) : null;
      if (focus) {
        map.setView([focus.lat, focus.lng], 15, { animate: true });
        return;
      }

      const points = visibleProviders
        .map(coordinatesOf)
        .filter((point): point is Coordinates => point !== null);
      if (points.length === 0) return;
      if (points.length === 1) {
        map.setView([points[0].lat, points[0].lng], 14, { animate: true });
        return;
      }
      map.fitBounds(
        L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number])),
        { padding: [48, 48], maxZoom: 15, animate: true }
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, selectedProvider, visibleProviders]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void (async () => {
      const L = (await import('leaflet')).default;
      const layer = layerRef.current;
      if (cancelled || !layer) return;
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      if (!userLocation) return;
      userMarkerRef.current = L.marker([userLocation.lat, userLocation.lng], {
        icon: L.divIcon({
          html: userDotHtml(),
          className: 'reserveme-map-pin',
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        }),
        interactive: false,
        keyboard: false,
        zIndexOffset: 400,
      }).addTo(layer);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, userLocation]);

  const toggleVerified = (nextValue: boolean) => {
    if (verifiedOnly === undefined) setInternalVerifiedOnly(nextValue);
    onVerifiedOnlyChange?.(nextValue);
    if (nextValue && selectedProvider && !selectedProvider.verified) {
      onSelectProvider(null);
    }
  };

  return (
    <div className="relative h-full min-h-[500px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
      <div ref={containerRef} className="absolute inset-0 z-0 h-full w-full" aria-label="Specialists map" />

      <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3">
        <div
          role="group"
          aria-label="Filter professionals by verification"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg"
        >
          <button type="button" aria-pressed={!isVerifiedOnly} onClick={() => toggleVerified(false)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${!isVerifiedOnly ? 'bg-[#0A1628] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
            <Users className="size-3.5" /> All ({providers.length})
          </button>
          <button type="button" aria-pressed={isVerifiedOnly} onClick={() => toggleVerified(true)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${isVerifiedOnly ? 'bg-[#0D9488] text-white' : 'text-slate-700 hover:bg-emerald-50'}`}>
            <ShieldCheck className="size-3.5" /> Verified ({providers.filter((provider) => provider.verified).length})
          </button>
        </div>
      </div>

      {visibleProviders.length > 0 && (
        <div className="absolute bottom-8 left-3 right-3 z-10 flex max-h-40 gap-2 overflow-x-auto pb-1">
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
