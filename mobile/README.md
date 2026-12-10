# ReserveMe Mobile

The ReserveMe mobile app — one Expo (React Native + TypeScript) binary that serves all
three roles in the marketplace: **customers**, **professionals** and **admins**.

It is built against the key-protected API documented in
[`../mobile api Guide.md`](../mobile%20api%20Guide.md) and follows the product brief in
[`../mobile app prompt.md`](../mobile%20app%20prompt.md).

## What is inside

| Area | Screen | Notes |
| --- | --- | --- |
| Boot | `app/index.tsx` | Health probe → session restore → role-based home |
| Auth | `app/(auth)/sign-in.tsx`, `verify.tsx` | Email + password sign-in, verification gate |
| Customer | `app/(tabs)/discover.tsx`, `bookings.tsx` | Search/filters, live queue counts, cancel |
| Provider | `app/provider/[id].tsx` | Services, dates, slots, gallery, videos, reviews |
| Booking | `app/book.tsx` | Payment method, price breakdown, confirmation |
| Professional | `app/(tabs)/workspace.tsx` | Studio cockpit (rating, queue, availability, reviews) |
| Admin | `app/(tabs)/overview.tsx` | Marketplace KPIs and deep links to the web console |
| Sharing | `app/(tabs)/share.tsx` | Shareable studio card + booking link |
| Settings | `app/connection.tsx`, `(tabs)/profile.tsx` | API origin/key, verification, wallet, sign out |

Branding mirrors the website: navy `#0A1628`, blue `#0E63B0`, teal `#0D9488`, the same
logo mark and slate canvas. The launch screen and the in-app loader reuse the web
`LoadingOverlay` design (logo card + pulsing halo + "Loading…" pill).

## 1. Connect the app to your ReserveMe instance

The mobile API is served by the **same Next.js deployment as the website** (`/api/mobile/v1`),
so there is no extra service to host: once the web app is live the app talks to
`https://<your-domain>/api/mobile/v1`.

`mobile/.env` holds the two values:

```
EXPO_PUBLIC_API_ORIGIN=https://reserveme.org      # live deployment
EXPO_PUBLIC_MOBILE_API_KEY=mob_...                # must equal MOBILE_API_KEY on the server
```

You can also set them at runtime from the sign-in screen → **API connection settings** (handy for
device testing and switching between staging and production).

For EAS builds, set both values as **project environment variables in the Expo dashboard** —
`mobile/.env` is gitignored and never uploaded.

> Prefer pinning the key on the server: set `MOBILE_API_KEY` in the deployment's environment
> instead of generating it in the admin console. It then survives restarts/redeploys and the
> console shows "Managed by environment".

### Local dev on a phone (Expo Go)

Your Wi-Fi address changes with DHCP, so let the helper rewrite `.env` for you — it keeps
the key and swaps in the current LAN address:

```bash
npm run env:lan      # -> mobile/.env  ORIGIN=http://192.168.x.x:3000
npx expo start --clear
```

`EXPO_PUBLIC_*` values are baked in when Metro starts, so always use `--clear` after editing
`.env`. The Android emulator reaches the host at `http://10.0.2.2:3000`; the iOS simulator
can use `http://localhost:3000`.

## 2. Run it

```bash
npm install
npm start          # Expo dev server (scan the QR with Expo Go)
npm run android    # Android emulator/device
npm run ios        # iOS simulator (macOS)
npm run web        # browser preview
```

Verification and bundle checks:

```bash
npm run typecheck  # tsc --noEmit
npm run export     # production Android bundle (dist/)
```

## 2.1 EAS Build (installable APK / store builds)

`eas.json` lives in this folder (`mobile/`) with three profiles:

| Profile | Output | Use |
| --- | --- | --- |
| `development` | APK + dev client | custom dev client instead of Expo Go |
| `preview` | APK | installable build to test on real phones |
| `production` | AAB (version auto-increment) | Google Play / App Store |

### Building from the Expo dashboard (GitHub)

1. The repository root is the **web app**, so in the build configuration set
   **base directory = `mobile`** — otherwise EAS looks for `/eas.json` at the repo root and
   fails with *"Failed to read /mobile/eas.json"*.
2. Link the app to an EAS project once (the dashboard offers **Create project** on the first
   build, or run `npx eas-cli init` locally). Linking writes
   `expo.extra.eas.projectId` into `app.json`.
3. Add the runtime configuration as **EAS environment variables**
   (Project → Environment variables, `production` + `preview`):
   - `EXPO_PUBLIC_API_ORIGIN` — e.g. `https://app.reserveme.org`
   - `EXPO_PUBLIC_MOBILE_API_KEY` — the key from Admin → Settings → Mobile App
   `.env` is gitignored, so a cloud build never sees it; without these two variables the app
   falls back to `http://10.0.2.2:3000` (emulator loopback) and reports "Server unreachable".
