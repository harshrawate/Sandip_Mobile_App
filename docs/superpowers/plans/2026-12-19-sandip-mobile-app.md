# Sandip Mobile App (React Native) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Expo React Native app (public shop + staff admin) with the same features as the existing website, running on a built-in mock backend with dummy data and switching to the real FastAPI backend via one env var.

**Architecture:** Expo Router app. Screens depend only on an `ApiClient` interface; `MockClient` (in-memory fake server, default) and `HttpClient` (real backend, when `EXPO_PUBLIC_API_URL` is set) implement it. Pure logic (money math, formatting) is ported from the web frontend. Role gating is client UX only; the real server enforces roles, and the mock enforces the same rules.

**Tech Stack:** Expo (latest stable SDK), React Native, TypeScript strict, Expo Router, expo-secure-store, expo-image, expo-image-picker, expo-file-system, expo-sharing, expo-linking, react-native-web (desktop preview only), Jest + jest-expo + React Native Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-19-sandip-mobile-app-design.md` (in this repo). Source of truth for API shapes and business rules: the existing web project at `D:/webdev/SandipMobile` — backend `backend/app/routers/*.py`, `backend/app/schemas`/models, `backend/scripts/seed_demo.py`, and web UI `frontend/src` (pages, admin, lib, components). Implementers READ these; never edit that project.

## Global Constraints

- Separate repo at `D:/webdev/SandipMobileApp` (remote `https://github.com/harshrawate/Sandip_Mobile_App`, already added as `origin`). Do NOT push; the controller pushes after approval.
- Work on branch `build` (create from `main` after the first commit on `main`). Commit identity is already configured locally.
- No push notifications, no customer accounts, no online payment, no offline sync, no i18n.
- TypeScript strict; no `any`; no new runtime libs beyond those listed without a recorded reason.
- Money is `string` in API shapes; math uses BigInt paise (ported `invoiceMath`), never float. Totals identical to the backend (HALF_UP per line; GST on pre-discount subtotal; discount shown after tax).
- Phone: 10-digit Indian mobile starting 6–9; accepts `+91`, `0091`, leading `0`, spaces; ASCII digits only (port `normalizePhone`).
- Tap targets >= 44dp; all loading states use the shared Loader components (spinner/skeleton/button spinner); lists show "Showing X of Y" with Load more and keep existing items on a failed page load with Retry.
- Look: white surfaces, one green accent (green-700 `#15803d` for text buttons), rounded cards; the web's current Home design (green hero, category tiles, featured). No Cashify name/logo/copy.
- Shop data defaults (placeholders, replaced by profile): name "Sandip Mobile". Demo logins in mock: `admin@demo.local`/`admin12345`, `staff@demo.local`/`staff12345`.
- Screens never import `MockClient` or `HttpClient` directly; only the client from `getApi()`.
- Every task: TDD, run `npm test` and `npx tsc --noEmit` green before commit; one commit per task with named `git add` paths (no `git add -A`).

## Review Focus

Each line is pinned by a test in the owning task:
1. Expired access token mid-session on a phone: exactly one refresh for parallel requests, retry succeeds, failed refresh logs out once (Task 3, Task 10).
2. Money typed with `₹`, commas, spaces, 3+ decimals, or a huge digit string in the invoice form: no crash, readable error, totals still exact (Task 15).
3. Phone typed as `+91 98765 43210`, `098765 43210`, or with Unicode digits in the booking sheet: normalised or rejected with a clear message (Task 8).
4. Network failure or slow response: lists keep loaded items, show Retry; stale responses after a filter change are ignored (Tasks 5, 7).
5. Role gating: an employee never sees or can call Employees, Shop profile or delete actions (UI hides; mock returns 403) (Tasks 10, 13, 16).
6. Android back button and keyboard: sheets close on back, forms scroll above the keyboard, bottom bars respect safe area (Tasks 5, 8).

---

### Task 1: Scaffold, tooling, theme

**Files:**
- Create: Expo app in repo root (`app.json`, `package.json`, `tsconfig.json` strict, `babel.config.js`, `jest.config.js`, `eas.json`, `.gitignore`, `.env.example`, `README.md`), `src/theme.ts`, `app/_layout.tsx`, `app/index.tsx` (placeholder), `src/__tests__/smoke.test.tsx`.

**Interfaces:**
- Produces: `src/theme.ts` exporting `colors` (`green700 #15803d`, `green600 #16a34a`, `green50`, `ink #0f172a`, `muted #64748b`, `border #e2e8f0`, `bg #ffffff`, `danger`), `spacing`, `radius`, `font` scale; npm scripts `start`, `web`, `android`, `test`, `typecheck`.

- [ ] **Step 1:** Create the Expo TypeScript app with Expo Router (blank template, latest SDK) in the repo root without nesting; add `react-native-web`, `react-dom`, `@expo/metro-runtime` for web preview; add `jest-expo`, `@testing-library/react-native`, `@types/jest`.
- [ ] **Step 2:** Write failing `smoke.test.tsx` rendering `app/index.tsx` and asserting text "Sandip Mobile"; run `npm test` (fail), implement, run (pass).
- [ ] **Step 3:** `app.json`: name "Sandip Mobile", slug `sandip-mobile`, Android package `com.sandipmobile.app`, scheme `sandipmobile`, placeholder icon/splash (generated green square with "S"), `userInterfaceStyle` light. `eas.json` with `preview` (APK) and `production` profiles. `.env.example` with `EXPO_PUBLIC_API_URL=` (blank = demo data).
- [ ] **Step 4:** README skeleton: install, `npm run web` (desktop preview), `npm run android` / Expo Go (`npx expo start --tunnel` when LAN is blocked, e.g. phone hotspot), USB debugging with adb, EAS preview APK build; mark TODOs for later tasks. Verify `npx expo export --platform web` succeeds.
- [ ] **Step 5:** Commit `chore: scaffold expo app` on `main`, then `git checkout -b build`.

### Task 2: Ported pure libs

**Files:**
- Create: `src/lib/format.ts`, `src/lib/invoiceMath.ts`, `src/lib/errors.ts`, `src/lib/validators.ts`; tests `src/lib/*.test.ts`.

**Interfaces:**
- Consumes: web `frontend/src/lib/format.ts`, `invoiceMath.ts` (+`invoiceMath.test.ts`), `errors.ts`.
- Produces: `formatINR(value: string | number, digits?: number): string`, `normalizePhone(input: string): string | null`, `discountPercent(price, mrp)`, `todayIST(): string` (YYYY-MM-DD in Asia/Kolkata), `isMoney(s: string): boolean`, `computeTotals(items, discountPaise)` (no paid arg, as web/backend; balance = max(total,0) - paid computed in the form) and paise helpers exactly as web, `errorMessage(e: unknown): string`, `ApiError` class (`status`, `message`, `detail`).

- [ ] **Step 1:** Port the web tests first (copy `invoiceMath.test.ts` cases incl. `2 x 500.00 @18% -> 1180.00` and `1 x 0.05 @50% -> tax 0.03`; `normalizePhone` cases: `+91`, `0091`, leading `0`, bare `91` only when 12 digits, Unicode digits rejected; `formatINR`; `todayIST` with a mocked clock around 18:30 UTC rollover). Run (fail).
- [ ] **Step 2:** Port implementations unchanged in behaviour; no DOM APIs. Run (pass).
- [ ] **Step 3:** Commit.

### Task 3: ApiClient interface, types, HttpClient, auth store

**Files:**
- Create: `src/api/types.ts`, `src/api/client.ts` (interface + `getApi()`), `src/api/httpClient.ts`, `src/api/tokenStore.ts`, `src/auth/AuthContext.tsx`; tests `src/api/httpClient.test.ts`, `src/auth/AuthContext.test.tsx`.

**Interfaces:**
- Produces `ApiClient`: `get<T>(path, params?)`, `getPage<T>(path, params?) => Promise<{items: T[]; total: number}>`, `post<T>(path, body?)`, `patch<T>`, `put<T>`, `del(path)`, `upload<T>(path, form: {fields; files: {name; uri; mime}[]})`, `download(path): Promise<{uri: string; filename: string}>`. `getApi(): ApiClient` returns `MockClient` unless `process.env.EXPO_PUBLIC_API_URL` is set. `types.ts` mirrors the backend response shapes (User with role `admin|employee|user`, Category, Product(+images, price/mrp/discount fields as backend), Offer, ShopProfile, Booking, Customer, StockEntry, StockReport, Invoice(+items), DashboardStats, Paged). `AuthContext`: `{user, loading, restoreFailed, login(email, password), logout(), retryRestore()}`; tokens in `expo-secure-store` (web preview falls back to `localStorage`).
- HttpClient behaviour = web `frontend/src/api/client.ts`: bearer access token, 401 -> refresh once via shared in-flight promise (`POST /api/auth/refresh` JSON `{refresh_token}`) then retry; failed refresh -> `logoutOnce()`; 422 detail arrays -> readable text; `X-Total-Count` for `getPage` (missing header -> `shown + (page full ? 1 : 0)`); relative image paths resolved against base via `resolveMediaUrl(path)`.

- [ ] **Step 1:** Failing tests with mocked `fetch`: bearer header attached; two parallel calls with an expired token cause exactly ONE refresh call and both succeed; failed refresh logs out once and rejects; 422 detail array -> "field: message" text; `getPage` reads total header and fallback; `resolveMediaUrl('/uploads/a.webp')` joins base; restore on app start with a stored refresh token sets user; network error during restore keeps the token and sets `restoreFailed` (only 401/403 clear it).
- [ ] **Step 2:** Implement; Run (pass). Read the real backend auth router for exact login/refresh/me shapes.
- [ ] **Step 3:** Commit.

### Task 4: MockClient core + seed data + public & auth routes

**Files:**
- Create: `src/mock/MockClient.ts`, `src/mock/db.ts` (in-memory tables + id sequences), `src/mock/seed.ts`, `src/mock/router.ts` (route table), `src/mock/images.ts`, `assets/demo/*.png` (generated placeholder product/offer/owner images, bundled), `src/mock/MockClient.test.ts`, `src/api/contract.test.ts`.

**Interfaces:**
- Consumes: `ApiClient`, `types.ts`; backend `backend/scripts/seed_demo.py` and public routers (`products`, `categories`, `offers`, `shop-profile`, `bookings`, `auth`).
- Produces: `new MockClient({latencyMs = 300, accessTtlMs = 15*60*1000})`; a route registry `register(method, pattern, handler, {roles?})` that Tasks 11–16 extend; fake tokens (`mock-access-<id>-<exp>`, refresh) validated with expiry; `403`/`401`/`404`/`422` thrown as `ApiError` with backend-style messages.
- Routes in this task (shapes copied from backend): `GET /api/categories`, `GET /api/products` (limit/offset/q/category/brand/min/max/sort/featured + `X-Total-Count` semantics via `getPage`), `GET /api/products/brands`, `GET /api/products/{slug}`, `GET /api/offers` (active + IST date window), `GET /api/shop-profile`, `POST /api/bookings` (phone validated with `normalizePhone`, returns `{id,status,created_at}`), `POST /api/auth/login`, `/api/auth/refresh`, `GET /api/auth/me`. Seed: 3 categories, 12 products (some featured, some discounted, hidden one excluded from public), 3 offers, owner + shop profile (clearly fake placeholder), admin + employee users.

- [ ] **Step 1:** Contract tests (run against MockClient; written so Task 3's HttpClient could run the same expectations with mocked fetch): public product list excludes hidden; pagination `limit/offset` pages don't overlap and total is whole filtered count; brand list covers whole category; offers outside date window excluded; booking with bad phone -> 422 readable; login wrong password -> 401; expired access token -> 401 then refresh works; employee token calling an admin-only route -> 403 (registry test with a stub route).
- [ ] **Step 2:** Implement; latency configurable to 0 in tests. Run (pass).
- [ ] **Step 3:** Commit.

### Task 5: Shared UI kit and hooks

**Files:**
- Create: `src/components/{Button,TextField,Card,Loader,BottomSheet,ErrorRetry,EmptyState,DemoChip,LoadMore,ProductCard,ScreenContainer}.tsx`, `src/hooks/{useFetch,usePagedList}.ts`, `src/api/ApiProvider.tsx`; tests alongside.

**Interfaces:**
- Produces: `Button({title, onPress, variant: 'primary'|'secondary'|'danger', busy?, disabled?})` (min height 48, spinner when busy, ignores presses while busy); `TextField({label, error, ...TextInputProps})` (font >= 16); `Spinner`, `PageLoader`, `InlineLoader`, `SkeletonCard`, `SkeletonRows`; `BottomSheet({visible, onClose, children})` closing on Android back (`BackHandler`) and backdrop tap, keyboard-aware, safe-area padding; `ErrorRetry({message, onRetry})`; `LoadMore({shown, total, loading, error, onMore, onRetry})` showing "Showing X of Y"; `ProductCard({product, onPress})` (price, MRP strike, % off, image via expo-image with placeholder); `useFetch<T>(fn, deps)` -> `{data, loading, error, reload}` with stale-response guard; `usePagedList<T>(fetchPage, deps)` -> `{items, total, loading, loadingMore, error, moreError, loadMore, reload, update(fn, delta?)}` appending pages, dedupe by id, filter change resets to page 1 and ignores stale responses, failed load-more keeps items; `ApiProvider` supplies `getApi()`; `DemoChip` renders only in mock mode.

- [ ] **Step 1:** Failing tests: Button ignores second press while busy; BottomSheet calls onClose on hardware back; usePagedList: appends page 2 without overlap, resets on dep change, a late response from the old deps is ignored, failed load-more keeps items and exposes `moreError` then retry succeeds; useFetch stale guard; LoadMore text; ErrorRetry calls onRetry.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 6: Public shell, Home

**Files:**
- Create: `app/(public)/_layout.tsx` (bottom tabs Home, Shop, About, Contact), `app/(public)/index.tsx`, `src/shop/ShopProfileContext.tsx` (fetch `/api/shop-profile` once; retry on next mount after failure; fallback to `src/shopConfig.ts` defaults), `src/shopConfig.ts`, `src/components/CategoryTile.tsx`; tests.

**Interfaces:**
- Consumes: Tasks 3–5. Produces `useShopProfile(): {profile, loading}`; `Home` = green hero (shop name, tagline, search field -> Shop with `q`), category tiles (horizontal scroll, peek of next), featured products row, "Visit the shop" strip (address, hours, Call/WhatsApp/Map via `expo-linking`); header with shop name and `DemoChip`.

- [ ] **Step 1:** Failing tests: Home renders skeletons then categories and featured products from mock; empty featured hides the row; search submit navigates with `q`; Call button builds `tel:` link from profile; profile fetch failure falls back to `shopConfig` and retries on next mount.
- [ ] **Step 2:** Implement; Run (pass); verify `npx expo export --platform web` still builds. Commit.

### Task 7: Shop, Category, filters, offers carousel

**Files:**
- Create: `app/(public)/shop.tsx`, `app/(public)/category/[slug].tsx`, `src/components/{FilterSheet,OfferCarousel}.tsx`; tests.

**Interfaces:**
- Consumes: `usePagedList`, `GET /api/products*`, `GET /api/offers`. Produces: Shop screen = offers carousel on top, search, filter button (brand from `/api/products/brands`, price range, sort), paged product grid (2 columns) with `LoadMore`, pull-to-refresh. `OfferCarousel({offers})`: auto-advance every 4s, pauses while touching/dragging and when app is backgrounded (`AppState`), swipe (FlatList paging), dots (44dp hit area), no autoplay with reduce-motion (`AccessibilityInfo`), fixed aspect 16:7 (no layout shift), hides when empty/error, tap opens internal route or `Linking.openURL` for http(s) only (same link rules as the backend: `/path` or http(s)).

- [ ] **Step 1:** Failing tests: carousel advances with fake timers, pauses on touch, hidden when empty, ignores `javascript:` links; Shop shows "Showing 20 of N" and Load more appends; changing a filter resets to page 1 and a late stale response is ignored; failed load-more keeps items and shows Retry; brand list comes from the whole-category endpoint.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 8: Product screen and Book shop visit

**Files:**
- Create: `app/(public)/product/[slug].tsx`, `src/components/{ImageGallery,BookVisitSheet,StickyActionBar}.tsx`; tests.

**Interfaces:**
- Consumes: `POST /api/bookings`, `normalizePhone`. Produces: Product screen (swipeable image gallery, price/MRP/% off, description/specs as returned, sticky bottom bar with "Book shop visit", Call, WhatsApp; safe-area padding). `BookVisitSheet({product, visible, onClose})`: name (required, <=80) + mobile; on submit sends `{name, phone: normalized, product_id, note?}` as the backend expects; success state with WhatsApp/Call; busy state prevents double submit; scrolls above the keyboard.

- [ ] **Step 1:** Failing tests: phone inputs `+91 98765 43210`, `098765 43210`, `9876543210` all submit `9876543210`; `12345`, `5876543210`, Arabic-Indic digits show a clear message and do not call the API; double tap submits once; server 422 text shown; success view shown; sheet closes on back.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 9: About, Contact, staff entry

**Files:**
- Create: `app/(public)/about.tsx`, `app/(public)/contact.tsx`, `src/components/OwnerCard.tsx`; tests.

**Interfaces:**
- Produces: About = about text section, then "Meet the Owner" heading and a large owner card (4:5 photo up to 320dp wide, name, role badge, message, Call and WhatsApp buttons 52dp; large initials fallback; hidden when no owner); Contact = address, hours, phone, WhatsApp, map link, "Book shop visit" button; both end with a "Staff login" row navigating to `/admin/login`.

- [ ] **Step 1:** Failing tests: owner card renders with photo, with initials fallback, hidden when owner empty; Contact links are built from the profile; Staff login row navigates.
- [ ] **Step 2:** Implement; Run (pass). Commit. **Milestone 1 ends here: run the app in web preview and Expo (if possible), controller review of Tasks 1–9.**

### Task 10: Staff login, session, admin shell

**Files:**
- Create: `app/admin/_layout.tsx` (auth guard + tabs), `app/admin/login.tsx`, `src/auth/RequireRole.tsx`, `src/admin/MoreSheet.tsx`; tests.

**Interfaces:**
- Consumes: `AuthContext`. Produces: Login (email, password, busy state, readable errors, 429 message), guard redirecting unauthenticated users to login and `user`-role/unauthorised to "Not allowed"; admin bottom tabs Dashboard, Bookings, Customers, Invoices + More sheet (Products, Offers, Stock, Employees [admin only], Shop profile [admin only], Exit to shop, Logout); session restore on app start with a Retry screen on network error (`restoreFailed`); logout clears tokens.

- [ ] **Step 1:** Failing tests: employee More sheet lacks Employees and Shop profile; unauthenticated navigation redirects to login; wrong password shows message; restore with network error shows Retry and keeps token; 401 on restore clears it; "Exit to shop" returns to public tabs.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 11: Dashboard and Bookings (+ mock routes)

**Files:**
- Create: `app/admin/index.tsx`, `app/admin/bookings.tsx`, `src/mock/routes/{dashboard,bookings}.ts`; tests.

**Interfaces:**
- Consumes: backend `dashboard.py`, `bookings.py` (IST today/month, status flow, `product_name` on bookings, PATCH status). Produces: dashboard cards (today's/this month's bookings, customers with dues + total dues, this month stock-in, invoices this month) and latest 5 bookings; bookings list (status filter chips, paged, call/WhatsApp buttons on each, status change with busy state). Mock routes for these (`staff`/`admin` roles).

- [ ] **Step 1:** Failing tests: dashboard numbers match seeded mock data and IST boundary (month start at 18:30 UTC rollover); bookings filter + paging; status change updates the row locally; employee allowed, anonymous 401.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 12: Products and Offers admin (+ photos, mock routes)

**Files:**
- Create: `app/admin/products/{index,[id]}.tsx`, `app/admin/offers/{index,[id]}.tsx`, `src/components/PhotoPicker.tsx`, `src/mock/routes/{products,offers}.ts`; tests.

**Interfaces:**
- Consumes: backend admin product/offer routers. Produces: product list (search `q`, paged, hidden/featured badges), product form (name, category, brand, price, MRP, description, featured/hidden, multi-photo via `expo-image-picker` camera or gallery with preview/remove; edit sends PATCH after first save so retries never duplicate), delete (admin only, confirm); offers list with active toggle, Up/Down reorder, delete (admin only), form (title <=80, image, link validated `/path` or http(s), dates, active). Mock stores picked images as local URIs until reload; mock enforces roles (employee delete -> 403) and offer date/IST rules.

- [ ] **Step 1:** Failing tests: employee sees no delete buttons and mock 403s a forced delete; product form retry after a failed photo upload does not create a second product; offer link `javascript:alert(1)` rejected client-side and by mock; reorder moves item; price regex rejects `1,000` and `₹500` with a readable message.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 13: Customers and dues (+ mock routes)

**Files:**
- Create: `app/admin/customers/{index,[id]}.tsx`, `src/mock/routes/customers.ts`; tests.

**Interfaces:**
- Consumes: backend `customers.py` (phone normalised, dues `NUMERIC(12,2)` as string, clamp at 0, delete admin-only with RESTRICT when invoices exist). Produces: list (search, paged, sorted by highest dues, tap-to-call), form (name, phone, address, dues), "Received payment" action subtracting an amount (clamped), edit sends only changed fields (no lost-update of dues).

- [ ] **Step 1:** Failing tests: edit that changes only the address sends only `address`; received payment larger than dues clamps to 0; duplicate/invalid phone message; employee cannot delete; deleting a customer that has invoices shows the 409 message.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 14: Stock-in log and report (+ mock routes)

**Files:**
- Create: `app/admin/stock.tsx`, `src/mock/routes/stock.ts`; tests.

**Interfaces:**
- Consumes: backend `stock.py` (entries, day/week/month report with whole-period totals, week = Monday–Sunday IST). Produces: entry list (paged) + add/edit entry form (item/product search-as-you-type picker debounced 250ms, qty, unit cost, date default `todayIST()`, supplier/note), edit/delete admin only, report tab with Day/Week/Month toggle and totals covering the whole period (not the loaded page).

- [ ] **Step 1:** Failing tests: report totals include entries beyond the first page; week range Monday–Sunday around a Sunday 23:30 IST boundary; editing an entry keeps the loaded pages; product picker ignores stale search responses.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 15: Invoices (+ mock routes, PDF, share)

**Files:**
- Create: `app/admin/invoices/{index,new,[id]}.tsx`, `src/mock/routes/invoices.ts`, `src/mock/pdf.ts`, `src/admin/invoiceTypes.ts`; tests.

**Interfaces:**
- Consumes: `invoiceMath`, backend `invoices.py`/`invoice_math.py`/`pdf.py`. Produces: list (status chips All/Active/Cancelled, search, date range with from<=to check, paged); new-invoice form: customer picker (debounced search, inline quick-create name+phone), date default `todayIST()`, line items (description, qty 1..100000, price "excl. GST" label, GST select 0/5/12/18/28, product prefill with hint "Catalog price may already include GST" when a picked product has GST>0), discount, paid, checkbox "Add unpaid balance to customer's dues", live totals panel in order Subtotal, GST, Discount (after tax), Total, Paid, Balance with over-discount warning (total clamped at 0), validation parity with backend (zero items, price regex, amount cap 9,999,999,999.99, discount <= subtotal+tax, paid <= total), double-submit guard, navigate to detail on success. Detail: full view, Download/Share PDF via `download()` then `expo-sharing` (web preview: open blob in a new tab), admin-only Cancel with confirm (reverses dues it added; message says so). Mock: invoice numbers `INV-0001…`, math via `invoiceMath`, cancel idempotency (second cancel 409), dues add/reverse with clamp, `mock/pdf.ts` generates a valid minimal PDF with invoice number, lines, GST, discount, total; title "TAX INVOICE" only if shop GSTIN set else "INVOICE".

- [ ] **Step 1:** Failing tests: totals match backend examples (2×500@18 → 1180.00; 0.05@50% → tax 0.03); `₹500`, `1,000`, `1.234`, a 400-digit quantity and a quantity of `100001` give readable errors and never throw; paid above total blocked; submit posts the expected body and navigates; double tap posts once; employee has no Cancel; second cancel shows 409 message; share falls back gracefully when sharing is unavailable; the PDF file starts with `%PDF`.
- [ ] **Step 2:** Implement; Run (pass). Commit.

### Task 16: Employees and Shop profile admin (+ mock routes)

**Files:**
- Create: `app/admin/employees.tsx`, `app/admin/shop-profile.tsx`, `src/mock/routes/{employees,shopProfile}.ts`; tests.

**Interfaces:**
- Consumes: backend `employees.py`, `shop_profile.py`. Produces: employees (admin only): list, create (name, email, password >= 8), edit, reset password, activate/deactivate with last-admin and self-deactivate guards (mock returns 400 like backend); shop profile (admin only): shop name, tagline, phone, WhatsApp (phone-normalised), address, hours, map URL (http(s)), about text, owner name/role/message, owner photo upload/remove. Mock: deactivation makes that user's tokens fail (401) and `token_version` semantics (reset-password invalidates old refresh).

- [ ] **Step 1:** Failing tests: employee role cannot open either screen (redirect) and mock 403s direct calls; self-deactivate and last-admin blocked; owner photo replace updates About; invalid map URL (`javascript:`) rejected.
- [ ] **Step 2:** Implement; Run (pass). Commit. **Milestone 2 ends here.**

### Task 17: README, QA checklist, real-backend switch, final checks

**Files:**
- Modify: `README.md`; Create: `docs/real-backend-checklist.md`, `docs/manual-qa.md`.

- [ ] **Step 1:** README: Android quick start (install Expo Go from Play Store; `npx expo start` on same Wi-Fi, or `npx expo start --tunnel` when the network blocks devices; USB: enable Developer options + USB debugging, `adb reverse` or `npx expo start --android`), desktop preview (`npm run web`), demo logins, how to switch to the real backend (`.env` `EXPO_PUBLIC_API_URL=https://…`, restart with `-c`; Android release builds need HTTPS), build an installable APK with EAS (`eas build -p android --profile preview`).
- [ ] **Step 2:** `real-backend-checklist.md`: ordered smoke checks against the deployed backend (login, refresh after 30 min, public lists/paging header exposed, booking, product create with photo, invoice create/PDF/cancel, roles, `Retry` offline behaviour); `manual-qa.md`: per-screen phone checklist at small/large Android sizes incl. back button, keyboard, safe area, rotation.
- [ ] **Step 3:** Run full `npm test`, `npx tsc --noEmit`, `npx expo export --platform web`; commit.
