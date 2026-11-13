'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LayoutDashboard, ShieldCheck, UserRound } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import type { UserRole } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const { switchRole, refreshSession } = useAppSession();
  const [email, setEmail] = useState('maya@example.com');
  const [password, setPassword] = useState('demo-password');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', email }),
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 lg:py-16">
      <div className="grid gap-8 md:grid-cols-2">
        <form
          onSubmit={handleLogin}
          className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4"
        >
          <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Sign In</h1>
          <p className="text-sm text-slate-600">
            Access your ReserveMe bookings, studio cockpit, or admin console.
          </p>
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-600">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
          >
            {loading ? 'Signing in...' : 'Continue'}
          </button>
          <p className="text-xs text-slate-500">
            New to ReserveMe?{' '}
            <Link href="/signup" className="font-semibold text-[#0E63B0] hover:underline">
              Create an account
            </Link>
          </p>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#0A1628]">
            Instant Role Workspace Launch
          </h2>
          <p className="text-sm text-slate-600">
            Jump directly into any of the three dedicated dashboards to manage role-specific tasks.
          </p>
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={() => void quickLaunch('customer', '/customer')}
              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3.5 text-left hover:border-[#0E63B0] hover:bg-sky-50/40"
            >
              <UserRound className="size-5 text-[#0E63B0]" />
              <div>
                <p className="text-sm font-semibold text-[#0A1628]">Customer Dashboard</p>
                <p className="text-xs text-slate-500">Maya Lin · Bookings, rescheduling &amp; reviews</p>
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
                <p className="text-xs text-slate-500">Elena Vance · Studio queue, services &amp; map pin</p>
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
                <p className="text-xs text-slate-500">Dipendra Kumar · Verification, users &amp; governance</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
