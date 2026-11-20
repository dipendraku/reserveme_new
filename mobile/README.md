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

1. In the web app, sign in as an administrator.
2. Go to **Settings → Mobile App**, enable access and **Generate API key**.
3. Copy the API base URL and the key.

Then either bake them into the build:

```bash
cp .env.example .env
# EXPO_PUBLIC_API_ORIGIN=https://app.reserveme.org
# EXPO_PUBLIC_MOBILE_API_KEY=mob_...
```

or set them at runtime from the sign-in screen → **API connection settings** (handy for
device testing and switching between staging and production).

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

## 3. Sign-in

The login screen mirrors the website card (logo + "Sign In", email/password with a
forgot-password link, "Continue with Google", and the create-account link). All three
links hand off to the **website's own screens**, so nothing diverges from the web product:

| Action | Where it goes |
| --- | --- |
| **Sign In with Password** | Mobile API `POST /auth/login` (stays in the app) |
| **Continue with Google** | Website `/login` (Google OAuth) then `/auth/mobile-handoff` |
| **Forgot password?** | Website `/forgot-password` (email OTP reset) |
| **Create a Customer account** | Website `/signup` |

The hand-off flow:

1. The app opens the site with `?mobile=1&key=<api key>&return=<app url>`.
2. After a successful sign-in the site sends the user to `/auth/mobile-handoff`.
3. That page exchanges the web session cookie for a mobile token
   (`POST /api/auth/mobile-handoff`, guarded by the API key **and** the cookie) and returns it:
   - native → `window.ReactNativeWebView.postMessage({ token })` back into the WebView;
   - browser preview → redirect to `<app url>?token=…&role=…`, read on next boot.
4. The app stores the token, calls `/me`, and routes by role: **customer → Discover**,
   **professional → Business cockpit**, **admin → Overview**.

> Google sign-in runs inside an in-app WebView with a browser user-agent, because Google
> rejects the default embedded WebView UA (`disallowed_useragent`).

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

1. **Wrong origin.** On a physical device `localhost` points at the phone itself. Run
   `npm run env:lan` to write the computer's current Wi-Fi IPv4 address into `.env`, or set
   it live in the app under **API connection settings**. Wi-Fi addresses change with DHCP —
   re-run the helper whenever you switch networks.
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
