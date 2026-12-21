'use client';

import { useEffect, useState } from 'react';
import { useAppSession } from '@/components/app-providers';
import type { LiveSupportPublicConfig, UserAccount } from '@/lib/types';

interface TawkVisitor {
  name?: string;
  email?: string;
  hash?: string;
}

interface TawkApi {
  visitor?: TawkVisitor;
  onLoad?: () => void;
  onStatusChange?: (status: string) => void;
  maximize?: () => void;
  minimize?: () => void;
  hideWidget?: () => void;
  showWidget?: () => void;
  setAttributes?: (attributes: Record<string, string>, callback?: () => void) => void;
}

declare global {
  interface Window {
    Tawk_API?: TawkApi;
    Tawk_LoadStart?: Date;
  }
}

const TAWK_SCRIPT_ID = 'tawkto-embed-script';
/** Admin page dispatches this after saving so the widget reacts without a reload. */
export const LIVE_SUPPORT_UPDATED_EVENT = 'reserveme:live-support-updated';

function applyVisitor(user: UserAccount): void {
  const api = window.Tawk_API;
  if (!api) return;
  const visitor: TawkVisitor = { name: user.name, email: user.email };
  api.visitor = visitor;
  if (typeof api.setAttributes === 'function') {
    api.setAttributes(
      { name: user.name, email: user.email },
      () => undefined
    );
  }
}

function loadTawkScript(embedUrl: string, visitor: TawkVisitor | null): void {
  window.Tawk_API = window.Tawk_API ?? {};
  window.Tawk_LoadStart = new Date();
  if (visitor) window.Tawk_API.visitor = visitor;

  window.Tawk_API.onLoad = () => {
    const api = window.Tawk_API;
    if (!api) return;
    if (visitor && typeof api.setAttributes === 'function') {
      api.setAttributes(
        { name: visitor.name ?? '', email: visitor.email ?? '' },
        () => undefined
      );
    }
    if (typeof api.showWidget === 'function') api.showWidget();
  };

  const script = document.createElement('script');
  script.id = TAWK_SCRIPT_ID;
  script.async = true;
  script.src = embedUrl;
  script.charset = 'UTF-8';
  script.setAttribute('crossorigin', '*');
  (document.head ?? document.documentElement).appendChild(script);
}

/**
 * Loads the tawk.to visitor chat widget on every page. Configuration comes from
 * `GET /api/live-support/config` (admin settings with env fallback), so changes
 * saved in the admin console apply on the next load without a redeploy.
 */
export function LiveSupportChat() {
  const { user } = useAppSession();
  const [config, setConfig] = useState<LiveSupportPublicConfig | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/live-support/config', { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<LiveSupportPublicConfig>) : null))
        .then((data) => {
          if (active) setConfig(data);
        })
        .catch(() => undefined);
    };

    load();
    const onUpdated = () => load();
    window.addEventListener(LIVE_SUPPORT_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(LIVE_SUPPORT_UPDATED_EVENT, onUpdated);
    };
  }, []);

  useEffect(() => {
    if (!config) return;

    const active = config.enabled && config.configured && Boolean(config.embedUrl);
    if (!active) {
      if (typeof window.Tawk_API?.hideWidget === 'function') window.Tawk_API.hideWidget();
      return;
    }

    const prefill = config.prefillVisitor && user ? user : null;

    if (!document.getElementById(TAWK_SCRIPT_ID)) {
      loadTawkScript(
        config.embedUrl,
        prefill ? { name: prefill.name, email: prefill.email } : null
      );
      return;
    }

    if (prefill) applyVisitor(prefill);
    if (typeof window.Tawk_API?.showWidget === 'function') window.Tawk_API.showWidget();
  }, [config, user]);

  return null;
}
