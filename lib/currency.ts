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
