'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';

export interface QrCodeImageProps {
  value: string;
  size?: number;
  className?: string;
}

/** Plain QR renderer used for authenticator enrolment. */
export function QrCodeImage({ value, size = 168, className }: QrCodeImageProps) {
  return (
    <QRCodeCanvas
      value={value}
      size={size}
      level="M"
      marginSize={2}
      bgColor="#FFFFFF"
      fgColor="#0A1628"
      className={className}
    />
  );
}

export interface BookingQrCardProps {
  /** App-relative path (e.g. `/provider/pro-elena?src=qr`) encoded in the QR. */
  path: string;
  title?: string;
  subtitle?: string;
  /** Provider contact lines shown under the QR so a printed card is self-contained. */
  details?: string[];
  fileName?: string;
  className?: string;
}

/**
 * Shareable booking QR. The code always points at the provider page, so a
 * customer who scans it sees the business details first; booking itself then
 * requires a signed-in, verified account.
 */
export function BookingQrCard({
  path,
  title = 'Scan to book',
  subtitle,
  details = [],
  fileName = 'reserveme-booking-qr',
  className = '',
}: BookingQrCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Deferred so the server-rendered placeholder and the first client render match.
    const timer = setTimeout(() => setOrigin(window.location.origin), 0);
    return () => clearTimeout(timer);
  }, []);

  const url = origin ? `${origin}${path}` : path;

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [url]);

  const download = useCallback(() => {
    const canvas = containerRef.current?.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${fileName}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }, [fileName]);

  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-5 ${className}`}>
      <div className="flex items-start gap-2">
        <QrCode className="mt-0.5 size-4 shrink-0 text-[#0E63B0]" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#0A1628]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>

      <div ref={containerRef} className="mt-4 flex justify-center">
        {origin ? (
          <div className="rounded-lg border border-slate-200 bg-white p-2">
            <QRCodeCanvas
              value={url}
              size={176}
              level="M"
              marginSize={1}
              bgColor="#FFFFFF"
              fgColor="#0A1628"
            />
          </div>
        ) : (
          <div className="grid size-[176px] place-items-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
            Preparing code…
          </div>
        )}
      </div>

      {details.length > 0 && (
        <ul className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
          {details.map((line) => (
            <li key={line} className="truncate">
              {line}
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 break-all rounded-md bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-slate-500">
        {url}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
        >
          {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
          <span>{copied ? 'Copied' : 'Copy link'}</span>
        </button>
        <button
          type="button"
          onClick={download}
          disabled={!origin}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-[#0A1628] hover:bg-slate-50 disabled:opacity-50"
        >
          <Download className="size-3.5" />
          <span>Download</span>
        </button>
        <a
          href={path}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0E63B0] px-3 text-xs font-semibold text-white hover:bg-[#0A4A8A]"
        >
          <ExternalLink className="size-3.5" />
          <span>Open</span>
        </a>
      </div>
    </div>
  );
}
