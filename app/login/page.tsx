'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { GoogleSignInButton } from '@/components/auth/google-signin-button';
import { BrandLogo } from '@/components/brand-logo';
import type { UserRole } from '@/lib/types';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession } = useAppSession();
  const oauthError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div>
          <div className="flex items-center gap-2.5">
            <BrandLogo size={32} />
            <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Sign In</h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            Access your ReserveMe bookings, professional studio cockpit, or admin console.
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
            <label className="block text-xs font-semibold text-slate-600">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-600">Password</label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-[#0E63B0] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60 transition-colors"
          >
            {loading ? 'Signing in...' : 'Sign In with Password'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-start gap-3">
          <Lock className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
          <p className="text-xs leading-5 text-slate-600">
            <strong className="font-semibold text-[#0A1628]">Role-Based Authentication:</strong>{' '}
            Customers can self-register. Professional and Admin accounts are securely provisioned by administrators.
          </p>
        </div>

        <p className="text-center text-xs text-slate-500">
          New to ReserveMe?{' '}
          <Link href="/signup" className="font-semibold text-[#0E63B0] hover:underline">
            Create a Customer account
          </Link>
        </p>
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
