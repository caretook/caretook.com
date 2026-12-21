import type { CapacitorConfig } from "@capacitor/cli";

// The native apps (store-apps): Capacitor wraps the static native build
// (`BUILD_TARGET=native`, build/native/client). The WebView origins must stay
// `capacitor://localhost` (iOS) and `https://localhost` (Android): the server
// trusts exactly those (NATIVE_APP_ORIGINS in packages/auth/src/host.ts).
// Build and run: scripts/build/native.mjs, ops/native-apps.md.
const config: CapacitorConfig = {
  appId: "com.caretook.app",
  appName: "Caretook",
  webDir: "build/native/client",
  ios: {
    scheme: "capacitor",
    contentInset: "never",
    // Swipe from the edge to go back (and forward) through history.
    allowsBackForwardNavigationGestures: true,
  },
  android: {
    // Gradle's own output only; the release build signs it (ops/native-apps.md).
    buildOptions: { releaseType: "AAB" },
  },
  server: { androidScheme: "https", hostname: "localhost" },
  plugins: {
    PushNotifications: { presentationOptions: ["alert", "sound"] },
    CapacitorSQLite: {
      iosIsEncryption: false,
      androidIsEncryption: false,
    },
  },
};

export default config;
