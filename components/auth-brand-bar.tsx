import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';

/**
 * Slim brand-only chrome for the authentication pages (`/login`, `/signup`,
 * `/forgot-password`, `/auth/*`). The navigation menu and footer are hidden so
 * the sign-in card stands alone — including inside the mobile app's webview,
 * which loads these same pages.
 */
export function AuthBrandBar() {
  return (
    <header className="border-b border-slate-200/70 bg-white">
      <div className="mx-auto flex max-w-md items-center justify-center px-4 py-3.5">
        <Link
          href="/"
          aria-label="ReserveMe home"
          className="flex items-center gap-2.5 rounded-lg transition-opacity hover:opacity-85"
        >
          <BrandLogo size={30} />
          <span className="font-display text-lg font-semibold tracking-tight text-[#0A1628]">
            ReserveMe
          </span>
        </Link>
      </div>
    </header>
  );
}
