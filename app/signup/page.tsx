'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAppSession } from '@/components/app-providers';

function SignupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession } = useAppSession();

  const initialRole = searchParams.get('type') === 'professional' || searchParams.get('type') === 'provider'
    ? 'professional'
    : 'customer';

  const [role, setRole] = useState<'customer' | 'professional'>(initialRole);
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'signup',
          role,
          name,
          businessName,
          email,
          phone,
          address,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create account.');
      await refreshSession();
      router.push(role === 'professional' ? '/dashboard' : '/customer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 lg:py-16">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-7 space-y-4"
      >
        <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Create Account</h1>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setRole('customer')}
            className={`rounded-md py-2 text-xs font-semibold ${
              role === 'customer' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
            }`}
          >
            I want to book services
          </button>
          <button
            type="button"
            onClick={() => setRole('professional')}
            className={`rounded-md py-2 text-xs font-semibold ${
              role === 'professional' ? 'bg-white text-[#0A1628] shadow-xs' : 'text-slate-600'
            }`}
          >
            I offer a service
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600">Full Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
          />
        </div>

        {role === 'professional' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Studio / Business Name</label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Street Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
        >
          {submitting ? 'Creating Account...' : 'Get Started'}
        </button>

        <p className="text-xs text-slate-500">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-[#0E63B0] hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <SignupContent />
    </Suspense>
  );
}
