/**
 * Provider QR codes encode the public booking page, e.g.
 *   https://app.reserveme.org/provider/pro-marcus?src=qr
 * A scan therefore only has to recover the id from `/provider/<id>`.
 */
const PROVIDER_PATH = /\/(?:#\/)?provider\/([^/?#\s]+)/i;

/** Rejects anything that is not a plausible provider id. */
const PROVIDER_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function providerIdFromQr(raw: string): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;

  const match = text.match(PROVIDER_PATH);
  const candidate = match?.[1];
  if (candidate) {
    const id = safeDecode(candidate);
    return PROVIDER_ID.test(id) ? id : null;
  }

  // Bare id payloads (`pro-marcus`) are accepted so a printed code still works.
  const bare = safeDecode(text);
  return PROVIDER_ID.test(bare) && bare.includes('-') ? bare : null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
