'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, LayoutDashboard, Lock, ShieldCheck, UserRound } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { GoogleSignInButton } from '@/components/auth/google-signin-button';
import { BrandLogo } from '@/components/brand-logo';
import type { UserRole } from '@/lib/types';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { switchRole, refreshSession } = useAppSession();
  const oauthError = searchParams.get('error');

  const [email, setEmail] = useState('maya@example.com');
  const [password, setPassword] = useState('Reserve123!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(oauthError);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign in failed.');
      await refreshSession();
      const role: UserRole = data.user.role;
      router.push(
        role === 'admin' ? '/admin' : role === 'professional' ? '/dashboard' : '/customer'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const quickLaunch = async (role: UserRole, href: string) => {
    await switchRole(role);
    router.push(href);
  };

  const fillDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('Reserve123!');
    setError(null);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 lg:py-16">
      <div className="grid gap-8 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-5">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandLogo size={32} />
              <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Sign In</h1>
            </div>
            <p className="mt-1.5 text-sm text-slate-600">
              Access your ReserveMe bookings, studio cockpit, or admin console.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <GoogleSignInButton mode="login" onError={setError} />

          <div className="relative flex items-center py-0.5">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 text-xs font-medium text-slate-400">or sign in with email</span>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In with Password'}
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <KeyRound className="size-3.5 text-[#0E63B0]" />
              <span>Demo Passwords:</span>
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#0A1628] border border-slate-200">
                Reserve123!
              </code>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => fillDemoAccount('maya@example.com')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0E63B0] hover:text-[#0E63B0]"
              >
                Customer (Maya)
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount('elena@ateliervance.com')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0E63B0] hover:text-[#0E63B0]"
              >
                Professional (Elena)
              </button>
              <button
                type="button"
                onClick={() => fillDemoAccount('admin@reserveme.org')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0E63B0] hover:text-[#0E63B0]"
              >
                Admin (Dipendra)
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            New customer?{' '}
            <Link href="/signup" className="font-semibold text-[#0E63B0] hover:underline">
              Create a Customer account
            </Link>
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#0A1628]">
              Instant Role Workspace Launch
            </h2>
            <p className="text-sm text-slate-600">
              Jump directly into any of the three dedicated dashboards to test role-specific tasks.
            </p>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void quickLaunch('customer', '/customer')}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#0E63B0] hover:bg-sky-50/40"
              >
                <UserRound className="size-5 text-[#0E63B0]" />
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">Customer Dashboard</p>
                  <p className="text-xs text-slate-500">
                    Maya Lin · Bookings, rescheduling &amp; reviews
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void quickLaunch('professional', '/dashboard')}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#0E63B0] hover:bg-sky-50/40"
              >
                <LayoutDashboard className="size-5 text-[#0E63B0]" />
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">Professional Cockpit</p>
                  <p className="text-xs text-slate-500">
                    Elena Vance · Studio queue, services &amp; map pin
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => void quickLaunch('admin', '/admin')}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#0E63B0] hover:bg-sky-50/40"
              >
                <ShieldCheck className="size-5 text-[#0E63B0]" />
                <div>
                  <p className="text-sm font-semibold text-[#0A1628]">Admin Console</p>
                  <p className="text-xs text-slate-500">
                    Dipendra Kumar · Provision Pros, roles &amp; emails
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 flex items-start gap-3">
            <Lock className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
            <p className="text-xs leading-5 text-slate-600">
              <strong className="font-semibold text-[#0A1628]">
                Admin-Controlled Professional Onboarding:
              </strong>{' '}
              Professional studio credentials and Customer-to-Professional role upgrades are managed exclusively by Administrators from the Admin Console.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <LoginContent />
    </Suspense>
  );
}