4. Pick the `preview` profile to get an APK you can side-load, or `production` for Play Store
   submission (`eas submit -p android`).

> `EXPO_PUBLIC_*` values are **inlined into the JS bundle**, so anyone with the APK can read
> the mobile API key. Keep the API reachable only over HTTPS, and rotate the key in the admin
> console if a build ever leaks.

## 3. Sign-in

The first screen is **native and mobile-first**: abstract shard artwork on navy, an
uppercase "LOGIN TO YOUR ACCOUNT" headline, a glass panel with email/password, "Remember
me" (unchecked = session kept in memory only), the blue LOGIN button, an Or divider and
GOOGLE / APPLE buttons, plus "Don't have an account? Sign Up".

| Action | Where it goes |
| --- | --- |
| **LOGIN** | Mobile API `POST /auth/login` (stays in the app) |
| **GOOGLE** | Website `/login?google=1` — the site starts OAuth immediately (single tap) |
| **APPLE** | Shows a "not available yet" notice (kept for parity with the design) |
| **Forgot password** | Website `/forgot-password` (email OTP reset) |
| **Sign Up** | Website `/signup` |

Google / sign-up / password reset open the website in an in-app browser sheet and hand a
token back; the native screen itself never renders web content.

The hand-off flow:

1. The app opens the site with `?mobile=1&key=<api key>&return=<app url>` (plus `google=1`
   for Google).
2. After a successful sign-in the site sends the user to `/auth/mobile-handoff`.
3. That page exchanges the web session cookie for a mobile token
   (`POST /api/auth/mobile-handoff`, guarded by the API key **and** the cookie) and returns it:
   - native → `window.ReactNativeWebView.postMessage({ token })` back into the browser sheet;
   - browser preview → redirect to `<app url>?token=…&role=…`, read on next boot.
4. The app stores the token, calls `/me`, and routes by role: **customer → Home**,
   **professional → Business cockpit**, **admin → Overview**.

> Google sign-in runs inside an in-app browser with a Chrome user-agent, because Google
> rejects the default embedded WebView UA (`disallowed_useragent`).

> **Google needs one dashboard setting.** Supabase only returns the browser to a URL listed
> under **Authentication → URL Configuration → Redirect URLs**. When the app origin is not
> listed, Supabase falls back to the project's **Site URL** and the app never sees the
> session. Add `<app origin>/auth/callback` (for example
> `http://192.168.0.100:3000/auth/callback`, or `http://192.168.0.100:3000/**`) once. Even
> then, the site's OAuth-return relay forwards a misplaced `?code=`/`#access_token=` landing
> to `/auth/callback` and remembers the mobile hand-off intent, so a Site-URL fallback that
> stays on the same origin still signs the app in.

## 3.1 Home

