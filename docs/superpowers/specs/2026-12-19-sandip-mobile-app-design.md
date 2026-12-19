# Sandip Mobile — React Native app: design

Date: 2026-12-19. Status: draft for owner approval.

## Intent and why

The shop owner wants a React Native phone app with the same functionality as the existing website
(public catalog + "Book shop visit", and the staff admin panel), talking to the same FastAPI backend.
Most of the shop's users are on phones; a real app gives a home-screen icon, native feel, camera
photo upload, and native PDF share.

The backend is not deployed yet. For now the app must run fully on **dummy data**. When the owner
deploys the backend they will give the URL and the app switches to it with one setting.

## Goals

- One Expo (React Native, TypeScript) app, Android first; iOS config present but builds later.
- Same features as the website: Home, Shop (offers carousel, filters, pagination), Category, Product +
  Book shop visit, About (owner card), Contact; staff login; admin: dashboard, products (add/edit/photos),
  offers, bookings, customers + dues, stock-in log with day/week/month report, invoices (create, PDF,
  share, cancel), employees (admin), shop profile (admin).
- Runs end to end on a built-in mock backend with realistic dummy data (same shape as the real API).
- Switching to the real backend = set `EXPO_PUBLIC_API_URL`, no code change.
- Phone-first UX: simple, large tap targets (>=44dp), clear loaders/skeletons, same green/white
  Cashify-like look as the web (no Cashify branding).
- No backend changes are planned for now (push notifications were dropped from the first release).

## Non-goals / anti-goals

- No customer accounts or customer login (the `user` role stays reserved). Customers are guests.
- No online payment, no offline-first sync, no tablet-specific layouts, no i18n yet.
- Do not fork or change business rules: money math, roles, validation stay identical to the web/backend.
- Not a failure-if: pixel parity with the web. Native conventions win where they differ.
- Anti-goal: a second, divergent API. The app only uses the existing REST API (plus the small additions below).

## Approaches considered

1. **One Expo app, role-based (chosen by owner).** Customers use public tabs; staff log in and get the
   admin area. One codebase, one store listing, least work. Trade-off: admin code ships in the public app
   (hidden behind login; the server enforces every role check regardless).
2. Two Expo apps (customer + staff) sharing a package. Cleaner listings, ~2x build/release effort. Rejected.
3. WebView/Capacitor wrapper around the PWA. Fastest, but not React Native and weaker native features. Rejected.

## Decisions

