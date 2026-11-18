# AI Prompt — Generate the ReserveMe Mobile App

Copy everything below the line into your AI coding assistant (Cursor, Copilot, Claude,
Codex, v0, etc.). It produces **one cross-platform app for all three user types** that
talks to the ReserveMe mobile API.

---

## PROMPT

You are a senior mobile engineer and product designer. Build a production-quality,
cross-platform mobile application (React Native + Expo + TypeScript, or Flutter if that
fits the toolchain better) for **ReserveMe** — a local services marketplace where
customers discover verified professionals (salons, clinics, fitness studios, creative
studios, consultants), join live queues and book appointments instantly.

There is exactly **one app binary** that serves **three roles** — Customer,
Professional and Admin — chosen by the account returned at sign-in. Do not build three
apps; build one app with role-based navigation, theming accents and feature gates.

### 1. Backend contract (already exists — do not invent endpoints)

Base URL: `https://<YOUR_DOMAIN>/api/mobile/v1`

Every request sends the platform key:

```
x-api-key: <MOBILE_API_KEY>
```

Signed-in requests additionally send the user token:

```
Authorization: Bearer <USER_TOKEN>
```

Endpoints:

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | key | Connectivity/config probe (`ok`, `currency`, `mapEnabled`) |
| POST | `/auth/login` | key | `{ email, password }` → `{ token, user }` (30-day token) |
| GET | `/me` | key + token | Profile, verification state, wallet, `providerId` |
| GET | `/providers` | key | Search/filter (`q`, `category`, `country`, `state`, `district`, `landmark`, `verified`, `bookable`, `sort`, `limit`) |
| GET | `/providers/{id}` | key | Detail + reviews + `availableSlots` + pricing |
| GET | `/bookings` | key + token | My bookings (`status`, `providerId`) |
| POST | `/bookings` | key + token | Create booking (`providerId`, `serviceId`, `date`, `time`, `paymentMethod`, `notes`) |
| PATCH | `/bookings` | key + token | `{ bookingId, status: "cancelled" }` |

Critical server rules to reflect in the UI:

- A **customer can only book when both email and mobile are verified**; the API returns
  `403` with `verificationRequired: true`, and the app must route to a verification
  screen.
- `409` means the slot was taken — refresh slots and let the user pick again.
- `402` means insufficient wallet balance.
- `503` means the admin disabled mobile access — show a maintenance screen.
- `401` means the token is invalid/expired (or the key was rotated) — sign out.
- When `mapEnabled` is `false`, hide all map UI but keep search, filters and lists.

Full request/response reference: `mobile api Guide.md`.

### 2. Design system

- Brand: deep navy `#0A1628`, primary blue `#0E63B0`, accent teal `#0D9488`, soft
  background `#F8FAFC`, white cards, 12–16 px radii, subtle borders `#E2E8F0`.
- Typography: geometric display font for headings, clean sans for body; generous spacing.
- Light and dark themes, both honouring the brand palette.
- 8-pt spacing grid, 44 pt minimum touch targets, accessible contrast (WCAG AA),
  screen-reader labels on every interactive element.
- Cards use the provider avatar, business name, category, rating, distance and a
  green/red availability dot.

### 3. App structure (single binary)

**Auth stack** (unauthenticated)
1. **Splash / Health check** — verify `/health`, then restore the stored token.
2. **Onboarding carousel** (3 slides: discover, queue, book) — skippable.
3. **Sign in** — email + password, inline errors, "biometric unlock" if a token exists.
4. **Verification screen** — explain that email + mobile must be verified, with deep
   links to the web verification page (`/verify`) and a refresh button that re-reads `/me`.

**Customer tabs**
1. **Discover** — search bar, category chips, cascading Country → State → District →
   Landmark filters from `localAddresses`, sort (rating / price / wait), verified-only
   toggle, list of provider cards. If `mapEnabled`, add a Map/List switch with Google Maps
   markers (avatar pins, availability colour) — disable when the flag is false.
2. **Provider detail** — cover, avatar, rating breakdown, about text, services with
   prices and durations, gallery (horizontal), video showcase (only if `videos.length > 0`,
   `expo-video` full-screen player), reviews with studio replies, date picker + slot grid,
   sticky "Book" CTA.
