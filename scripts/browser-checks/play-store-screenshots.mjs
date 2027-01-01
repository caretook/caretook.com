// Google Play's pictures (ops/play-store.md, _Pictures_): the real app, built for
// Android, in an emulator, 1080 x 1920, light, with the fictional sample group.
// Run by hand, not in the manifest: it needs Android Studio, and an emulator
// that is already up (it refuses a real phone), started with `-gpu host`: with
// software drawing (swiftshader) the planner came out with a torn strip. Give it
// one of its own: the app, light mode, the family's time zone, the allowed
// pretend status bar and the snoozed notices stay as the run left them.
//
//   NATIVE_APP_ORIGINS=1 risa serve --restart --built    the worktree's server, open to the app
//   PORT=<WEB_PORT> PG_CONTAINER=<container> [SHOTS_LANG=es] [SHOTS_ONLY=<pattern>] [SHOTS_CLOCK=18:27] \
//     node scripts/browser-checks/play-store-screenshots.mjs [--no-build]
//
// The build's flags read as production's, so a feature that is off there isn't
// in a picture. It is a debug build, whose page this script can reach. The
// screens and the sample group's day, changed for the run and put back at its
// end, are store-pictures.mjs's. SHOTS_LANG=es takes the Spanish listing's: the
// app and the day in Spanish. `--no-build` uses the last build. Everything goes
// to a folder in the OS temp folder, whose path it prints; no picture is ever
// committed. It fails when a picture isn't the size asked for.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

import { APP_ID, fail, root, run, step } from "./iphone-app.mjs";
import {
  familyTime,
  familyTimeZone,
  pickedScreens,
  pictureScript,
  pictureServer,
  stage,
  undoAll,
} from "./store-pictures.mjs";

const SIZE = "1080 x 1920";
const CONTROL_PORT = Number(process.env.SHOTS_CONTROL_PORT ?? 7393);
const CDP_PORT = CONTROL_PORT + 1;
const LOCALES = { en: "en-US", es: "es-MX" };
const language = process.env.SHOTS_LANG ?? "en";
if (!LOCALES[language]) fail(`SHOTS_LANG: one of ${Object.keys(LOCALES).join(", ")}`);
const port = process.env.PORT ?? fail("PORT: the worktree's WEB_PORT");
const screens = pickedScreens();
const out = join(os.tmpdir(), "caretook-play-store");
const pictures = join(out, language);
const android = join(root, "apps/web/android");
const apk = join(android, "app/build/outputs/apk/debug/app-debug.apk");
const sdk = process.env.ANDROID_HOME ?? join(os.homedir(), "Library/Android/sdk");

const adb = (...args) => run(join(sdk, "platform-tools/adb"), ["-e", ...args]).trim();
const shell = (command) => adb("shell", command);
try {
  if (shell("getprop sys.boot_completed") !== "1") fail("the emulator is still starting");
} catch (error) {
  fail(`no one emulator is up (${error.stderr?.trim() || error.message})`);
}

if (!process.argv.includes("--no-build")) {
  step("building the app");
  run("node", ["scripts/build/native.mjs", "android", "--port", String(CONTROL_PORT)], { cwd: root });
  run("./gradlew", ["assembleDebug", "-q"], {
    cwd: android,
    env: {
      ...process.env,
      ANDROID_HOME: sdk,
      JAVA_HOME: process.env.JAVA_HOME ?? "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
    },
  });
}
if (!existsSync(apk)) fail("no build yet: run it without --no-build");
if (!process.env.SHOTS_ONLY) rmSync(pictures, { recursive: true, force: true });
mkdirSync(pictures, { recursive: true });

const wrong = [];
const screen = (file) =>
  writeFileSync(
    file,
    execFileSync(join(sdk, "platform-tools/adb"), ["-e", "exec-out", "screencap", "-p"], {
      maxBuffer: 1 << 28,
    }),
  );
