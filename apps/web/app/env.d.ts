/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the web server, for the native app. Empty on the web (same origin). */
  readonly VITE_API_ORIGIN?: string;
  /** The deploy target (`staging` | `production`), baked in at build; unset in dev, tests and check builds. */
  readonly APP_ENV?: string;
  /** The build target (`web` | `native`), from build-target.ts (vite.config.ts's `define`). */
  readonly BUILD_TARGET: "web" | "native";
  /** The build's short commit id, or `dev` (vite.config.ts's `define`). Only `reportDetails.ts` reads it. */
  readonly APP_VERSION: string;
  /** Component tests only: the time of day their clock starts at, `HH:MM` (default 12:00; test/setup.ts). */
  readonly VITE_TEST_CLOCK?: string;
}
