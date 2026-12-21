import { describe, expect, it } from "vitest";

import { DEV_PORT, nativeEnv, parseArgs, SERVER_ORIGINS } from "./native.mjs";

const POWERSYNC = "https://fictional.powersync.journeyapps.com";

describe("native build", () => {
  it("reads the platform, the server (dev by default) and the port", () => {
    expect(parseArgs(["ios"])).toEqual({ platform: "ios", server: "dev" });
    expect(parseArgs(["android", "--server", "staging", "--port", "5200"])).toEqual({
      platform: "android",
      server: "staging",
      port: 5200,
    });
  });

  it("refuses an unknown platform, server or option", () => {
    expect(() => parseArgs([])).toThrow("usage");
    expect(() => parseArgs(["web"])).toThrow("usage");
    expect(() => parseArgs(["ios", "--server", "prod"])).toThrow("--server prod");
    expect(() => parseArgs(["ios", "--server"])).toThrow("--server");
    expect(() => parseArgs(["ios", "--release"])).toThrow("--release");
  });

  it("points a dev build at this Mac as each simulator sees it, with APP_ENV unset", () => {
    const ios = nativeEnv({ platform: "ios", server: "dev" }, { APP_ENV: "staging" });
    expect(ios).toMatchObject({
      BUILD_TARGET: "native",
      // capacitor.config.ts lets only this build call plain http (Android's mixed content).
      NATIVE_SERVER: "dev",
      VITE_API_ORIGIN: `http://localhost:${DEV_PORT}`,
      VITE_POWERSYNC_URL: "http://localhost:8080",
    });
    expect(ios).not.toHaveProperty("APP_ENV");
    // A loop's ports (WEB_PORT, its stack's PowerSync); --port wins.
    const loop = { WEB_PORT: "6173", VITE_POWERSYNC_URL: "http://127.0.0.1:8183" };
    expect(nativeEnv({ platform: "android", server: "dev" }, loop)).toMatchObject({
      VITE_API_ORIGIN: "http://10.0.2.2:6173",
      VITE_POWERSYNC_URL: "http://10.0.2.2:8183",
    });
    expect(nativeEnv({ platform: "ios", server: "dev", port: 5200 }, loop)).toMatchObject({
      VITE_API_ORIGIN: "http://localhost:5200",
      VITE_POWERSYNC_URL: "http://localhost:8183",
    });
  });

  it("sets the origin and APP_ENV from a deployed server (production for store builds, B-564)", () => {
    for (const server of /** @type {const} */ (["staging", "production"])) {
      expect(nativeEnv({ platform: "ios", server }, { VITE_POWERSYNC_URL: POWERSYNC })).toMatchObject({
        BUILD_TARGET: "native",
        VITE_API_ORIGIN: SERVER_ORIGINS[server],
        VITE_POWERSYNC_URL: POWERSYNC,
        APP_ENV: server,
        NATIVE_SERVER: server,
      });
    }
    expect(SERVER_ORIGINS.production).toBe("https://caretook.com");
  });

  it("refuses a deployed server without that instance's https PowerSync URL", () => {
    expect(() => nativeEnv({ platform: "ios", server: "production" }, {})).toThrow("VITE_POWERSYNC_URL");
    expect(() =>
      nativeEnv({ platform: "ios", server: "staging" }, { VITE_POWERSYNC_URL: "http://localhost:8080" }),
    ).toThrow("VITE_POWERSYNC_URL");
  });
});
