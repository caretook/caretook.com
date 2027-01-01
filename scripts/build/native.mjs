#!/usr/bin/env node
// Build a native app: the native SPA (`BUILD_TARGET=native`)
// built against one server, then copied into the Capacitor project (`cap sync`).
//
//   node scripts/build/native.mjs <ios|android> [--server dev|staging|production] [--port <n>]
//   node scripts/build/native.mjs <ios|android> --release --server staging|production
//   node scripts/build/native.mjs ios --release --unsigned-archive --server staging|production
//   node scripts/build/native.mjs <ios|android> --label-check
//   node scripts/build/native.mjs ios --try --server staging
//   (pnpm native:ios, pnpm native:android)
//
// An iOS --label-check or --try is started in the simulator before the phone's build is made, which
// it isn't if that fails (startFirst.mjs), on GitHub too.
//
// --label-check makes the scan's own check (routes/dev/scan-check) as an app of
// its own beside Caretook, to install by cable: iOS a signed Debug build,
// Android a debug APK. Never a release. With LABEL_CHECK_UNSIGNED=1 the iOS one
// is built with no signature (GitHub's build, .github/workflows/label-check-build.yml).
//
// An iOS build made here by Xcode 27 or later (the label check, a release) also
// compiles the phone's own model reading a photo of a device's screen
// (IMAGE_MODEL, ios/App/App/DisplayPhoto.swift): an older Xcode can't compile that
// call, and its build is the same app without it. So it makes a --try or a release
// only when told to, with --without-device-reader, and any build without it ends by saying so.
//
// --release makes a test-track or store build after the sync: iOS archives and
// uploads to App Store Connect (Xcode's signed-in account, automatic signing);
// Android makes a signed bundle (the upload key from env) to upload to Play.
// With --unsigned-archive an iOS release stops at the archive, with no signature and
// nothing sent to Apple: GitHub's build (.github/workflows/testflight-archive.yml),
// which scripts/build/testflight.mjs signs and exports on a Mac.
// --try makes the whole app as an app of its own beside Caretook ("Caretook try",
// iOS only, against a deployed server, never a release): work on a branch tried on
// a phone before it lands. Unsigned too with LABEL_CHECK_UNSIGNED=1 (GitHub's
// build, which is given a placeholder for the sync address: ops/native-apps.md).
//
// Its build number rises each time (minutes since 2026). It names its server:
// a release never defaults to one.
//
// The server sets where the app finds the API (`VITE_API_ORIGIN`) and which
// environment it is (`APP_ENV`, read by feature flags at build):
// - dev (the default): a dev server on this Mac (the iOS simulator reaches it
//   at localhost, the Android emulator at 10.0.2.2), on `WEB_PORT` (a loop's
//   apps/web/.env) or --port; `APP_ENV` unset, which a native build's flags
//   read as production (lib/app-shell/flags.ts). Its PowerSync is the stack's
//   (`VITE_POWERSYNC_URL`, its host made the simulator's).
// - staging: https://staging.caretook.com, `APP_ENV=staging` (test tracks).
// - production: https://caretook.com, `APP_ENV=production`, so unfinished
//   features stay hidden (store builds, B-564).
// Staging and production take `VITE_POWERSYNC_URL` from the environment (that
// instance's URL, which the repo doesn't hold). Steps: ops/native-apps.md.

import { spawnSync } from "node:child_process";
import { closeSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isStoreBuild, leftOutWords, stillThere } from "./leftOut.mjs";
import { startFirst } from "./startFirst.mjs";

export const PLATFORMS = ["ios", "android"];
export const SERVERS = ["dev", "staging", "production"];

/** The deployed servers' origins. */
export const SERVER_ORIGINS = {
  staging: "https://staging.caretook.com",
  production: "https://caretook.com",
};

/** The dev server's host as each platform's simulator sees this Mac. */
const DEV_HOSTS = { ios: "localhost", android: "10.0.2.2" };