The customer home is built for a phone, not a reflowed website: profile avatar and greeting,
a bell that jumps to bookings, a hero search card ("Search professionals, studios,
services") with live counts, category tiles with icons, the customer's next appointment
(service, studio, date/time, queue position, total), sort + verified/bookable filters, a
"Featured near you" rail of compact cards, then the full specialist list.

## 3.2 Provider page

- **Get Direction** opens Google Maps directions built from the provider's latitude/longitude
  (server-computed `contact.directionsUrl`), **Chat with Provider** opens a WhatsApp chat with
  the provider's international number (`contact.whatsAppUrl`). Both stay available when the
  admin switches the on-site map off.
- **Location** renders a **free OpenStreetMap** map (Leaflet + OSM tiles inside a WebView) —
  no Google key, no billing, and it keeps working on devices without the Maps SDK. "Open in
  Maps" still hands off to the installed maps app.

## 3.3 QR scanner

The raised center button in the bottom tab bar opens the scanner (`expo-camera`, QR only).
Scanning the QR a provider prints from the web console (`…/provider/<id>?src=qr`) opens that
provider's page inside the app, ready to book. Unknown QR codes are rejected with a message
instead of navigating. Camera permission is requested on first use; the web preview shows a
"needs the phone" notice.

## 3.4 Profile tab

Everything is editable in the app — no website round trip:

| Action | Endpoint |
| --- | --- |
| Edit name, phone, address, city/state/district | `PATCH /me` (changing the phone clears its verification) |
| Profile photo | `POST /me/avatar` (multipart, ≤5 MB) |
| Change password | `POST /me/password` (blank current password for Google-only accounts) |
| Payment methods | `POST`/`PATCH`/`DELETE /me/payment-methods` |

The API connection editor still lives one tap away under **App & web → API connection
settings**, so a build can be re-pointed at another deployment without a rebuild.

## 4. Demo accounts

Password for every seeded account: `Reserve123!`

| Role | Email |
| --- | --- |
| Customer | `maya@example.com` |
| Professional | `elena@ateliervance.com` |
| Admin | `admin@reserveme.org` (password set in the web admin console) |

## 5. Architecture

```
app/                 expo-router screens (file-based routing)
components/          Brand logo/splash/loader, cards, form primitives, tab chrome
lib/
  api/client.ts      Typed fetch wrapper: x-api-key + bearer token, error kinds
  api/hooks.ts       TanStack Query hooks (providers, provider, bookings, mutations)
  api/types.ts       Response shapes mirrored from the mobile API
  auth/              Session context (boot → sign-in → refresh → sign-out)
  storage/           SecureStore on device, localStorage fallback on web
  theme.ts           Design tokens shared with the web palette
  format.ts          Money/date/time/duration formatters
assets/images/       App icon, adaptive icon, splash mark, logo (from the website)
scripts/             Brand asset generator (Pillow)
```

Rules that keep the app consistent with the API:

- Every request sends `x-api-key`; signed-in requests add `Authorization: Bearer <token>`.
- `401` → clear the session and return to sign-in; `403 verificationRequired` → the verify
  screen; `409` → refresh slots; `402` → wallet too low; `503` → maintenance screen.
- A customer can only book when both email and mobile are verified (enforced by the API).
- `mapEnabled: false` hides map affordances but keeps search, filters and lists working.

## 6. Troubleshooting

### "Server unreachable" in Expo Go

The app names the exact origin it tried. Check those three things in order:

1. **Wrong origin.** In a dev session the app derives the API origin from Metro's host
   (the address your phone used to load the bundle, port 3000), so a new DHCP address is
   picked up automatically. If you also set `EXPO_PUBLIC_API_ORIGIN` to a *different* private
   LAN address it is treated as stale and overridden by Metro's host. Run `npm run env:lan`
   to refresh `.env` anyway, or set it live in the app under **API connection settings**
   (that override always wins).
2. **Firewall.** Windows blocks inbound connections to Node by default. In an *elevated*
   PowerShell:
   ```powershell
   New-NetFirewallRule -DisplayName "ReserveMe dev (3000, 8081)" -Direction Inbound `
     -Protocol TCP -LocalPort 3000,8081 -Action Allow -Profile Private,Domain
   ```
3. **Stale bundle.** `EXPO_PUBLIC_*` values are baked in when Metro starts — restart with a
   clean cache after editing `.env`: `npx expo start --clear`.

Quick server-side check from the phone's browser: open
`http://<LAN-IP>:3000/api/mobile/v1/health` — `503` means the server is reachable but mobile
access is disabled; `401` means the request arrived and the key is wrong.

### Stuck on the website after signing in

The app collects the token through three channels, so this should not happen — but if a
webview blocks all of them, close the sheet and sign in again. The channels are:

1. the hand-off page posts the token through the React Native bridge;
2. it navigates to `/auth/mobile-complete?token=…`, which the sheet intercepts;
3. the sheet polls `/api/auth/mobile-handoff?handoffId=…` for a token the page stashed
   (works even when messages and navigations are swallowed).

If you see **"Sign-in finished on &lt;host&gt;, which this app can't read"**, the Google
round trip left your instance entirely: Supabase redirected to its Site URL instead of
`<app origin>/auth/callback`. Fix it once in **Supabase → Authentication → URL
Configuration**: add `<app origin>/auth/callback` to **Redirect URLs** and keep **Site URL**
on the instance you are testing.

### Google sign-in lands on the website home page

That is the Site-URL fallback described above. Two things make it survivable:

- A **Site URL of `http://localhost:3000`** is the common dev default. The phone cannot open
  `localhost`, so the app rewrites that return to the origin in **API connection settings**
  (same server, same PKCE storage) and the sign-in still completes.
- When the fallback host is a *different* origin, the app cannot read that session by design —
  register the app origin in Supabase, or point `EXPO_PUBLIC_API_ORIGIN` at the deployment
  whose Site URL is listed (API keys are per deployment).

### "API key not accepted"

Keys are **per deployment** and a new key invalidates the previous one. Generate the key on
the instance you are pointing at (Admin → Settings → Mobile App) and paste it into the app's
connection settings. `503` means mobile access is switched off for that deployment.

### "Mobile access is switched off"

An administrator disabled mobile access (or revoked the key). Re-enable it in the admin
console; the app retries with **Try again**.

## 7. Regenerating brand assets

```bash

python scripts/generate-brand-assets.py
```

Reads `../public/assets/aistudio/logo_f7b24cd0.png` and rewrites the icon, adaptive icon,
splash mark, favicon and in-app logo.
