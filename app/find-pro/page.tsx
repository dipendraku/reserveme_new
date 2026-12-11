'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar,
  Clock,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  Star,
} from 'lucide-react';
import { FindProMap } from '@/components/find-pro-map';
import { useAppSession } from '@/components/app-providers';
import { fastFetch } from '@/lib/api-client';
import { formatPriceForViewer, resolvePriceView } from '@/lib/currency';
import type { LocalAddressEntry, ProfessionalProfile } from '@/lib/types';

function FindProContent() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') ?? '';
  const initialCategory = searchParams.get('category') ?? 'all';
  const initialFocus = searchParams.get('focus') ?? null;

  const [query, setQuery] = useState(initialQ);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQ);
  const [category, setCategory] = useState(initialCategory);
  const [countryFilter, setCountryFilter] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [landmarkFilter, setLandmarkFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'rating' | 'distance' | 'price_asc'>('rating');
  const [viewMode, setViewMode] = useState<'split' | 'list'>('split');
  const [mapEnabled, setMapEnabled] = useState(true);
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const [servedCountries, setServedCountries] = useState<Array<{ code: string; name: string }>>([]);
  const { user } = useAppSession();

  const [professionals, setProfessionals] = useState<ProfessionalProfile[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [distanceUnit, setDistanceUnit] = useState<'km' | 'mi'>('km');
  const [localAddresses, setLocalAddresses] = useState<LocalAddressEntry[]>([]);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialFocus);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 180);
    return () => clearTimeout(timer);
  }, [query]);

  // Cascading local address options
  const countryOptions = useMemo(
    () => Array.from(new Set(localAddresses.map((a) => a.country))).sort(),
    [localAddresses]
  );

  const stateOptions = useMemo(() => {
    const scoped =
      countryFilter === 'all'
        ? localAddresses
        : localAddresses.filter((a) => a.country === countryFilter);
    return Array.from(new Set(scoped.map((a) => a.state))).sort();
  }, [localAddresses, countryFilter]);

  const districtOptions = useMemo(() => {
    const scoped = localAddresses.filter(
      (a) =>
        (countryFilter === 'all' || a.country === countryFilter) &&
        (stateFilter === 'all' || a.state === stateFilter)
    );
    return Array.from(new Set(scoped.map((a) => a.district))).sort();
  }, [localAddresses, countryFilter, stateFilter]);

  const landmarkOptions = useMemo(() => {
    const scoped = localAddresses.filter(
      (a) =>
        (countryFilter === 'all' || a.country === countryFilter) &&
        (stateFilter === 'all' || a.state === stateFilter) &&
        (districtFilter === 'all' || a.district === districtFilter)
    );
    return Array.from(new Set(scoped.map((a) => a.landmark))).sort();
  }, [localAddresses, countryFilter, stateFilter, districtFilter]);

  const requestUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (category && category !== 'all') params.set('category', category);
    if (countryFilter !== 'all') params.set('country', countryFilter);
    if (stateFilter !== 'all') params.set('state', stateFilter);
    if (districtFilter !== 'all') params.set('district', districtFilter);
    if (landmarkFilter !== 'all') params.set('landmark', landmarkFilter);
    params.set('sort', sortBy);
    if (userLocation) {
      params.set('lat', String(userLocation.lat));
      params.set('lng', String(userLocation.lng));
    }
    return `/api/professionals?${params.toString()}`;
  }, [
    debouncedQuery,
    category,
    countryFilter,
    stateFilter,
    districtFilter,
    landmarkFilter,
    sortBy,
    userLocation,
  ]);

  const isLoading = loadedUrl !== requestUrl;

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    fastFetch<{
      professionals: ProfessionalProfile[];
      categories: string[];
      localAddresses?: LocalAddressEntry[];
      distanceUnit?: 'km' | 'mi';
      mapEnabled?: boolean;
      defaultCurrency?: string;
      servedCountries?: Array<{ code: string; name: string }>;
    }>(requestUrl, { signal: controller.signal })
      .then(({ data }) => {
        setError(null);
        setProfessionals(data.professionals ?? []);
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (Array.isArray(data.localAddresses)) setLocalAddresses(data.localAddresses);
        if (data.defaultCurrency) setDefaultCurrency(data.defaultCurrency);
        if (Array.isArray(data.servedCountries)) setServedCountries(data.servedCountries);
        if (data.distanceUnit === 'km' || data.distanceUnit === 'mi') {
          setDistanceUnit(data.distanceUnit);
        }
        if (typeof data.mapEnabled === 'boolean') {
          setMapEnabled(data.mapEnabled);
          if (!data.mapEnabled) setViewMode('list');
        }
        setLoadedUrl(requestUrl);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load professionals.');
        setLoadedUrl(requestUrl);
      });

    return () => controller.abort();
  }, [requestUrl]);

  const handleUseLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('distance');
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { timeout: 6000 }
    );
  };

  const visibleProfessionals = useMemo(
    () => (verifiedOnly ? professionals.filter((p) => p.verified) : professionals),
    [professionals, verifiedOnly]
  );

  const selectedPro = useMemo(
    () => visibleProfessionals.find((p) => p.id === selectedId) ?? null,
    [visibleProfessionals, selectedId]
  );

  return (
    <div className="bg-[#F8FAFC] py-8 lg:py-10">
      <div className="mx-auto max-w-7xl px-4 lg:px-6">
        {/* Page Header + Filter Controls */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">
              Interactive Specialists Map
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-[#0A1628] sm:text-3xl">
              Find a verified professional near you
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Tap any profile icon on the map to check live green/red availability, wait times, services &amp; instant booking.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUseLocation}
              disabled={locating}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="size-3.5 animate-spin text-[#0E63B0]" />
              ) : (
                <Navigation className="size-3.5 text-[#0E63B0]" />
              )}
              <span>Near Me</span>
            </button>

            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {mapEnabled && (
                <button
                  type="button"
                  onClick={() => setViewMode('split')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === 'split'
                      ? 'bg-white text-[#0A1628] shadow-xs'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  <MapIcon className="size-3.5" />
                  <span>Map &amp; List</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  viewMode === 'list' || !mapEnabled
                    ? 'bg-white text-[#0A1628] shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                <List className="size-3.5" />
                <span>{mapEnabled ? 'Directory Only' : 'Directory'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search + Category Tabs + Sort */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search service, specialist, or landmark..."
              aria-label="Filter professionals"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-[#0A1628] placeholder:text-slate-400 focus:border-[#0E63B0] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  category === 'all'
                    ? 'bg-white text-[#0A1628] shadow-xs'
                    : 'text-slate-600 hover:text-[#0A1628]'
                }`}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-white text-[#0A1628] shadow-xs'
                      : 'text-slate-600 hover:text-[#0A1628]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'rating' | 'distance' | 'price_asc')}
              aria-label="Sort professionals"
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0A1628] focus:border-[#0E63B0] focus:outline-none"
            >
              <option value="rating">Top Rated</option>
              <option value="distance">Nearest Distance</option>
              <option value="price_asc">Lowest Price</option>
            </select>
          </div>
        </div>

        {/* Cascading Local Address Filter Row */}
        {localAddresses.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Filter by Country"
              value={countryFilter}
              onChange={(e) => {
                setCountryFilter(e.target.value);
                setStateFilter('all');
                setDistrictFilter('all');
                setLandmarkFilter('all');
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0A1628]"
            >
              <option value="all">All Countries</option>
              {countryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by State"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setDistrictFilter('all');
                setLandmarkFilter('all');
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0A1628]"
            >
              <option value="all">All States</option>
              {stateOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by District"
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setLandmarkFilter('all');
              }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0A1628]"
            >
              <option value="all">All Districts / Cities</option>
              {districtOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by Landmark"
              value={landmarkFilter}
              onChange={(e) => setLandmarkFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-[#0A1628]"
            >
              <option value="all">All Landmarks</option>
              {landmarkOptions.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Main Split Layout */}
        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div
          className={`mt-6 grid gap-6 ${
            viewMode === 'split' ? 'lg:grid-cols-[420px_1fr]' : 'grid-cols-1'
          }`}
        >
          {/* Left Directory List */}
          <div
            className={`space-y-3 ${
              viewMode === 'split'
                ? 'max-h-[620px] overflow-y-auto pr-1'
                : 'grid gap-4 md:grid-cols-2 lg:grid-cols-3 space-y-0'
            }`}
          >
            {isLoading && professionals.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
                />
              ))
            ) : visibleProfessionals.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center col-span-full">
                <p className="text-sm font-semibold text-[#0A1628]">
                  No specialists match your current filters
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Try clearing your search query, region filter, or switching to All categories.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory('all');
                    setCountryFilter('all');
                    setStateFilter('all');
                    setDistrictFilter('all');
                    setLandmarkFilter('all');
                    setVerifiedOnly(false);
                  }}
                  className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              visibleProfessionals.map((pro) => {
                const isSelected = selectedId === pro.id;
                return (
                  <div
                    key={pro.id}
                    onMouseEnter={() => setHoveredId(pro.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => setSelectedId(pro.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(pro.id);
                      }
                    }}
                    className={`cursor-pointer rounded-2xl border bg-white p-4 transition-all ${
                      isSelected
                        ? 'border-[#0E63B0] ring-2 ring-[#0E63B0]/15'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="relative shrink-0">
                        <img
                          src={pro.avatarUrl}
                          alt={pro.name}
                          referrerPolicy="no-referrer"
                          className="size-13 rounded-xl object-cover border border-slate-200"
                        />
                        <span
                          title={pro.bookingEnabled ? 'Available Now' : 'Currently Not Accepting'}
                          className={`absolute -right-1 -bottom-1 size-3.5 rounded-full border-2 border-white ${
                            pro.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="truncate text-sm font-semibold text-[#0A1628]">
                            {pro.businessName}
                          </h2>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#0E63B0] tabular-nums">
                            {formatPriceForViewer(
                              pro.startingPriceCents,
                              resolvePriceView({
                                providerCountry: pro.country,
                                providerCurrency: pro.currency,
                                viewerCountry: user?.countryCode,
                                viewerCurrency: user?.currency,
                                platformCurrency: defaultCurrency,
                                servedCountries,
                              })
                            )}
                            +
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {pro.name} · {pro.category}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Star className="size-3.5 fill-amber-400 text-amber-400" />
                            <span className="font-semibold text-[#0A1628]">
                              {pro.averageRating.toFixed(1)}
                            </span>
                            <span>({pro.reviewCount})</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{pro.landmark || pro.neighborhood}</span>
                          {typeof pro.distance === 'number' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {pro.distance} {distanceUnit}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          pro.bookingEnabled ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        <span
                          className={`size-2 rounded-full ${
                            pro.bookingEnabled ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                        />
                        <Clock className="size-3.5" />
                        {pro.bookingEnabled
                          ? `~${pro.averageWaitMinutes || 10}m wait · ${pro.nextAvailableLabel}`
                          : 'Bookings Paused'}
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/provider/${pro.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Profile
                        </Link>
                        {pro.bookingEnabled && (
                          <Link
                            href={`/book?provider=${pro.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0A1628] px-3 text-xs font-semibold text-white hover:bg-[#0E63B0]"
                          >
                            <Calendar className="size-3" />
                            <span>Book</span>
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Live OpenStreetMap viewport (hidden when the admin disables map features) */}
          {mapEnabled && viewMode === 'split' && (
            <div className="relative h-[540px] lg:h-[620px]">
              <FindProMap
                providers={professionals}
                selectedProviderId={selectedId}
                hoveredProviderId={hoveredId}
                userLocation={userLocation}
                verifiedOnly={verifiedOnly}
                onVerifiedOnlyChange={setVerifiedOnly}
                onSelectProvider={(pro) => setSelectedId(pro?.id ?? null)}
                onHoverProvider={setHoveredId}
              />

              {selectedPro && (
                <div className="pointer-events-none absolute bottom-4 left-4 right-4 hidden sm:flex justify-between">
                  <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-sm">
                    <MapPin className="size-4 text-[#0E63B0]" />
                    <span className="text-xs font-medium text-[#0A1628]">
                      Focused: <strong>{selectedPro.businessName}</strong> · {selectedPro.address}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FindProPage() {
  return (
    <Suspense fallback={<div className="min-h-[70vh] bg-[#F8FAFC]" />}>
      <FindProContent />
    </Suspense>
  );
}
