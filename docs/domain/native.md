# Native app

The native app's code: `apps/web/app/lib/native/`, the one place that knows the app runs in Capacitor. Building, running and the store consoles are [ops/native-apps.md](../../ops/native-apps.md). An orchestrator folds a landing's lasting decisions for this area in here.

## Platform (`platform.ts`)

- `isNativeApp()`, `nativePlatform()`: from Capacitor's global, so the web never loads a plugin. Screens call this module, never a plugin.
- **Off-site links** open in the system browser (`openExternal`, `installNativeLinks`: http(s) anchors to another host; blob and download links stay); a file is saved by writing it to the cache's `shared/` folder (one file at a time, a display name made one safe file name) and opening the share sheet (`saveFile`; a cancel is no error); every device wipe (`forgetUserData`) empties the folder (`forgetSharedFiles`). The web keeps its new tab and download.
- **No print in the app** (`canPrint()`): WKWebView's `window.print` does nothing, so print buttons hide; the share sheet's PDF covers it.
- `onResume`, `onPause`, `onAppLink`: the app's lifecycle and the links that open it; the web follows `visibilitychange`.
- The top safe area pads the header (`env(safe-area-inset-top)`; `--app-header-h`).

## Sign-in

Email code, link and password work as on the web, against whichever server the build names. How it differs (the auth side is [auth](auth.md)):

- **The session is a bearer token**, never a cookie: the client sends it and keeps each `set-auth-token` (`createCaretookAuthClient`'s `tokens`; `lib/native/tokenStore.ts`: the Keychain or Keystore through `capacitor-secure-storage-plugin`); `/rpc` sends it too (`lib/core/rpc.ts`). Sign-out forgets it only once the server has ended the session, so an offline sign-out finishes later.
- **CORS:** `/api/auth` answers the app's origins itself (`packages/auth/src/host.ts`'s `withAuthCors`, only with `NATIVE_APP_ORIGINS=1`), exposing `set-auth-token`; it allows `x-caretook-user` (sign-out names its user). The dev server leaves CORS to the app (`server.cors: false` in `vite.config.ts`).
- **Passkeys hand back** (`packages/auth/src/nativeHandback.ts`, `lib/native/passkeyHandback.ts`; PKCE's shape and hash: `@caretook/auth/pkce`), since the app's origin can't use them. The app opens `/native/passkey?challenge=` (web only) with a PKCE S256 challenge and keeps the verifier. The page signs in with a passkey; `POST /api/auth/native-handback/mint` (its session) keeps a one-time code bound to the challenge for 3 minutes, and the page sends the code back. The app's `POST /api/auth/native-handback/redeem` (code, verifier) consumes the code, checks the verifier and answers with the page's session as a bearer token.
  - **The code goes to our app only** (`handbackReturnUrl`): anyone can lure a person to the page with a challenge of their own, so PKCE alone doesn't stop another app that catches the code. **iPhone:** Apple's sign-in window (`ios/App/App/PasskeySession.swift`, iOS 17.4 or later, its own cookies), which hands `https://<our origin>/native/return?code=` only to the app tied to the domain (`webcredentials` in the entitlements and the AASA file). Older iPhones get no passkey button. **Android:** the system browser and an `intent://` link naming our package. **Never the custom scheme on an https page:** any app can claim it; it serves an iPhone on a dev server only. A server nonce wouldn't help: whoever lures can ask for one too.
  - `/native/return` is a page as well, for a browser that isn't Apple's window: it says to go back to the app and leaves the code alone.
  - Not Better Auth's `oneTimeToken` plugin: it binds no challenge.
  - Mint needs a full session, so two-factor's gate is already behind it.
- **Two-factor** after a code or password: the plugin's challenge is a cookie, which can't cross to the API, so `withAuthCors` carries it in `x-caretook-two-factor` both ways (that cookie only, allowed origins only) and the native client sends it back for the run.
- **Universal links and App Links** open `/app`, `/invite/…` and `/join` in the app (`APP_LINK_PATHS` in `lib/native/appLinks.ts`, the one list; the AASA file reads it, a test holds the Android manifest to it). The site serves `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` from `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` (both or neither; else 404: `routes/web/wellKnown.ts`), so they need a deployed site.

## Device copy

- **PowerSync's native SDK** (`@powersync/capacitor`, beta, on `@capacitor-community/sqlite`): the phone's SQLite, not the browser's. `lib/sync/client.ts` loads its class only in the native build (the web's bundle never carries it); same schema, same file name, same owner rules.
- **No page locks:** the app is one page, so none of the web's lock work runs there (`releaseSyncLocksWhenCached`, `watchSyncLocks`, the file's turn, `watchFileLocked`, the sync turn and its guards).
- **The background** (`watchApp`, in place of the sync turn): the connection is made anew as the app comes back (`onResume`), and what waits to upload is sent as it goes (`onPause`; iOS gives a few seconds). No background sync.
- **Android's adapter returns rows only for a statement starting `select`** through `execute`; reads go through `getAll` (Drizzle's `all`, `useLiveQuery`, the `WITH RECURSIVE` reads) or start with `select`. Keep it so.
- **Not encrypted** until PowerSync's native SDK encrypts (`iosIsEncryption`/`androidIsEncryption` off in `capacitor.config.ts`; B-145 stays open). So on iOS the file is in `Library/CapacitorDatabase` (`iosDatabaseLocation`), which the plugin excludes from iCloud backup, not `Documents` (its default, backed up); the Android project keeps it out of Auto Backup too.

## Push

- **`lib/native/push.ts`** (`@capacitor/push-notifications`, native build only): an iPhone's token is Apple's own (no Firebase on iOS; `AppDelegate.swift` hands it to the plugin), lower-cased, with its APNs host from the build (`VITE_APNS_ENVIRONMENT=production` in a release, else `sandbox`); an Android phone's is FCM's and needs `google-services.json` (git-ignored; without it registering crashes the app: a release build refuses, a local one needs it to try push). Permission is asked only when a member turns reminders on ("Also notify me on this device", `useReminderPush`); a tap opens the push's `/app` path (`onPushTap`, in `useAppLinks`). While reminders are on (`pushMark.ts`, a mark, never the token) the app saves its token again at start and whenever it changes (`keepPushToken`), and every device wipe gives it up (`endNativePush`), offline too (Android's token may last until it is back online). Server side: [notifications](notifications.md).
