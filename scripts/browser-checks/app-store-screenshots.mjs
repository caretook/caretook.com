// The App Store's pictures (ops/app-store.md, _The screenshots_): the real app,
// built for the iPhone, in an iPhone 17 Pro Max simulator of its own ("Caretook
// pictures"), 1320 x 2868, light, with the fictional sample group. Run by hand,
// not in the manifest: it needs Xcode, and takes minutes to build.
//
//   NATIVE_APP_ORIGINS=1 risa serve --restart --built    the worktree's server, open to the app
//   PORT=<WEB_PORT> PG_CONTAINER=<container> [SHOTS_ONLY=<pattern>] \
//     node scripts/browser-checks/app-store-screenshots.mjs [--no-build]
//
// The build's flags read as production's, so a feature that is off there isn't
// in a picture. The page signs in as member@, goes from screen to screen by the
// app's own router and says when each is still; this script then takes the
// picture (JPEG, which has no transparency: Apple refuses it). For the run the
// group has a family's name and nothing overdue: its rows are changed in SQL
// (`stage`) and put back at the end. `--no-build` uses the last build. Everything goes to a folder in
// the OS temp folder, whose path it prints; no picture is ever committed. It
// fails when a picture isn't Apple's size.
import { mkdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import { join } from "node:path";

import { DEV_FAMILY, PASSWORD, psql } from "./fixtures.mjs";
import {
  APP_ID,
  buildApp,
  builtApp,
  fail,
  install,
  passOnTo,
  run,
  serverAnswers,
  signInPage,
  simctl,
  simulator,
  step,
} from "./iphone-app.mjs";
import { tapSource } from "./tap-list.mjs";

const SIZE = "1320 x 2868";
const SCRIPT = "app-store.js";
const CONTROL_PORT = Number(process.env.SHOTS_CONTROL_PORT ?? 7392);
/** The page says nothing for this long: it's stuck. A new simulator on a busy Mac takes two minutes to its first word. */
const SILENCE_MS = 300_000;
const out = join(os.tmpdir(), "caretook-app-store");
const pictures = join(out, "pictures");
const port = process.env.PORT ?? fail("PORT: the worktree's WEB_PORT");
const only = new RegExp(process.env.SHOTS_ONLY ?? "");

/** Days enough that no screen here shows a todo moved so far. */
const AWAY_DAYS = 120;
const LIVE = `group_id = '${DEV_FAMILY}' AND deleted_at IS NULL`;
/**
 * The day as a store's picture shows it: a family's name on the group, and the
 * overdue todos out of view. `putBack` takes how to undo each change made.
 */
function stage(putBack) {
  const name = psql(`SELECT name FROM care_group WHERE id = '${DEV_FAMILY}'`);
  const late = psql(
    `SELECT string_agg(quote_literal(id), ',') FROM todo WHERE ${LIVE} AND done_at IS NULL AND due_on <= (now() AT TIME ZONE '${PHONE.timeZone}')::date AND (due_on < (now() AT TIME ZONE '${PHONE.timeZone}')::date OR due_time IS NOT NULL)`,
  );
  const quoted = (text) => `'${text.replaceAll("'", "''")}'`;
  const rename = (to) => psql(`UPDATE care_group SET name = ${quoted(to)} WHERE id = '${DEV_FAMILY}'`);
  const move = (days) => late && psql(`UPDATE todo SET due_on = due_on + (${days}) WHERE id IN (${late})`);
  putBack.push(() => rename(name));
  rename("Edie's Family");
  move(AWAY_DAYS);
  putBack.push(() => move(-AWAY_DAYS));
}

// In the family's own time zone: elsewhere every time shows twice.
const PHONE = {
  name: "Caretook pictures",
  type: "iPhone 17 Pro Max",
  timeZone: psql(`SELECT time_zone FROM care_recipient WHERE group_id = '${DEV_FAMILY}' LIMIT 1`),
};

/**
 * The pictures, in the store's order. `path`: the group's page. `ready`: what
 * shows once its data is there. `jot`: the line typed into Jot, opened there.
 * The care booklet isn't one (ops/app-store.md).
 */
const SCREENS = [
  { name: "1-timeline", path: "/timeline", ready: "main ol > li" },
  { name: "2-medications", path: "/medications/schedule", ready: "main li" },
  { name: "3-planner", path: "/planner", ready: "main li" },
  { name: "4-todos", path: "/todos", ready: "main li" },
  {
    name: "5-jot",
    path: "/timeline",
    ready: "main ol > li",
    jot: "Walked to the mailbox with the walker; bp 128/76",
  },
].filter(({ name }) => only.test(name));

/** Runs in the page: signs in, then shows each screen and waits for its picture. */
function pageDriver(signIn, { control, group, password, screens }) {
  const tell = (path, body) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) }).then((answer) =>
      answer.json(),
    );
  const { page } = window.__tap;
  const start = async () => {
    await signIn(page, { group, password });
    page.group = group;
    for (const { name, path, ready, jot } of screens) {
      await page.go(path, () => page.one(ready));
      await document.fonts.ready;
      scrollTo(0, 0);
      if (jot) {
        page.one("[data-tab-bar-jot]").click();
        const line = await page.until(() => page.one("[data-sheet=panel] textarea"), "Jot");
        await page.quiet();
        page.type(line, jot);
        await page.until(() => page.one("[data-sheet=panel] [data-quick-card]"), "what Jot made of it");
      }
      document.activeElement?.blur();
      await page.quiet(2000);
      await tell("/shoot", { name });
    }
    await tell("/done", {});
  };
  start().catch((error) => tell("/failed", { error: `${error?.message ?? error}` }).catch(() => {}));
}

