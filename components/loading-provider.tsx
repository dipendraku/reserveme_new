'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { LoadingOverlay } from '@/components/loading-overlay';
import { beginLoading, endLoading, subscribeLoading } from '@/lib/loading-bus';

interface LoadingContextValue {
  active: boolean;
  start: () => void;
  stop: () => void;
}

const LoadingContext = createContext<LoadingContextValue>({
  active: false,
  start: () => undefined,
  stop: () => undefined,
});

export function useLoading() {
  return useContext(LoadingContext);
}

export function LoadingProvider({ children }: { children: React.ReactNode }) {
  const [count, setCount] = useState(0);

  useEffect(() => subscribeLoading(setCount), []);

  const value = useMemo<LoadingContextValue>(
    () => ({ active: count > 0, start: beginLoading, stop: endLoading }),
    [count]
  );

  return (
    <LoadingContext.Provider value={value}>
      {children}
      <LoadingOverlay active={count > 0} />
    </LoadingContext.Provider>
  );
}