const shoot = (name) => {
  const raw = join(out, "screen.png");
  const file = join(pictures, `${name}.jpg`);
  screen(raw);
  // The screen's own PNG has an alpha channel, which Google refuses.
  run("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "95", raw, "--out", file]);
  const [, width, height] = /pixelWidth: (\d+)\s+pixelHeight: (\d+)/.exec(
    run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]),
  );
  if (`${width} x ${height}` !== SIZE) wrong.push(`${name}: ${width} x ${height}, not ${SIZE}`);
  step(`${name}: ${width} x ${height}`);
};
const putBack = [];
const server = await pictureServer({ port, controlPort: CONTROL_PORT, shoot, putBack, short: true });

const timeZone = familyTimeZone();
/** The status bar's own pretend mode: full signal, a full battery, no notifications. */
const bar = (command, extras = "") =>
  shell(`am broadcast -a com.android.systemui.demo -e command ${command} ${extras}`);
let browser;
let problem;
try {
  stage(putBack, { language, timeZone, short: true });
  shell("wm size 1080x1920");
  shell("wm density 420");
  shell("cmd uimode night no");
  shell(`cmd alarm set-timezone ${timeZone}`);
  if (process.env.SHOTS_CLOCK) {
    // The phone's own clock too, today at that time, so what is now, next and due fits it.
    shell("settings put global auto_time 0");
    const minutes = (text) => text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    const [seconds, time] = shell("date +%s,%H:%M").trim().split(",");
    shell(
      `cmd alarm set-time ${Number(seconds) + 60 * (minutes(process.env.SHOTS_CLOCK) - minutes(time))}000`,
    );
  }
  try {
    adb("uninstall", APP_ID);
  } catch {
    // Not installed yet.
  }
  adb("install", apk);
  // Without it the app's requests to this Mac hang, with no error (Android 17 on).
  shell(`pm grant ${APP_ID} android.permission.ACCESS_LOCAL_NETWORK`);
  shell(`cmd locale set-app-locales ${APP_ID} --locales ${LOCALES[language]}`);
  // The system's own ("Set a screen lock", "Your time zone changed"): the pretend mode leaves their icons.
  for (const key of shell("cmd notification list").split("\n").filter(Boolean))
    shell(`cmd notification snooze --for 3600000 '${key.trim()}'`);
  shell("settings put global sysui_demo_allowed 1");
  bar("enter");
  bar(
    "clock",
    `-e hhmm ${familyTime(timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(":", "")}`,
  );
  bar("battery", "-e level 100 -e plugged false");
  // One at a time, or a second Wi-Fi sign stands in the hidden phone signal's place.
  bar("network", "-e wifi hide");
  bar("network", "-e mobile hide");
  bar("network", "-e wifi show -e level 4 -e fully true");
  bar("notifications", "-e visible false");
  server.heard();
  shell(`am start -W -n ${APP_ID}/.MainActivity`);
  adb("forward", `tcp:${CDP_PORT}`, `localabstract:webview_devtools_remote_${shell(`pidof ${APP_ID}`)}`);
  browser = await chromium.connectOverCDP(`http://localhost:${CDP_PORT}`);
  const page = browser.contexts()[0].pages()[0];
  await page.waitForLoadState();
  // As after the age question, which an emulator with no Google account can't answer (lib/native/ageMark.ts).
  await page.evaluate(() => localStorage.setItem("caretook:age-check", "open"));
  await page.reload();
  // The app goes on to the sign-in page by itself; a script put in before that is lost.
  await page.waitForSelector('input[name="email"]', { timeout: 60_000 });
  await page.evaluate(
    await pictureScript({ host: "10.0.2.2", controlPort: CONTROL_PORT, screens, language, short: true }),
  );
  problem = await server.finished;
  if (problem) screen(join(out, "failed.png"));
} finally {
  undoAll(putBack);
  // Each on its own: with the emulator gone, the first error is the one to read.
  for (const clean of [
    () => browser?.close(),
    () => server.close(),
    () => bar("exit"),
    () => shell("settings put global auto_time 1"),
    () => shell("wm size reset"),
    () => shell("wm density reset"),
  ])
    try {
      await clean();
    } catch (error) {
      console.error(`not put back: ${error.message}`);
    }
}
if (problem) fail(`${problem} (${join(out, "failed.png")})`);
if (wrong.length) fail(wrong.join("\n"));
console.log(`${screens.length} pictures: ${pictures}`);