/** The dev server's port unless `--port` says otherwise. */
export const DEV_PORT = 5173;

/** The local stack's PowerSync unless the env names another (docker-compose.yml). */
const DEV_POWERSYNC_URL = "http://localhost:8080";

/** `url` with a loopback host made `host`, as a simulator sees this Mac. */
const seenFrom = (url, host) => {
  const parsed = new URL(url);
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") parsed.hostname = host;
  return parsed.origin;
};

/**
 * Read the command line: the platform, `--server` (dev by default), `--port`,
 * `--release` and `--label-check`. Throws a usage message on anything else, on a
 * release that doesn't name a deployed server, and on one of the label check.
 */
export function parseArgs(argv) {
  const [platform, ...rest] = argv;
  if (!PLATFORMS.includes(platform)) throw new Error(`usage: native.mjs <${PLATFORMS.join("|")}> [--server …]`);
  const options = { platform, server: "dev" };
  let named = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === "--release") {
      options.release = true;
      continue;
    }
    if (flag === "--unsigned-archive") {
      options.unsignedArchive = true;
      continue;
    }
    if (flag === "--label-check") {
      options.labelCheck = true;
      continue;
    }
    if (flag === "--try") {
      options.try = true;
      continue;
    }
    if (flag === "--without-device-reader") {
      options.withoutDeviceReader = true;
      continue;
    }
    const value = rest[++i];
    if (flag === "--server" && SERVERS.includes(value)) {
      options.server = value;
      named = true;
    } else if (flag === "--port" && /^\d+$/.test(value ?? "")) options.port = Number(value);
    else throw new Error(`unknown or incomplete option: ${flag}${value ? ` ${value}` : ""}`);
  }
  if (options.release && options.labelCheck) throw new Error("--label-check is never a release");
  if (options.unsignedArchive && (platform !== "ios" || !options.release))
    throw new Error("--unsigned-archive is an iOS --release");
  if (options.try && (options.release || options.labelCheck))
    throw new Error("--try is never a release nor the label check");
  if (options.try && (platform !== "ios" || !named || options.server === "dev"))
    throw new Error("--try is ios only and needs --server staging or --server production");
  if (options.release && (!named || options.server === "dev"))
    throw new Error("--release needs --server staging or --server production");
  return options;
}

/** Whether the build is started in the simulator before the phone's is made: every iPhone app to install by cable, GitHub's too. */
export const startsFirst = ({ platform, labelCheck, try: tried }) => platform === "ios" && Boolean(labelCheck || tried);

/** Where build numbers start: one a minute since, so each release's is higher than the last. */
const BUILD_EPOCH = Date.UTC(2026, 0, 1);

/** The build number for a release made at `now` (iOS CFBundleVersion, Android versionCode). */
export const buildNumber = (now = Date.now()) => Math.floor((now - BUILD_EPOCH) / 60_000);

/** The upload key an Android release is signed with (Play App Signing re-signs it); never in the repo. */
export const ANDROID_UPLOAD_KEY_ENV = [
  "ANDROID_UPLOAD_KEYSTORE",
  "ANDROID_UPLOAD_KEYSTORE_PASSWORD",
  "ANDROID_UPLOAD_KEY_ALIAS",
  "ANDROID_UPLOAD_KEY_PASSWORD",
];

/** What makes an iOS build with no signature: GitHub's, which has no certificate. */
const UNSIGNED = ["CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO", "CODE_SIGN_IDENTITY="];

/**
 * The commands a release runs after the sync, in `web` (apps/web), as
 * `[command, args, cwd]`. Throws on what would make a useless upload: an
 * Android build without its upload key or google-services.json (no push).
 */
