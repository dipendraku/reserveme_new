'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { GoogleSignInButton } from '@/components/auth/google-signin-button';
import { BrandLogo } from '@/components/brand-logo';

export default function SignupPage() {
  const router = useRouter();
  const { refreshSession } = useAppSession();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/session', {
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
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      await refreshSession();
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

        <GoogleSignInButton mode="signup" onError={setError} />

        <div className="relative flex items-center py-0.5">
          <div className="flex-1 border-t border-slate-200" />
          <span className="px-3 text-xs font-medium text-slate-400">or register with email</span>
          <div className="flex-1 border-t border-slate-200" />
        </div>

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
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Confirm Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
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
                placeholder="+1 (415) 555-0199"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Street Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="500 Market St"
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
              <Link href="/login" className="font-semibold text-[#0E63B0] hover:underline">
                Sign in with issued credentials
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span>
            Already registered?{' '}
            <Link href="/login" className="font-semibold text-[#0E63B0] hover:underline">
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
