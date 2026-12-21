'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { TurnstilePublicConfig } from '@/lib/types';

interface TurnstileRenderOptions {
  sitekey: string;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
  'timeout-callback'?: () => void;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'flexible' | 'compact';
  appearance?: 'always' | 'execute' | 'interaction-only';
  retry?: 'auto' | 'never';
  'refresh-expired'?: 'auto' | 'manual' | 'never';
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  remove: (widgetId: string) => void;
  reset: (widgetId?: string) => void;
  getResponse: (widgetId?: string) => string | undefined;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Turnstile script failed to load.')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Turnstile script failed to load.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export interface TurnstileWidgetProps {
  /** Receives the verification token, or '' when it expires/fails/resets. */
  onToken: (token: string) => void;
  /** True while the widget is visible and a token is required before submitting. */
  onActive?: (active: boolean) => void;
  /** Increment to reset the widget (for example after a failed submit). */
  resetKey?: number;
  className?: string;
}

/**
 * Cloudflare Turnstile "Verify you are human" widget.
 *
 * Configuration comes from `GET /api/turnstile/config` (admin settings with
 * environment fallback). When Turnstile is disabled or not fully configured the
 * widget renders nothing and the server skips verification.
 */
export function TurnstileWidget({ onToken, onActive, resetKey = 0, className }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const tokenCallbackRef = useRef(onToken);
  const activeCallbackRef = useRef(onActive);
  const [config, setConfig] = useState<TurnstilePublicConfig | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    tokenCallbackRef.current = onToken;
    activeCallbackRef.current = onActive;
  });

  useEffect(() => {
    let active = true;
    fetch('/api/turnstile/config', { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<TurnstilePublicConfig>) : null))
      .then((data) => {
        if (active && data) setConfig(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const siteKey = config?.siteKey ?? '';
  const active = Boolean(config?.enabled && config?.configured && siteKey);

  useEffect(() => {
    activeCallbackRef.current?.(active);
    if (!active) {
      tokenCallbackRef.current('');
      return;
    }

    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          size: 'flexible',
          callback: (token: string) => tokenCallbackRef.current(token),
          'expired-callback': () => tokenCallbackRef.current(''),
          'error-callback': () => tokenCallbackRef.current(''),
          'timeout-callback': () => tokenCallbackRef.current(''),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          tokenCallbackRef.current('');
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore removal of an already-cleared widget.
        }
      }
      widgetIdRef.current = null;
    };
  }, [active, siteKey]);

  const initialResetRef = useRef(resetKey);
  useEffect(() => {
    if (resetKey === initialResetRef.current) return;
    initialResetRef.current = resetKey;
    tokenCallbackRef.current('');
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failures; the next submit will just ask for a fresh token.
      }
    }
  }, [resetKey]);

  if (!active) return null;

  return (
    <div className={className}>
      {loadError ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Cloudflare verification failed to load. Please refresh the page and try again.
        </p>
      ) : (
        <div ref={containerRef} className="min-h-[65px]" />
      )}
    </div>
  );
}
