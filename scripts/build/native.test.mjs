import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { buildNumber, buildWebPart, capSync, DEV_PORT, deviceReader, LABEL_CHECK_ID, labelCheckStep, nativeEnv, onlyBuild, parseArgs, releaseSteps, SERVER_ORIGINS, tryStep, xcodeMajor } from "./native.mjs";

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
  });

  it("puts the label check in no build that doesn't ask for it, and never in a release", () => {
    const stray = { LABEL_CHECK: "1" };
    expect(nativeEnv(parseArgs(["ios"]), stray)).not.toHaveProperty("LABEL_CHECK");
    expect(nativeEnv(parseArgs(["ios", "--label-check"]), {})).toMatchObject({ LABEL_CHECK: "1" });
    expect(() => parseArgs(["ios", "--label-check", "--release", "--server", "staging"])).toThrow("never a release");
    // An app of its own: the person's Caretook stays.
    for (const platform of ["ios", "android"])
      expect(labelCheckStep(platform, "/web/")[1].join(" ")).toContain(LABEL_CHECK_ID);
  });

  it("makes the whole app without the device reader only when told to, and knows when a build lacks it", () => {
    const reader = (xcode, ...args) => {
      const { lacks, refusal } = deviceReader(parseArgs(["ios", ...args]), xcode);
      return [lacks, refusal !== null];
    };
    const tried = ["--try", "--server", "staging"];
    expect(reader(27, ...tried)).toEqual([false, false]);
    expect(reader(26, ...tried)).toEqual([true, true]);
    expect(reader(26, ...tried, "--without-device-reader")).toEqual([true, false]);
    expect(reader(0, "--release", "--server", "production")).toEqual([true, true]);
    // The label check's recordings need none, and it says so at its end.
    expect(reader(26, "--label-check")).toEqual([true, false]);
    // Only Xcode's own run makes the app then.
    expect(reader(26)).toEqual([false, false]);
  });

  it("compiles the phone's model reading a picture by Xcode's version alone, in a release too", () => {
    const says = (stdout, status = 0) => xcodeMajor(() => ({ status, stdout }));
    expect(says("Xcode 27.2\nBuild version 18C5\n")).toBe(27);
    expect(says("Xcode 26.3\nBuild version 17C5\n")).toBe(26);
    // No Xcode here, or an answer that names none: as an old one.
    expect(says("", 1)).toBe(0);
    expect(says("xcode-select: error")).toBe(0);
    expect(xcodeMajor(() => ({ status: null }))).toBe(0);

    const conditions = (args) => args.filter((arg) => arg.startsWith("APP_SWIFT_CONDITIONS="));
    const release = (xcode) =>
      releaseSteps({ platform: "ios", number: 1, web: "/web/", env: {}, xcode }).map(([, args]) => conditions(args));
    expect(release(27)).toEqual([["APP_SWIFT_CONDITIONS=IMAGE_MODEL"], []]);
    expect(release(26)).toEqual([[], []]);
    expect(conditions(labelCheckStep("ios", "/web/", { xcode: 27 })[1])).toEqual([
      "APP_SWIFT_CONDITIONS=LABEL_CHECK IMAGE_MODEL NO_AGE_QUESTION",
    ]);
    // The label check alone never sets it, and never reaches a release.
    expect(conditions(labelCheckStep("ios", "/web/", { xcode: 26 })[1])).toEqual(["APP_SWIFT_CONDITIONS=LABEL_CHECK NO_AGE_QUESTION"]);
    expect(conditions(labelCheckStep("ios", "/web/")[1])).toEqual(["APP_SWIFT_CONDITIONS=LABEL_CHECK NO_AGE_QUESTION"]);
  });

  it("tells each build signed without the right to ask for an age never to ask, and no release", () => {
    const flagged = (args) => args.some((arg) => /^APP_SWIFT_CONDITIONS=.*\bNO_AGE_QUESTION\b/.test(arg));
    for (const [, args] of [labelCheckStep("ios", "/web/"), tryStep("/web/")]) {
      expect(args).toContain("APP_ENTITLEMENTS=App/ScanCheck.entitlements");
      expect(flagged(args)).toBe(true);
    }
    const release = releaseSteps({ platform: "ios", number: 1, web: "/web/", env: {}, xcode: 27 });
    expect(release.some(([, args]) => flagged(args))).toBe(false);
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
        // It keeps Android's error page out of the iPhone app.
        NATIVE_PLATFORM: "ios",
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

describe("native release build", () => {
  const KEY = {
    ANDROID_UPLOAD_KEYSTORE: "/fictional/upload.jks",
    ANDROID_UPLOAD_KEYSTORE_PASSWORD: "fictional",
    ANDROID_UPLOAD_KEY_ALIAS: "upload",
    ANDROID_UPLOAD_KEY_PASSWORD: "fictional",
  };

  it("names its server: a missing --server, or dev, is refused", () => {
    expect(parseArgs(["ios", "--release", "--server", "staging"])).toEqual({
      platform: "ios",
      server: "staging",
      release: true,
    });
    expect(() => parseArgs(["ios", "--release"])).toThrow("--release needs --server");
    expect(() => parseArgs(["android", "--server", "dev", "--release"])).toThrow("--release needs --server");
  });

  it("gives a release iPhone build Apple's production push host, and no other build", () => {
    const env = { VITE_POWERSYNC_URL: POWERSYNC, VITE_APNS_ENVIRONMENT: "production" };
    expect(nativeEnv({ platform: "ios", server: "staging", release: true }, env)).toMatchObject({
      VITE_APNS_ENVIRONMENT: "production",
    });
    expect(nativeEnv({ platform: "ios", server: "staging" }, env)).not.toHaveProperty("VITE_APNS_ENVIRONMENT");
    expect(nativeEnv({ platform: "ios", server: "dev" }, env)).not.toHaveProperty("VITE_APNS_ENVIRONMENT");
    expect(nativeEnv({ platform: "android", server: "staging", release: true }, env)).not.toHaveProperty(
      "VITE_APNS_ENVIRONMENT",
    );
  });

  it("raises the build number each minute", () => {
    expect(buildNumber(Date.UTC(2026, 0, 1))).toBe(0);
    expect(buildNumber(Date.UTC(2026, 11, 21, 12, 0))).toBeLessThan(buildNumber(Date.UTC(2026, 11, 21, 12, 1)));
    // Android's versionCode limit, far off.
    expect(buildNumber(Date.UTC(2100, 0, 1))).toBeLessThan(2_100_000_000);
  });

  it("archives and uploads an iPhone build with its number", () => {
    const steps = releaseSteps({ platform: "ios", number: 512, web: "/web/", env: {} });
    expect(steps.map(([command, args]) => [command, args.at(-1)])).toEqual([
      ["xcodebuild", "CURRENT_PROJECT_VERSION=512"],
      ["xcodebuild", "-allowProvisioningUpdates"],
    ]);
    expect(steps[1][1]).toContain("ios/ExportOptions.plist");
  });

  it("stops at an unsigned archive when asked, sending nothing to Apple, on iOS alone", () => {
    const args = parseArgs(["ios", "--release", "--unsigned-archive", "--server", "staging"]);
    const steps = releaseSteps({ ...args, number: 512, web: "/web/", env: {}, xcode: 27 });
    expect(steps).toHaveLength(1);
    expect(steps[0][1]).toEqual(
      expect.arrayContaining(["archive", "CODE_SIGNING_ALLOWED=NO", "APP_SWIFT_CONDITIONS=IMAGE_MODEL"]),
    );
    expect(steps.flat(2)).not.toContain("-exportArchive");
    expect(steps.flat(2)).not.toContain("-allowProvisioningUpdates");
    expect(() => parseArgs(["ios", "--unsigned-archive", "--server", "staging"])).toThrow("iOS --release");
    expect(() => parseArgs(["android", "--release", "--unsigned-archive", "--server", "staging"])).toThrow("iOS --release");
  });

  it("bundles an Android build signed with the upload key, and refuses one without the key or push", () => {
    expect(releaseSteps({ platform: "android", number: 512, web: "/web/", env: KEY, hasGoogleServices: true })).toEqual([
      ["./gradlew", ["bundleRelease", "-PcaretookVersionCode=512"], "/web/android"],
    ]);
    // Only a test track's app asks for the microphone, while Jot's button is off in production.
    for (const [APP_ENV, asks] of [["staging", true], ["production", false]]) {
      const env = { ...KEY, APP_ENV };
      const [[, args]] = releaseSteps({ platform: "android", number: 1, web: "/web/", env, hasGoogleServices: true });
      expect(args.includes("-PcaretookMicrophone"), APP_ENV).toBe(asks);
    }
    const { ANDROID_UPLOAD_KEY_PASSWORD: _, ...noPassword } = KEY;
    expect(() =>
      releaseSteps({ platform: "android", number: 1, web: "/web/", env: noPassword, hasGoogleServices: true }),
    ).toThrow("ANDROID_UPLOAD_KEY_PASSWORD");
    expect(() =>
      releaseSteps({ platform: "android", number: 1, web: "/web/", env: KEY, hasGoogleServices: false }),
    ).toThrow("google-services.json");
  });
});

describe("one native build at a time", () => {
  it("runs what writes the web part with no launcher between, which would keep the hold to itself", () => {
    const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));
    const steps = [];
    const run = (command, [script, ...args]) => steps.push([command, existsSync(script), ...args]);
    buildWebPart({ web, env: {}, run });
    capSync({ web, env: {}, run, platform: "ios" });
    expect(steps).toEqual([
      [process.execPath, true, "build"],
      [process.execPath, true, "sync", "ios"],
    ]);
  });

  it("refuses a store build that holds what the store apps leave out, and reads no other build", () => {
    const build = (env, found) => () => buildWebPart({ web: "/web/", env, run: () => {}, read: () => found });
    const store = { BUILD_TARGET: "native", APP_ENV: "production" };
    expect(build(store, ["a.js: listAsk"])).toThrow(/must leave out.*\na\.js: listAsk/);
    expect(build(store, [])()).toBe("/web/build/native/client");
    expect(build({ ...store, APP_ENV: "staging" }, ["a.js: listAsk"])()).toBe("/web/build/native/client");
  });

  it("keeps a second out of the checkout until the first and the step it runs have ended, even killed", async () => {
    const web = `${mkdtempSync(join(tmpdir(), "native-build-"))}/`;
    const first = spawn("node", [
      "--input-type=module",
      "-e",
      `const { holdingBuild, onlyBuild } = await import(${JSON.stringify(new URL("./native.mjs", import.meta.url).href)});
       const { spawn } = await import("node:child_process");
       onlyBuild(${JSON.stringify(web)});
       const step = spawn("sleep", ["60"], { stdio: holdingBuild("ignore") });
       step.on("spawn", () => console.log(step.pid));`,
    ]);
    let step = 0;
    try {
      let said = "";
      first.stderr.on("data", (text) => (said += text));
      const ended = once(first, "close").then(() => {
        throw new Error(`the first build ended: ${said}`);
      });
      step = Number((await Promise.race([once(first.stdout, "data"), ended]))[0]);
      expect(() => onlyBuild(web)).toThrow("another native build is running");
      first.kill("SIGKILL");
      await expect(ended).rejects.toThrow("the first build ended");
      expect(() => onlyBuild(web)).toThrow("another native build is running");
      process.kill(step, "SIGKILL");
      step = 0;
      await vi.waitFor(() => onlyBuild(web));
    } finally {
      first.kill("SIGKILL");
      if (step) process.kill(step, "SIGKILL");
      rmSync(web, { recursive: true, force: true });
    }
  });
});
