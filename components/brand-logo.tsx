import React from 'react';
import Image from 'next/image';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 28, className = '' }: BrandLogoProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-slate-200/80 ${className}`}
      style={{ width: size, height: size }}
    >
      <Image
        src="/assets/aistudio/logo_f7b24cd0.png"
        alt="ReserveMe Logo"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain p-0.5"
        priority
      />
    </span>
  );
}
