# Sandip Mobile (React Native / Expo)

Android app for the Sandip Mobile shop. Customers browse products and offers and book a shop visit. Staff log in to manage the shop (products, offers, bookings, customers and dues, stock, invoices, employees, shop profile).

Until a backend address is set, the app runs in **demo mode** (see below).

## 1. First-time setup

You need Node.js (LTS) installed.

```
npm install
cp .env.example .env
```

Leave `EXPO_PUBLIC_API_URL=` blank in `.env` for demo data.

## 2. Try it on an Android phone (easiest)

1. Install **Expo Go** from the Play Store.
2. On the computer run `npx expo start`.
3. Phone and computer must be on the **same Wi-Fi**. Scan the QR code with Expo Go.

If the app does not load (some Wi-Fi and phone hotspots stop devices from talking to each other), use the tunnel instead:

```
npx expo start --tunnel
```

## 3. Phone over USB

1. On the phone: Settings, About phone, tap Build number 7 times. Then Developer options, turn on **USB debugging**.
2. Plug the phone in and accept the prompt on the phone.
3. Check `adb devices` lists the phone.
4. Run `npx expo start --android`.

If the phone cannot reach the computer, run `adb reverse tcp:8081 tcp:8081` first.

## 4. Android emulator

1. Install Android Studio. Open Device Manager and create a virtual device (AVD).
2. Start the device.
3. Run `npx expo start --android`.

## 5. Preview on the computer

```
npm run web
```

Opens in the browser. Handy for a quick look. Camera, gallery and PDF sharing only work properly on a real phone.

## Demo mode

When `EXPO_PUBLIC_API_URL` is blank, the app uses dummy data kept in memory. Nothing is saved: reload or restart the app and everything resets. A small **Demo** chip shows on screen while this is on.

Demo logins (open the staff area at `/admin/login`, or use the staff login link in the app):

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@demo.local | admin12345 |
| Staff (employee) | staff@demo.local | staff12345 |

## Who can do what

- **Customers** need no account. They browse, search, view offers and book a shop visit.
- **Staff (employee)** log in and see the dashboard, bookings, products, offers, customers and dues, stock and invoices.
- **Admin** can do everything staff can, plus cancel invoices, manage employees and edit the shop profile. The server enforces this; the app only hides what you cannot use.

## Use the real backend

1. Open `.env` and set the address of the deployed backend:
   ```
   EXPO_PUBLIC_API_URL=https://your-backend.example.com
   ```
2. Restart with a cleared cache: `npx expo start -c`.
3. The Demo chip disappears when the real backend is in use.

Notes:
- Android release builds (the APK) need an **https** address. Plain `http` only works in development.
- Backend running on your own computer:
  - Emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`
  - USB phone: `EXPO_PUBLIC_API_URL=http://localhost:8000` and run `adb reverse tcp:8000 tcp:8000`
- The browser preview (`npm run web`) needs the backend to allow it in CORS (add the preview address, e.g. `http://localhost:8081`, to the backend's allowed origins), and to expose the `X-Total-Count` header.
- The address is built into the app at start-up. Change `.env`, then restart with `-c`.

After switching, walk through `docs/real-backend-checklist.md`.

## Build an installable APK (EAS)

You need a free Expo account.

```
npm i -g eas-cli
eas login
eas build -p android --profile preview
```

When the build finishes, EAS gives a link and QR code to download the APK. Set `EXPO_PUBLIC_API_URL` first (EAS secret or `env` in `eas.json`) if the APK should talk to the real backend; otherwise it ships in demo mode. The `production` profile builds an app bundle for the Play Store.

## Checks

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automated tests |
| `npm run typecheck` | Checks types |
| `npx expo export --platform web` | Test web build (output goes to git-ignored `dist/`) |

## More docs

- `docs/manual-qa.md`: screen-by-screen checklist to run on a real phone.
- `docs/real-backend-checklist.md`: smoke checks against the deployed backend, and known differences between demo and real.
- `project.md`: living overview, decisions and status.