3. **Book** — service, date, slot, notes, payment method (wallet/card/cash as returned),
   price breakdown incl. tax and platform fee, confirm sheet, success screen with queue
   number and an "Add to calendar" action.
4. **My bookings** — segmented control (Upcoming / Completed / Cancelled), queue position
   and estimated wait, reschedule/cancel, pull-to-refresh.
5. **Profile** — avatar, contact details, verification badges, wallet balance and top-up
   entry point, saved payment methods, share the app, sign out.

**Professional tabs** (same app, different nav set)
1. **Cockpit** — today's schedule, active queue count, revenue card, rating.
2. **Queue** — reorder/advance bookings, mark checked-in/completed (read from
   `/providers/{id}` and `/bookings?providerId=`; note that writes remain on the web in v1
   and link out accordingly).
3. **Customers** — recent clients derived from their bookings.
4. **Share** — provider share card (avatar + business name + link) using the native share
   sheet, plus a QR generator for the provider page URL.
5. **Profile** — the professional's details, "Edit studio in web console" deep link.

**Admin tabs**
1. **Overview** — marketplace KPIs (users, providers, bookings, GMV) with the same visual
   language as the web admin console.
2. **Providers** — list, verification state, open provider page.
3. **Bookings** — search and status filters.
4. **Settings** — read-only mobile API status and a deep link to the web Admin console for
   edits (mobile access enable/rotate, fees, SMS, map, 2FA).

Role switching is not allowed; the role is fixed by the account. Professional accounts
still see customer-only screens only if the backend grants it (they do not in v1).

### 4. Technical requirements

- TypeScript, strict mode, no `any`.
- State: TanStack Query for server state (cache keys per endpoint + query params),
  Zustand or Context for auth/session.
- Storage: `expo-secure-store` (or Keychain/EncryptedSharedPreferences) for the token;
  AsyncStorage only for non-sensitive preferences.
- A single `apiClient` module: injects `x-api-key`, attaches the bearer token, parses the
  JSON error envelope, maps status codes to typed errors, retries idempotent GETs with
  exponential backoff (300 ms → 5 s, max 3), never retries POST automatically.
- Environment configuration for `API_ORIGIN` and `MOBILE_API_KEY` (EAS secrets / flavors);
  never commit real values.
- Offline handling: cached lists readable offline with a clear "offline" banner; booking
  requires connectivity.
- Loading skeletons (no spinners-on-white), empty states with illustrations, optimistic
  updates only for cancel.
- Push notifications: scaffold the registration hook and note it is a v2 API.
- Accessibility: dynamic type, safe areas, keyboard avoidance, RTL-ready layout.
- Analytics hooks (screen views, booking funnel) behind a provider interface.

### 5. Quality bar

- Full TypeScript types mirroring the API responses in `types/api.ts`.
- Unit tests for the api client (status mapping, token refresh, retry policy) and for the
  slot/booking form validation.
- Pull-to-refresh on every list; infinite scroll on Discover (limit + offset until total).
- Handle every documented error code with a specific, friendly message.
- No hard-coded provider, category or currency strings in the UI — always from the API.
- Document setup (env vars, run, build, EAS submit) in `README.md`.

### 6. Deliverables

1. Complete Expo project with folder structure: `app/` (expo-router), `components/`,
   `features/`, `lib/api/`, `lib/auth/`, `lib/storage/`, `types/`, `theme/`.
2. Reusable primitives: `Screen`, `Card`, `Badge`, `PrimaryButton`, `TextField`,
   `SegmentedControl`, `Avatar`, `Rating`, `SlotGrid`, `ProviderCard`, `EmptyState`,
   `ErrorBoundary`.
3. Screens for all roles listed above, wired to the real endpoints.
4. `README.md` with environment setup and a "how to connect to your ReserveMe instance"
   section (Admin → Settings → Mobile App → generate key → paste URL + key).
5. A short `CHANGELOG.md` noting what is read-only in v1 vs what needs the web console.

Start by scaffolding the project, then implement the API client and auth flow, then the
customer experience end-to-end (discover → detail → book → my bookings), then the
professional and admin tab sets, then polish, tests and documentation. Do not create mock
data layers that bypass the API; the app must work against a live ReserveMe instance.
