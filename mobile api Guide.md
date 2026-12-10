# ReserveMe Mobile API — Implementation Guide (v1)

A dedicated, key-protected REST API for the ReserveMe mobile app. It is completely
separate from the browser routes: the app never needs cookies, CSRF tokens or
browser storage.

- **Base URL:** `https://<your-domain>/api/mobile/v1` (shown in Admin → Settings → Mobile App)
- **Content type:** `application/json` (except file responses)
- **Version:** `v1` — breaking changes will ship as `v2` under `/api/mobile/v2`

---

## 1. Enabling mobile access

1. Sign in to the Admin Console.
2. Go to **Settings → Mobile App**.
3. Turn on **Allow the mobile app to communicate with this application**.
4. Click **Generate API key** (or **Rotate key** to invalidate the previous key).
5. Copy the **API base URL** and the **API authentication key** into the mobile app's
   environment/build configuration.

While mobile access is off, every request returns HTTP `503`.

> **Rotating the key invalidates every issued user token**, because tokens are signed
> with the key. Users simply sign in again.

---

## 2. Authentication model

Two credentials are used:

| Credential | Header | Scope |
| --- | --- | --- |
| Platform API key | `x-api-key: mob_…` | Every request |
| User session token | `Authorization: Bearer <token>` | Signed-in endpoints |

The platform key may also be sent as `Authorization: Bearer mob_…` when no user token is
needed. For signed-in calls always use:

```http
GET /api/mobile/v1/me
x-api-key: mob_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Authorization: Bearer eyJzdWIiOiJ1c2VyLTEiLCJleHAiOjE3OTUw…
```

User tokens are HMAC-signed (SHA-256) and valid for **30 days**. They carry no
server-side session state, so they are cheap to validate but cannot be revoked
individually — rotate the API key to invalidate all sessions.

### Error envelope

```json
{ "error": "Human readable message", "loginRequired": true, "verificationRequired": true }
```

| Status | Meaning | Client action |
| --- | --- | --- |
| `400` | Validation problem | Show the message inline |
| `401` | Bad/missing API key or user token | Re-authenticate (or fix the build config) |
| `403` | Suspended account, unverified account, wrong role | Route to verification/profile |
| `404` | Unknown provider or booking | Show "not found" |
| `409` | Slot taken | Reload slots |
| `413` / `415` | Upload too large / unsupported type | Show a picker hint |
| `503` | Mobile access disabled by admin | Show a maintenance screen |

---

## 3. Endpoints

### 3.1 `GET /health`

Connectivity probe — use it on app start and after a network failure.

```bash
curl -H "x-api-key: mob_…" https://app.reserveme.org/api/mobile/v1/health
```

```json
{ "ok": true, "apiVersion": "v1", "appName": "ReserveMe", "currency": "NPR", "mapEnabled": true, "time": "2026-11-19T05:00:00.000Z" }
```

---

### 3.2 `POST /auth/login`

```json
{ "email": "maya@example.com", "password": "••••••••" }
```

```json
{
  "token": "eyJzdWIiOiJ1c2VyLWN1c3RvbWVyLTEiLCJleHAiOjE3OTc1…",
  "tokenType": "Bearer",
  "expiresInDays": 30,
  "user": {
    "id": "user-customer-1",
    "name": "Maya Lin",
    "email": "maya@example.com",
    "phone": "+9779812345678",
    "role": "customer",
    "avatarUrl": "/images/pro_avatar_sophia.jpg",
    "walletBalanceCents": 1100000,
    "emailVerified": true,
    "phoneVerified": true,
    "verificationRequired": false
  }
}
```

Store the token in the platform secure store (iOS Keychain / Android Keystore).
`verificationRequired: true` means the app must send the user to the verification
flow before booking.

> Registration, password reset and 2FA challenge flows are **not** part of v1; send
> users to the web for those, or request them as a v2 addition.

---

### 3.3 `GET /me` *(user token)*

