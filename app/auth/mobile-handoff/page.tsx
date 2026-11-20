'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BrandLogo } from '@/components/brand-logo';
import { forgetMobileAuth } from '@/lib/mobile-handoff';
import type { UserRole } from '@/lib/types';

const ROLE_LABEL: Record<UserRole, string> = {
  customer: 'Customer home',
  professional: 'Business cockpit',
  admin: 'Admin dashboard',
};

const ROLE_HOME: Record<UserRole, string> = {
  customer: '/customer',
  professional: '/dashboard',
  admin: '/admin',
};

/** Sentinel route the mobile browser sheet intercepts to take the token. */
const MOBILE_COMPLETE_PATH = '/auth/mobile-complete';

type HandoffMessage = { token: string; role: UserRole };

function safeAppReturn(value: string | null): string | null {
  if (!value) return null;
  // Custom app schemes (reserveme://auth) or http(s) app origins.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
  return null;
}

function HandoffContent() {
  const searchParams = useSearchParams();
  const [phase, setPhase] = useState<'working' | 'done' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('customer');
  const started = useRef(false);

  const key = (searchParams.get('key') ?? '').trim();
  const returnTo = safeAppReturn(searchParams.get('return'));
  const handoffId = (searchParams.get('handoff') ?? '').trim();

  // A missing key is derived, not stored, so no state is written during render.
  const missingKey = !key;
  const state = missingKey ? 'error' : phase;
  const message = missingKey
    ? 'This link is missing the app key. Start again from the ReserveMe app.'
    : error;

  const exchange = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/mobile-handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': key },
        // `handoff` lets the app poll for the token if this page cannot post it.
        body: JSON.stringify({ handoffId }),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(data.error ?? 'Could not complete sign-in.'));

      const message: HandoffMessage = {
        token: String(data.token),
        role: (data.role as UserRole) ?? 'customer',
      };
      // The hand-off intent is spent — a later Google return must not reuse it.
      forgetMobileAuth();

      const bridge = (
        window as unknown as {
          ReactNativeWebView?: { postMessage: (payload: string) => void };
        }
      ).ReactNativeWebView;

      if (bridge) {
        // In-app webview: hand the token straight back to the app…
        bridge.postMessage(JSON.stringify({ type: 'reserveme:mobile-auth', ...message }));
        setRole(message.role);
        setPhase('done');
        // …and, as a second channel, navigate to a sentinel URL the app intercepts
        // in case the bridge message is dropped by the host application.
        const sentinel = `${MOBILE_COMPLETE_PATH}?token=${encodeURIComponent(message.token)}&role=${message.role}`;
        window.setTimeout(() => {
          window.location.replace(sentinel);
        }, 600);
        return;
      }

      if (returnTo) {
        // Browser preview / custom tab: bounce the token back to the app URL.
        const separator = returnTo.includes('?') ? '&' : '?';
        window.location.replace(
          `${returnTo}${separator}token=${encodeURIComponent(message.token)}&role=${message.role}`
        );
        return;
      }

      setRole(message.role);
      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete sign-in.');
      setPhase('error');
    }
  }, [key, returnTo, handoffId]);

  useEffect(() => {
    if (started.current || !key) return;
    started.current = true;
    void exchange();
  }, [exchange, key]);

  const signInHref = key ? `/login?mobile=1&key=${encodeURIComponent(key)}` : '/login';

  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo size={32} />
          <h1 className="font-display text-2xl font-semibold text-[#0A1628]">
            {state === 'error'
              ? 'Sign-in unfinished'
              : state === 'done'
                ? 'You are signed in'
                : 'Signing you in'}
          </h1>
        </div>

        {state === 'working' && (
          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-600">
            <span className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#0E63B0]" />
            Connecting your account to the app…
          </p>
        )}

        {state === 'done' && (
          <>
            <p className="mt-6 text-sm text-slate-600">
              Your {ROLE_LABEL[role].toLowerCase()} is ready. You can close this page and continue in
              the ReserveMe app.
            </p>
            <Link
              href={ROLE_HOME[role]}
              className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
            >
              Open {ROLE_LABEL[role]}
            </Link>
          </>
        )}

        {state === 'error' && (
          <>
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-xs text-red-700">
              {message}
            </div>
            <Link
              href={signInHref}
              className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
            >
              Back to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function MobileHandoffPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-[#F8FAFC]" />}>
      <HandoffContent />
    </Suspense>
  );
}
