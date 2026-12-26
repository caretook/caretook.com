// How fast the common taps answer in the iPhone app: tap-list.mjs's taps (but
// the header links, which a phone doesn't show), pressed with real touches in a
// Release build on a simulator, and timed in the page as tap-speed.spec.mjs's are.
// Run by hand, not in the manifest: it needs Xcode, and takes minutes to build.
//
//   NATIVE_APP_ORIGINS=1 risa serve --restart --built    the worktree's server, open to the app
//   PORT=<WEB_PORT> PG_CONTAINER=<container> [TAP_ROUNDS=7] \
//     [TAP_ONLY=<pattern>] node scripts/browser-checks/tap-speed-app.mjs [--no-build]
//
// It builds the app against that server (scripts/build/native.mjs), adds the
// timer to the built copy only, installs it on a simulator of its own
// ("Caretook taps") and runs the small XCUITest bundle in tap-speed-app/. The
// page says where to press, the bundle presses there, and this script passes
// the one to the other. `--no-build` uses the last build. Everything built goes
// to a folder in the OS temp folder.
//
// It holds the taps to the browser check's limits (tap-limits.json), and exits
// with 1 when one is over in two timings.
//
// The simulator runs on the Mac's processor: a phone is slower.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { DEV_FAMILY, PASSWORD, psql, randomIp } from "./fixtures.mjs";
import { MAX_PRESSES, TAP_NOTE, TAPS, tapSource } from "./tap-list.mjs";
import { overLimits, stalls, summary, table } from "./tap-table.mjs";

const ROUNDS = Number(process.env.TAP_ROUNDS ?? 7);
const only = new RegExp(process.env.TAP_ONLY ?? "");
const DEVICE = "Caretook taps";
const APP_ID = "com.caretook.app";
/**
 * This script's own server, which the app is built against: it passes the app's
 * requests on to the worktree's, with a client address (a check build refuses a
 * request with none), and answers `/tap/…` itself: where the page and the
 * touches ask for their next step.
 */
const CONTROL_PORT = Number(process.env.TAP_CONTROL_PORT ?? 7391);
/** The page says nothing for this long: it's stuck. */
const SILENCE_MS = 90_000;

const root = fileURLToPath(new URL("../../", import.meta.url));
const ios = join(root, "apps/web/ios/App");
const out = join(os.tmpdir(), "caretook-tap-speed");
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const port = process.env.PORT ?? fail("PORT: the worktree's WEB_PORT");
const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
const simctl = (...args) => run("xcrun", ["simctl", ...args]);
const step = (what) => console.log(`${new Date().toTimeString().slice(0, 8)} ${what}`);

/** The app's first request, as the app sends it: the server must name its origin back. */
async function serverAnswers() {
  const origin = "capacitor://localhost";
  const answer = await fetch(`http://localhost:${port}/api/auth/get-session`, { headers: { origin } }).catch(
    (error) => fail(`no server at http://localhost:${port} (${error.message})`),
  );
  if (answer.headers.get("access-control-allow-origin") !== origin)
    fail(
      "the server refuses the app: start it with NATIVE_APP_ORIGINS=1 (NATIVE_APP_ORIGINS=1 risa serve --restart --built)",
    );
}

/**
 * The page's side: signs in, then takes the taps in turn. A classic script,
 * loaded before the app's own.
 */
function pageDriver({ control, group, password, names, rounds, presses, hold }) {
  const tell = (path, body) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) })
      .then((answer) => answer.json())
      .catch(() => ({}));
  const { page } = window.__tap;
  const signIn = async () => {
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
    for (let i = 0; i < 40 && !page.screen("Timeline"); i++) {
      await window.__reactRouterDataRouter.navigate(`${group}/timeline`);
      await page.quiet(1000);
    }
    await page.until(() => page.screen("Timeline"), "the timeline", 60_000);
    await page.quiet(1500);
  };
  const start = async () => {
    await signIn();
    await tell("/note", { note: "signed in" });
    // Then once more for those the script finds over their limits.
    for (let timed = names; timed?.length; { again: timed } = await tell("/done", {})) {
      for (let round = 0; round <= rounds; round++) {
        for (const name of timed) {
          let timing;
          for (let press = 1; !timing || timing.missed; press++) {
            if (press > presses) throw new Error(`${name}: ${presses} presses missed it`);
            if (timing) await tell("/note", { note: `${name}: the press missed it, again` });
            const at = await window.__tap.start(name, group);
            window.__tap.arm();
            // As they are: in the app `getBoundingClientRect` counts from the visible part,
            // keyboard up too, so `visualViewport.offsetTop` is in them already.
            await tell("/press", { ...at, hold });
            timing = await window.__tap.result();
          }
          await tell("/run", { name, round, run: timing });
        }
        await tell("/note", { note: `round ${round} of ${rounds}` });
      }
    }
  };
  start().catch((error) => tell("/failed", { error: `${error?.message ?? error}` }));
}

