'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, ShieldCheck, X } from 'lucide-react';
import { useAppSession } from '@/components/app-providers';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '@/lib/supabase.client';
import type { UserRole } from '@/lib/types';

interface GoogleSignInButtonProps {
  mode: 'login' | 'signup';
  onError?: (msg: string) => void;
}

const PRESET_GOOGLE_ACCOUNTS = [
  {
    name: 'Maya Lin',
    email: 'maya@example.com',
    label: 'Customer Account',
  },
  {
    name: 'Alex Chen',
    email: 'alex.chen@gmail.com',
    label: 'New Google Customer',
  },
];

export function GoogleSignInButton({ mode, onError }: GoogleSignInButtonProps) {
  const router = useRouter();
  const { refreshSession } = useAppSession();
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('alex.chen@gmail.com');
  const [googleName, setGoogleName] = useState('Alex Chen');
  const [modalError, setModalError] = useState<string | null>(null);

  const handleClick = async () => {
    setModalError(null);
    if (isSupabaseClientConfigured()) {
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        setBusy(true);
        try {
          const redirectTo = `${window.location.origin}/auth/callback`;
          const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo },
          });
          if (error) {
            setBusy(false);
            onError?.(error.message);
          }
          return;
        } catch (err) {
          setBusy(false);
          onError?.(err instanceof Error ? err.message : 'Google sign-in failed.');
          return;
        }
      }
    }
    setModalOpen(true);
  };

  const submitGoogleAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setModalError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'google_oauth',
          email: googleEmail,
          name: googleName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Google authentication failed.');
      }
      await refreshSession();
      setModalOpen(false);
      const role: UserRole = data.user.role;
      router.push(
        role === 'admin' ? '/admin' : role === 'professional' ? '/dashboard' : '/customer'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setModalError(msg);
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#0A1628] transition-colors hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin text-slate-600" />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-5 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-xs font-bold text-[#0E63B0]"
          >
            G
          </span>
        )}
        <span>{mode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}</span>
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="google-oauth-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-bold text-[#0E63B0]">
                  G
                </span>
                <div>
                  <h2
                    id="google-oauth-dialog-title"
                    className="font-display text-lg font-semibold text-[#0A1628]"
                  >
                    Continue with Google
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isSupabaseClientConfigured()
                      ? 'Supabase Google OAuth PKCE'
                      : 'Sign in with a Google account (Customer role for new users)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close Google sign-in modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Quick Select Account
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {PRESET_GOOGLE_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => {
                      setGoogleEmail(acct.email);
                      setGoogleName(acct.name);
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      googleEmail === acct.email
                        ? 'border-[#0E63B0] bg-white'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <p className="truncate text-xs font-semibold text-[#0A1628]">{acct.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{acct.label}</p>
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={submitGoogleAccount} className="mt-4 space-y-3.5">
              {modalError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-600">Google Email</label>
                <input
                  type="email"
                  required
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Display Name</label>
                <input
                  type="text"
                  required
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  placeholder="Alex Chen"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
              </div>
              <div className="flex items-start gap-2 rounded-lg bg-sky-50/70 px-3 py-2 text-xs text-slate-600">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#0E63B0]" />
                <span>
                  New Google accounts are registered as Customers and receive a welcome email. Existing Professional or Admin accounts retain their role.
                </span>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-4 text-xs font-semibold text-white hover:bg-[#0A4A8A] disabled:opacity-60"
                >
                  <span>{busy ? 'Signing in...' : 'Continue'}</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