Returns the profile, verification state, linked provider (for professionals) and the
wallet.

```json
{
  "user": { "id": "user-customer-1", "name": "Maya Lin", "role": "customer", "...": "..." },
  "verification": {
    "email": { "value": "maya@example.com", "verified": true },
    "phone": { "value": "+9779812345678", "verified": true },
    "bothVerified": true,
    "satisfied": true,
    "mode": "both",
    "emailDeliveryConfigured": true,
    "smsConfigured": true,
    "smsEnabled": true
  },
  "providerId": null,
  "wallet": { "balanceCents": 1100000, "paymentMethods": [] },
  "flags": { "mapEnabled": true, "defaultCurrency": "NPR" }
}
```

`satisfied` is the flag to trust: the admin decides whether one verified contact is
enough (`"mode": "either"` — a verified email **or** mobile unlocks booking) or both are
required (`"mode": "both"`). `bothVerified` only tells you whether the email *and* the
mobile happen to be verified.

---

### 3.4 `GET /providers`

Provider discovery with the same filters as the website. All parameters optional.

| Query | Example | Notes |
| --- | --- | --- |
| `q` | `balayage` | Matches business, specialist, category, address, services |
| `category` | `Beauty & Grooming` | Exact match |
| `country` / `state` / `district` / `landmark` | `Nepal` | From the admin Local Address registry |
| `verified` | `true` | Verified providers only |
| `bookable` | `true` | Deprecated — paused studios are always excluded now |
| `sort` | `rating` \| `price` \| `wait` | Default `rating` |
| `limit` | `20` | 1–100, default 50 |

> The directory only ever returns studios that are **accepting bookings** and that an
> administrator has not **hidden** (`set_provider_listed`). A hidden studio also returns
> `404` from `GET /providers/{id}`.

```bash
curl -H "x-api-key: mob_…" \
  "https://app.reserveme.org/api/mobile/v1/providers?q=facial&verified=true&sort=rating&limit=20"
```

```json
{
  "total": 7,
  "count": 7,
  "categories": ["Beauty & Grooming", "Health & Wellness"],
  "localAddresses": [{ "id": "addr-1", "country": "Nepal", "state": "Bagmati", "district": "Kathmandu", "landmark": "Baneshwar" }],
  "currency": "NPR",
  "mapEnabled": true,
  "providers": [
    {
      "id": "pro-elena",
      "businessName": "Atelier Vance Hair & Color",
      "name": "Elena Vance",
      "category": "Beauty & Grooming",
      "tagline": "Precision architectural cutting & botanical color studio",
      "avatarUrl": "/images/pro_avatar_elena.jpg",
      "address": "418 Jackson St, Suite 200",
      "district": "San Francisco",
      "latitude": 37.7964,
      "longitude": -122.4024,
      "verified": true,
      "bookingEnabled": true,
      "averageRating": 4.9,
      "reviewCount": 2,
      "startingPriceCents": 9500,
      "averageWaitMinutes": 10,
      "queueCount": 3,
      "videos": [],
      "services": [{ "id": "srv-elena-1", "name": "Signature Cut", "durationMin": 60, "priceCents": 13500 }]
    }
  ]
}
```

`queueCount` is the number of active bookings — use it for the live "in queue" badge.
`mapEnabled: false` means the admin disabled maps: hide the map screen but keep the list.

---

### 3.5 `GET /providers/{id}`

Query: `date` (`YYYY-MM-DD`, default tomorrow), `serviceId`.

```json
{
  "provider": { "id": "pro-elena", "businessName": "…", "services": [], "videos": [] },
  "selectedServiceId": "srv-elena-1",
  "date": "2026-11-20",
  "availableSlots": ["09:00", "09:30", "11:00"],
  "pricing": { "currency": "USD", "taxPercent": 8.5, "platformFeeCents": 500 },
  "reviews": [
    { "id": "rev-1", "customerName": "Maya Lin", "rating": 5, "comment": "…", "reply": "…", "serviceName": "…", "createdAt": "2026-11-08T14:20:00Z" }
  ],
  "mapEnabled": true,
  "contact": {
    "directionsUrl": "https://www.google.com/maps/dir/?api=1&destination=37.7867,-122.4398&travelmode=driving",
    "whatsAppUrl": "https://wa.me/14155550218?text=Hi%20Kinetix…"
  }
}
```