### Location and tooling (my calls)
- **Separate git repository (owner's choice):** the app lives in its own repo, created locally at
  `D:/webdev/SandipMobileApp` (sibling of this repo) with its own history. Remote: https://github.com/harshrawate/Sandip_Mobile_App (given by the owner).
  The backend additions below stay in this (backend/web) repo. This design doc and the plan stay here and
  a copy goes into the app repo's `docs/`. Because the repos are separate, the app repo copies the small
  pure libs and the API shape from here (documented in its README as "mirrors backend commit X").
- Expo SDK (latest stable at build time), TypeScript strict,
  Expo Router (file-based routes), React Native StyleSheet with one `theme.ts` tokens file (no
  NativeWind: fewer moving parts). `react-native-web` enabled **for desktop-browser preview only**
  (`npx expo start --web`), so the owner can see it without a phone on the same network.
- Pure logic is **copied** from `frontend/src/lib` into `mobile/src/lib` with its tests
  (`invoiceMath` BigInt-paise money math, `format` INR/phone/IST date helpers). No monorepo workspace tooling.
- Libraries: `expo-secure-store` (tokens), `expo-image` (photos), `expo-image-picker` (product/offer/owner
  photos from camera or gallery), `expo-file-system` + `expo-sharing` (invoice PDF), `expo-linking`
  (tel:, WhatsApp, maps), Jest + `jest-expo` + React Native Testing Library.

### API layer with mock mode
- One `ApiClient` interface (get/post/patch/del, paged get with total count, blob/file download, multipart
  upload) with two implementations:
  - **HttpClient**: real backend. Same behaviour as the web client: bearer access token, refresh-once on
    401 via a shared in-flight promise, logout on failed refresh, readable FastAPI 422 messages,
    `X-Total-Count` for pagination. Relative image paths (`/uploads/...`) are resolved against the API base.
  - **MockClient**: in-memory fake server implementing the same routes and response shapes, with
    ~300 ms simulated latency. Seeded to match `backend/scripts/seed_demo.py` (12 products, 3 categories,
    3 offers, owner/shop profile, customers with dues, stock entries, bookings, invoices). Supports full
    CRUD in memory (resets on app reload), role-based demo logins
    (`admin@demo.local` / `admin12345`, `staff@demo.local` / `staff12345`), pagination, filters, search,
    invoice math identical to the backend, fake PDF (a small generated placeholder file).
- Selection: `EXPO_PUBLIC_API_URL` unset -> MockClient; set -> HttpClient. A small "Demo data" chip shows
  in mock mode so nobody mistakes it for live data.
- Screens only talk to the `ApiClient`; swapping implementations must not touch screens.
- The mock must enforce the same role rules (employee cannot delete, admin-only screens) so UI role
  handling is exercised before the backend exists.

### Navigation and UX
- Public: bottom tabs Home, Shop, About, Contact (+ product/category stack screens). Home follows the
  web's current design (green hero, category tiles, featured products). Shop has the offers carousel
  (auto-advance 4 s, pause on touch, swipe, dots, hidden when empty).
- "Book shop visit" is a bottom sheet/modal: name + mobile (10-digit Indian number validation as on web),
  honeypot not needed in-app; success screen with WhatsApp/Call buttons.
- Staff entry: a "Staff login" row on About/Contact. After login the app switches to the admin area
  (bottom tabs 4 + More, same grouping as the web); "Exit to shop view" in More. Session persists via SecureStore.
- Lists use infinite scroll or "Load more" with "Showing X of Y", pull-to-refresh, skeleton loaders,
  and clear error + retry states.
- Safe-area handling, keyboard-avoiding forms, Android back button behaves natively.

### Backend additions — DEFERRED (owner: no push notifications initially)
Nothing below is built now; kept only as a future option.

- `POST /api/admin/devices` (staff/admin): register an Expo push token for the signed-in user;
  `DELETE /api/admin/devices` on logout. New table `device_tokens` (migration 0010), one token per device,
  deduplicated.
- On a new booking, the backend sends one push ("New shop visit booking") to all active admin/employee
  device tokens via the Expo push API (best effort: failures logged, never block the booking; timeouts
  short). Disabled when `EXPO_PUSH_ENABLED` is false (default false in dev/tests; tests mock the HTTP call).
- No change to existing endpoints' contracts. CORS irrelevant for native.
- Deploy: backend must be reachable over HTTPS for release builds; existing docker/nginx setup stays.
  (Android release builds block cleartext HTTP by default; dev builds against a LAN URL may need a config flag.)

### Testing
- Unit tests for ported lib (money math examples from the backend), the ApiClient contract (the same test
  suite run against MockClient; HttpClient with a mocked fetch: refresh flow, 422 parsing, pagination header),
  and key screens with RNTL (carousel, booking sheet validation, invoice form totals, role gating, login).
- Manual QA checklist in the README (Expo Go / web preview / Android emulator or device).

### Distribution (later)
- App name "Sandip Mobile", Android package id `com.sandipmobile.app` (changeable before first release),
  placeholder icon/splash, `eas.json` with `preview` (APK for direct install) and `production` profiles.
  Builds run via EAS Build (cloud); owner needs an Expo account. Google Play $25 one-time; App Store $99/yr (iOS later).

## Calls I made after the builder check (owner can overrule)

- **Phased delivery:** milestone 1 = foundation + mock + public catalog/booking/about/contact;
  milestone 2 = staff login + all admin screens. Push notifications are OUT of scope for now. Each milestone is runnable on mock data and reviewed before the next.
- **Backend compatibility check is a task:** milestone 1 includes verifying (by reading code + a test run)
  that nothing in the backend depends on browser-only headers; rate limits key on client IP, refresh uses a
  JSON body `refresh_token`, `token_version` (`tv`) claims are server-side only so the app just stores tokens.
- **Mock PDF:** the mock generates a real minimal valid PDF (invoice number, lines, totals) so share/open works
  on device; on web preview the file/share calls degrade to opening the blob in a new tab or a toast.
- **Mock images:** the 12 demo products and 3 offer banners use bundled, generated placeholder images (work
  offline). Picked photos in mock mode are kept as local URIs until reload.
- **Mock auth:** fake tokens with a configurable short expiry so the 401 -> refresh -> retry path is exercised
  in mock mode and in tests.
- **Branding:** placeholder icon/splash; package id `com.sandipmobile.app`; no owner logo needed to start.

## Left to the builder
Exact Expo SDK/library versions, folder layout inside `mobile/`, component breakdown, theme values
(reuse the web's green-700/white palette), mock data details and wording, skeleton shapes, icon set.

## Risks
- Real-backend behaviour may differ from the mock in small ways; mitigate by testing MockClient against
  the same contract tests and by a checklist run against the real backend once deployed.
- Expo Go / device testing needs the phone and laptop on a network that allows it (the owner's hotspot
  blocks this); the web preview and Expo tunnel mode are the fallbacks.
