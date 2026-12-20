# Sandip Mobile App — project.md (React Native)

This file is the living overview of the app. Keep it updated whenever features, structure, commands or decisions
change. A matching file exists in the web/backend repo (`D:/webdev/SandipMobile/project.md`); update both when
something affects both (for example an API change).

## What this is

A React Native (Expo) Android-first app with the same functionality as the Sandip Mobile website: a public shop (browse, search, offers,
"Book shop visit") and a staff admin area (dashboard, products, offers, bookings, customers + dues, stock, invoices, employees, shop profile).
It uses the same FastAPI backend. Until the backend is deployed it runs on built-in dummy data.

Repos: this repo (GitHub harshrawate/Sandip_Mobile_App, nothing pushed yet) and the web/backend repo (harshrawate/Sandip_Mobile).

## Docs

- Design: `docs/superpowers/specs/2026-12-19-sandip-mobile-app-design.md`
- Plan (17 tasks, 2 milestones): `docs/superpowers/plans/2026-12-19-sandip-mobile-app.md`
- Source of truth for API shapes and business rules: the web repo (`backend/app/routers`, `frontend/src`).

## Key decisions

- One app for customers and staff; staff log in to reach admin screens (role gating is UX only, the server enforces roles).
- `ApiClient` interface with `MockClient` (default, dummy data) and `HttpClient` (when `EXPO_PUBLIC_API_URL` is set). Screens only use `getApi()`.
- Pure logic (money math, formatting, phone rules) is copied from the web frontend with its tests.
- No push notifications, no customer accounts, no online payment, no offline sync for now.
- Android package id `com.sandipmobile.app`; builds via EAS (APK `preview` profile) or Android Studio.

## Run

- Install: `npm install`. Tests: `npm test`. Types: `npm run typecheck`.
- Desktop preview: `npm run web`. Android Studio emulator: start a virtual device, then `npx expo start --android`.
- Real Android phone: USB debugging + `npx expo start --android`, or Expo Go with `npx expo start --tunnel` (works when the network blocks devices).
- Real backend on this laptop: set `EXPO_PUBLIC_API_URL` (emulator `http://10.0.2.2:8000`; USB phone `http://localhost:8000` after `adb reverse tcp:8000 tcp:8000`).
- Demo logins in mock mode: admin@demo.local / admin12345, staff@demo.local / staff12345.

## Current status

- Design and plan approved by the owner; building with subagent-driven development (one subagent per task, review after each).
- Milestone 1 (public app, Tasks 1-9) complete on mock data: scaffold, libs, API client + auth, mock backend, UI kit, Home, Shop + offers carousel, Product + Book shop visit, About + Contact. Milestone 2 (staff admin, Tasks 10-16): shell, dashboard, bookings, products and offers admin (with photos), customers and dues admin, stock-in log and report, invoices (create, PDF share, admin cancel), employees (add, edit, reset password, activate/deactivate; admin only) and shop profile (text fields, owner photo; admin only) done, so Milestone 2 is complete; Task 17 (README, `docs/real-backend-checklist.md`, `docs/manual-qa.md`) done.
- Home screen now mirrors the website Home (hero with Shop now / Book shop visit, search row, 3-across category tiles with emoji, 2-column Featured grid); Visit-the-shop buttons stack on narrow phones so "WhatsApp" never wraps.
- All 17 tasks done. Final whole-branch review done and its fix wave re-reviewed (416 tests, tsc clean). Next: owner approval to push (nothing pushed yet). Then run the manual QA on a phone and the real-backend checklist once the backend is deployed.

## Open items

- Owner: Android Studio is installed (SDK found at `%LOCALAPPDATA%/Android/Sdk`); create a virtual device before emulator testing.
- Owner: create an Expo account for EAS builds; deploy the backend (HTTPS) and give the URL when ready.
- Real shop details/logo/icon replace placeholders.
