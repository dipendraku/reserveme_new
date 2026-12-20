import { formatMoney } from './format';

/**
 * Rough static rates expressed as "units per 1 USD".
 *
 * The marketplace settles each provider in their own currency, but every
 * dashboard renders amounts in the platform's *default* currency. Without a live
 * FX feed these fixed rates keep the conversion stable and predictable; update
 * them here (single source of truth) if the platform adds real rate refresh.
 */
export const CURRENCY_PER_USD: Record<string, number> = {
  USD: 1,
  INR: 88,
  NPR: 141,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.36,
  AUD: 1.52,
  AED: 3.67,
  SGD: 1.34,
};

export function convertCents(
  cents: number,
  fromCurrency?: string | null,
  toCurrency?: string | null
): number {
  const from = (fromCurrency || toCurrency || 'USD').toUpperCase();
  const to = (toCurrency || from).toUpperCase();
  if (!Number.isFinite(cents) || from === to) return Math.round(cents);
  const fromRate = CURRENCY_PER_USD[from];
  const toRate = CURRENCY_PER_USD[to];
  if (!fromRate || !toRate) return Math.round(cents);
  return Math.round((cents / fromRate) * toRate);
}

/**
 * Builds a money formatter bound to one display currency.
 *
 * Aggregates (GMV, revenue, series) are stored as USD-based sums, so when a call
 * site does not pass a source currency it is treated as USD. Amounts that arrive
 * with their own currency (bookings, charges, plans) are converted from that
 * currency, so dashboards never mix symbols when the admin changes the default.
 */
export function makeMoneyFormatter(displayCurrency: string) {
  const currency = (displayCurrency || 'USD').toUpperCase();
  return (cents: number, fromCurrency?: string | null): string =>
    formatMoney(convertCents(cents, fromCurrency ?? 'USD', currency), currency);
}

export interface PriceViewInput {
  providerCountry?: string | null;
  providerCurrency?: string | null;
  /** Country/currency of the person looking at the price (session user). */
  viewerCountry?: string | null;
  viewerCurrency?: string | null;
  /** Platform fallback, only used for international viewers without a currency. */
  platformCurrency: string;
  /** Served markets map display names to ISO codes ("Nepal" → NP). */
  servedCountries?: Array<{ code: string; name: string }> | null;
}

export interface PriceView {
  /** Currency the amount is displayed in. */
  currency: string;
  /** Currency the studio actually charges. */
  providerCurrency: string;
  /** True only for international viewers whose currency differs. */
  converted: boolean;
}

function clean(value?: string | null): string {
  return (value ?? '').trim();
}

/** Provider profiles store country names; accounts store ISO codes. */
const COUNTRY_ALIASES: Record<string, string> = {
  us: 'us',
  usa: 'us',
  'united states': 'us',
  'united states of america': 'us',
  in: 'in',
  india: 'in',
  np: 'np',
  nepal: 'np',
  gb: 'gb',
  uk: 'gb',
  'united kingdom': 'gb',
  ca: 'ca',
  canada: 'ca',
  au: 'au',
  australia: 'au',
  ae: 'ae',
  'united arab emirates': 'ae',
  sg: 'sg',
  singapore: 'sg',
  de: 'de',
  germany: 'de',
  fr: 'fr',
  france: 'fr',
};

function countryKey(
  value: string | null | undefined,
  served?: Array<{ code: string; name: string }> | null
): string {
  const raw = clean(value).toLowerCase();
  if (!raw) return '';
  const servedMatch = served?.find(
    (country) => country.code?.toLowerCase() === raw || country.name?.toLowerCase() === raw
  );
  if (servedMatch) return servedMatch.code.toLowerCase();
  return COUNTRY_ALIASES[raw] ?? raw;
}

/**
 * Local customers see the studio's own rate exactly as it was entered, unless
 * their account currency differs from the studio's (e.g. a studio billing in
 * another currency). International customers get the converted estimate with
 * the studio's rate shown alongside.
 */
export function resolvePriceView(input: PriceViewInput): PriceView {
  const providerCurrency = (clean(input.providerCurrency) || clean(input.platformCurrency) || 'USD').toUpperCase();
  const providerCountry = countryKey(input.providerCountry, input.servedCountries);
  const viewerCountry = countryKey(input.viewerCountry, input.servedCountries);
  const explicitViewerCurrency = clean(input.viewerCurrency).toUpperCase();

  if (!viewerCountry && !explicitViewerCurrency) {
    return { currency: providerCurrency, providerCurrency, converted: false };
  }

  const sameCountry = Boolean(
    viewerCountry && providerCountry && viewerCountry === providerCountry
  );
  const viewerCurrency = (
    explicitViewerCurrency ||
    (sameCountry ? providerCurrency : clean(input.platformCurrency)) ||
    providerCurrency
  ).toUpperCase();

  if (viewerCurrency === providerCurrency) {
    return { currency: providerCurrency, providerCurrency, converted: false };
  }

  return {
    currency: viewerCurrency,
    providerCurrency,
    converted: true,
  };
}

/** `₹90` locally, `$1.02 (≈ ₹90)` for international customers. */
export function formatPriceForViewer(cents: number, view: PriceView): string {
  const original = formatMoney(cents, view.providerCurrency);
  if (!view.converted) return original;
  const converted = convertCents(cents, view.providerCurrency, view.currency);
  return `${formatMoney(converted, view.currency)} (≈ ${original})`;
}
