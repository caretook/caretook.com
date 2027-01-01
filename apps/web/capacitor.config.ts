import type { CapacitorConfig } from "@capacitor/cli";

// The native apps: Capacitor wraps the static native build
// (`BUILD_TARGET=native`, build/native/client). The WebView origins must stay
// `capacitor://localhost` (iOS) and `https://localhost` (Android): the server
// trusts exactly those (NATIVE_APP_ORIGINS in packages/auth/src/host.ts).
// Build and run: scripts/build/native.mjs, ops/native-apps.md.
const config: CapacitorConfig = {
  appId: "com.caretook.app",
  appName: "Caretook",
  webDir: "build/native/client",
  // Capacitor would print each plugin answer to the phone's log, a scanned label's text too.
  loggingBehavior: "none",
  ios: {
    scheme: "capacitor",
    // The edge swipes through history are set on the WebView (ios/App/App/CapacitorView.swift).
    contentInset: "never",
  },
  android: {
    // Only a build against the dev server on this Mac (`--server dev`, scripts/build/native.mjs):
    // the app's https://localhost page calls its plain http. Any other build stays https only.
    allowMixedContent: process.env.NATIVE_SERVER === "dev",
    // Gradle's own output only; the release build signs it (ops/native-apps.md).
    buildOptions: { releaseType: "AAB" },
    // The oldest web view the build runs in: Vite's own target (chrome111) and Tailwind's floor alike. An older one
    // gets `errorPath`'s page, never a blank one.
    minWebViewVersion: 111,
  },
  server: {
    androidScheme: "https",
    hostname: "localhost",
    // Android's alone: its words are of the web view, and an iPhone would show it for any load that was cut short.
    ...(process.env.NATIVE_PLATFORM === "android" && { errorPath: "app-cannot-open.html" }),
  },
  plugins: {
    PushNotifications: { presentationOptions: ["alert", "sound"] },
    CapacitorSQLite: {
      // The device copy (PowerSync's native SDK) in Library, which the plugin excludes from
      // iCloud backup, not Documents (its default, backed up): it isn't encrypted yet (B-145).
      iosDatabaseLocation: "Library/CapacitorDatabase",
      iosIsEncryption: false,
      androidIsEncryption: false,
    },
  },
};

export default config;
