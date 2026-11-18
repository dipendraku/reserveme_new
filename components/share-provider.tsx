'use client';

import React, { useState } from 'react';
import { Check, Copy, Facebook, Linkedin, Mail, MessageCircle, Send, Share2 } from 'lucide-react';

export interface ShareProviderButtonProps {
  providerId: string;
  businessName: string;
  category?: string;
  avatarUrl: string;
  /** App-relative provider path, e.g. `/provider/pro-elena`. */
  path: string;
  className?: string;
  variant?: 'primary' | 'secondary';
}

/**
 * Shares the provider card: business name, category, link and — where the
 * platform supports it — the avatar image itself.
 */
export function ShareProviderButton({
  businessName,
  category,
  avatarUrl,
  path,
  className = '',
  variant = 'secondary',
}: ShareProviderButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const pageUrl = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
  const shareTitle = businessName;
  const shareText = category ? `${businessName} · ${category} on ReserveMe` : `${businessName} on ReserveMe`;

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${pageUrl}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleShare = async () => {
    // Prefer the native sheet so the avatar travels with the card.
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        const file = await avatarAsFile(avatarUrl, businessName);
        if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: shareTitle, text: shareText, url: pageUrl, files: [file] });
          return;
        }
        await navigator.share({ title: shareTitle, text: shareText, url: pageUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Fall through to the manual share menu.
      }
    }
    setOpen((value) => !value);
  };

  const targets = [
    {
      label: 'WhatsApp',
      icon: MessageCircle,
      href: `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${pageUrl}`)}`,
    },
    {
      label: 'Facebook',
      icon: Facebook,
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`,
    },
    {
      label: 'X',
      icon: Share2,
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(pageUrl)}`,
    },
    {
      label: 'Telegram',
      icon: Send,
      href: `https://t.me/share/url?url=${encodeURIComponent(pageUrl)}&text=${encodeURIComponent(shareText)}`,
    },
    {
      label: 'LinkedIn',
      icon: Linkedin,
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`,
    },
    {
      label: 'Email',
      icon: Mail,
      href: `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encodeURIComponent(`${shareText}\n${pageUrl}`)}`,
    },
  ];

  const baseClasses =
    variant === 'primary'
      ? 'bg-[#0E63B0] text-white hover:bg-[#0A4A8A]'
      : 'border border-slate-200 bg-white text-[#0A1628] hover:bg-slate-50';

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => void handleShare()}
        className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold ${baseClasses}`}
      >
        <Share2 className="size-3.5" />
        <span>Share Provider</span>
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Share this provider
          </p>
          <div className="grid grid-cols-2 gap-1">
            {targets.map((target) => {
              const Icon = target.icon;
              return (
                <a
                  key={target.label}
                  href={target.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Icon className="size-3.5 text-[#0E63B0]" />
                  {target.label}
                </a>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void copyText()}
            className="mt-1 inline-flex w-full items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-[#0A1628] hover:bg-slate-50"
          >
            {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
            {copied ? 'Link copied' : 'Copy provider link'}
          </button>
        </div>
      )}
    </div>
  );
}

async function avatarAsFile(avatarUrl: string, businessName: string): Promise<File | null> {
  try {
    const res = await fetch(avatarUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    const extension = blob.type.split('/')[1]?.split('+')[0] || 'jpg';
    return new File([blob], `${businessName.replace(/[^\w-]+/g, '-').toLowerCase()}.${extension}`, {
      type: blob.type,
    });
  } catch {
    return null;
  }
}
