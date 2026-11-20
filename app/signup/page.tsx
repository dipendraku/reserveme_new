'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Globe2, Lock, ShieldCheck } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { BrandLogo } from '@/components/brand-logo';
import { mobileHandoffPath, readMobileAuthParams, withMobileAuth } from '@/lib/mobile-handoff';
import { withLoading } from '@/lib/loading-bus';

interface PublicCountry {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
  dialCode: string;
  isDefault: boolean;
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <SignupContent />
    </Suspense>
  );
}

function SignupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession } = useAppSession();
  // Mobile app hand-off: finish on /auth/mobile-handoff so the app gets a token.
  const mobileAuth = readMobileAuthParams(searchParams);
  const signInHref = withMobileAuth('/login', mobileAuth);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [countries, setCountries] = useState<PublicCountry[]>([]);
  const [countryCode, setCountryCode] = useState('');
  const [countriesLoading, setCountriesLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/countries', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { countries?: PublicCountry[]; defaultCountry?: string | null }) => {
        if (!active) return;
        const list = Array.isArray(data.countries) ? data.countries : [];
        setCountries(list);
        setCountryCode((previous) => previous || data.defaultCountry || list[0]?.code || '');
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCountriesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedCountry = useMemo(
    () => countries.find((country) => country.code === countryCode) ?? null,
    [countries, countryCode]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!countryCode) {
      setError('Please select the country you are in. ReserveMe is only available in supported countries.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await withLoading(() =>
        fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'signup',
            role: 'customer',
            name,
            email,
            password,
            phone,
            address,
            city: selectedCountry?.name ?? '',
            countryCode,
          }),
        })
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      await refreshSession();
      const handoff = mobileHandoffPath(mobileAuth);
      if (handoff) {
        router.replace(handoff);
        return;
      }
      router.push('/customer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 lg:py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={32} />
            <h1 className="font-display text-2xl font-semibold text-[#0A1628]">
              Create Customer Account
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            Book verified specialists, manage appointments, and track visit history.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Maya Lin"
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Password</label>
              <div className="relative mt-1">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  autoComplete="new-password"
                  className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Confirm Password
              </label>
              <div className="relative mt-1">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  className="h-10 w-full rounded-lg border border-slate-200 pl-3 pr-11 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((value) => !value)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-slate-700"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Country</label>
              <div className="relative mt-1">
                <Globe2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <select
                  required
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  disabled={countriesLoading || countries.length === 0}
                  className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-[#0E63B0] focus:outline-none disabled:bg-slate-50"
                >
                  {countriesLoading && <option value="">Loading countries…</option>}
                  {!countriesLoading && countries.length === 0 && (
                    <option value="">No countries available</option>
                  )}
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.name}
                      {country.dialCode ? ` (${country.dialCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Currency</label>
              <input
                type="text"
                readOnly
                value={
                  selectedCountry
                    ? `${selectedCountry.currency} ${selectedCountry.currencySymbol}`
                    : '—'
                }
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-[#0A1628]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={
                  selectedCountry?.dialCode
                    ? `${selectedCountry.dialCode} 98XXXXXXXX`
                    : '+977 98XXXXXXXX'
                }
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Street Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street / area"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
          >
            {submitting ? 'Creating Customer Account...' : 'Create Customer Account'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-start gap-2.5 text-xs leading-5 text-slate-600">
          <Lock className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
          <div>
            <p className="font-semibold text-[#0A1628]">Are you a service Professional?</p>
            <p className="mt-0.5">
              Self-signup creates Customer accounts only. Professional studio login credentials or Customer-to-Professional upgrades are issued exclusively by an Administrator.{' '}
              <Link href={signInHref} className="font-semibold text-[#0E63B0] hover:underline">
                Sign in with issued credentials
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span>
            Already registered?{' '}
            <Link href={signInHref} className="font-semibold text-[#0E63B0] hover:underline">
              Sign in
            </Link>
          </span>
          <span className="inline-flex items-center gap-1 text-[#0D9488] font-medium">
            <ShieldCheck className="size-3.5" />
            Welcome email included
          </span>
        </div>
      </div>
    </div>
  );
}
