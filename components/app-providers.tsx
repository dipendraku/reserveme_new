'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LoadingProvider } from '@/components/loading-provider';
import { withLoading } from '@/lib/loading-bus';
import type { UserAccount, UserRole } from '@/lib/types';

interface AppContextValue {
  user: UserAccount | null;
  isSessionLoading: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (role: UserRole) => Promise<UserAccount | null>;
}

const AppContext = createContext<AppContextValue>({
  user: null,
  isSessionLoading: true,
  refreshSession: async () => undefined,
  logout: async () => undefined,
  switchRole: async () => null,
});

export function useAppSession() {
  return useContext(AppContext);
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { user?: UserAccount | null };
      setUser(data.user ?? null);
    } catch {
      // Ignore transient network errors.
    } finally {
      setIsSessionLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await withLoading(async () => {
        await fetch('/api/auth/session', { method: 'DELETE' });
      });
    } catch {
      // Ignore transient network errors.
    }
    setUser(null);
  }, []);

  const switchRole = useCallback(async (_role: UserRole): Promise<UserAccount | null> => null, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: UserAccount | null } | null) => {
        if (active) setUser(data?.user ?? null);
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
    () => ({ user, isSessionLoading, refreshSession, logout, switchRole }),
    [user, isSessionLoading, refreshSession, logout, switchRole]
  );

  return (
    <AppContext.Provider value={value}>
      <LoadingProvider>{children}</LoadingProvider>
    </AppContext.Provider>
  );
}
