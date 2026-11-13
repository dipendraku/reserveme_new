'use client';

import React from 'react';
import { Share2 } from 'lucide-react';

export function ShareButton() {
  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      alert('Article link copied to clipboard!');
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
    >
      <Share2 className="size-3.5" />
      <span>Share Article</span>
    </button>
  );
}
