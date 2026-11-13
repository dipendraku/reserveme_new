'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { UserAccount, UserRole } from '@/lib/types';

interface AppContextValue {
  mapsApiKey: string;
  user: UserAccount | null;
  isSessionLoading: boolean;
  switchRole: (role: UserRole) => Promise<UserAccount | null>;
  refreshSession: () => Promise<void>;
}

const AppContext = createContext<AppContextValue>({
  mapsApiKey: '',
  user: null,
  isSessionLoading: true,
  switchRole: async () => null,
  refreshSession: async () => undefined,
});

export function useAppSession() {
  return useContext(AppContext);
}

// Tier 1 global Google Maps quota & auth failure guard (module root)
if (typeof window !== 'undefined') {
  const win = window as Window & {
    gm_authFailure?: () => void;
    __gmpConsoleTapInstalled?: boolean;
  };
  win.gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };
  if (!win.__gmpConsoleTapInstalled) {
    win.__gmpConsoleTapInstalled = true;
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      origError.apply(console, args);
      const msg = args.map((a) => String(a)).join(' ');
      if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    };
  }
}

export function AppProviders({
  mapsApiKey: initialMapsApiKey,
  children,
}: {
  mapsApiKey: string;
  children: React.ReactNode;
}) {
  const [fetchedMapsKey, setFetchedMapsKey] = useState('');
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const mapsApiKey = initialMapsApiKey || fetchedMapsKey;

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { user?: UserAccount };
      if (data.user) setUser(data.user);
    } catch {
      // Ignore transient network errors
    } finally {
      setIsSessionLoading(false);
    }
  }, []);

  const switchRole = useCallback(async (role: UserRole): Promise<UserAccount | null> => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'switch_role', role }),
      });
      const data = (await res.json()) as { user?: UserAccount };
      if (data.user) {
        setUser(data.user);
        return data.user;
      }
    } catch {
      // Ignore
    }
    return null;
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: UserAccount } | null) => {
        if (active && data?.user) setUser(data.user);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (initialMapsApiKey) return;
    let active = true;
    fetch('/api/maps-config', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { apiKey?: string } | null) => {
        if (active && data?.apiKey) {
          setFetchedMapsKey(data.apiKey);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [initialMapsApiKey]);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const value = useMemo(
    () => ({
      mapsApiKey,
      user,
      isSessionLoading,
      switchRole,
      refreshSession,
    }),
    [mapsApiKey, user, isSessionLoading, switchRole, refreshSession]
  );

  return (
    <AppContext.Provider value={value}>
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {children}
    </AppContext.Provider>
  );
}
