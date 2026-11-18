'use client';

import React, { useState } from 'react';
import { QrCode, X } from 'lucide-react';
import { BookingQrCard } from '@/components/qr-code';
import { ShareProviderButton } from '@/components/share-provider';

export interface ProviderSharePanelProps {
  providerId: string;
  businessName: string;
  providerName: string;
  category: string;
  avatarUrl: string;
  details: string[];
}

/**
 * Provider page actions: share the provider card, or expand a scannable
 * booking QR on demand (the code is generated in the browser).
 */
export function ProviderSharePanel({
  providerId,
  businessName,
  providerName,
  category,
  avatarUrl,
  details,
}: ProviderSharePanelProps) {
  const [showQr, setShowQr] = useState(false);
  const path = `/provider/${encodeURIComponent(providerId)}?src=qr`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setShowQr((value) => !value)}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
        >
          {showQr ? <X className="size-3.5" /> : <QrCode className="size-3.5" />}
          <span>{showQr ? 'Hide QR code' : 'Generate Shareable QR'}</span>
        </button>
        <ShareProviderButton
          providerId={providerId}
          businessName={businessName}
          category={category}
          avatarUrl={avatarUrl}
          path={`/provider/${encodeURIComponent(providerId)}`}
        />
      </div>

      {showQr && (
        <BookingQrCard
          path={path}
          title={`Book ${businessName} instantly`}
          subtitle="Scan, sign in, verify once, then reserve."
          fileName={`reserveme-${providerId}-booking-qr`}
          details={details}
        />
      )}
    </div>
  );
}