await serverAnswers(port);
if (!process.argv.includes("--no-build")) buildApp({ out, control: CONTROL_PORT, script: SCRIPT });
const app = builtApp({
  out,
  script: SCRIPT,
  source: `${tapSource()}\n(${pageDriver})(${signInPage}, ${JSON.stringify({
    control: `http://localhost:${CONTROL_PORT}/shots`,
    group: `/app/groups/${DEV_FAMILY}`,
    password: PASSWORD,
    screens: SCREENS,
  })});`,
});
if (!SCREENS.length) fail("SHOTS_ONLY names no picture");
if (only.source === "(?:)") rmSync(pictures, { recursive: true, force: true });
mkdirSync(pictures, { recursive: true });

let end;
const finished = new Promise((resolve) => (end = resolve));
let silence = setTimeout(() => {}, 0);
const heard = () => {
  clearTimeout(silence);
  silence = setTimeout(() => end("the page went silent"), SILENCE_MS);
};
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
const passOn = passOnTo(port);
const control = createServer(async (request, response) => {
  if (!request.url.startsWith("/shots/")) return passOn(request, response);
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("content-type", "application/json");
  let body = "";
  for await (const chunk of request) body += chunk;
  heard();
  const said = body ? JSON.parse(body) : {};
  if (request.url === "/shots/shoot") {
    try {
      shoot(said.name);
    } catch (error) {
      end(`${said.name}: ${error.message}`);
    }
  }
  response.end("{}");
  if (request.url === "/shots/failed") end(said.error);
  if (request.url === "/shots/done") end();
});
control.keepAliveTimeout = 0;
// Before any row changes: a port in use ends the run here, with the group as it was.
await new Promise((resolve, reject) => {
  control.once("error", reject).listen(CONTROL_PORT, "127.0.0.1", resolve);
}).catch((error) => fail(`port ${CONTROL_PORT} (SHOTS_CONTROL_PORT): ${error.message}`));

const udid = simulator(PHONE);
step("simulator ready");
let problem;
const putBack = [];
// Stopped by hand, it ends as a run that failed does: the rows go back.
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => end(`stopped (${signal})`));
try {
  stage(putBack);
  simctl("ui", udid, "appearance", "light");
  // The family's own time, so the day fits the clock; full signal, a full battery.
  const time = new Date().toLocaleTimeString("en-US", {
    timeZone: PHONE.timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  simctl("status_bar", udid, "override", "--time", time.replace(/\s.*/, ""), "--dataNetwork", "wifi", "--wifiMode", "active",
    "--wifiBars", "3", "--cellularMode", "active", "--cellularBars", "4", "--batteryState", "discharging",
    "--batteryLevel", "100"); // prettier-ignore
  install(udid, app);
  heard();
  simctl("launch", udid, APP_ID);
  problem = await finished;
  if (problem) simctl("io", udid, "screenshot", join(out, "failed.png"));
} finally {
  // Each on its own: one that fails leaves the others, and what is closed below, to go on.
  for (const undo of putBack) {
    try {
      undo();
    } catch (error) {
      // Said at once: where the run itself threw, nothing after this is.
      console.error(`The sample group wasn't put back whole: ${error.message}`);
      process.exitCode = 1;
    }
  }
  clearTimeout(silence);
  control.closeAllConnections();
  control.close();
  simctl("shutdown", udid);
}
if (problem) fail(`${problem} (${join(out, "failed.png")})`);
if (wrong.length) fail(wrong.join("\n"));
console.log(`${SCREENS.length} pictures: ${pictures}`);