const taps = TAPS.filter((tap) => !tap.wide && only.test(tap.name));

function build() {
  step("building the app's pages");
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, "native.log"),
    run("node", ["scripts/build/native.mjs", "ios", "--port", String(CONTROL_PORT)], { cwd: root }),
  );
  const pages = join(ios, "App/public");
  const html = readFileSync(join(pages, "index.html"), "utf8");
  const entry = /assets\/entry\.client[^"']*\.js/.exec(html)?.[0] ?? fail("the build has no entry chunk");
  // Filled in on each run (`pageScript`), so --no-build takes a changed timer or list.
  writeFileSync(join(pages, "tap-speed.js"), "");
  const file = join(pages, entry);
  writeFileSync(file, `import "/tap-speed.js";\n${readFileSync(file, "utf8")}`);
  step("building the app (Release)");
  const xcode = (args, log) => {
    try {
      writeFileSync(join(out, log), run("xcodebuild", args));
    } catch (error) {
      writeFileSync(join(out, log), `${error.stdout}\n${error.stderr}`);
      fail(`xcodebuild failed: ${join(out, log)}`);
    }
  };
  const simulator = ["-destination", "generic/platform=iOS Simulator", "ARCHS=arm64", "ONLY_ACTIVE_ARCH=NO"];
  xcode(
    ["-project", join(ios, "App.xcodeproj"), "-scheme", "App", "-configuration", "Release",
      "-derivedDataPath", join(out, "app"), ...simulator, "CODE_SIGN_IDENTITY=-", "build"],
    "app.log",
  ); // prettier-ignore
  step("building the touches");
  xcode(
    ["-project", join(root, "scripts/browser-checks/tap-speed-app/TapSpeed.xcodeproj"), "-scheme", "TapSpeed",
      "-derivedDataPath", join(out, "touches"), ...simulator, "build-for-testing"],
    "touches.log",
  ); // prettier-ignore
}

/** The simulator of this script's own, booted: made on the first run, with no window. */
function simulator() {
  const devices = Object.values(JSON.parse(simctl("list", "devices", "available", "-j")).devices).flat();
  let device = devices.find((d) => d.name === DEVICE);
  if (!device) {
    // The newest iOS here, and its newest plain iPhone.
    const runtime = JSON.parse(simctl("list", "runtimes", "available", "-j")).runtimes.findLast(
      (r) => r.platform === "iOS",
    );
    const phone = runtime?.supportedDeviceTypes
      .map((type) => ({ ...type, number: Number(/^iPhone (\d+)$/.exec(type.name)?.[1] ?? 0) }))
      .reduce((a, b) => (b.number > a.number ? b : a));
    if (!phone?.number) fail("no iPhone simulator in Xcode (Settings, Components)");
    device = {
      udid: simctl("create", DEVICE, phone.identifier, runtime.identifier).trim(),
      state: "Shutdown",
    };
  }
  if (device.state !== "Booted") simctl("boot", device.udid);
  simctl("bootstatus", device.udid, "-b");
  return device.udid;
}