export function releaseSteps({ platform, number, web, env, hasGoogleServices, xcode = 0, unsignedArchive = false }) {
  if (platform === "ios") {
    const archive = `build/release/ios-${number}.xcarchive`;
    const project = ["-project", "ios/App/App.xcodeproj"];
    const steps = [
      [
        "xcodebuild",
        [...project, "-scheme", "App", "-configuration", "Release", "-destination", "generic/platform=iOS",
          "-archivePath", archive, ...(unsignedArchive ? UNSIGNED : ["-allowProvisioningUpdates"]), "archive",
          ...(swiftConditions({ xcode }) ? [`APP_SWIFT_CONDITIONS=${swiftConditions({ xcode })}`] : []),
          `CURRENT_PROJECT_VERSION=${number}`],
        web,
      ],
      [
        "xcodebuild",
        ["-exportArchive", "-archivePath", archive, "-exportPath", `build/release/ios-${number}`,
          "-exportOptionsPlist", "ios/ExportOptions.plist", "-allowProvisioningUpdates"],
        web,
      ],
    ];
    return unsignedArchive ? steps.slice(0, 1) : steps;
  }
  const missing = ANDROID_UPLOAD_KEY_ENV.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`an Android release needs the upload key: ${missing.join(", ")} (ops/native-apps.md)`);
  if (!hasGoogleServices)
    throw new Error("an Android release needs apps/web/android/app/google-services.json, or it gets no push (ops/native-apps.md)");
  // Jot's microphone is off in production, so only staging's release asks for it (app/build.gradle; B-5110).
  const microphone = env.APP_ENV === "staging" ? ["-PcaretookMicrophone"] : [];
  return [["./gradlew", ["bundleRelease", `-PcaretookVersionCode=${number}`, ...microphone], `${web}android`]];
}

/** The first Xcode whose kit has the phone's own model reading a picture. */
export const IMAGE_MODEL_XCODE = 27;

/** Xcode's major version on this machine, as `xcodebuild -version` says it; 0 when it can't be told. */
export function xcodeMajor(run = (command, args) => spawnSync(command, args, { encoding: "utf8" })) {
  const result = run("xcodebuild", ["-version"]);
  return result?.status === 0 ? Number(/^Xcode (\d+)/m.exec(result.stdout ?? "")?.[1] ?? 0) : 0;
}

/** What a build says last when it was made without the phone's own model: whoever installs it reads it there. */
export const NO_DEVICE_READER =
  "NO DEVICE READER in this build: it can't read a thermometer, cuff, oximeter, scale or meter. Say so to whoever tries it.";

/**
 * Whether this iPhone build goes without the device reader (`lacks`), and why it isn't made so (`refusal`, else
 * null): the whole app, a try or a release, only when asked for that way.
 */
export function deviceReader({ platform, labelCheck, release, try: tried, withoutDeviceReader }, xcode) {
  const lacks = platform === "ios" && Boolean(labelCheck || release || tried) && xcode < IMAGE_MODEL_XCODE;
  const refusal =
    lacks && !labelCheck && !withoutDeviceReader
      ? `Xcode ${xcode || "(none found)"} can't make the device reader, which takes Xcode ${IMAGE_MODEL_XCODE}: build on GitHub, or pass --without-device-reader and say so to whoever tries it (ops/native-apps.md)`
      : null;
  return { lacks, refusal };
}

/**
 * What the app's Swift is compiled with (the project's `APP_SWIFT_CONDITIONS`): `LABEL_CHECK` only for the label
 * check, `IMAGE_MODEL` only by Xcode's version, whichever build it is, `NO_AGE_QUESTION` only for `testApp`s.
 */
export const swiftConditions = ({ labelCheck = false, testApp = false, xcode = 0 }) =>
  [labelCheck && "LABEL_CHECK", xcode >= IMAGE_MODEL_XCODE && "IMAGE_MODEL", testApp && "NO_AGE_QUESTION"]
    .filter(Boolean)
    .join(" ");

/**
 * How a test app is signed and compiled: without the right to ask for the age group, and so told never to ask
 * (ios/App/App/AgeSignal.swift), as Apple's question never answers there.
 */
