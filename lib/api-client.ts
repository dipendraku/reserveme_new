import { beginLoading, endLoading } from './loading-bus';

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const DEFAULT_TTL_MS = 20_000;

export async function fastFetch<T>(
  url: string,
  options?: {
    ttlMs?: number;
    forceRefresh?: boolean;
    signal?: AbortSignal;
    /** Skip the global loading overlay (used for background prefetch). */
    silent?: boolean;
  }
): Promise<{ data: T; fromCache: boolean; durationMs: number }> {
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = responseCache.get(url) as CacheEntry<T> | undefined;
    if (cached && now - cached.timestamp < ttlMs) {
      return { data: cached.data, fromCache: true, durationMs: 0 };
    }
  }

  const existing = inFlightRequests.get(url) as Promise<T> | undefined;
  if (existing && !options?.forceRefresh) {
    const started = performance.now();
    const data = await existing;
    return { data, fromCache: false, durationMs: Math.round(performance.now() - started) };
  }

  const started = performance.now();
  if (!options?.silent) beginLoading();
  const promise = fetch(url, {
    signal: options?.signal,
    headers: { Accept: 'application/json' },
  }).then(async (res) => {
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error || `Request failed (${res.status})`);
    }
    responseCache.set(url, { data: json, timestamp: Date.now() });
    return json as T;
  });

  if (!options?.silent) {
    promise.catch(() => undefined).finally(endLoading);
  }

  inFlightRequests.set(url, promise);
  try {
    const data = await promise;
    return {
      data,
      fromCache: false,
      durationMs: Math.max(1, Math.round(performance.now() - started)),
    };
  } finally {
    inFlightRequests.delete(url);
  }
}

export function prefetchUrl(url: string): void {
  const cached = responseCache.get(url);
  if (cached && Date.now() - cached.timestamp < DEFAULT_TTL_MS) return;
  if (inFlightRequests.has(url)) return;
  void fastFetch(url, { silent: true }).catch(() => undefined);
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

export async function mutateApi<T>(
  url: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: unknown,
  invalidatePrefixes: string[] = []
): Promise<T> {
  beginLoading();
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json?.error || `Action failed (${res.status})`);
    }
    for (const prefix of invalidatePrefixes) {
      invalidateCache(prefix);
    }
    return json as T;
  } finally {
    endLoading();
  }
}