`contact` is built server-side: directions use the provider's latitude/longitude (falling
back to the street address) and the WhatsApp link is normalized to an international number
using the served country's dial code. Open them with the system browser/maps — never build
the URLs in the app.

`pricing.taxPercent` is `0` when the studio switched tax off for its invoices, so hide the
tax row in the checkout summary whenever it is `0`.

Re-fetch this endpoint whenever the user changes `date` or `serviceId`; slot lists are
computed against live bookings.

---

### 3.5a `PATCH /me` *(user token)*

```json
{ "name": "Maya Lin", "phone": "+9779812345678", "address": "…", "city": "…", "state": "…", "district": "…", "avatarUrl": "/api/media/abc.png" }
```

Only the supplied fields change. Changing `phone` resets `phoneVerified` (and clears any
pending code), exactly like the website. Returns `{ user, verification, message }`.

### 3.5b `POST /me/avatar` *(user token, multipart)*

`file` = JPEG/PNG/WebP/GIF up to 5 MB. Sets `user.avatarUrl` and returns
`{ avatarUrl, user, message }`. `415` for other types, `413` when too large.

### 3.5c `POST /me/password` *(user token)*

```json
{ "currentPassword": "old", "newPassword": "new-secret" }
```

`400` when the new password is shorter than 6 characters, `401` when the current password
is wrong. Accounts created with Google have no password yet, so `currentPassword` may be
blank for the first change.

### 3.5d `POST | PATCH | DELETE /me/payment-methods` *(user token)*

- `POST { label, paymentType?, last4?, expiry?, makeDefault? }` → `{ savedPaymentMethods, message }`
  (`paymentType`: `card` \| `wallet` \| `upi` \| `bank` \| `apple_pay`). The first method is
  automatically the default.
- `PATCH { methodId }` → marks that method as the default.
- `DELETE ?methodId=` → removes it; if the default was removed the first remaining method
  becomes the default.

---

### 3.6 `GET /bookings` *(user token)*

Query: `status` (`pending` \| `confirmed` \| `checked_in` \| `completed` \| `cancelled` \| `all`)
and `providerId`.

```json
{ "count": 2, "bookings": [{ "id": "bk-abc123", "serviceName": "Signature Cut", "date": "2026-11-20", "time": "11:00", "status": "confirmed", "queueOrder": 1, "priceCents": 15100, "currency": "USD", "paymentStatus": "paid" }] }
```

---

### 3.7 `POST /bookings` *(user token, customer role)*

```json
{
  "providerId": "pro-elena",
  "serviceId": "srv-elena-1",
  "date": "2026-11-20",
  "time": "11:00",
  "paymentMethod": "wallet",
  "notes": "First visit"
}
```

`201` with `{ "booking": { … }, "message": "Appointment confirmed." }`.

Rules enforced server-side (identical to the website):

- The account must be a **customer** that satisfies the admin's contact-verification
  policy (`403 verificationRequired`): one verified contact when the admin chose the
  optional policy, or both email **and** mobile when verification is required.
- The slot must still be free (`409`).
- `paymentMethod: "wallet"` debits the wallet (`402` when the balance is too low).
- Confirmation email / WhatsApp / SMS are dispatched automatically.

---

### 3.8 `PATCH /bookings` *(user token)*

```json
{ "bookingId": "bk-abc123", "status": "cancelled" }
```

Only the owner can change a booking (`403` otherwise).

---

## 4. Feature map per role

The API is designed for **one app, three roles** — the role comes from the login
response and `/me`.