const testAppSettings = ({ labelCheck = false, xcode }) => [
  "APP_ENTITLEMENTS=App/ScanCheck.entitlements",
  `APP_SWIFT_CONDITIONS=${swiftConditions({ labelCheck, testApp: true, xcode })}`,
];

/** The label check's own app id, so it installs beside Caretook. */
export const LABEL_CHECK_ID = "com.caretook.app.scancheck";

/** The command that builds the label check's app after the sync, as `releaseSteps`' are. */
export const labelCheckStep = (platform, web, { unsigned = false, xcode = 0 } = {}) =>
  platform === "ios"
    ? [
        "xcodebuild",
        ["-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Debug",
          "-destination", "generic/platform=iOS", "-derivedDataPath", "build/label-check",
          // GitHub's build has no certificate and makes no signature: this Mac signs what it built
          // (.github/workflows/label-check-build.yml).
          ...(unsigned ? UNSIGNED : ["-allowProvisioningUpdates"]),
          "-quiet", "build", `APP_ID=${LABEL_CHECK_ID}`,
          "APP_DISPLAY_NAME=Label check",
          // Only this build compiles what is fenced by LABEL_CHECK (ModelPicker.swift): the app's own setting, as
          // one of Xcode's on the command line would reach the packages too.
          ...testAppSettings({ labelCheck: true, xcode })],
        web,
      ]
    : ["./gradlew", ["assembleDebug", `-PcaretookLabelCheck=${LABEL_CHECK_ID}`], `${web}android`];

/** The try's own app id, so it installs beside Caretook and the label check. */
export const TRY_ID = "com.caretook.app.scantry";

/** The command that builds the try's app after the sync: the whole app, under its own id and name. */
export const tryStep = (web, { unsigned = false, xcode = 0 } = {}) => [
  "xcodebuild",
  ["-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Debug",
    "-destination", "generic/platform=iOS", "-derivedDataPath", "build/scan-try",
    ...(unsigned ? UNSIGNED : ["-allowProvisioningUpdates"]),
    "-quiet", "build", `APP_ID=${TRY_ID}`,
    "APP_DISPLAY_NAME=Caretook try",
    // Never the label check's own Swift; the phone's own model only by Xcode's version, as in every build.
    ...testAppSettings({ xcode })],
  web,
];

/** A phone build's step (`labelCheckStep`, `tryStep`) for the simulator instead, in a folder of its own. */
export const forSimulator = ([command, args, cwd]) => {
  const own = args.filter((arg) => arg !== "-allowProvisioningUpdates" && !UNSIGNED.includes(arg));
  own[own.indexOf("-destination") + 1] = "generic/platform=iOS Simulator";
  own[own.indexOf("-derivedDataPath") + 1] += "-simulator";
  // Signed on this Mac alone, as Xcode does for a simulator: with no signature the app is refused its keychain.
  return [command, [...own, "CODE_SIGN_STYLE=Manual", "CODE_SIGN_IDENTITY=-", "DEVELOPMENT_TEAM="], cwd];
};

/**
 * Builds a phone build's step for the simulator, from what `cap sync` last laid in, and starts it there
 * (`startFirst`). Throws when it doesn't start. `use` is handed the app that did: a copy of this run's own, as
 * another build in this checkout may replace the first, gone once `use` is done.
 */