/** The timer, the taps and the page's side of this script, in the built app. */
const pageScript = () =>
  `${tapSource()}\n(${pageDriver})(${JSON.stringify({
    control: `http://localhost:${CONTROL_PORT}/tap`,
    group: `/app/groups/${DEV_FAMILY}`,
    password: PASSWORD,
    names: taps.map((tap) => tap.name),
    rounds: ROUNDS,
    presses: MAX_PRESSES,
    hold: 0.08,
  })});`;

const app = join(out, "app/Build/Products/Release-iphonesimulator/App.app");
await serverAnswers();
if (!process.argv.includes("--no-build")) build();
if (!existsSync(app)) fail("no build yet: run it without --no-build");

writeFileSync(join(app, "public/tap-speed.js"), pageScript());

const runs = new Map(taps.map((tap) => [tap.name, []]));
const rowsNow = () =>
  taps.filter((tap) => runs.get(tap.name).length).map((tap) => summary(tap.name, runs.get(tap.name)));
/** The first timing's rows, once it's done: a tap timed again keeps its first stalls here. */
let first = null;
const retimed = new Set();
/** After a timing: the taps to time again, their numbers dropped. None after the second. */
const again = () => {
  if (first) return [];
  first = rowsNow();
  const slow = first.filter((row) => overLimits(row).length);
  for (const { name } of slow) {
    runs.set(name, []);
    retimed.add(name);
  }
  if (slow.length) step(`again: ${slow.map((row) => row.name).join(", ")}`);
  return slow.map((row) => row.name);
};
const presses = [];
let waiting = null;
/** Answer the touches' question once there is a press to make. */
const offer = () => {
  if (!waiting || !presses.length) return;
  waiting.end(JSON.stringify(presses.shift()));
  waiting = null;
};
let end;
const finished = new Promise((resolve) => (end = resolve));
let silence = setTimeout(() => {}, 0);
const heard = (ms = SILENCE_MS) => {
  clearTimeout(silence);
  silence = setTimeout(() => end("the page went silent"), ms);
};
const clientIp = randomIp();
/** The app's own request, sent on to the worktree's server. */
const passOn = (request, response) => {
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
const control = createServer(async (request, response) => {
  if (!request.url.startsWith("/tap/")) return passOn(request, response);
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("content-type", "application/json");
  if (request.url === "/tap/next") {
    waiting = response;
    return offer();
  }
  let body = "";
  for await (const chunk of request) body += chunk;
  heard();
  if (request.url === "/tap/done") {
    const names = again();
    response.end(JSON.stringify({ again: names }));
    if (!names.length) end();
    return;
  }
  response.end("{}");
  const said = body ? JSON.parse(body) : {};
  if (request.url === "/tap/press") {
    presses.push(said);
    offer();
  } else if (request.url === "/tap/run" && said.round > 0) runs.get(said.name).push(said.run);
  else if (request.url === "/tap/note") step(said.note);
  else if (request.url === "/tap/failed") end(said.error);
}).listen(CONTROL_PORT, "127.0.0.1");
control.keepAliveTimeout = 0;

const udid = simulator();
step("simulator ready");
// A fresh copy, so each run starts from the sign-in page and a first sync.
try {
  simctl("uninstall", udid, APP_ID);
} catch {
  // Not installed yet.
}
simctl("install", udid, app);
heard(100_000);
const touches = spawn(
  "xcodebuild",
  ["-project", join(root, "scripts/browser-checks/tap-speed-app/TapSpeed.xcodeproj"), "-scheme", "TapSpeed",
    "-destination", `id=${udid}`, "-derivedDataPath", join(out, "touches"), "test-without-building"],
  { env: { ...process.env, TEST_RUNNER_TAP_PORT: String(CONTROL_PORT) }, stdio: ["ignore", "pipe", "pipe"] },
); // prettier-ignore
let log = "";
for (const stream of [touches.stdout, touches.stderr]) stream.on("data", (chunk) => (log += chunk));
touches.on("exit", () => end("the touches stopped"));

const problem = await finished;
clearTimeout(silence);
if (problem) simctl("io", udid, "screenshot", join(out, "failed.png"));
presses.push({ stop: true });
offer();
touches.kill();
writeFileSync(join(out, "run.log"), log);
control.closeAllConnections();
control.close();
try {
  simctl("shutdown", udid);
} catch {
  // Down already: ending the touches can take it along.
}
psql(
  `UPDATE timeline_entry SET deleted_at = now() WHERE group_id = '${DEV_FAMILY}' AND deleted_at IS NULL AND (body ILIKE '%${TAP_NOTE}%' OR title ILIKE '%${TAP_NOTE}%')`,
);
const rows = rowsNow();
if (rows.length) console.log(`\n${table("iPhone app", rows, os.loadavg()[0])}\n`);
// Every timing's: the first's rows, then those of the taps timed again.
const timings = first ? [...first, ...rows.filter((row) => retimed.has(row.name))] : rows;
for (const line of stalls(timings)) console.log(`STALL ${line}`);
if (problem) fail(`${problem} (${out}: run.log, failed.png)`);
const over = rows.flatMap(overLimits);
if (over.length) fail(`over their limits, twice:\n${over.join("\n")}`);
