'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LoadingProvider } from '@/components/loading-provider';
import { withLoading } from '@/lib/loading-bus';
import type { UserAccount, UserRole } from '@/lib/types';

/** Contact-verification summary returned by `/api/auth/session`. */
export interface SessionVerification {
  email: { value: string; verified: boolean };
  phone: { value: string; verified: boolean };
  bothVerified: boolean;
  /** True when the customer satisfies the admin's either/both policy. */
  satisfied: boolean;
  mode: 'either' | 'both';
}

interface AppContextValue {
  user: UserAccount | null;
  /** Null while loading or when signed out. */
  verification: SessionVerification | null;
  isSessionLoading: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (role: UserRole) => Promise<UserAccount | null>;
}

const AppContext = createContext<AppContextValue>({
  user: null,
  verification: null,
  isSessionLoading: true,
  refreshSession: async () => undefined,
  logout: async () => undefined,
  switchRole: async () => null,
});

export function useAppSession() {
  return useContext(AppContext);
}

type SessionPayload = {
  user?: UserAccount | null;
  verification?: SessionVerification | null;
};

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [verification, setVerification] = useState<SessionVerification | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  const applySession = useCallback((data: SessionPayload | null) => {
    setUser(data?.user ?? null);
    setVerification(data?.verification ?? null);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!res.ok) return;
      applySession((await res.json()) as SessionPayload);
    } catch {
      // Ignore transient network errors.
    } finally {
      setIsSessionLoading(false);
    }
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await withLoading(async () => {
        await fetch('/api/auth/session', { method: 'DELETE' });
      });
    } catch {
      // Ignore transient network errors.
    }
    setUser(null);
    setVerification(null);
  }, []);

  const switchRole = useCallback(async (_role: UserRole): Promise<UserAccount | null> => null, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SessionPayload | null) => {
        if (!active) return;
        setUser(data?.user ?? null);
        setVerification(data?.verification ?? null);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsSessionLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({ user, verification, isSessionLoading, refreshSession, logout, switchRole }),
    [user, verification, isSessionLoading, refreshSession, logout, switchRole]
  );

  return (
    <AppContext.Provider value={value}>
      <LoadingProvider>{children}</LoadingProvider>
    </AppContext.Provider>
  );
}
