import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 text-center">
      <p className="text-xs font-semibold tracking-wider text-[#0E63B0] uppercase">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0A1628]">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        The page or studio profile you requested could not be found.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-lg bg-[#0A1628] px-4 text-xs font-semibold text-white hover:bg-[#0E63B0]"
        >
          Back to Home
        </Link>
        <Link
          href="/find-pro"
          className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0A1628] hover:bg-slate-50"
        >
          Browse Map
        </Link>
      </div>
    </div>
  );
}
