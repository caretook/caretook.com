// The iPhone app in a simulator, for the scripts here that drive it
// (tap-speed-app.mjs, app-store-screenshots.mjs): the app built against the
// worktree's server with a script of ours in its pages, a simulator of the
// script's own, the server between the app and the worktree's, and signing in.
//
// The app talks to the script's own server (`port` below, `control`), which
// answers the page's words to us under a path of its own and passes the rest on
// to the worktree's server, open to the app: NATIVE_APP_ORIGINS=1 risa serve
// --restart --built.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { randomIp } from "./fixtures.mjs";

export const APP_ID = "com.caretook.app";
export const root = fileURLToPath(new URL("../../", import.meta.url));
const ios = join(root, "apps/web/ios/App");

export const fail = (message) => {
  console.error(message);
  process.exit(1);
};
export const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
export const simctl = (...args) => run("xcrun", ["simctl", ...args]);
export const step = (what) => console.log(`${new Date().toTimeString().slice(0, 8)} ${what}`);

/** The app's first request, as the app sends it: the server must name its origin back. */
export async function serverAnswers(port) {
  const origin = "capacitor://localhost";
  const answer = await fetch(`http://localhost:${port}/api/auth/get-session`, { headers: { origin } }).catch(
    (error) => fail(`no server at http://localhost:${port} (${error.message})`),
  );
  if (answer.headers.get("access-control-allow-origin") !== origin)
    fail(
      "the server refuses the app: start it with NATIVE_APP_ORIGINS=1 (NATIVE_APP_ORIGINS=1 risa serve --restart --built)",
    );
}

/** An Xcode build, its words in `log`, for any simulator. */
export function xcode(args, log) {
  try {
    writeFileSync(log, run("xcodebuild", args));
  } catch (error) {
    writeFileSync(log, `${error.stdout}\n${error.stderr}`);
    fail(`xcodebuild failed: ${log}`);
  }
}
export const ANY_SIMULATOR = ["-destination", "generic/platform=iOS Simulator", "ARCHS=arm64", "ONLY_ACTIVE_ARCH=NO"]; // prettier-ignore

/**
 * Builds the app (Release) into the folder `out`, talking to this Mac's `control`
 * port, its pages loading `script` (a file name) before the app's own code.
 * `edit`: what a script changes in the built pages (their folder) before Xcode takes them.
 */
export function buildApp({ out, control, script, edit }) {
  step("building the app's pages");
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, "native.log"),
    run("node", ["scripts/build/native.mjs", "ios", "--port", String(control)], { cwd: root }),
  );
  const pages = join(ios, "App/public");
  const html = readFileSync(join(pages, "index.html"), "utf8");
  const entry = /assets\/entry\.client[^"']*\.js/.exec(html)?.[0] ?? fail("the build has no entry chunk");
  // Filled in on each run (`builtApp`), so --no-build takes a changed script.
  writeFileSync(join(pages, script), "");
  const file = join(pages, entry);
  writeFileSync(file, `import "/${script}";\n${readFileSync(file, "utf8")}`);
  edit?.(pages);
  step("building the app (Release)");
  xcode(
    ["-project", join(ios, "App.xcodeproj"), "-scheme", "App", "-configuration", "Release",
      "-derivedDataPath", join(out, "app"), ...ANY_SIMULATOR, "CODE_SIGN_IDENTITY=-", "build"],
    join(out, "app.log"),
  ); // prettier-ignore
}

/** The app `buildApp` left in `out`, its `script` now `source`. */
export function builtApp({ out, script, source }) {
  const app = join(out, "app/Build/Products/Release-iphonesimulator/App.app");
  if (!existsSync(app)) fail("no build yet: run it without --no-build");
  writeFileSync(join(app, "public", script), source);
  return app;
}

/**
 * The script's own simulator, by `name`, booted: made on the first run, with no
 * window, on the newest iOS here. `type` is a device's name ("iPhone 17 Pro
 * Max"); without one, the newest plain iPhone. `timeZone`: the phone's own, taken
 * as it starts; without one, the Mac's.
 */
export function simulator({ name, type, timeZone }) {
  const devices = Object.values(JSON.parse(simctl("list", "devices", "available", "-j")).devices).flat();
  let device = devices.find((d) => d.name === name);
  if (!device) {
    const runtime = JSON.parse(simctl("list", "runtimes", "available", "-j")).runtimes.findLast(
      (r) => r.platform === "iOS",
    );
    const types = runtime?.supportedDeviceTypes ?? [];
    const number = (one) => Number(/^iPhone (\d+)$/.exec(one.name)?.[1] ?? 0);
    const phone = type
      ? types.find((one) => one.name === type)
      : types.filter(number).sort((a, b) => number(b) - number(a))[0];
    if (!phone) fail(`no ${type ?? "iPhone"} simulator in Xcode (Settings, Components)`);
    device = { udid: simctl("create", name, phone.identifier, runtime.identifier).trim(), state: "Shutdown" };
  }
  if (timeZone && device.state === "Booted") {
    simctl("shutdown", device.udid);
    device.state = "Shutdown";
  }
  if (device.state !== "Booted")
    run("xcrun", ["simctl", "boot", device.udid], {
      env: { ...process.env, ...(timeZone && { SIMCTL_CHILD_TZ: timeZone }) },
    });
  simctl("bootstatus", device.udid, "-b");
  return device.udid;
}

/** Puts a fresh copy of the app on, so each run starts from the sign-in page and a first sync. */
export function install(udid, app) {
  try {
    simctl("uninstall", udid, APP_ID);
  } catch {
    // Not installed yet.
  }
  simctl("install", udid, app);
}

/**
 * Sends the app's own requests on to the worktree's server at `port`, with a
 * client address (a check build refuses a request with none).
 */
export function passOnTo(port) {
  const clientIp = randomIp();
  return (request, response) => {
    const onward = httpRequest(
      {
        host: "localhost",
        port,
        path: request.url,
        method: request.method,
        headers: { ...request.headers, host: `localhost:${port}`, "x-forwarded-for": clientIp },
      },
      (answer) => {
        response.writeHead(answer.statusCode, answer.headers);
        answer.pipe(response);
      },
    );
    onward.on("error", () => response.destroy());
    request.pipe(onward);
  };
}

/**
 * Runs in the page (write it into the page's script): signs in as member@, and
 * waits for the group's Timeline (`title`: its heading in the member's language).
 * `page` is tap-probe.js's.
 */
export async function signInPage(page, { group, password, title = "Timeline" }) {
  await page.until(() => page.one('input[name="email"], [data-tab-bar], main a'), "the app", 60_000);
  const email = page.one('input[name="email"]');
  if (email) {
    page.type(email, "member@example.com");
    page.one('button[name="intent"][value="continue"]').click();
    const field = await page.until(() => page.one('input[name="password"]'), "the password");
    await page.quiet();
    page.type(field, password);
    await page.quiet();
    page.one('form:has(input[name="password"]) button[type="submit"]').click();
  }
  await page.until(() => location.pathname.startsWith("/app"), "the app after signing in", 60_000);
  await page.until(() => window.__reactRouterDataRouter?.state.navigation.state === "idle", "the router");
  // The first sync brings the group in.
  for (let i = 0; i < 40 && !page.screen(title); i++) {
    await window.__reactRouterDataRouter.navigate(`${group}/timeline`);
    await page.quiet(1000);
  }
  await page.until(() => page.screen(title), "the timeline", 60_000);
  await page.quiet(1500);
}