### Customer
- Discover / search / filter providers, open a profile with reviews and videos, a free
  OpenStreetMap map, **Get Direction** (Google Maps deep link) and **Chat with Provider**
  (WhatsApp).
- Live queue counts and average wait times.
- Book, list and cancel appointments; wallet balance and payment methods.
- Email + mobile verification state (block booking until the admin's policy is met).
- Share a provider (link + avatar) and open a scan-to-book QR in the app.
- Center bottom-tab **QR scanner**: scanning a provider's printed QR
  (`…/provider/<id>?src=qr`) opens that provider page directly in the app.
- Profile tab edits the account in place: details + avatar (`PATCH /me`, `POST /me/avatar`),
  password (`POST /me/password`) and payment methods (`/me/payment-methods`).

### Professional
- `/me` returns `providerId`; use it to deep-link to the web cockpit for editing
  (services, hours, gallery, videos, avatar) until professional endpoints ship in v2.
- Queue and appointments are visible through `GET /providers/{id}` (`queueCount`) and
  the booking list filtered by `providerId` (staff view on the web).
- Show the provider's own shareable QR / share card in-app.

### Admin
- Mobile access itself (enable/disable, rotate key, usage counters) is managed in the
  Admin Console, not through this API.
- Admin-only native screens (user moderation, commission settlement) are intentionally
  out of scope for v1; use the web console.

---

## 5. Client implementation checklist

1. **Never ship the key in a public repo.** Inject it via CI secrets / build flavors.
2. **Secure storage:** Keychain (iOS) / EncryptedSharedPreferences (Android) for the user token.
3. **Boot sequence:** `GET /health` → restore token → `GET /me` → load providers.
4. **401 handling:** clear the stored token, show sign-in. **503:** show a maintenance banner.
5. **Retries:** retry idempotent GETs with exponential backoff (300 ms → 5 s, 3 attempts).
   Do not auto-retry `POST /bookings`; a `409` means the slot was taken.
6. **Caching:** cache `/providers` responses for ~60 s; always re-fetch slots before booking.
7. **Time zones:** dates are `YYYY-MM-DD`, times `HH:mm` in the provider's local time.
   Never convert them.
8. **Images:** `avatarUrl` may be relative (`/images/…` or `/api/media/…`) — prefix the
   app's configured web origin.
9. **Maps:** honour `mapEnabled`; when false, hide map UI and use the list only.
10. **Deep links:** `https://<domain>/provider/<id>` and `?src=qr` open the provider
    screen; `https://<domain>/book?provider=<id>` opens the booking screen.

### Reference client snippet (React Native / Expo)

```ts
const API = `${process.env.EXPO_PUBLIC_API_ORIGIN}/api/mobile/v1`;
const API_KEY = process.env.EXPO_PUBLIC_MOBILE_API_KEY!;

async function mobileFetch(path: string, init: RequestInit = {}, token?: string) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': API_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error ?? 'Request failed'), {
    status: res.status,
    payload: json,
  });
  return json;
}

// login
const { token, user } = await mobileFetch('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ email, password }),
});
```

---

## 6. Security notes

- The key is only exposed through `GET /api/mobile/config`, which requires an **admin**
  cookie session; public payloads receive `apiKey: ''`.
- Compromised key → **Rotate key** in the Admin Console (old key and all user tokens die).
- Mobile requests are counted per server process (`requests`, `lastUsedAt`, `lastEndpoint`)
  and shown in the settings panel for monitoring.
- All booking rules (verification, ownership, slot availability, wallet funds) are
  enforced by the same shared service the website uses — the mobile API cannot bypass them.

---

## 7. Roadmap for v2

- `POST /auth/signup`, `POST /auth/forgot-password`, OTP verification endpoints.
- Professional scoped endpoints (services, hours, queue actions, gallery/video upload).
- Push notification registration (`POST /devices`).
- Lightweight admin endpoints (booking overrides, review moderation).
