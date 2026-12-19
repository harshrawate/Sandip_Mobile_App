# Sandip Mobile (React Native / Expo)

Mobile app for Sandip Mobile shop. Runs on demo data until `EXPO_PUBLIC_API_URL` is set.

## Install
```
npm install
cp .env.example .env   # leave EXPO_PUBLIC_API_URL blank for demo data
```

## Desktop preview
```
npm run web
```

## Android phone (Expo Go)
```
npm run android          # or: npm start, scan QR with Expo Go
npx expo start --tunnel  # when LAN is blocked (e.g. phone hotspot)
```

## Android phone over USB (adb)
1. Enable Developer options and USB debugging on the phone.
2. Connect via USB, accept the prompt, check `adb devices` lists the phone.
3. `npm run android`.

## Android emulator (Android Studio)
Create a virtual device in Device Manager, start it, then `npm run android`.

## Build an APK (EAS)
```
npm i -g eas-cli
eas login
eas build -p android --profile preview   # installable APK
```
`production` profile builds an app bundle.

## Scripts
`npm test`, `npm run typecheck`, `npm run web`, `npm run android`.

## TODO (later tasks)
- Backend URL wiring and demo-data mock client
- Screens, auth, admin features
- Release signing and store listing
