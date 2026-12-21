# ReserveMe — Agent Guide

> Working guide for AI/coding agents. Read this before changing code. It describes what the app is, how data flows, what every route/API does, and the conventions and caveats that matter when editing.

## 1. What this project is

**ReserveMe** (`reserveme.org`) is a local-services booking marketplace built as a single Next.js App Router application. Three roles use it:

| Role | Entry | Responsibilities |
| --- | --- | --- |
| Customer | `/customer` | Discover pros, book/reschedule/cancel, pay via card/wallet/cash/UPI/Apple Pay, top up wallet, save pros, review visits |
| Professional | `/dashboard` | Manage appointment queue, POS ("Deliver Service") checkout, service catalog, weekly hours, gallery, map pin/GPS, CRM, review replies |
| Admin | `/admin` | Verify providers, provision professional logins, moderate reviews, manage users/roles, categories, tax/fees, local addresses, notification settings, inspect email/WhatsApp logs |

Public pages: home, interactive pro search/map, provider profiles, booking checkout, industries, blog, about, pricing, features, contact, auth.

**Important status note:** this is a demo/MVP architecture. The source of truth is an **in-memory store seeded from code** and persisted to a JSON file. Supabase (Auth + Postgres + Edge Function) is an optional, best-effort mirror. Several endpoints are intentionally permissive (see [§15](#15-known-limitations--gotchas)). Do not assume production-grade multi-tenant security.

## 2. Quick start

```powershell
npm install
npm run dev        # next dev → http://localhost:3000
npx tsc --noEmit   # type check (currently passes)
npm run lint       # eslint . (currently 1 error + warnings in site-header.tsx)
npm run build      # next build (eslint is skipped during builds)
npm start          # serve the production build
npm run clean      # delete .next
```

Environment is optional for local runs. Copy `.env.example` → `.env.local` only if you need Supabase Auth/DB/email. With no Supabase env vars the app runs fully on the seeded local store; emails/WhatsApp are written as `queued_preview` logs.

### Demo accounts (seeded)

All seeded users share the password **`Reserve123!`**.

| Role | Email | Linked provider id |
| --- | --- | --- |
| Admin | `admin@reserveme.org` | — |
| Customer | `maya@example.com` (wallet preloaded) | — |
| Customer | `jordan.patel@example.com` | — |
| Professional | `elena@ateliervance.com` | `pro-elena` (Atelier Vance Hair & Color) |
| Professional | `marcus@kinetixpt.com` | `pro-marcus` (Kinetix Sports Rehab & PT) |
| Professional | `sophia@mercerframe.studio` | `pro-sophia` (Mercer Frame Creative Studio) |
| Professional | `david@formmovement.co` | `pro-david` (Form & Tempo Movement Lab) |
| Professional | `priya@solacelab.skin` | `pro-priya` (Solace Skin & Dermal Lab) |
| Professional | `lucas@cedarsound.org` | `pro-lucas` (Cedar Sound Studio & Lessons) |

## 3. Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js 15 App Router (`app/`), React 19, TypeScript 5.9 (`strict: true`) |
| Styling | Tailwind CSS v4 via `@tailwindcss/postcss` (no `tailwind.config.*`; theme lives in `app/globals.css`) |
| Icons / motion | `lucide-react`, `motion/react` (`motion` package, listed in `transpilePackages`) |
| Auth/DB/email | `@supabase/supabase-js` (service-role admin client on server, anon client for password auth, Edge Function `send-email`) |
| Utilities | `clsx` + `tailwind-merge` via `cn()` in `lib/utils.ts` |
| Lint | ESLint 9 flat config (`eslint.config.mjs`) + legacy `.eslintrc.json`; build ignores lint (`eslint.ignoreDuringBuilds: true`) |
| Tests | **None configured** (no test runner, no CI workflow in repo) |

Note: `package.json` is still named `ai-studio-applet` (the AI Studio export name), not `reserveme`.

## 4. Repository map

```
app/                          Next.js App Router
  layout.tsx                  Root metadata, JSON-LD, SiteHeader/SiteFooter, AppProviders
  globals.css                 Tailwind v4 import + base tokens
  page.tsx                    Home (server → HomeShowcase)
  about|features|pricing|contact|login|signup|forgot-password|not-found
  blog/page.tsx               Blog index (server, reads store.blogs)
  blog/[slug]/page.tsx        Blog article (server)
  industries/page.tsx         Industry index (static list)
  industries/[slug]/page.tsx  Industry landing + featured pros (server)
  find-pro/page.tsx           Search + Google Maps split view (client)
  provider/[id]/page.tsx      Public provider profile (server + LocalBusiness JSON-LD)
  book/page.tsx               Booking checkout (client)
  customer/page.tsx           Customer dashboard (client, ~1.2k lines)
  dashboard/page.tsx          Professional cockpit (client, ~1.8k lines)
  admin/page.tsx              Admin console (client, ~2k lines)
  robots.txt/route.ts         Dynamic /robots.txt from Admin → SEO & Social settings
  sitemap.ts                  Dynamic /sitemap.xml from store (static, providers, blog)
  site.xml/route.ts           Custom XML sitemap (/site.xml) sharing the same entries
  llms.txt/route.ts           Plain-text AI-crawler summary (/llms.txt)
  api/
  api/auth/session/route.ts     Session GET/POST/DELETE (login/signup/reset/logout)
    auth/mobile-handoff/route.ts  Web session cookie → mobile user token (Google/app hand-off)
    bookings/route.ts         Booking list/create/update
    professionals/route.ts    Search/list professionals (ETag-cached)
    professionals/[id]/route.ts  One provider + reviews + slots
    contact/route.ts          Contact form → transactional email
    dashboard/admin/route.ts         Admin payload + admin actions
    dashboard/customer/route.ts      Customer payload + customer actions
    dashboard/professional/route.ts  Professional payload + pro actions
    mobile/config/route.ts           Admin-only mobile API settings + key management
    mobile/v1/health/route.ts        Mobile API health/version probe
    mobile/v1/providers/route.ts     Mobile provider search (filters + paging)
    mobile/v1/providers/[id]/route.ts  Mobile provider detail + slots + reviews
    mobile/v1/auth/login/route.ts    Mobile credential login → user token
    mobile/v1/me/route.ts            Current mobile user profile
    mobile/v1/bookings/route.ts      Mobile booking list/create/cancel
components/
  app-providers.tsx           Client session context (`useAppSession`)
  site-header.tsx             Global nav + account menu
  site-footer.tsx, brand-logo.tsx, share-button.tsx
  find-pro-map.tsx            Google Map (@vis.gl/react-google-maps) + pro rail (Google-only)
  qr-code.tsx                 QR renderer (authenticator) + BookingQrCard (copy/download link)
  share-provider.tsx          Provider share card (Web Share API + social fallbacks)
  provider-share-panel.tsx    Provider page "Generate Shareable QR" + share actions
  home/home-showcase.tsx      Home hero/search/workspace tabs/outcomes
  dashboard/workspace-shell.tsx  Shared dashboard sidebar + breadcrumb shell
hooks/use-mobile.ts           `useIsMobile()` via useSyncExternalStore
lib/
  types.ts                    All domain interfaces/types (single source for shapes)
  blog.ts                     Shared blog helpers (slugify, image URL resolver, published filter)
  seo.server.ts               SEO settings resolver, robots.txt generator, sitemap entries, social links
  store.server.ts             Seed data + in-memory store + domain helpers + Supabase sync
  auth-crypto.server.ts       scrypt hash/verify + temp password generator
  email.server.ts             Transactional email (Supabase Edge Function + logs)
  notifications.server.ts     WhatsApp webhook + queue notification logic
  supabase.server.ts          Admin/anon server clients + backend status
  supabase.client.ts          Browser Supabase client (PKCE, explicit code exchange)
  supabase-oauth.ts           "Continue with Google" full-page redirect + callback exchange
  login-challenge-store.ts    Hands a 2FA challenge from /auth/callback to /login
  sms.server.ts               Aakash SMS v4 transport (OTP + notifications)
  verification.server.ts      Email/mobile OTP codes, cooldowns and verified flags (+ admin policy gate)
  contact-links.ts            Google Maps directions + WhatsApp chat links built from provider data
  mobile-auth.server.ts       Mobile API key + HMAC user tokens + usage counters
  bookings.server.ts          Shared createBookingForCustomer (web + mobile)
  api-client.ts               fastFetch cache, prefetchUrl, invalidateCache, mutateApi
  format.ts                   formatMoney / formatDuration / formatDateLabel / formatTime12h
  utils.ts                    cn()
middleware.ts                 CORS for /api/mobile/* (preflight + allow-origin)
mobile/                       Expo (React Native + TS) app — see `mobile/README.md`
  app/                        expo-router screens: index, (auth), (tabs), provider/[id], book, connection
  components/                 BrandLogo/Splash/Loader, ProviderCard, BookingCard, UI primitives
  lib/api/                    Typed client (x-api-key + bearer), TanStack Query hooks, API types
  lib/auth/                   Session context (boot → sign-in → refresh → sign-out)
  lib/storage/                SecureStore on device, localStorage fallback on web
  scripts/generate-brand-assets.py  Pillow generator for icon/splash/logo assets
supabase/
  schema.sql                  Table definitions + RLS policies (text ids)  migrations/20261113_seed_demo_data.sql  Alternative schema + demo seed (uuid profiles — see §15)
  functions/send-email/index.ts           Deno Edge Function using nodemailer/SMTP
public/  assets/aistudio/logo_*.png, images/*.jpg
src/assets/images/            Original AI-Studio image sources (not served directly)
```

## 5. Architecture and request flow

```mermaid
flowchart LR
  Browser["Client component"] -->|fastFetch / mutateApi| API["app/api route handlers"]
  Server["Server component"] -->|getStore()| Store["In-memory store<br/>seed + JSON file"]
  API --> Store
  Store -.best effort.-> SB["Supabase Postgres"]
  API --> Email["sendTransactionalEmail"]
  API --> WA["WhatsApp webhook"]
  Email --> Edge["Supabase Edge Function send-email"]
  Edge --> SMTP["Custom SMTP"]
```

Two distinct data-access patterns coexist:

1. **Server components call `getStore()` directly** — home, blog, provider profile, industries, sitemap, `site.xml`, `llms.txt`. These pages usually declare `export const dynamic = 'force-dynamic'` because the store is mutable.
2. **Client components call API route handlers** with `fastFetch`/`mutateApi` — all dashboards, find-pro, book. Each dashboard loads one consolidated payload in a single GET and posts `{ action, ...fields }` to its own route.

`lib/*.server.ts` modules are **server-only**. Never import `store.server.ts`, `email.server.ts`, `notifications.server.ts`, `supabase.server.ts`, or `auth-crypto.server.ts` from a `'use client'` file.

## 6. Authentication and session

- Cookies set by `POST /api/auth/session`: `reserveme_uid` (httpOnly, 30 days) and `reserveme_role` (readable by client code). `DELETE` clears both.
- `GET /api/auth/session` returns `{ user, providerId, backend }`; returns `user: null` for unknown/suspended users and clears cookies.
- `POST` actions: `login`, `signup`, `forgot_password`, `reset_password`.
- Passwords are hashed with **scrypt** (`salt:derivedHex`, `lib/auth-crypto.server.ts`). If no local hash exists, login falls back to Supabase `signInWithPassword` and then stores the hash locally.
- Public signup is **customer-only** (`403` for any other role). Professional/admin accounts are created by an admin (`create_professional_login` / role upgrade).
- Password reset: 6-digit code stored in a **process-memory `Map`** for 15 minutes, delivered by transactional email; also updates Supabase Auth when available.
- `components/app-providers.tsx` hydrates the client session via `GET /api/auth/session` and exposes `useAppSession()` (`user`, `isSessionLoading`, `refreshSession`, `logout`). `switchRole` is a stub that always returns `null`.

There is **no middleware** and no signed session token. Route protection is UI-level only; the API's role checks are described in [§10](#10-api-reference) and [§15](#15-known-limitations--gotchas).

## 7. Data layer (`lib/store.server.ts`)

`ReserveStore` shape:

```ts
{
  users, passwordHashes, professionals, bookings, reviews,
  emailLogs, whatsappLogs, savedProvidersByCustomer,
  subscriptionPlans, providerSubscriptions, auditLogs,
  commissionConfigs, commissionCharges, cashCounters, providerClients,
  twoFactorSecrets, settings, blogs, version
}
```

Lifecycle:

- `getStore()` lazily builds the store once per process on `globalThis.__reserveStore`.
- On first access it tries to load `PERSIST_FILE = path.join('/tmp', 'reserveme-store-v3.json')` (on Windows this resolves to `\tmp\...` on the current drive), otherwise it uses `createSeedStore()`.
- `hydrateStore()` merges persisted data with current seed defaults (adds new settings fields, defaults missing arrays).
- `getStore()` self-heals a live in-memory store created by older code: if `settings.servedCountries`, `settings.units`, `settings.twoFactorPolicy`, `twoFactorSecrets`, `commissionConfigs`, `commissionCharges`, `auditLogs`, `subscriptionPlans` or `providerSubscriptions` are missing it re-runs `hydrateStore()`. **Any new top-level collection must be added to that backfill check**, otherwise a long-running dev server throws `x is not iterable`.
- `loadPersistedStore()` strips a UTF-8 BOM before `JSON.parse` and, if parsing still fails, copies the file to `<persist>.bak-<ts>` and logs an error instead of silently replacing user data with seed data.
- Every mutation must call **`bumpStoreVersion()`**: it increments `version` and writes the whole store to disk. The version is also used in the professionals ETag.
- To reset demo data, stop the server and delete the persisted JSON file (or bump `PERSIST_FILE` name).

Key helpers (reuse these instead of re-implementing business rules):

| Helper | Purpose |
| --- | --- |
| `computeBookingTotals(lineItems, platformFeeCents, taxPercent, { discountCents? })` | subtotal − discount + flat platform fee + tax (on the discounted subtotal); returns cents |
| `chargeCustomerWallet` / `creditCustomerWallet` | wallet debit/top-up + transaction records |
| `computeAvailableSlots(provider, date, durationMin)` | 30-minute steps inside `weeklyHours`, excludes existing non-cancelled bookings |
| `updateBookingStatus(id, status, extras)` | status/payment/date/time updates + Supabase sync |
| `notifyNextQueuedCustomer(provider, completedBookingId)` | re-normalizes queue order/wait times, emails/WhatsApps #1 |
| `recomputeProviderRatings(providerId)` | review count, average rating, starting price |
| `getProviderCrmClients(providerId)` | aggregates bookings into CRM records |
| `buildSevenDaySeries(bookings)` | 7-day bookings/revenue chart data |
| `haversineMiles` | distance calculation for search results |
| `ensureProfessionalProfileForUser(user, overrides)` | creates/updates a linked pro profile + default service |
| `syncUserToSupabase` / `syncProfessionalToSupabase` / `syncBookingToSupabase` | fire-and-forget mirror writes (errors swallowed) |
| `getCommissionConfig` / `upsertCommissionConfig` | read / create-or-update a provider's commission plan |
| `ensureMonthlyCommissionCharge` / `ensureAllMonthlyCommissionCharges` | idempotently create the current month's rental charge |
| `recordReservationCommission(booking)` | create the per-reservation commission charge |
| `requestCommissionPayment` / `settleCommissionCharge` / `settleAllProviderCharges` | provider declares payment / admin confirms |
| `getCommissionTotals` / `getProviderCommissionCharges` / `getCommissionOverview` | ledger aggregation for dashboards |

Money is always **integer cents**. Provider records carry their own `currency`; platform default is in `settings.defaultCurrency`.

**Dashboard currency rule.** Every dashboard renders money in the platform **default currency** using
`makeMoneyFormatter(displayCurrency)` from `lib/currency.ts` (each page shadows its `formatMoney` local with
it). Amounts that carry their own currency (bookings, commission charges, plans) are converted from that
currency; amounts without one are treated as USD-based aggregates and converted to the default. Rates live
in `CURRENCY_PER_USD` (static placeholders — update them there if real FX refresh is added). Editable amount
inputs on the provider cockpit keep the **provider** currency and say so in the label.

### Supabase mirror

- Tables: `profiles`, `professionals`, `services`, `bookings`, `reviews`, `saved_providers`, `email_logs`, `whatsapp_logs`, `local_addresses`, `platform_settings`, plus governance/billing tables `audit_logs`, `subscription_plans`, `provider_subscriptions`, `provider_commission_configs`, `commission_charges` and the server-only `user_two_factor_secrets`.
- Schema: `supabase/schema.sql` is the fresh-install baseline; incremental changes ship as files in `supabase/migrations/`. `20261118_security_currency_commission.sql` adds the two-step/market columns, the settings JSON blocks and the billing/governance tables. Apply with `supabase link --project-ref <ref>` then `supabase db push` (needs the database password), or paste the file into the Supabase SQL editor.
- `user_two_factor_secrets` has RLS enabled **with no policies** so only the service role (the API server) can read TOTP seeds and recovery codes.
- Server client selection: `getSupabaseAdmin()` (service role; required for writes and edge-function invoke) and `getSupabaseServerAnon()` (password auth only). Both return `null` when env vars look like placeholders.
- `getSupabaseBackendStatus()` is surfaced in API payloads as `backend`.
- **Email delivery is application-level** (`lib/mailer.server.ts` + `app/api/email`). There is no Supabase Edge Function for email; Supabase is only a best-effort data mirror (its `email_logs` table is still written on success).
- `sendTransactionalEmail()` always appends a local log; on success it also writes `email_logs`. `sendWhatsappNotification()` posts to `WHATSAPP_WEBHOOK_URL` when set, else logs `queued_preview`.

## 8. Domain model (`lib/types.ts`)

- `UserRole = 'customer' | 'professional' | 'admin'`
- `AuthProviderType = 'password' | 'google' | 'admin_provisioned'`
- `BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled'`
- `paymentStatus: 'paid' | 'unpaid'` (card/Apple Pay/UPI are treated as paid immediately; wallet is debited; cash/HSA/invoice stay unpaid)
- `WeeklySlot { weekday: 0=Sun…6=Sat, enabled, startTime, endTime, label }`
- Dates are `YYYY-MM-DD`, times `HH:mm`, timestamps ISO strings.
- `ProfessionalProfile` embeds `services`, `weeklyHours`, gallery, geo (`latitude`/`longitude`), currency, `platformFeeCents`, `maxGalleryImages`, ratings, `bookingEnabled`.
- `BookingRecord` embeds provider/customer snapshots, `lineItems`, subtotal/platformFee/tax/price (cents), queue (`queueOrder`, `queueMinutes`), payment fields.
- `ProfessionalProfile` carries the admin visibility switch **`listed`** and the studio's own **`taxEnabled`** flag alongside the existing `verified` / `bookingEnabled` states. `listed` defaults to `true`; `isProviderPubliclyVisible()` (listed + accepting bookings) gates every public surface.
- `PlatformSettings` holds categories, tax, lead hours, reminder toggles, WhatsApp config, default currency/fee, gallery cap, allowed payment methods, cascading `localAddresses`, application `smtp`, **`servedCountries`** (markets this instance serves), **`units`** (distance/time/currency display) and **`customerVerificationMode`** (`either` — one verified contact unlocks booking — or `both` — email *and* mobile must be verified; Admin → Settings → Customer Verification).
- Others: `ReviewRecord`, `ClientCrmRecord`, `EmailLogRecord`, `WhatsappLogRecord`, `WalletTransaction`, `SavedPaymentMethod`, `LocalAddressEntry`, `BlogPost`, `ServedCountry`, `UnitSettings`, `AuditLogRecord`, `SubscriptionPlan`, `ProviderSubscription`, `AdminServiceSummary`.

### Country-based serving (India + Nepal)

`settings.servedCountries` is the source of truth for which markets exist. Each entry carries:

```ts
{ code: 'IN', name: 'India', currency: 'INR', currencySymbol: '₹',
  dialCode: '+91', timezone: 'Asia/Kolkata',
  taxPercent: 18, platformFeeCents: 5000, enabled: true, isDefault: true }
```

Seeded with **India (default)** and **Nepal**. Algorithm:

1. `GET /api/countries` returns only `enabled` countries (default first) — it drives the registration dropdown, which is server-rendered from the same list on `/signup`.
2. `POST /api/auth/session` `signup` rejects any `countryCode` that is not an enabled served country (`400 countryNotServed`).
3. Provider country selection (Professional Cockpit profile and Admin → provider configuration) offers only enabled served countries; `update_profile` / `update_provider_config` reject anything else, and state/district/landmark must then exist in `settings.localAddresses` for that country.
4. On signup, `resolveCountryPricing(countryCode)` sets `user.currency` from the country, and the user record stores `countryCode`.
5. Booking totals use `resolveCountryPricing(provider.country || sessionUser.countryCode)`, so that market's tax % and flat platform fee apply before the global fallback. A studio can switch tax off for its own invoices (`provider.taxEnabled = false`) — `createBookingForCustomer()` then books with `taxCents: 0`, every pricing payload reports `taxPercent: 0`, and the booking/POS summaries drop the tax row.
6. `/api/professionals/[id]` returns that market's `pricingConfig`.
6. Admin adds a country in **Settings → Countries to Serve** (`add_served_country`); it immediately appears in the registration list, and its currency is appended to `supportedCurrencies`. `set_default_country` also updates `defaultCurrency`.

Helper functions live in `lib/store.server.ts`: `getServedCountries`, `findServedCountry` (matches ISO code **or** country name), `isCountryServed`, `getDefaultServedCountry`, `resolveCountryPricing`.

`settings.units` (`distanceUnit: 'km' | 'mi'`, `timeFormat: '12h' | '24h'`, `currencyDisplay: 'symbol' | 'code'`) is returned by `/api/professionals` and drives distance rendering on the Find a Pro list.

## 9. Routes and screens

| Route | Type | Notes |
| --- | --- | --- |
| `/` | Server → client `HomeShowcase` | Hero search, proof strip, featured pros, workspace tabs, outcomes; fetches `/api/professionals` after mount |
| `/find-pro` | Client | Debounced search (180 ms), cascading Country→State→District→Landmark filters, sort (rating/distance/price), verified toggle, geolocation "Near Me", split map/list (`components/find-pro-map.tsx`, Google Maps JS API via `@vis.gl/react-google-maps`). Google only — when the key is missing/rejected or an admin disables the map in Settings → Map Setup, only the directory list renders and every filter keeps working |
| `/provider/[id]` | Server, dynamic | Profile, availability dot, gallery, services, rating breakdown, published reviews/replies, `LocalBusiness` JSON-LD, per-provider metadata, scan-to-book QR card, **“Get Direction”** (Google Maps directions deep link built from the profile's latitude/longitude, falling back to the address) and **“WhatsApp Chat”** (`wa.me/<intl number>` — the number is normalized with the served country's dial code, and a `+` prefix is trusted as-is). Both buttons hide themselves when the provider has no usable data, and they stay available when the admin disables the map. Book CTAs already resolve to `/login?next=…`, `/verify?next=…` or `/book` based on the cookie session, so an unverified visitor is never dropped into a booking form |
| `/book` | Client (Suspense) | Query params `provider`, `service`; loads bookable pros, fetches slots + `pricingConfig.taxPercent`, billing preview, payment method restricted to provider's methods, confirms via `POST /api/bookings`, shows queue position/confirmation |
| `/customer` | Client | Tabs: Overview & Tasks, My Orders & Bookings, Wallet & Payments, Saved Pros, Reviews, Profile & Security |
| `/dashboard` | Client | Professional cockpit tabs: Cockpit Overview (incl. **Active Queue & Service Workflow** — Start Service → Service Complete → Go to POS), Reservations & Queue, Point of Sale (POS — Cash Counter open/cash in/out/close, service add/remove, discount + tax switch, tender amount/change, single or split payments, customer picker with search/add/edit), Services & Charges, **Commissions** (platform plan, due charges → declare payment, settlement history), Availability Hours, Clients CRM (search, add customer, edit customer), Reviews & Replies, Profile/GPS/Gallery (incl. the **Apply tax to invoices** switch), **Security & 2FA** (change password, enable/disable two-step) |
| `/admin` | Client | Grouped sidebar — Dashboard (top) · Directory: Providers/Services/Categories · Booking & Payment: Bookings/Waitlist & Queue/Payments/**Commissions**/**Settlements** · Engagement: Notifications/Reviews/Marketing · Report & Views: Reports/Views · System: Subscriptions/Settings/Users & Roles/Audit Logs/Email & SMTP. Header/footer are hidden on `/admin`, `/dashboard` and `/customer`; a Logout button sits at the sidebar bottom. Providers tab has **Add Provider** (modal → `create_professional_login`) plus Plan/Account shortcuts, per-row **Verify**, **Pause/Enable**, **Hide/Show** (application-level visibility via `set_provider_listed`) and **Delete** (with confirmation → `delete_provider`, which also removes the linked provider login), **Resend Login** (`resend_provider_credentials` — resets the temporary password and emails it), and a **Suspended Provider Logins** list (`recreate_provider` / `delete_suspended_provider`) for suspended professional accounts with no profile; a *Hidden in app* chip and a *Hidden in app* filter make hidden studios easy to find. Shows a banner when `isAuthorizedAdmin` is false |
| `/login`, `/signup`, `/forgot-password` | Client | Password login; customer signup; OTP-style reset flow |
| `/about`, `/features`, `/pricing`, `/contact` | Mostly server; contact client | Marketing + contact form (`POST /api/contact`) |
| `/industries`, `/industries/[slug]` | Server | Static industry metadata + featured pros; `generateStaticParams` |
| `/blog`, `/blog/[slug]` | Server | Reads `store.blogs`; article body split on blank lines |
| `/sitemap.xml`, `/site.xml`, `/llms.txt`, `/robots.txt` | Server | SEO/AI-crawler artifacts generated from the store |
| `not-found.tsx` | Server | 404 |

All three dashboards render inside `components/dashboard/workspace-shell.tsx` (responsive sidebar drawer, breadcrumb bar, optional primary action), which links back to `/find-pro`.

### Global loading indicator

Every background process reports into a counter in [loading-bus.ts](lib/loading-bus.ts) (`beginLoading` / `endLoading` / `withLoading`). `fastFetch` and `mutateApi` in [api-client.ts](lib/api-client.ts) instrument themselves automatically (prefetches pass `silent: true` so hover-prefetch stays invisible). Auth pages wrap their raw `fetch` calls in `withLoading`.

`LoadingProvider` (mounted inside `AppProviders`) subscribes to the counter and renders [loading-overlay.tsx](components/loading-overlay.tsx): a full-screen blurred backdrop with the centered `BrandLogo`, pulsing ring and spinner, shown after a 120 ms delay to avoid flicker. To make a new background task show the loader, either use `fastFetch`/`mutateApi` or wrap the promise in `withLoading`.

## 10. API reference

All handlers return JSON. Mutation bodies are `{ action, ...fields }`. Error responses use `{ error: string }` with 4xx/5xx.

### `GET /api/professionals`
Query: `q`, `category`, `country`, `state`, `district`, `landmark`, `sort` (`rating` default | `distance` | `price_asc` | `name`), `bookable=true`, `lat`, `lng`, `radius` (miles). Returns `{ professionals, categories, localAddresses, defaultCurrency, total, meta }` with `ETag` + 30 s shared cache; supports `If-None-Match` → 304. Only active services are returned.

**The public catalogue only contains studios that are accepting bookings and that an admin has
left visible** — `isProviderPubliclyVisible()` (`listing` + `bookingEnabled`) is applied here,
on the home page, in `/api/mobile/v1/providers` and in the sitemap, so a paused or hidden
profile never appears in search or on the map. Hidden profiles return a soft 404 on
`/provider/[id]` and a real `404` from the mobile detail endpoint.

### `GET /api/professionals/[id]`
Query: `date` (default tomorrow), `serviceId`. Returns `{ professional, reviews, date, selectedServiceId, availableSlots, pricingConfig }` where `pricingConfig = { taxPercent, taxEnabled, defaultPlatformFeeCents, defaultCurrency }`. `taxPercent` is `0` when the studio switched tax off, so every caller (booking page, mobile app) shows no tax line. 15 s shared cache.

### `/api/bookings`
- `GET ?providerId=&customerId=` → `{ bookings }`, newest first, `no-store`.
- `POST` `{ providerId, serviceId, date, time, paymentMethod, notes }` → **requires a signed-in customer that satisfies `settings.customerVerificationMode`** (no cookie → `401 { loginRequired: true }`; policy unmet → `403 { verificationRequired: true, verificationMode, emailVerified, phoneVerified }`). Contact details always come from the account. Validates provider/service/slot; wallet debit when needed; sets `queueOrder`/`queueMinutes`; sends confirmation emails to customer + provider, WhatsApp and (when enabled) Aakash SMS. `201`.
- `PATCH` `{ id, status, paymentStatus, paymentMethod, date, time }` → updates via `updateBookingStatus`.

### `/api/auth/session`

`GET` session; `POST` actions `login | signup | forgot_password | reset_password | verify_two_factor | resend_two_factor | supabase_login | google_login`; `DELETE` logout.

When two-step authentication applies, `login` / `supabase_login` / `google_login` return
`{ requiresTwoFactor: true, challengeId, method, maskedEmail, role, name }` **without** setting session
cookies; the client then posts `verify_two_factor { challengeId, code }` (TOTP code, emailed 6-digit code,
or a recovery code) to finish signing in. If the policy is on but SMTP is not configured, login falls open
and returns `twoFactorSkipped: 'email_not_configured'` so the UI can warn.

### `/api/auth/security`

Per-account security for the signed-in user (any role). `GET` returns
`{ policy, required, hasPassword, emailDeliveryConfigured, twoFactor: { enabled, method, enabledAt, recoveryCodeCount } }`
— never the TOTP seed or recovery codes.

| POST action | Fields | Effect |
| --- | --- | --- |
| `change_password` | `currentPassword`, `newPassword` (min 6) | updates the local hash + Supabase Auth, emails a confirmation |
| `start_two_factor` | `method: 'email' \| 'authenticator'` | begins enrolment: emails a code or returns `{ secret, otpauthUrl }` |
| `enable_two_factor` | `code` | confirms enrolment, returns one-time `recoveryCodes` |
| `disable_two_factor` | `password` | turns the second factor off and deletes its secrets |
| `regenerate_recovery_codes` | `password` | issues a fresh set of recovery codes |

Two-step secrets live in `store.twoFactorSecrets` (server only) so a serialised `UserAccount` can never
leak them; `UserAccount.twoFactor` only carries `{ enabled, method, enabledAt }`. TOTP is implemented in
`lib/totp.ts` (SHA-1, 6 digits, 30 s step, ±1 window) with 8 one-time recovery codes. Authenticator setup
renders the secret as a scannable QR (`components/qr-code.tsx`, rendered locally with `qrcode.react` — the
secret never leaves the browser).

### Provider profile media

Professionals edit their public profile in the cockpit (Profile, GPS & Gallery):

- **Avatar upload** — `POST /api/uploads` (multipart) stores the file under `.uploads/` and returns
  `/api/media/<file>`; `update_avatar` writes it to `provider.avatarUrl` and `update_cover` writes the
  hero photo to `provider.coverUrl` (shown on `/provider/[id]`). The avatar is used on cards, the map
  pin, the share card and the QR card.
- **About your business** — a long `description` field (`About <business>` section on `/provider/[id]`
  with `whitespace-pre-line`).
- **Video showcase** — up to three videos (`MAX_PROVIDER_VIDEOS`), added with `add_video` /
  `remove_video`. The public "Service Video Showcase" section renders only when at least one video
  exists.
- **Address** — the Country dropdown follows the administrator's enabled **Settings → Countries to Serve** list, while State → District → Landmark come from `settings.localAddresses` (Admin → Settings → Local Addresses) filtered by that country. The API rejects a country that is not served and any lower level that is not in the registry; changing the country clears address levels that do not belong to it.

`POST /api/uploads` accepts images (JPEG/PNG/WebP/GIF ≤ 5 MB) and videos (MP4/WebM/MOV ≤ 50 MB) for
signed-in professionals and admins; files are streamed back by `GET /api/media/[file]`, which only
serves plain file names from the upload directory.

### Sharing providers

`ShareProviderButton` uses the Web Share API with the provider avatar as a file when the platform
supports it (`navigator.canShare({ files })`), falling back to a menu of WhatsApp / Facebook / X /
Telegram / LinkedIn / email plus a copy-link action. The shared card is the business name, category
and provider URL. On `/provider/[id]` the QR is no longer rendered up front — “Generate Shareable QR”
reveals it on demand.

### Booking QR codes

`BookingQrCard` (`components/qr-code.tsx`) renders a provider booking QR, its URL, copy/download actions and
provider contact lines. The encoded URL is always `/provider/<id>?src=qr`:

| Where | Who | Notes |
| --- | --- | --- |
| `/provider/[id]` | Public | “Generate Shareable QR” button reveals the QR plus a 3-step explainer |
| `/dashboard` → Profile, GPS & Gallery | Professional | Print-ready QR for counters/receipts |
| `/admin` → Providers → **QR** | Admin | Per-provider modal with the same card |

Scanning opens the provider page; its Book CTAs resolve server-side from the cookie session to
`/login?next=…`, `/verify?next=…` or `/book?provider=…`, and `POST /api/bookings` still enforces the
verified-account rule.

### Two-step authentication model

- Admin policy (`settings.twoFactorPolicy`, Settings → Security & 2FA): master `enabled`, allowed
  `methods` (`email`, `authenticator`) and `requireFor` (`admin`, `professional`, `customer`).
- A user with an enabled factor always gets a challenge; a role marked `requireFor` gets an emailed code
  even before they enrol, and is nudged to finish setup from their dashboard.
- Enrolment and challenge state is in memory (`lib/two-factor.server.ts`), so restarting the server clears
  pending codes — users simply sign in again.
- Google sign-in uses Supabase OAuth with a **full-page redirect** (no pop-up): `/login` calls
  `supabase.auth.signInWithOAuth({ provider: 'google', redirectTo: <origin>/auth/callback })`,
  `/auth/callback` exchanges the PKCE code for an access token, then posts `supabase_login { accessToken }`.
  The server verifies the token with `supabase.auth.getUser(accessToken)`, requires
  `app_metadata.provider === 'google'`, then signs in or provisions a customer account
  (`authProvider: 'google'`). It runs through the same 2FA gate; a pending challenge is handed to `/login`
  through `sessionStorage` (`lib/login-challenge-store.ts`).
- The legacy `google_login { credential }` action still verifies a Google ID token against
  `oauth2.googleapis.com/tokeninfo` (checking `aud` against `NEXT_PUBLIC_GOOGLE_CLIENT_ID`) and resolves
  through the same `resolveGoogleAccount` helper.

### `/api/auth/verify`

`GET /api/auth/session` also returns `verification: { email, phone, bothVerified, satisfied, mode }`. `satisfied` applies the admin's policy, and `components/app-providers.tsx` exposes it as `useAppSession().verification` — client pages (e.g. `/book`) must branch on that instead of re-deriving the rule from `emailVerified`/`phoneVerified`, which would silently enforce "both" and bounce the user to `/verify` in a loop.

Contact verification for customers. `GET` → `{ user, verification: { email, phone, bothVerified, satisfied, mode, emailDeliveryConfigured, smsConfigured, smsEnabled } }`.

| POST action | Fields | Effect |
| --- | --- | --- |
| `send_code` | `channel: 'email' \| 'phone'` | emails a 6-digit code or sends it through Aakash SMS (`60 s` resend cooldown, `10 min` TTL) |
| `verify_code` | `channel`, `code` | marks `emailVerified` / `phoneVerified` (5 attempts max) |
| `update_contact` | `email?`, `phone?` | changes the contact and clears its verified flag + pending code |

Codes live in memory (`lib/verification.server.ts`) and reset the customer's verified flag when the
email/phone changes. The `/verify` page drives all three actions; booking is blocked until the admin's
policy is met — `verification.satisfied` is the flag the UI reads.

### `/api/contact`
`POST { name, email, phone, subject, message }` → emails `Support@reserveme.org` (template `system_test`).

### `GET /api/countries`
Public list of enabled served countries (`{ countries, defaultCountry }`). Drives the signup country selector; each entry includes `currency`, `currencySymbol`, `dialCode`, `timezone`, `isDefault`.

### `GET /api/dashboard/customer`
Returns `{ user, walletBalanceCents, savedPaymentMethods, walletTransactions, metrics, bookings, savedProfessionals, pendingReviewBookings, reviews, meta }` for the resolved customer.

**Customer POST actions**

| Action | Fields |
| --- | --- |
| `cancel_booking` | `bookingId` (sends cancellation email) |
| `reschedule_booking` | `bookingId`, `date`, `time` (sends update email) |
| `toggle_saved` | `providerId` |
| `submit_review` | `bookingId`, `rating` (1–5), `comment` — the booking must belong to the signed-in customer, be `completed`, and not already reviewed |
| `update_profile` | `name`, `phone`, `address`, `city` |
| `change_password` | `currentPassword`, `newPassword` (≥6) |
| `add_payment_method` | `paymentType`, `label`, `last4`, `expiry`, `makeDefault` |
| `remove_payment_method` | `paymentMethodId` |
| `set_default_payment_method` | `paymentMethodId` |
| `topup_wallet` | `amountCents` (≥100), `paymentMethodLabel` |

### `GET /api/dashboard/professional`
Returns `{ user, provider, metrics, sevenDaySeries, appointments, clients, cashCounter, reviews, categories, localAddresses, servedCountries, pricingConfig, commission, meta }` where `commission = { config, charges, totals, paymentMethods }` and `cashCounter = { active, recent }`. `clients` merges booking-derived CRM records with provider-managed `providerClients` entries (`clientId` set when managed). `servedCountries` is the enabled admin market list and drives the profile country dropdown. Appointments put active queue items first, ordered by `queueOrder`.

**Professional POST actions**

| Action | Fields / effect |
| --- | --- |
| `toggle_booking_enabled` | flips provider availability |
| `reorder_queue` | `bookingId`, `direction: 'up' \| 'down'`; re-normalizes queue positions/wait |
| `start_service` / `complete_service` | `bookingId`; sets `serviceStartedAt` (+ `status: 'checked_in'`) and `serviceCompletedAt`; booking stays in the queue for POS billing until checkout completes |
| `pos_add_service` / `pos_remove_service` | `bookingId`, `serviceId`; recalcs line items, totals (incl. discount/tax state), duration, serviceName |
| `pos_update_billing` | `bookingId`, `discountCents?`, `taxEnabled?`; recalcs subtotal/discount/tax/total (`taxEnabled` false → 0 tax) |
| `pos_set_customer` | `bookingId`, `clientId` or `name`/`email`/`phone`; adopts/creates the `providerClients` record and rewrites the booking's customer snapshot (links wallet to matching customer account) |
| `pos_complete_checkout` / `deliver_service` | `bookingId`, `status?` (default `completed`), `paymentMethod?`, `payments?: { method, amountCents }[]` (split; must sum to total), `tenderCents?` (cash tends → `changeCents`); debits wallet for the wallet portion, marks paid when completed, tallies cash into the open cash counter, **records the platform commission charge**, notifies next queued customer |
| `open_cash_counter` / `cash_counter_movement` / `close_cash_counter` | `openingFloatCents`; `movementType: 'in' \| 'out'`, `amountCents`, `reason?`; `closingCountedCents`, `notes?` — shift drawer sessions in `cashCounters` (cash POS sales auto-logged as `in` movements) |
| `create_provider_client` / `update_provider_client` | `name`, `email`, `phone?`, `notes?` / `clientId` or `lookupEmail` + fields; edits sync the provider's bookings for that customer |
| `update_booking_status` | `bookingId`, `status`; completed/cancelled triggers queue notification; `completed` also records commission |
| `request_commission_payment` | `chargeIds: string[]`, `paymentMethod`, `paymentReference?`; flips due charges to `pending_confirmation` (provider cannot settle its own charges) |
| `create_service` | `name`, `description`, `category`, `durationMin` (min 15), `priceCents` |
| `update_service` | `serviceId` + any service fields |
| `toggle_service` / `delete_service` | `serviceId` |
| `reply_review` | `reviewId`, `reply` |
| `update_hours` | `weeklyHours: WeeklySlot[]` |
| `add_gallery_image` / `remove_gallery_image` | `imageUrl` (enforces `maxGalleryImages`) |
| `update_profile` | `businessName`, `tagline`, `descriptionText`, `category`, `phone`, `address`, `country`, `state`, `district`, `landmark`/`neighborhood`, `averageWaitMinutes`, `latitude`, `longitude`, `paymentMethods`, `taxEnabled` |

### `GET /api/dashboard/admin`
Returns `{ user, isAuthorizedAdmin, backend, metrics, sevenDaySeries, professionals, users, bookings, reviews, emailLogs, whatsappLogs, localAddresses, settings, smtpStatus, services, subscriptionPlans, providerSubscriptions, auditLogs, commissionConfigs, commissionCharges, commissionOverview, commissionPaymentMethods, meta }`.

**Admin POST requires a real admin session** (`actor.role === 'admin'`, otherwise `403`). Sensitive actions are written to the immutable `auditLogs` trail.

| Action | Fields |
| --- | --- |
| `create_blog` | `blogTitle`, `blogSlug?`, `blogCategory?`, `blogAuthorName?`, `blogSummary?`, `blogContent`, `blogImageFileName?`, `blogPublishedAt?`, `blogStatus?: 'published' \| 'draft'`, `blogMetaTitle?`, `blogMetaDescription?`, `blogMetaKeywords?` |
| `update_blog` | `blogId` + any of the `create_blog` fields (slug re-generated uniquely when changed) |
| `delete_blog` | `blogId` |
| `update_seo_settings` | `seoSiteTitle`, `seoDescription`, `seoKeywords` (comma string), `seoSiteUrl`, `seoOgImageUrl`, `seoTwitterHandle`, `seoGoogleVerification`, `seoBingVerification`, `seoIndexingEnabled`, `seoAllowAiCrawlers`, `seoDisallowPaths` (newline string), `seoRobotsExtraLines`, `seoSitemapIncludeStaticPages`, `seoSitemapIncludeProviders`, `seoSitemapIncludeBlog`, `seoSitemapChangeFrequency`, `seoSitemapPriority` |
| `update_social_links` | `socialLinks: { youtube, facebook, x, tiktok, instagram }` (empty hides the footer button; bare domains are normalised to https://) |
| `verify_provider` | `providerId`, `verified?` |
| `toggle_provider_booking` | `providerId` (pauses/resumes bookings) |
| `set_provider_listed` | `providerId`, `listed` — application-level visibility; `false` hides the profile from search, map, home page, sitemap and the mobile app without deleting it |
| `delete_provider` | `providerId` — removes the profile + its commission config/charges, keeps past bookings for the ledger and suspends the linked studio login |
| `update_provider_config` | `providerId`, `currency`, `platformFeeCents`, `paymentMethods`, `maxGalleryImages`, `averageWaitMinutes`, `country`, `state`, `district`, `landmark` |
| `update_user` | `userId`, `name`, `email`, `phone`, `address`, `city`, `role`, `password`, `businessName`, `category`, `neighborhood` (promotes to pro profile + email on role change) |
| `update_user_role` | `userId`, `role`, `businessName`, `category`, `neighborhood` |
| `toggle_user_suspend` | `userId` |
| `create_professional_login` / `create_user` | `name`, `email`, `password?`, `role?`, `phone`, `businessName`, `category`, `neighborhood`, `country`, `state`, `district`, `landmark`, `currency`, `platformFeeCents`, `paymentMethods`, `sendCredentialsEmail` |
| `send_test_email` | `email?`, `name?` |
| `update_booking_status` | `bookingId`, `status` |
| `moderate_review` | `reviewId`, `reviewStatus: 'published' \| 'flagged'` |
| `admin_toggle_service` | `serviceId`, `serviceActive?` (activate/deactivate any provider's service) |
| `admin_delete_service` | `serviceId` |
| `add_category` / `remove_category` | `category` |
| `add_local_address` | `country`, `state`, `district`, `landmark` (deduped) |
| `remove_local_address` | `localAddressId` |
| `update_settings` | `taxPercent`, `bookingLeadHours`, `emailRemindersEnabled`, `smsRemindersEnabled`, `whatsappEnabled`, `whatsappSenderNumber`, `autoNotifyNextQueue`, `autoApproveProviders`, `mapEnabled`, `defaultCurrency`, `defaultPlatformFeeCents`, `maxGalleryImagesPerPro`, `availablePaymentMethods` |
| `update_smtp_settings` | `smtpEnabled`, `smtpHost`, `smtpPort`, `smtpSecure`, `smtpUsername`, `smtpPassword`, `smtpFromName`, `smtpFromEmail`, `smtpReplyTo`, `smtpClearPassword` |
| `update_sms_settings` | `smsEnabled`, `smsAuthToken`, `smsClearToken`, `smsSenderName`, `smsOtpEnabled`, `smsNotificationsEnabled` (Aakash SMS v4) |
| `test_sms` | `smsTestTo` (10-digit Nepali mobile) → sends a test message through Aakash SMS v4 |
| `test_smtp_connection` | — (verifies active SMTP transport) |
| `send_marketing_email` | `marketingSubject`, `marketingMessage`, `marketingAudience: 'customers' \| 'professionals' \| 'all'` |
| `update_subscription_status` | `subscriptionId`, `subscriptionStatus: 'active' \| 'suspended' \| 'expired' \| 'cancelled'` |
| `add_served_country` | `countryCode` (ISO-2), `countryName`, `countryCurrency` (ISO-3), `countryCurrencySymbol`, `countryDialCode`, `countryTimezone`, `countryTaxPercent`, `countryPlatformFeeCents` |
| `update_served_country` | `countryCode`, `countryName?`, `countryCurrency?`, `countryCurrencySymbol?`, `countryDialCode?`, `countryTimezone?`, `countryTaxPercent?`, `countryPlatformFeeCents?`, `countryEnabled?` |
| `remove_served_country` | `countryCode` (blocked for the default country) |
| `set_default_country` | `countryCode` (also sets `defaultCurrency`) |
| `update_units` | `distanceUnit: 'km' \| 'mi'`, `timeFormat: '12h' \| '24h'`, `currencyDisplay: 'symbol' \| 'code'` |
| `update_settings` (security) | `twoFactorPolicy: { enabled, methods: { email, authenticator }, requireFor: { admin, professional, customer } }` — partial objects are merged |
| `update_commission_config` | `providerId`, `model: 'per_reservation' \| 'monthly_rental'`, `percentBps`, `perReservationFeeCents`, `monthlyFeeCents`, `active`, `currency` (legacy `commission*` prefixed keys are also accepted) |
| `mark_commission_settled` | `chargeId` or `chargeIds[]`, `commissionPaymentMethod?` |
| `settle_all_provider_commission` | `providerId`, `commissionPaymentMethod?` |
| `send_commission_reminders` | — (emails every provider with outstanding commission) |

### Provider commission & settlement ledger

Commission is a first-class platform revenue stream, independent of Supabase.

- **Config** (`ProviderCommissionConfig`, one per provider, in `store.commissionConfigs`): `model` is either `per_reservation` (`percentBps` and/or `perReservationFeeCents`) or `monthly_rental` (`monthlyFeeCents`).
- **Ledger** (`CommissionCharge` in `store.commissionCharges`): `status` flows `due → pending_confirmation → settled`.
  - Reservation charges are created by `recordReservationCommission(booking)` when a booking becomes `completed`/paid (idempotent on `periodKey = booking.id`).
  - Monthly charges are created by `ensureAllMonthlyCommissionCharges()` (idempotent on `periodKey = YYYY-MM`), invoked whenever the ledger is read.
- **Money**: integer cents, `currency` snapshot per charge; `providerName`/`providerBusinessName` are denormalized for exports.
- **Actions**: provider declares a payment (`request_commission_payment`), admin confirms (`mark_commission_settled` / `settle_all_provider_commission`). A daily cron (`GET/POST /api/cron/commission-reminders`, guarded by `CRON_SECRET`) emails outstanding balances via `sendCommissionReminders()` in `lib/notifications.server.ts`.
- **UI**: admin `Commissions` tab (plan setup per provider, totals) and `Settlements` tab (filterable ledger, CSV/PDF export, bulk settle); provider `/dashboard` → `Wallet`-icon `Commissions` tab (due/pending/settled cards, plan card, select-and-declare payment, history + CSV).

### Mobile app API (`/api/mobile/v1/*`)

A separate, key-protected API surface so a native app can talk to this deployment. Full client-facing documentation lives in [`mobile api Guide.md`](mobile%20api%20Guide.md); the AI build prompt for the app itself is [`mobile app prompt.md`](mobile%20app%20prompt.md).

- **Settings**: `settings.mobile` (`MobileAppSettings`): `{ enabled, apiKey, keyCreatedAt, keyLabel }`. Managed only through `/api/mobile/config` (admin session required) — *not* through `update_settings`.
  - `POST` actions: `enable`, `disable`, `generate` (creates/rotates `mob_` + 48 hex chars), `revoke` (clears the key and disables access), `update` (`keyLabel`).
  - `GET` returns `{ enabled, apiKey, keyCreatedAt, keyLabel, baseUrl, endpoints, usage, serverTime }` with the **unmasked** key (admin only). `GET /api/dashboard/admin` exposes the key **masked** plus a `mobileStatus` block.
- **Auth model** (two layers, `lib/mobile-auth.server.ts`):
  1. Every request needs the deployment key via `x-api-key: mob_…` (or `Authorization: Bearer mob_…`). Missing key → `401`; access disabled → `503`.
  2. End-user identity uses a **user token** from `/api/mobile/v1/auth/login`, sent as `x-user-token` (or `Authorization: Bearer <token>`) — HMAC-SHA256 signed, 30-day expiry, carries `{ userId, role, exp }`.
- **Endpoints**: `GET health`, `GET providers` (`q`, `category`, `country`, `verified`, `page`, `pageSize`), `GET providers/[id]` (detail + slots + reviews + `contact` links), `POST auth/login`, `GET me`, `PATCH me`, `POST me/avatar`, `POST me/password`, `POST|PATCH|DELETE me/payment-methods`, `GET|POST bookings`, `PATCH bookings` (`{ bookingId, status: 'cancelled' }`).
- **Booking parity**: mobile `POST /bookings` and the web `POST /api/bookings` both call `createBookingForCustomer()` in `lib/bookings.server.ts`, so validation, wallet debit, queueing and email/WhatsApp/SMS notifications stay identical. Mobile creation still enforces the admin's customer-verification policy.
- **Usage counters**: in-memory per-process counters (`globalThis`) shown in the admin panel — total requests, last request time, last route. They reset on server restart.
- **UI**: admin → Settings → **Mobile App** tab: on/off toggle, API base URL + copy, key reveal/copy, generate/rotate/revoke, usage stats and endpoint list.
- **CORS**: `middleware.ts` answers `OPTIONS` preflights and adds `Access-Control-Allow-Origin: *` (plus the `x-api-key`/`x-user-token`/`Authorization` headers) for `/api/mobile/*`. Key auth never uses cookies, so any origin may call the API — this is what makes the Expo web preview and API consoles work.
- **Browser → app hand-off**: `POST /api/auth/mobile-handoff` is **not** under `/api/mobile/*` (same-origin only) and requires both the mobile API key and a signed-in web session cookie. It returns an HMAC mobile token so Google sign-in (or any browser flow) can hand back to the app. The same route serves `GET ?handoffId=…` (key required, single use, 5-minute TTL) — a mailbox the mobile browser sheet polls, so a webview that drops `postMessage` and swallows navigations still completes. `/login`, `/signup` and `/forgot-password` accept `?mobile=1&key=…&return=…&handoff=…` (see `lib/mobile-handoff.ts`): they forward to `/auth/mobile-handoff` on success, and their cross-links keep the params. `/auth/callback` preserves a pending hand-off target through the 2FA challenge. `/auth/mobile-complete` is the sentinel the sheet intercepts (and a readable page if opened in a browser).
- **Contract details worth remembering**: provider detail returns `queueCount` and a `pricing` block resolved through `resolveCountryPricing(provider.country)` so the app's estimate equals the amount `createBookingForCustomer` charges.

### Mobile app (`mobile/`)

An Expo (React Native + TypeScript, expo-router) app that serves all three roles from one binary. It is excluded from the Next.js build (`tsconfig.json` + `eslint.config.mjs` ignore `mobile/`).

- **Screens**: boot gate → sign-in → verification gate → role-based tabs (customer: Discover/Bookings; professional: + Cockpit/Share; admin: + Overview). Provider detail, booking checkout and the API connection editor live outside the tabs.
- **Sign-in parity**: the login screen is native and mobile-first (abstract shard backdrop, uppercase headline, glass panel, LOGIN button, GOOGLE/APPLE row) — it never renders web content. GOOGLE / Sign Up / Forgot password open the website's own screens through `lib/auth/web-auth.ts` + `components/auth/web-auth-sheet.tsx`; `google=1` makes the site start OAuth immediately, so the user taps once. The site finishes at `/auth/mobile-handoff`, which swaps the web session cookie for a mobile token (`POST /api/auth/mobile-handoff`, guarded by the API key and the cookie) and returns it via `postMessage` (native browser sheet) or `?token=` (browser preview). The app then routes by role.
- **Home**: customer home has the avatar/greeting header, notification bell, hero search card, icon category tiles, next-appointment card, sort + verified/bookable filters, a "Featured near you" rail and the specialist list — no website chrome anywhere.
- **Data**: `lib/api/client.ts` injects `x-api-key` and the bearer token, maps statuses to typed error kinds; `lib/api/hooks.ts` wraps TanStack Query. `401` signs out, `403 verificationRequired` routes to verification, `409` refreshes slots.
- **Session**: `lib/auth/auth-context.tsx` probes `/health`, restores the token (`expo-secure-store`, `localStorage` on web), and refreshes `/me`. Sign-in returns the role so the app lands on the right home tab.
- **Branding**: same navy/blue/teal palette and logo mark as the website; `components/brand-splash.tsx` (navy launch screen) and `components/brand-loader.tsx` (logo card + pulsing halo + "Loading…" pill) mirror the web `LoadingOverlay`.
- **Config**: `EXPO_PUBLIC_API_ORIGIN` + `EXPO_PUBLIC_MOBILE_API_KEY`, overridable at runtime in-app. Android emulator uses `10.0.2.2`; physical devices need the LAN address.
- **Gotchas (Expo Go)**: `EXPO_PUBLIC_*` is baked in at Metro start — restart with `--clear` after editing `mobile/.env`. A physical device cannot use `localhost`, and Windows Firewall blocks inbound Node ports until a rule is added (TCP 3000 + 8081). API keys are **per deployment** and rotate on every generate, so a key from one instance returns `401` on another. The boot error screen shows the exact origin/endpoint/key prefix it tried.
- **Docs**: `mobile/README.md` (setup + troubleshooting) and `mobile api Guide.md` (endpoint reference).

## 11. UI and design conventions
- Palette: navy `#0A1628` (primary text/dark buttons), blue `#0E63B0` (links/CTAs), hover `#0A4A8A`, teal `#0D9488` (verified/success accents), page background `#F8FAFC`, cards `bg-white` + `border-slate-200` + `rounded-2xl`.
- Typography: system sans (`font-display` maps to sans). Numeric/money elements use `font-mono` and `tabular-nums`.
- Icons from `lucide-react`; animation from `motion/react` (used in header/home). Reduced-motion styles exist in `globals.css`.
- Dashboards follow: local `useState` drafts → `fastFetch` payload in one GET → `mutateApi` POST per action → invalidate dashboard caches → `notice`/`error` banners → reload payload.
- Components are function components and mostly single-file. Client files start with `'use client'`.
- Chrome is chosen centrally by `components/app-shell.tsx`: full-screen apps (`/admin`, `/dashboard`, `/customer`) render bare; auth pages (`/login`, `/signup`, `/forgot-password`, `/auth/*`) render only `AuthBrandBar` (logo + "ReserveMe" linking to `/`, no nav, no footer — this is what the mobile webview shows); everything else gets `SiteHeader` + `SiteFooter`.
- Accessibility patterns exist: `aria-label`, `aria-pressed`, `role="group"`, focus styles. Preserve them.
- Plain `<img>` is used widely (images are `unoptimized`); `BrandLogo` uses `next/image`. Lint warns on `<img>`; do not mass-migrate unless asked.

## 12. Recipes

**Add a dashboard mutation**
1. Add the action string + field types to the route's `body.action` union.
2. Implement the branch using existing store helpers; call `bumpStoreVersion()` and the relevant `sync*ToSupabase` helper.
3. Return a JSON payload; on validation failure return `{ error }` with an appropriate status.
4. Call it from the page with `mutateApi(url, 'POST', { action, ... }, ['/api/dashboard/...', ...])`.

**Add a public page**
- Create `app/<route>/page.tsx`. If it reads the mutable store as a server component, add `export const dynamic = 'force-dynamic'`. For Next 15, dynamic params are `Promise` (`const { id } = await params`).
- Reuse `formatMoney`, `formatDuration`, `formatDateLabel`, `formatTime12h`, and `BrandLogo`.

**Add a field to the store**
1. Update the interface in `lib/types.ts` and `ReserveStore` in `lib/store.server.ts`.
2. Add defaults in `createSeedStore()` **and** backfill logic in `hydrateStore()` (existing persisted stores need it).
3. Include it in any Supabase mapping/DDL you touch.
4. Because `hydrateStore` spreads seed then parsed data, top-level user/professional fields are preserved; nested settings require explicit merging.

**Search or fetch on the client**
- Use `fastFetch<T>(url, { ttlMs?, forceRefresh?, signal? })`; it dedupes in-flight requests and caches for 20 s.
- Use `mutateApi<T>(url, 'POST'|'PATCH'|'DELETE', body, invalidatePrefixes)` so dashboards refresh.
- Use `prefetchUrl(url)` for hover/intent prefetch.

## 13. Environment variables

| Var | Used by |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase clients (also `SUPABASE_URL` fallback server-side) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon auth |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase admin client (DB mirror, auth admin) |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Not used by the directory map any more — `/find-pro` renders free OpenStreetMap tiles via Leaflet. Kept for any future Google integrations |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | Unused (kept with the Google key for future integrations) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Only used by the legacy `google_login` ID-token path (must match the Google OAuth client configured in Supabase); the "Continue with Google" button itself needs only the Supabase URL + anon key plus the Google provider enabled in Supabase |
| `CRON_SECRET` | Guards `GET/POST /api/cron/commission-reminders` (`Authorization: Bearer <secret>`); the daily commission-reminder job is skipped when unset |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | Fallback application-level SMTP (used when custom SMTP is not enabled in the Admin Console) |
| `SMTP_FROM` / `SMTP_FROM_NAME` / `SMTP_FROM_EMAIL` / `SMTP_REPLY_TO` | From/Reply-To overrides |
| `SUPABASE_EMAIL_FROM` | From header |
| `WHATSAPP_WEBHOOK_URL` | WhatsApp delivery (not in `.env.example`; add it if needed) |
| `AAKASH_SMS_AUTH_TOKEN` | Aakash SMS v4 auth token fallback (Admin Console → Settings → SMS & OTP wins when set) |
| `MOBILE_API_KEY` | Pins the `/api/mobile/v1` platform key. When set it **overrides** the key saved in Admin → Settings → Mobile App (the console shows "Managed by environment"), so the mobile API keeps working across restarts/redeploys even if the JSON store is recreated. Put the same value in `mobile/.env` as `EXPO_PUBLIC_MOBILE_API_KEY` |
| `MOBILE_ACCESS_ENABLED` | `"false"` rejects every mobile request with `503` without rotating the key (defaults to enabled when `MOBILE_API_KEY` is set) |
| `WHATSAPP_ACCESS_TOKEN` | Meta WhatsApp Cloud API permanent token (Admin → Settings → WhatsApp wins when set) |
| `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_WABA_ID` | Meta phone-number id and WhatsApp Business Account id |
| `WHATSAPP_VERIFY_TOKEN` | Secret echoed by Meta when verifying `/api/whatsapp/webhook` |
| `WHATSAPP_API_VERSION` / `WHATSAPP_DEFAULT_DIAL_CODE` | Graph version (default `v21.0`) and dial code for numbers stored without one |
| `WHATSAPP_ENABLED` | `"false"` forces WhatsApp off; when unset, filling `WHATSAPP_ACCESS_TOKEN` turns it on |
| `TAWKTO_PROPERTY_ID` / `TAWKTO_WIDGET_ID` | tawk.to live chat widget IDs (fallback when the Admin Console → Live Support fields are blank; `NEXT_PUBLIC_` variants also accepted) |
| `TAWKTO_ENABLED` | `"false"` hides the tawk.to chat bubble without clearing the IDs |
| `TAWKTO_DASHBOARD_URL` | Agent dashboard embedded in Admin Console → Live Support (default `https://dashboard.tawk.to/`) |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile keys (fallback when Admin → Settings → Security & 2FA fields are blank; `NEXT_PUBLIC_TURNSTILE_SITE_KEY` also accepted) |
| `TURNSTILE_ENABLED` | `"false"` disables Turnstile even when keys are present; when unset, having both keys turns it on |
| `WHATSAPP_WEBHOOK_URL` | Bridge endpoint used when the transport is `webhook` |
| `RESERVEME_STORE_FILE` | Where the JSON store is persisted. Defaults to `/tmp/reserveme-store-v3.json`; on a VPS/cPanel/Docker set a durable path such as `./.data/reserveme-store.json` (relative paths resolve from the project root, the directory is created on write and gitignored) |
| `RESERVEME_UPLOAD_DIR` | Folder where uploaded bytes live on the hosting server (profile photos → `avatars/`, showcase videos → `videos/`, Android builds → `apps/`). Defaults to `./.uploads`. The database only stores the relative file path (`avatars/abc.png`), served through `GET /api/media/<path>`; must be writable and kept across deploys |
| `DISABLE_HMR` | `next.config.ts`: disables webpack watch when `"true"` |
| `APP_URL` | Public site origin. Rendered as the WhatsApp callback URL in the console even when the console is opened on localhost (a `localhost`/`127.0.0.1` value is ignored in favour of the request origin); defaults to `https://reserveme.org` |

Supabase env values are validated heuristically; placeholders containing `YOUR_` / `MY_`, short keys, or non-http URLs count as "not configured" and the app silently stays on the local store.

## 14. Seed content

- 6 providers across 6 categories, each with 3 services, weekly hours, gallery/cover images, geo coordinates, currency and platform fee.
- 2 customer accounts, 7 bookings (mixed statuses/payment), 5 published reviews, saved pros for both customers.
- Some seeded bookings/reviews reference an external customer id (`user-customer-ext-1`) that has **no** `UserAccount` record; treat it as historical/imported data.
- 2 blog posts (`studio_detail_1.jpg`, `bento_workspace_cockpit.jpg`).
- Default settings: tax 8.5%, lead 2 h, USD default, fee \$5 (500 cents), gallery cap 6, payment methods `card, wallet, cash, apple_pay, upi, hsa, invoice`; categories: Beauty & Grooming, Health & Wellness, Fitness & Movement, Creative & Photo, Education & Music, Home & Consulting.
- Local addresses: San Francisco landmarks + Mumbai/Bandra West.

## 15. Known limitations & gotchas

Read this before "fixing" behavior — several of these are deliberate demo shortcuts.

1. **Permissive dashboard APIs.** `GET /api/dashboard/customer` and `.../professional` fall back to the seeded default user/provider when the session is missing or the wrong role; their POST actions do not verify role/ownership. `GET /api/dashboard/admin` returns the full payload to anyone (it only sets `isAuthorizedAdmin`), while admin POST mutations are enforced. `PATCH /api/bookings` is unauthenticated. Do not rely on these for security; if you add a sensitive action, add an explicit authorization check.
2. **Store is process-local.** Concurrent server instances diverge; the JSON file path is `/tmp` (relative to the current drive on Windows). Restart or `npm run clean` does not reset it — delete the persisted file.
3. **Supabase schemas disagree.** `supabase/schema.sql` uses text ids (`profiles.id text`), while `supabase/migrations/20261113_seed_demo_data.sql` creates `profiles.id uuid`. The store syncs text ids like `user-...`, so writes fail against the uuid schema and are silently swallowed. Pick one schema before enabling real persistence.
4. **Duplicate profile bootstrapping.** Store sync pushes `password_hash` into `profiles`, duplicating Supabase Auth; keep this in mind for any auth hardening.
5. **Reset codes are in memory** and vanish on restart. Forgotten codes cannot be recovered.
6. **Email/WhatsApp are optional.** Without Supabase/SMTP or `WHATSAPP_WEBHOOK_URL`, records are logged as `queued_preview`; the UI still shows success.
7. **Simulated payments.** Card/Apple Pay/UPI are marked paid without a gateway; wallet balance is pure local state. No Stripe/etc.
8. **Settings not enforced:** `bookingLeadHours`, `smsRemindersEnabled`, and `autoApproveProviders` are stored/displayed only. `computeAvailableSlots` ignores lead time, past dates, booking duration overlap (only exact start-time collisions), and staff count.
9. **Auth surface:** cookies are not signed; `reserveme_role` is client-writable; no middleware protection for `/admin`, `/dashboard`, `/customer`.
10. **`switchRole` is a stub**.
11. **Lint is clean apart from `<img>` warnings** (`@next/next/no-img-element` on avatar/gallery images). No errors; builds ignore lint.
12. **Multiple `description` names:** professional `update_profile` uses `descriptionText` for the business description; do not confuse it with `ServiceItem.description`.
13. **Two sitemaps:** Next generates `/sitemap.xml` (`app/sitemap.ts`), and a custom `/site.xml` route exists; both share `buildSitemapEntries()` in `lib/seo.server.ts` and are advertised in `/robots.txt`.
14. **Image sources:** files under `src/assets/images/` are not served by Next; runtime assets live in `public/`. Blog/`gallery` fields store either `/images/...` paths or `imageFileName` values prefixed by the page.
15. **FX rates are static.** `lib/currency.ts` converts dashboard money with a fixed `CURRENCY_PER_USD` table; there is no live rate feed, so converted figures are indicative. Aggregates without a source currency are treated as USD.
16. **Google sign-in needs Supabase configuration.** Enable the Google provider in Supabase → Authentication → Providers (client ID + secret) and add `<origin>/auth/callback` to Authentication → URL Configuration → Redirect URLs. The button renders whenever the Supabase URL + anon key are set; a disabled provider or unlisted redirect URL surfaces a configuration error in the UI. The legacy `google_login` ID-token path additionally needs `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
17. **2FA challenge state is in memory.** Pending login challenges and enrolment codes live in `lib/two-factor.server.ts` maps, so a server restart invalidates them (users retry). Emailed codes are delivered through the application SMTP transport.
18. **Verification policy decides who can book.** `settings.customerVerificationMode` (Admin → Settings → Customer Verification) is either `both` (default — email *and* mobile must be verified) or `either` (one verified contact is enough). `isCustomerVerified()` in `lib/verification.server.ts` is the single gate used by `/verify`, the provider page CTAs, `POST /api/bookings` and the mobile API; always read `verification.satisfied`, not `bothVerified` — and on the client read `useAppSession().verification.satisfied` rather than comparing `emailVerified`/`phoneVerified` yourself (that hardcoded rule caused a `/book` ↔ `/verify` redirect loop). Codes live in `lib/verification.server.ts` memory, so a restart clears pending codes. Mobile OTP requires the Aakash SMS settings (Admin → Settings → SMS & OTP) plus the `AAKASH_SMS_AUTH_TOKEN` fallback. Seeded demo accounts ship pre-verified; accounts created before this feature are treated as unverified, and Google sign-ups arrive with a verified email but an unverified mobile.
19. **The directory map is free OpenStreetMap.** `/find-pro` renders Leaflet over OSM raster tiles (`components/find-pro-map.tsx`), so no Google Maps key or billing account is involved and the map never shows an "add an API key" placeholder. Leaflet is imported lazily inside `useEffect` (it touches `window`), the map instance is created once, and markers are keyed so hover/selection only restyles pins. Settings → Map Setup can hide map features entirely; search, filters, directory cards and booking are unaffected.
20. **Mobile API keys are stored in the JSON store, not env.** Rotating/revoking in Admin → Settings → Mobile App takes effect immediately; usage counters are per-process memory and reset on restart. The API trusts `x-api-key` — serve it only over HTTPS and treat a leaked key as full deployment access (revoke + rotate).

## 16. Validation checklist

For any change:

```powershell
npx tsc --noEmit
npm run lint        # note the pre-existing site-header error
npm run build
```

Then smoke-test the affected flow in `npm run dev`:

- Public: `/`, `/find-pro` (search + filters + map), `/provider/pro-elena`, `/book?provider=pro-elena`, `/blog`, `/industries`, `/api/professionals`.
- Customer: sign in `maya@example.com` / `Reserve123!` → `/customer` (book/reschedule/cancel, review, wallet top-up).
- Professional: sign in `elena@ateliervance.com` → `/dashboard` (queue reorder, POS add/remove + checkout, service CRUD, hours, gallery, profile).
- Admin: sign in `admin@reserveme.org` → `/admin` (verify provider, Add Provider, commission plan + Settlements ledger, settings, categories, addresses, review moderation, logs).
- Commission API round-trip: `GET /api/dashboard/admin` → note a `due` charge id → provider `POST /api/dashboard/professional {action:'request_commission_payment', chargeIds}` → admin `POST /api/dashboard/admin {action:'mark_commission_settled', chargeIds}`.
- SEO: `/sitemap.xml`, `/site.xml`, `/llms.txt`, `/robots.txt`, `/api/site-config`.
- Admin Blog & SEO: create/edit/draft/delete a post and confirm `/blog`, `/blog/[slug]`, sitemap and `llms.txt` follow; edit SEO metadata, robots/sitemap toggles and social links in **SEO & Social** and confirm the footer buttons and metadata update.
- Turnstile: enable it with keys in **Settings → Security & 2FA** (or env) and confirm the widget appears on `/contact`, `/login` and `/signup`, and that `POST /api/contact`, `login` and `signup` reject missing/invalid tokens with `400`.

Reset demo state by deleting the persisted store file (`/tmp/reserveme-store-v3.json`, `E:\tmp\reserveme-store-v3.json` on Windows, or whatever `RESERVEME_STORE_FILE` points at) and restarting.

## 16a. Deploying web + mobile API together
The mobile API is **part of this Next.js app** (`/api/mobile/v1/*`), so one deployment serves both the website and the mobile app — no separate service, port or subdomain. Production checklist:

1. `npm ci && npm run build`, then run `npm start` (or `next start -p 3000`) behind Apache/nginx with TLS for `https://reserveme.org`; proxy `/` (including `/api/*`) to Node.
2. Environment (hosting panel or `.env`): Supabase keys, SMTP/SMS as needed, plus
   - `MOBILE_API_KEY` — the platform key (same value in `mobile/.env` → `EXPO_PUBLIC_MOBILE_API_KEY`)
   - `MOBILE_ACCESS_ENABLED=true`
   - `RESERVEME_STORE_FILE=./.data/reserveme-store.json` so the store survives restarts
3. Keep the `.data` directory writable by the Node user and outside the web root.
4. Verify with `curl -H "x-api-key: $MOBILE_API_KEY" https://reserveme.org/api/mobile/v1/health` → `200 {"ok":true,...}`, then `POST /api/mobile/v1/auth/login`.
5. Point the mobile app at `EXPO_PUBLIC_API_ORIGIN=https://reserveme.org` (EAS builds: set it as a project env var, `mobile/.env` is not uploaded).

CORS for `/api/mobile/*` is `Access-Control-Allow-Origin: *` (key-authenticated, never cookie-authenticated), so browser clients work without extra proxy rules.

## 16b. WhatsApp setup (orders, wait times, marketing)

Transport lives in `lib/whatsapp.server.ts`; configure it in **Admin → Settings → WhatsApp**.

| Piece | Detail |
| --- | --- |
| Callback URL | `${origin}/api/whatsapp/webhook` — shown (and copyable) in the console. Handles Meta's `hub.challenge` handshake on `GET` and delivery receipts / inbound messages / template updates on `POST`. |
| Transport `meta` | `POST https://graph.facebook.com/{apiVersion}/{phoneNumberId}/messages`. Needs a permanent system-user token with `whatsapp_business_messaging`, the phone-number id and (templates) the WABA id. |
| Transport `webhook` | JSON `{ from, to, recipientName, message, category }` to `WHATSAPP_WEBHOOK_URL` / the console value (Twilio, Baileys, n8n…). |
| Categories | `order` (booking confirmation to the customer **and** the new order to the studio), `queue` ("you are next" + average-wait updates for everyone still queued), `marketing` (broadcast), `system` (tests, receipts). Each has its own admin switch. |
| Marketing | Meta requires a pre-approved template for business-initiated messages: set the template name + language; `{{1}}` = recipient name, `{{2}}` = subject + message. Without a template only plain text (24-hour window) is sent. |
| Logs | Every attempt is written to `whatsappLogs` (provider, status, category, error) and mirrored to Supabase `whatsapp_logs`; the webhook updates the same log with delivery receipts. |

Console/environment precedence: a value saved in the console wins; a blank console field falls back to the matching `WHATSAPP_*` env var, so the whole transport can be configured in `.env` alone (`whatsappStatus.source` reports which is active). `WHATSAPP_ENABLED="false"` forces the feature off, while leaving it unset turns WhatsApp on as soon as `WHATSAPP_ACCESS_TOKEN` is present.

Meta setup in order: paste the callback URL → enter the same verify token you put in `WHATSAPP_VERIFY_TOKEN` (or in the console) → subscribe to `messages` → add the permanent token + phone-number id → send a test message from the console.

## 16c. Uploaded files and the Android build

Uploads are written to the hosting server's disk, never into the JSON store: the record only keeps the relative path (`avatars/abc.png`) and everything is served through `GET /api/media/<path>` (catch-all, path-traversal safe, immutable cache except APKs).

| Piece | Detail |
| --- | --- |
| Storage root | `RESERVEME_UPLOAD_DIR` (default `./.uploads`, gitignored). Folders: `avatars/` (profile photos), `videos/` (showcase clips), `apps/` (`reserveme.apk`). |
| Endpoints | `POST /api/uploads` (any signed-in user; images → `avatars/`, videos → `videos/`, 5 MB / 50 MB caps), `POST /api/mobile/v1/me/avatar` (mobile profile photo), `POST|DELETE /api/dashboard/admin/mobile-app` (admin APK, 200 MB cap). |
| Android download | The footer link points at `GET /download/android`, which streams the stored build with `Content-Disposition: attachment`. `GET /api/dashboard/admin` returns `mobileApp` (available/version/size/uploadedAt) and Admin → Settings → Mobile App uploads or removes the build. The footer only shows the button while a build exists: `app/layout.tsx` seeds it from the store and `SiteFooter` revalidates through the public `GET /api/app-release` (30 s cache) so statically rendered pages stay correct. |
| Mobile verification | `GET|POST /api/mobile/v1/me/verification` reuses `lib/verification.server.ts`, so the app can send and confirm the same email/SMS codes as the website (`mobile/app/(auth)/verify.tsx`). Booking still reads `verification.satisfied`. |

## 16d. Currency & price display

- Every service rate, POS line, invoice and commission amount is stored as **cents in the studio's own currency** (`ProfessionalProfile.currency`). Changing the currency in a provider profile never re-prices stored amounts.
- The provider dashboard formats in `provider.currency` (`makeMoneyFormatter(providerCurrency)`), so a `9000` rate shows as `₹90` exactly as entered — it is never converted to the platform default.
- Customer-facing prices (`/`, `/find-pro`, `/provider/[id]`) use `resolvePriceView()` from `lib/currency.ts`: the viewer's currency (`user.currency`, falling back to the platform currency for international viewers) is compared with the studio's currency — when they differ the studio rate is converted and shown as `NPR 144.20 (≈ ₹90)`; when they match the studio rate is shown untouched. Guests have no country/currency, so they always see the studio rate. The provider page's Services & Pricing list is a client component (`components/provider-services-list.tsx`) with search, category filter and sorting.
- Booking records keep `currency`; the customer dashboard shows each booking in that currency (`formatAmount`) while the wallet and platform aggregates stay in the platform currency.
- The provider picks its billing currency in **Dashboard → Profile → Default billing currency** (`update_profile` action, validated against served markets + `supportedCurrencies`).

## 16e. Live support chat (tawk.to)

- **Widget**: `components/live-support-chat.tsx` is mounted once in `app/layout.tsx` inside `AppProviders` and loads the tawk.to script on every page (public, auth and full-screen dashboards). It fetches `GET /api/live-support/config` (no-store) so admin changes apply on the next page load; the admin save button also dispatches `reserveme:live-support-updated` so the widget in the same tab reacts immediately. Signed-in visitors are prefilled (name + email) when `prefillVisitor` is on.
- **Settings**: `settings.liveSupport` (`LiveSupportSettings`): `{ enabled, propertyId, widgetId, prefillVisitor, dashboardUrl }`. Stored in the JSON store and merged with `TAWKTO_*` env fallbacks by `lib/live-support.server.ts` (`resolveLiveSupportConfig` / `getLiveSupportPublicConfig`). The seed ships enabled with the workspace property `57d436eacccb3b470cdd26a6` and widget `default`; admins can change both IDs or disable the widget.
- **Admin dashboard**: admin sidebar → **Live Support** (`activeTab === 'live-support'`). Left form saves via `update_live_support_settings`; right side embeds the tawk.to agent dashboard (`https://dashboard.tawk.to/` by default, or any URL pasted into Agent dashboard URL) with a reload button and an "Open in new tab" fallback for browsers that block third-party frames/cookies.
- **API**: `GET /api/live-support/config` returns `LiveSupportPublicConfig`; `GET /api/dashboard/admin` includes `liveSupportStatus`; `POST /api/dashboard/admin { action: 'update_live_support_settings', liveSupportEnabled, liveSupportPropertyId, liveSupportWidgetId, liveSupportPrefillVisitor, liveSupportDashboardUrl }` is admin-only and audited.

## 16f. Blog management, SEO & social links

- **Blog CRUD (admin)**: Admin → **Blog** lists every post with search across title, slug, category, author, summary and SEO keywords. `New Post` / `Edit` open a modal with title, auto-slug, category, author, date, summary, content, cover image (filename in `public/images`, `/path`, or `https://` URL), status (`published` / `draft`) and SEO overrides. Posts live in `store.blogs`; `GET /api/dashboard/admin` returns `blogs`. Only non-draft posts appear on `/blog`, `/blog/[slug]`, the sitemap and `llms.txt`; drafts return `404` on the public post URL.
- **Blog SEO**: `/blog` has its own canonical, Open Graph/Twitter metadata and `Blog` JSON-LD. `/blog/[slug]` uses `generateMetadata` (per-post meta title/description/keywords) and renders `BlogPosting` + `BreadcrumbList` JSON-LD. Article content supports blank-line paragraphs, `##`/`###` headings and `- ` bullet lists.
- **SEO settings**: `settings.seo` (`SeoSettings`) drives `app/layout.tsx` `generateMetadata` (title, description, keywords, canonical, robots/noindex, Google + Bing verification meta tags, Open Graph and X cards), `/sitemap.xml`, `/site.xml`, `/llms.txt` and `/robots.txt` (`app/robots.txt/route.ts` replaced `app/robots.ts`). `lib/seo.server.ts` normalises everything and the admin console edits it under **SEO & Social** (metadata, sitemap toggles/frequency/priority, robots disallow paths/extra lines/AI-crawler switch, live file links and free webmaster-tool links). Indexing off = `robots.txt` blocks all crawlers and root metadata emits `noindex`.
- **Social links**: `settings.social` (`SocialLinks`) holds YouTube, Facebook, X, TikTok and Instagram URLs. Admin → **SEO & Social** edits them (`update_social_links`); the footer (`components/site-footer.tsx`) renders only the configured buttons and refreshes via `GET /api/site-config` so static pages stay current. The root Organization JSON-LD includes `sameAs`.
- **Validation notes**: posts must have a title and content; slugs are de-duplicated (`-2`, `-3`…); social links must be valid URLs after `https://` normalisation; `seoSiteUrl` must start with `http://` or `https://`.

## 16g. Cloudflare Turnstile bot protection

- **Protected forms**: contact (`app/contact/page.tsx` → `POST /api/contact`), customer sign-in (`app/login/page.tsx` → `POST /api/auth/session { action: 'login' }`) and customer registration (`app/signup/signup-form.tsx` → `POST /api/auth/session { action: 'signup' }`). Each sends a `turnstileToken`; the server verifies it via `verifyTurnstileToken()` in `lib/turnstile.server.ts` before processing. Google OAuth and 2FA challenge steps are unchanged.
- **Client widget**: `components/turnstile-widget.tsx` fetches `GET /api/turnstile/config` (no-store) and renders the Turnstile widget explicitly (`api.js?render=explicit`) only when enabled + both keys exist. It exposes `onToken`, `onActive` and `resetKey` (parents bump `resetKey` after any failed submit to request a fresh token).
- **Settings**: `settings.turnstile` (`TurnstileSettings`: `{ enabled, siteKey, secretKey }`). Admin → **Settings → Security & 2FA** saves via `update_turnstile_settings`; `GET /api/dashboard/admin` returns `turnstileStatus` (public: no secret). Environment fallback: `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` / `TURNSTILE_ENABLED`. **When disabled or not fully configured, verification is skipped so forms keep working** — configure both keys to enforce the widget.
- **Verification**: server POSTs `secret`, `response` and `remoteip` to `https://challenges.cloudflare.com/turnstile/v0/siteverify`. Missing/expired/invalid tokens return `400` with a user-facing error. Use Cloudflare's documented test keys for local testing (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA` always pass).

## 17. Change-safety rules for agents

- Keep the cents-integer money model; never introduce floats for money math.
- Route every store mutation through `bumpStoreVersion()` and mirror to Supabase with the appropriate `sync*` helper.
- Add new persisted fields to both `createSeedStore()` and `hydrateStore()`, **and** to the `getStore()` backfill guard (`Array.isArray(...)` checks) so long-running dev servers don't hit `undefined` collections.
- Do not import server-only modules into client components.
- Prefer existing helpers (`computeBookingTotals`, `computeAvailableSlots`, `formatMoney`, etc.) over new duplicates.
- Keep `lib/types.ts` the single source of truth for shared shapes.
- When adding an API action, update the action union, handler, and the dashboard caller together; invalidate the affected cache prefixes.
- Do not add dependencies for formatting, dates, or icons — `lib/format.ts`, `Intl`, and `lucide-react` already cover them.
- Do not commit `.env*` secrets; `.gitignore` excludes every `.env*` except `.env.example`.
- Include the `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` trailer on commits.
