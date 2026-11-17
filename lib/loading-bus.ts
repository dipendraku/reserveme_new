/**
 * Tiny pub/sub counter tracking how many background processes are running.
 * `lib/api-client.ts` increments it for every request so the UI can show a
 * single branded loading overlay instead of per-page spinners.
 */
type Listener = (count: number) => void;

let activeCount = 0;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener(activeCount);
}

export function beginLoading(): void {
  activeCount += 1;
  emit();
}

export function endLoading(): void {
  activeCount = Math.max(0, activeCount - 1);
  emit();
}

export function getLoadingCount(): number {
  return activeCount;
}

export function subscribeLoading(listener: Listener): () => void {
  listeners.add(listener);
  listener(activeCount);
  return () => {
    listeners.delete(listener);
  };
}

/** Runs an async task while reporting it to the global loading indicator. */
export async function withLoading<T>(task: () => Promise<T>): Promise<T> {
  beginLoading();
  try {
    return await task();
  } finally {
    endLoading();
  }
}
