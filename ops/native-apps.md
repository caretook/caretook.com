# The native apps: building, running and the console steps

How the iPhone and Android apps are built, run on simulators and a phone, and set up in Apple's and Google's consoles (topic store-apps). The apps are Capacitor 9 wrapped around the native build (`BUILD_TARGET=native`, a static SPA in `apps/web/build/native/client`); the projects live in `apps/web/ios/` and `apps/web/android/`, the config in `apps/web/capacitor.config.ts`.

- **Bundle id:** `com.caretook.app` on both (permanent once an app record exists).
- **No secret goes in this folder or the repo**: signing keys, the APNs key and Firebase's service account stay in the owner's keychain, password manager or the deploy's secrets. Values here are placeholders: `<…>`.

## What this Mac needs

| Tool           | Version                                                  | Why                                             |
| -------------- | -------------------------------------------------------- | ----------------------------------------------- |
| Xcode          | 26 or later, signed in to the team (Settings → Accounts) | the iOS project, simulators, a phone by cable   |
| CocoaPods      | not needed                                               | the iOS project uses Swift Package Manager      |
| Android Studio | current (2025.x or later; it bundles JDK 21)             | Capacitor 9 needs JDK 21, Android SDK 37, AGP 9 |
| Android SDK    | platform 37, build-tools, an emulator image (API 30+)    | installed from Android Studio's SDK Manager     |

Gradle finds the JDK through `JAVA_HOME`; with Android Studio's bundled one: `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`.

## Building

`pnpm native:ios` and `pnpm native:android` (root `package.json`, `scripts/build/native.mjs`) build the native SPA and copy it into the project (`cap sync`):

- `--server dev` (the default for a local run): the API is a dev server on this Mac. iOS simulators reach it at `http://localhost:<port>`, the Android emulator at `http://10.0.2.2:<port>`; `APP_ENV` is unset, which a native build's feature flags read as production (`lib/app-shell/flags.ts`), so unfinished features stay hidden, as in a store build. The dev server needs `NATIVE_APP_ORIGINS=1` (in `apps/web/.env`) to accept the app's origins.
- `--server staging`: the API is `https://staging.caretook.com`, `APP_ENV=staging` (test tracks; testers use fictional groups only).
- `--server production`: `https://caretook.com`, `APP_ENV=production`, so unfinished features stay hidden (store builds).

Then open the project: `pnpm --filter @caretook/web exec cap open ios` (Xcode) or `cap open android` (Android Studio), pick a simulator or the phone, and run.

## Sign-in in the app

Email code, link and password work as on the web, against whichever server the build names. How it differs (store-apps; the auth side is [auth](../docs/domain/auth.md)):

- **The session is a bearer token**, never a cookie: the client sends it and keeps each `set-auth-token` (`createCaretookAuthClient`'s `tokens`; `lib/native/tokenStore.ts`: the Keychain or Keystore through `capacitor-secure-storage-plugin`); `/rpc` sends it too (`lib/core/rpc.ts`). Sign-out forgets it only once the server has ended the session, so an offline sign-out finishes later.
- **CORS:** `/api/auth` answers the app's origins itself (`packages/auth/src/host.ts`'s `withAuthCors`, only with `NATIVE_APP_ORIGINS=1`), exposing `set-auth-token`. The dev server leaves CORS to the app (`server.cors: false` in `vite.config.ts`).
- **Passkeys hand back** (`packages/auth/src/nativeHandback.ts`), since the app's origin can't use them. The app opens `/native/passkey?challenge=` (web only) in the system browser with a PKCE S256 challenge and keeps the verifier. The page signs in with a passkey; `POST /api/auth/native-handback/mint` (its session) keeps a one-time code bound to the challenge for 3 minutes, and the page sends the app `com.caretook.app://native/return?code=`. The app's `POST /api/auth/native-handback/redeem` (code, verifier) consumes the code, checks the verifier and answers with the page's session as a bearer token.
  - A custom scheme, not a universal link: iOS opens no universal link from a page on its own domain. The verifier makes a code another app catches useless. Not Better Auth's `oneTimeToken` plugin: it binds no challenge.
  - Mint needs a full session, so two-factor's gate is already behind it. It works on a simulator against the dev server (its passkeys are `localhost`'s).
- **Universal links and App Links** open `/app`, `/invite/…` and `/join` in the app (`lib/native/appLinks.ts`). The site serves `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` from `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` (both or neither; else 404: `routes/web/wellKnown.ts`), so they need a deployed site.

## Running on a phone by cable

- **iPhone:** in Xcode, the App target → Signing & Capabilities → Team: the Caretook team (hand-off a). Plug in the phone, trust the Mac, turn on Developer Mode (Settings → Privacy & Security), pick it in Xcode's device menu and run. A development build signs with the team's development certificate; Associated Domains (universal links) need the team's App ID, not a free personal team.
- **Android:** turn on Developer options and USB debugging, plug in, accept the Mac's key, pick the phone in Android Studio and run. A debug build signs with `~/.android/debug.keystore`.

## Hand-off a: before wave 1's sign-in checks

1. **Android Studio:** update to the current release (Settings → Check for updates, or a fresh download from developer.android.com). Then SDK Manager: Android SDK Platform 37, and in SDK Tools the Command-line Tools (latest) and Emulator. Device Manager: create a Pixel with a current system image.
2. **Apple Developer** (developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → +):
   - an **App ID** `com.caretook.app`, description "Caretook", with **Associated Domains** and **Push Notifications** ticked;
   - the **Team ID** (Membership details, ten characters): it goes into `APPLE_TEAM_ID` and the Xcode project;
   - Xcode → Settings → Accounts: signed in with the Apple ID on that team.
3. **Android signing fingerprints** for App Links: the debug key's SHA-256 (`keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`, the `SHA256:` line). The upload key (Play) comes in wave 2.

## Hand-off b: once wave 1 lands

A staging cut and deploy carrying the sign-in server changes, with these set on staging:

| Variable              | Value                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| `NATIVE_APP_ORIGINS`  | `1`                                                                        |
| `APPLE_TEAM_ID`       | the Team ID from hand-off a                                                |
| `ANDROID_CERT_SHA256` | the SHA-256 fingerprints (colon-separated hex), comma-separated if several |

Universal links and App Links need a real https domain serving `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` (each a 404 until both variables are set), so the phone build is tried against staging, not the dev server.
