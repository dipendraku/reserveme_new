'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BrandLogo } from '@/components/brand-logo';
import { useAppSession } from '@/components/app-providers';
import {
  completeGoogleSignIn,
  completeImplicitSignIn,
  safeRedirectPath,
} from '@/lib/supabase-oauth';
import { storePendingLoginChallenge } from '@/lib/login-challenge-store';
import { mobileHandoffPath, recallMobileAuth } from '@/lib/mobile-handoff';
import type { UserRole } from '@/lib/types';

const ROLE_HOME: Record<UserRole, string> = {
  admin: '/admin',
  professional: '/dashboard',
  customer: '/customer',
};

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession } = useAppSession();
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const code = searchParams.get('code');
    // A registered redirect keeps `next`; a Site-URL fallback loses it, so fall
    // back to the hand-off intent remembered by the login page.
    const next = safeRedirectPath(searchParams.get('next')) ?? mobileHandoffPath(recallMobileAuth());
    const providerError =
      searchParams.get('error_description') ?? searchParams.get('error');

    const finish = async () => {
      if (providerError) {
        setError(
          providerError === 'access_denied'
            ? 'Google sign-in was cancelled. You can try again or use your email and password.'
            : providerError
        );
        return;
      }

      try {
        // PKCE code normally; `#access_token` when Supabase fell back to its Site URL.
        const accessToken = code
          ? await completeGoogleSignIn(code)
          : await completeImplicitSignIn(window.location.hash);
        if (!accessToken) {
          setError('Google sign-in did not return an authorization code. Please try again.');
          return;
        }

        const res = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'supabase_login', accessToken }),
        });
        const data = (await res.json()) as Record<string, unknown>;
        if (!res.ok) throw new Error(String(data.error ?? 'Google sign-in failed.'));

        if (data.requiresTwoFactor) {
          storePendingLoginChallenge({
            challengeId: String(data.challengeId),
            method: data.method === 'authenticator' ? 'authenticator' : 'email',
            maskedEmail: String(data.maskedEmail ?? ''),
            role: (data.role as UserRole) ?? 'customer',
            name: String(data.name ?? ''),
            message: String(data.message ?? 'Enter your verification code.'),
          });
          // Keep the mobile hand-off target so the code entry screen can finish it.
          router.replace(
            next ? `/login?step=verify&next=${encodeURIComponent(next)}` : '/login?step=verify'
          );
          return;
        }

        await refreshSession();
        const role =
          (data.role as UserRole) ??
          ((data.user as { role?: UserRole } | undefined)?.role ?? 'customer');
        router.replace(next ?? ROLE_HOME[role] ?? ROLE_HOME.customer);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    };

    void finish();
  }, [router, searchParams, refreshSession]);

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo size={32} />
          <h1 className="font-display text-2xl font-semibold text-[#0A1628]">Signing you in</h1>
        </div>

        {error ? (
          <>
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-xs text-red-700">
              {error}
            </div>
            <Link
              href="/login"
              className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
            >
              Back to sign in
            </Link>
          </>
        ) : (
          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-600">
            <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#0E63B0]" />
            Completing Google sign-in…
          </p>
        )}
      </div>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <CallbackContent />
    </Suspense>
  );
}
