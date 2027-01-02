// The App Store's pictures (ops/app-store.md, _The screenshots_): the real app,
// built for the iPhone, in an iPhone 17 Pro Max simulator of its own ("Caretook
// pictures"), 1320 x 2868, light (dark with SHOTS_THEME=dark, for the website), with the fictional sample group. Run by hand,
// not in the manifest: it needs Xcode, and takes minutes to build.
//
//   NATIVE_APP_ORIGINS=1 risa serve --restart --built    the worktree's server, open to the app
//   PORT=<WEB_PORT> PG_CONTAINER=<container> [SHOTS_LANG=es] [SHOTS_THEME=dark] [SHOTS_ONLY=<pattern>] [SHOTS_CLOCK=18:27] \
//     node scripts/browser-checks/app-store-screenshots.mjs [--no-build]
//
// The build's flags read as production's, so a feature that is off there isn't
// in a picture. The page signs in as member@, goes from screen to screen by the
// app's own router and says when each is still; this script then takes the
// picture (JPEG, which has no transparency: Apple refuses it). The screens and the
// sample group's day, changed for the run and put back at its end, are
// store-pictures.mjs's. The group must be seeded today (`pnpm datastore:reset`). `--no-build` uses the last build. Everything goes to a
// folder in the OS temp folder, whose path it prints; no picture is ever
// committed. It fails when a picture isn't Apple's size.
import { mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";

import {
  APP_ID,
  buildApp,
  builtApp,
  fail,
  install,
  run,
  serverAnswers,
  simctl,
  simulator,
  step,
} from "./iphone-app.mjs";
import {
  familyTime,
  familyTimeZone,
  pageClock,
  pickedScreens,
  pictureScript,
  pictureServer,
  stage,
  undoAll,
} from "./store-pictures.mjs";

const SIZE = "1320 x 2868";
const SCRIPT = "app-store.js";
const CONTROL_PORT = Number(process.env.SHOTS_CONTROL_PORT ?? 7392);
const out = join(os.tmpdir(), "caretook-app-store");
const LOCALES = { en: "en-US", es: "es-MX" };
// The store's page is in English alone; the website's Spanish pages can use the other.
const language = process.env.SHOTS_LANG ?? "en";
if (!LOCALES[language]) fail(`SHOTS_LANG: one of ${Object.keys(LOCALES).join(", ")}`);
const theme = process.env.SHOTS_THEME ?? "light";
if (!["light", "dark"].includes(theme)) fail("SHOTS_THEME: light or dark");
// A folder for each, so no run takes another's pictures away.
const pictures = join(
  out,
  ["pictures", language !== "en" && language, theme !== "light" && theme].filter(Boolean).join("-"),
);
const port = process.env.PORT ?? fail("PORT: the worktree's WEB_PORT");
const screens = pickedScreens();
const PHONE = { name: "Caretook pictures", type: "iPhone 17 Pro Max", timeZone: familyTimeZone() };

await serverAnswers(port);
if (!process.argv.includes("--no-build")) buildApp({ out, control: CONTROL_PORT, script: SCRIPT });
const driver = await pictureScript({ host: "localhost", controlPort: CONTROL_PORT, screens, language });
const app = builtApp({ out, script: SCRIPT, source: `${pageClock(PHONE.timeZone)}${driver}` });
if (!process.env.SHOTS_ONLY) rmSync(pictures, { recursive: true, force: true });
mkdirSync(pictures, { recursive: true });

const wrong = [];
const shoot = (name) => {
  const file = join(pictures, `${name}.jpg`);
  simctl("io", udid, "screenshot", "--type=jpeg", file);
  const [, width, height] = /pixelWidth: (\d+)\s+pixelHeight: (\d+)/.exec(
    run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]),
  );
  if (`${width} x ${height}` !== SIZE) wrong.push(`${name}: ${width} x ${height}, not ${SIZE}`);
  step(`${name}: ${width} x ${height}`);
};
const putBack = [];
const server = await pictureServer({ port, controlPort: CONTROL_PORT, shoot, putBack });

const udid = simulator(PHONE);
step("simulator ready");
let problem;
try {
  stage(putBack, { language, timeZone: PHONE.timeZone });
  simctl("ui", udid, "appearance", theme);
  // The family's own time, so the day fits the clock; full signal, a full battery.
  simctl("status_bar", udid, "override", "--time", familyTime(PHONE.timeZone), "--dataNetwork", "wifi", "--wifiMode", "active",
    "--wifiBars", "3", "--cellularMode", "active", "--cellularBars", "4", "--batteryState", "discharging",
    "--batteryLevel", "100"); // prettier-ignore
  install(udid, app);
  server.heard();
  simctl(
    "launch",
    udid,
    APP_ID,
    "-AppleLanguages",
    `(${LOCALES[language]})`,
    "-AppleLocale",
    LOCALES[language].replace("-", "_"),
  );
  problem = await server.finished;
  if (problem) simctl("io", udid, "screenshot", join(out, "failed.png"));
} finally {
  undoAll(putBack);
  server.close();
  simctl("shutdown", udid);
}
if (problem) fail(`${problem} (${join(out, "failed.png")})`);
if (wrong.length) fail(wrong.join("\n"));
console.log(`${screens.length} pictures: ${pictures}`);
