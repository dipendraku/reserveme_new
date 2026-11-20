/**
 * Customer-facing contact links for a provider page.
 *
 * Both builders return an empty string when the provider has not supplied the
 * data needed, so callers can simply hide the button.
 */

/** Google Maps directions link (works on mobile apps and desktop). */
export function googleMapsDirectionsUrl(options: {
  latitude?: number | null;
  longitude?: number | null;
  /** Free-text fallback (street address) when coordinates are missing. */
  label?: string | null;
}): string {
  const { latitude, longitude, label } = options;
  const hasCoordinates =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0);
  const destination = hasCoordinates ? `${latitude},${longitude}` : (label ?? '').trim();
  if (!destination) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

/** Converts a stored phone number into the digits-only international form wa.me wants. */
export function toWhatsAppNumber(phone: string, dialCode?: string): string {
  const raw = (phone ?? '').trim();
  if (!raw) return '';
  // A leading "+" (or "00") means the provider already wrote an international
  // number — never re-prefix it with a guessed country code.
  const explicitInternational = raw.startsWith('+') || raw.startsWith('00');
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (raw.startsWith('00')) digits = digits.slice(2);

  const dial = (dialCode ?? '').replace(/\D/g, '');
  if (explicitInternational) return digits.length >= 8 ? digits : '';
  // Already carries the country code.
  if (dial && digits.startsWith(dial) && digits.length >= dial.length + 6) return digits;
  // National trunk prefix, e.g. 0984… in Nepal.
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (!dial) return digits.length >= 8 ? digits : '';
  return digits.length >= 6 ? `${dial}${digits}` : '';
}

/** Deep link that opens a WhatsApp chat with the provider. */
export function whatsAppChatUrl(
  phone: string,
  options: { dialCode?: string; message?: string } = {}
): string {
  const number = toWhatsAppNumber(phone, options.dialCode);
  if (!number) return '';
  const text = (options.message ?? '').trim();
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
