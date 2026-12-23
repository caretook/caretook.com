/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the web server, for the native app. Empty on the web (same origin). */
  readonly VITE_API_ORIGIN?: string;
  /** The native app's APNs host: `production` in a release build (TestFlight, the store), else unset (sandbox). */
  readonly VITE_APNS_ENVIRONMENT?: string;
  /** A trial build's commit, shown in the scan's window and on the label check; unset in every other build. */
  readonly VITE_SCAN_BUILD?: string;
  /** The deploy target (`staging` | `production`), baked in at build; unset in dev, tests and check builds. */
  readonly APP_ENV?: string;
  /** Is this the demo build (`APP_ENV` is `demo`)? A literal the build folds (vite.config.ts's `demoStart`). */
  readonly DEMO_BUILD: boolean;
  /** The build target (`web` | `native`), from build-target.ts (vite.config.ts's `define`). */
  readonly BUILD_TARGET: "web" | "native";
  /** The build's short commit id, or `dev` (vite.config.ts's `define`). Only entry.server.tsx reads it. */
  readonly APP_VERSION: string;
  /** `SUPPORT_PAYMENT_LINK` as the build saw it, or empty (vite.config.ts's `define`). Server code only. */
  readonly BUILD_SUPPORT_LINK: string;
  /** Component tests only: the time of day their clock starts at, `HH:MM` (default 12:00; test/setup.ts). */
  readonly VITE_TEST_CLOCK?: string;
}
