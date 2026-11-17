'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';

/**
 * Full-screen branded loader: centered ReserveMe logo with a pulsing ring
 * and spinner. Rendered by `LoadingProvider` whenever a background process
 * (API request, mutation, auth action) is in flight.
 */
export function LoadingOverlay({ active }: { active: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      // Reset on the next tick so we never call setState synchronously in an effect.
      const reset = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(reset);
    }
    // Avoid flashing on very fast requests.
    const timer = window.setTimeout(() => setVisible(true), 120);
    return () => window.clearTimeout(timer);
  }, [active]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-[#F8FAFC]/80 backdrop-blur-sm"
    >
      <div className="relative flex items-center justify-center">
        <span className="absolute size-24 animate-ping rounded-3xl bg-sky-300/40" />
        <span className="absolute size-24 rounded-3xl bg-sky-100/70" />
        <div className="relative flex size-20 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-lg">
          <BrandLogo size={56} />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm">
        <Loader2 className="size-3.5 animate-spin text-[#0E63B0]" />
        <span className="text-xs font-semibold tracking-wide text-[#0A1628]">Loading…</span>
      </div>

      <span className="sr-only">Processing your request</span>
    </div>
  );
}
