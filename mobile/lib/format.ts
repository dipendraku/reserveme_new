const currencySymbols: Record<string, string> = {
  USD: '$',
  NPR: 'रू',
  INR: '₹',
  EUR: '€',
  GBP: '£',
  AUD: 'A$',
  CAD: 'C$',
  AED: 'AED ',
};

/** Money is always integer cents on the wire — format at the edges only. */
export function formatMoney(cents: number | null | undefined, currency = 'USD'): string {
  const value = typeof cents === 'number' && Number.isFinite(cents) ? cents / 100 : 0;
  const symbol = currencySymbols[currency.toUpperCase()] ?? `${currency.toUpperCase()} `;
  return `${symbol}${value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function formatTimeLabel(time: string): string {
  const [rawHour, rawMinute] = time.split(':');
  const hour = Number(rawHour);
  const minute = Number(rawMinute ?? 0);
  if (Number.isNaN(hour)) return time;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function formatDateLabel(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateLong(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diffMinutes = Math.round((then - Date.now()) / 60000);
  const abs = Math.abs(diffMinutes);
  if (abs < 1) return 'just now';
  if (abs < 60) return diffMinutes > 0 ? `in ${abs} min` : `${abs} min ago`;
  if (abs < 1440) {
    const hours = Math.round(abs / 60);
    return diffMinutes > 0 ? `in ${hours} hr` : `${hours} hr ago`;
  }
  const days = Math.round(abs / 1440);
  return diffMinutes > 0 ? `in ${days} d` : `${days} d ago`;
}

/** `YYYY-MM-DD` for a date offset from today (local time, no UTC drift). */
export function isoDate(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