export async function startInSimulator({ phone, id, web, env, run, use = () => {} }) {
  const [command, args, cwd] = forSimulator(phone);
  run(command, args, { cwd, env });
  const built = `${web}${args[args.indexOf("-derivedDataPath") + 1]}`;
  const own = mkdtempSync(`${built}/started-`);
  try {
    const app = `${own}/App.app`;
    cpSync(`${built}/Build/Products/Debug-iphonesimulator/App.app`, app, { recursive: true, verbatimSymlinks: true });
    await startFirst({ app, id, picture: `${built}/first-screen.png` });
    use(app);
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
}

/**
 * The build's environment for `server` on `platform`, over `env` (the
 * caller's). Throws when staging or production has no `VITE_POWERSYNC_URL`.
 */
export function nativeEnv({ platform, server, port, release, labelCheck }, env = process.env) {
  // NATIVE_SERVER: for capacitor.config.ts (`cap sync` reads it), which lets only a dev build call plain http.
  // NATIVE_PLATFORM: for it too, whose error page is Android's alone; and what a store build leaves out goes by it
  // (leftOut.mjs: the Vite plugin and the check of the finished files).
  const build = { ...env, BUILD_TARGET: "native", NATIVE_SERVER: server, NATIVE_PLATFORM: platform };
  // Only a release says production (below): a stray one would send Xcode's tokens to the wrong host.
  delete build.VITE_APNS_ENVIRONMENT;
  // Asked for by name each time: a stray one would put the check in the app.
  delete build.LABEL_CHECK;
  if (labelCheck) build.LABEL_CHECK = "1";
  if (server === "dev") {
    const host = DEV_HOSTS[platform];
    delete build.APP_ENV;
    return {
      ...build,
      VITE_API_ORIGIN: `http://${host}:${port ?? (Number(env.WEB_PORT) || DEV_PORT)}`,
      VITE_POWERSYNC_URL: seenFrom(env.VITE_POWERSYNC_URL?.trim() || DEV_POWERSYNC_URL, host),
    };
  }
  const powersync = env.VITE_POWERSYNC_URL?.trim();
  if (!powersync?.startsWith("https://"))
    throw new Error(`--server ${server} needs VITE_POWERSYNC_URL: that instance's https URL (ops/native-apps.md)`);
  const deployed = { ...build, VITE_API_ORIGIN: SERVER_ORIGINS[server], VITE_POWERSYNC_URL: powersync, APP_ENV: server };
  // A release's iPhone token is for Apple's production host (TestFlight and the store); Xcode's is the sandbox's.
  if (release && platform === "ios") deployed.VITE_APNS_ENVIRONMENT = "production";
  return deployed;
}

/** The open lock file that keeps this checkout, once `onlyBuild` has it. */
let hold;

/**
 * Keeps every other native build out of this checkout, or throws when one is under way. Taken before the first step:
 * the web part, what `cap sync` lays in and Xcode's folders are one set per checkout, so of two builds at once either
 * could ship the other's. The system frees the file once every process that has it open has ended, killed or not:
 * this one, and each step it runs (`holdingBuild`), which may go on writing after this one is killed.
 */
export function onlyBuild(web) {
  mkdirSync(`${web}build`, { recursive: true });
  const { O_CREAT, O_NONBLOCK, O_RDWR } = constants;
  const mac = process.platform === "darwin";
  const busy = "another native build is running in this checkout: wait for it to end, or build in another checkout";
  let file;
  try {
    // macOS locks as it opens (O_EXLOCK, which Node doesn't name); elsewhere flock(1) locks the open file it is given.
    file = openSync(`${web}build/native-build.lock`, O_RDWR | O_CREAT | (mac ? 0x20 | O_NONBLOCK : 0));
  } catch (error) {
    throw error.code === "EAGAIN" ? new Error(busy) : error;
  }
  if (!mac) {
    const { status, signal, error } = spawnSync("flock", ["-n", "3"], { stdio: ["ignore", "ignore", "inherit", file] });
    if (status !== 0) {
      closeSync(file);
      // 1 is flock's word for a file another process holds.
      throw error ?? new Error(status === 1 ? busy : `flock failed: ${signal ?? `exit ${status}`}`);
    }
  }
  hold = file;
}

/** The `stdio` of a build's step (each of its three `kind`), which keeps the checkout too for as long as it runs. */
export const holdingBuild = (kind) => [kind, kind, kind, ...(hold === undefined ? [] : [hold])];

/**
 * Makes the app's web part in `web`/build/native/client (its path is the answer): every step of it, before
 * `cap sync`, for the build here and for the one laid into GitHub's archive (scripts/build/testflight.mjs).
 * A production one that still holds what the store apps leave out (leftOut.mjs) is refused: `read` lists that.
 */
export function buildWebPart({ web, env, run, read = (client) => stillThere(client, leftOutWords(env.NATIVE_PLATFORM)) }) {
  const client = `${web}build/native/client`;
  run(...webTool(web, "@react-router/dev/bin.cjs", "build"), { cwd: web, env });
  if (isStoreBuild(env)) {
    const found = read(client);
    if (found.length)
      throw new Error(`the store build holds what it must leave out (scripts/build/leftOut.mjs):\n${found.join("\n")}`);
    console.log("the store build holds nothing of what it leaves out");
  }
  return client;
}

/** Lays the web part into the native project. */
export const capSync = ({ web, env, run, platform }) =>
  run(...webTool(web, "@capacitor/cli/bin/capacitor", "sync", platform), { cwd: web, env });

/**
 * A tool of `web`'s as `[command, args]`, run by this Node itself: a launcher between (`pnpm exec`) hands its own
 * child no hold on the checkout (`holdingBuild`), and that child is the one that writes.
 */
const webTool = (web, script, ...args) => [process.execPath, [`${web}node_modules/${script}`, ...args]];

const run = (command, args, options) => {
  const result = spawnSync(command, args, { stdio: holdingBuild("inherit"), ...options });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let options;
  let env;
  try {
    options = parseArgs(process.argv.slice(2));
    // A dev build reads the worktree's ports as the dev server does; real env vars win.
    if (options.server === "dev") {
      try {
        process.loadEnvFile(new URL("../../apps/web/.env", import.meta.url));
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
    }
    env = nativeEnv(options);
  } catch (error) {
    console.error(error.message);
    process.exit(64);
  }
  const xcode = options.platform === "ios" ? xcodeMajor() : 0;
  const reader = deviceReader(options, xcode);
  if (reader.refusal) {
    console.error(reader.refusal);
    process.exit(64);
  }
  console.log(`native ${options.platform}: API ${env.VITE_API_ORIGIN}, APP_ENV ${env.APP_ENV ?? "(unset)"}`);
  const web = fileURLToPath(new URL("../../apps/web/", import.meta.url));
  try {
    onlyBuild(web);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  buildWebPart({ web, env, run });
  capSync({ web, env, run, platform: options.platform });
  const studioJava = "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
  const toolEnv = { ...env, JAVA_HOME: env.JAVA_HOME || studioJava };
  if (options.labelCheck || options.try) {
    const how = {
      unsigned: env.LABEL_CHECK_UNSIGNED === "1",
      xcode,
    };
    const phone = options.try ? tryStep(web, how) : labelCheckStep(options.platform, web, how);
    if (startsFirst(options)) {
      try {
        await startInSimulator({ phone, id: options.try ? TRY_ID : LABEL_CHECK_ID, web, env: toolEnv, run });
      } catch (error) {
        console.error(error.message);
        process.exit(1);
      }
    }
    const [command, args, cwd] = phone;
    run(command, args, { cwd, env: toolEnv });
  }
  if (options.release) {
    const number = buildNumber();
    let steps;
    try {
      steps = releaseSteps({
        platform: options.platform,
        number,
        web,
        env,
        hasGoogleServices: existsSync(`${web}android/app/google-services.json`),
        xcode,
        unsignedArchive: options.unsignedArchive,
      });
    } catch (error) {
      console.error(error.message);
      process.exit(64);
    }
    for (const [command, args, cwd] of steps) run(command, args, { cwd, env: toolEnv });
    console.log(`native ${options.platform}: release build ${number} (${options.server})`);
  }
  if (reader.lacks) console.log(NO_DEVICE_READER);
}
