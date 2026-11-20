import Link from 'next/link';
import { BrandLogo } from '@/components/brand-logo';

export const metadata = {
  title: 'Signed in',
  robots: { index: false, follow: false },
};

/**
 * Landing target the mobile browser sheet intercepts to collect the hand-off
 * token (`/auth/mobile-complete?token=…`). If the request is not intercepted —
 * for example when the URL is opened in a normal browser — the user still gets a
 * clear "return to the app" screen instead of a 404.
 */
export default function MobileCompletePage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16 lg:py-24">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo size={32} />
          <h1 className="font-display text-2xl font-semibold text-[#0A1628]">You&apos;re signed in</h1>
        </div>
        <p className="mt-6 text-sm text-slate-600">
          Return to the ReserveMe app to continue — this page only exists to pass your session
          back to it.
        </p>
        <Link
          href="/customer"
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-lg bg-[#0E63B0] text-sm font-semibold text-white hover:bg-[#0A4A8A]"
        >
          Continue on the web instead
        </Link>
      </div>
    </div>
  );
}
