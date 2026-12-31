// The app's half of the easy entry pictures (marketing-pair.mjs), from the real
// iPhone app in a simulator: Jot's line, a cuff's photo, a bottle's label, a
// printed list and a visit's paper, each put in as a person would, with
// made-up sources drawn here. Run by hand, not in the manifest: it needs Xcode,
// and takes minutes to build. It writes `<name>-<theme>[.es].png` into a
// folder; the generator then puts each under its source:
//
//   NATIVE_APP_ORIGINS=1 risa serve
//   PORT=<WEB_PORT> PG_CONTAINER=<container> [PHONE="iPhone 17 Pro"] [LANGS=en,es] [SHOTS=name,…] \
//     node scripts/browser-checks/easy-entry-app.mjs [--no-build]
//   PAIR_RESULTS=<that folder> SHOTS=<the easy- names> … node scripts/browser-checks/marketing-screenshots.mjs
//
// A simulator has no camera, and an Xcode before 27 leaves the phone's own
// model out, so the photos are chosen files and the cuff's numbers are said by
// a stand-in for the model (DisplayPhoto); the paper's title and summary are
// typed in here (`PAPER`), so its picture is retaken once the app writes a
// summary. The label's and the list's words are read by the phone's own reader. Every flag is on in this build alone. The
// simulator named by PHONE is left running, with the app taken off it.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import { join } from "node:path";

import { chromium } from "@playwright/test";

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
import { CUFF, JOT_SAID, LIST, pairPage, PAPER } from "./marketing-pair.mjs";
import { tapSource } from "./tap-list.mjs";

const SCRIPT = "easy-entry.js";
const CONTROL_PORT = Number(process.env.SHOTS_CONTROL_PORT ?? 7393);
const SILENCE_MS = 180_000;
const out = join(os.tmpdir(), "caretook-easy-entry");
const pictures = join(out, "pictures");
const port = process.env.PORT ?? fail("PORT: the worktree's WEB_PORT");
const names = ["easy-jot", "easy-reading", "easy-bottle", "easy-list", "easy-paper"].filter(
  (name) => !process.env.SHOTS || process.env.SHOTS.split(",").includes(name),
);
const langs = (process.env.LANGS ?? "en,es").split(",");
const LIVE = `group_id = '${DEV_FAMILY}' AND deleted_at IS NULL`;

/** Turns every feature flag on in the built pages: a native build's flags read as production's. */
function flagsOn(pages) {
  const assets = join(pages, "assets");
  let turned = 0;
  for (const name of readdirSync(assets).filter((n) => n.endsWith(".js"))) {
    const file = join(assets, name);
    const code = readFileSync(file, "utf8");
    if (!/usageCounts:\{/.test(code)) continue;
    writeFileSync(
      file,
      code.replaceAll(/production:(?:!1|false)/g, () => (turned++, "production:!0")),
    );
  }
  if (!turned) fail("no flag found in the built pages");
  step(`${turned} flags on`);
}

/** The drawn sources as the files a person would choose: photos, and the paper as a PDF. */
async function sources() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 440 }, deviceScaleFactor: 5 });
  const files = {};
  for (const name of ["easy-reading", "easy-bottle", "easy-list"]) {
    await page.setContent(pairPage(name, { result: "", language: "en" }));
    const photo = await page.locator(".source").screenshot({ type: "jpeg", quality: 92 });
    files[name] = { name: "photo.jpg", type: "image/jpeg", data: photo.toString("base64") };
  }
  await page.setContent(pairPage("easy-paper", { result: "", language: "en" }));
  await page.addStyleTag({
    content: "body { width: auto; height: auto; } .then, .result { display: none; }",
  });
  const pdf = await page.pdf({ width: "6in", height: "4in", printBackground: true });
  files["easy-paper"] = {
    name: "after-visit-summary.pdf",
    type: "application/pdf",
    data: pdf.toString("base64"),
  };
  await browser.close();
  return files;
}

/** Runs in the page: signs in, then brings each screen up and waits for its pictures. */
function pageDriver(
  signIn,
  { control, group, password, names, files, said, cuff, list, paper, title, timeline },
) {
  const tell = (path, body) =>
    fetch(`${control}${path}`, { method: "POST", body: JSON.stringify(body) }).then((answer) =>
      answer.json(),
    );
  const { page } = window.__tap;
  const until = (test, what, ms = 45_000) => page.until(test, what, ms);

  // The phone's own model, said by us, and a camera that shows nothing: with none, the app takes PDFs alone.
  // What reads a photo's words (TextCapture's readPicture) stays the phone's own.
  const bridge = window.Capacitor;
  const native = bridge.nativePromise.bind(bridge);
  bridge.nativePromise = (plugin, method, options) => {
    if (plugin === "TextCapture" && method === "available")
      return native(plugin, method, options).then((phone) => ({ ...phone, camera: true }));
    if (plugin === "TextCapture" && ["start", "place", "hold", "resume", "stop", "settle"].includes(method))
      return Promise.resolve({ ok: true });
    if (plugin !== "DisplayPhoto") return native(plugin, method, options);
    const answers = {
      available: { model: true },
      hold: { ok: true },
      ask: { text: options?.what === "kind" ? "cuff" : `${cuff.systolic}\n${cuff.diastolic}\n${cuff.pulse}` },
    };
    return Promise.resolve(answers[method] ?? {});
  };

  // The local file store's links are the site's own paths, which lead nowhere in the app.
  const plain = window.fetch.bind(window);
  window.fetch = (to, init) =>
    plain(typeof to === "string" && to.startsWith("/dev/files/") ? `${control}${to}` : to, init);

  const choose = async (selector, { name, type, data }) => {
    const input = await until(() => page.all(selector)[0], selector);
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const chosen = new DataTransfer();
    chosen.items.add(new File([bytes], name, { type }));
    input.files = chosen.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const hideOver = (el) => {
    for (let at = el; at.parentElement && at.tagName !== "MAIN"; at = at.parentElement)
      for (let over = at.previousElementSibling; over; over = over.previousElementSibling)
        over.style.display = "none";
    scrollTo(0, 0);
  };
  const tap = async (selector, what = selector) => (await until(() => page.one(selector), what)).click();
  /** Goes to a page of the group, by the app's own router. */
  const go = async (path, ready) => {
    await window.__reactRouterDataRouter.navigate(`${group}${path}`);
    return until(() => page.one(ready), `${path}: ${ready}`);
  };

  // Each brings its screen up and answers with the element its picture starts at.
  const SCREENS = {
    async "easy-jot"() {
      await go("/timeline", "main ol > li");
      await tap("[data-tab-bar-jot]");
      page.type(await until(() => page.one('textarea[name="quickEntry"]'), "Jot"), said);
      await page.quiet(1500);
      await tap('[data-quick-entry] button[type="submit"]');
      await until(() => page.all("main ol > li").find((li) => /mailbox/.test(li.textContent)), "the entry");
      await until(() => !page.one("[data-sheet=panel]"), "Jot to close");
      // In Spanish Jot keeps the line as one note, and opens it.
      await go("/timeline", "main [data-day-header]");
      await until(() => page.screen(timeline), "the timeline's rows");
      await page.quiet(2000);
      const day = page.one("main [data-day-header]");
      hideOver(day);
      for (const button of page.all("button", day)) button.style.display = "none";
      for (const toast of page.all("[data-toast]")) toast.style.display = "none";
      return page.one("header button, header a");
    },
    async "easy-reading"() {
      await go("/timeline/new/vital?type=bloodPressure", '[data-sheet="panel"] [data-scan-button]');
      await tap("[data-scan-button]");
      await choose("[data-display-own]", files["easy-reading"]);
      await page.quiet(2500);
      const done = await until(
        () => page.one('[data-scan-foot] [data-scan-done], [data-scan-to="done"], [data-scan-primary]'),
        "Done",
      );
      done.click();
      await until(() => page.one("[data-scan-review] [data-scan-card]"), "the check");
      await page.quiet(1500);
      // Its photo is the picture's own top half: here, the numbers read off it.
      for (const el of page.all("[data-scan-card-picture], [data-scan-card-enlarge]"))
        (el.closest("figure") ?? el).style.display = "none";
      return page.one("[data-scan-card]");
    },
    async "easy-bottle"() {
      await go("/medications/list/new", "[data-scan-button]");
      await tap("[data-scan-button]");
      await choose("[data-scan-file]", files["easy-bottle"]);
      await page.quiet(1500);
      await tap('[data-scan-way="done"]');
      return until(() => page.one("[data-scan-review] [data-scan-row]"), "the label's check");
    },
    async "easy-list"() {
      await go("/medications/list/new", "[data-scan-button]");
      await tap("[data-scan-button]");
      await choose("[data-scan-file]", files["easy-list"]);
      await page.quiet(1500);
      await tap('[data-scan-way="done"]');
      await until(() => page.one("[data-scan-review] [data-scan-row]"), "the list's review");
      await page.quiet(1000);
      await tap("[data-scan-save]");
      await until(() => !page.one("[data-scan-review]"), "the list to be saved");
      await go("/medications/list", "main li");
      const first = await until(
        () => page.all("main li").find((li) => li.textContent.includes(list[0].split(" ")[0])),
        "the first medicine",
      );
      while (first.previousElementSibling) first.previousElementSibling.remove();
      hideOver(first);
      for (const toast of page.all("[data-toast]")) toast.style.display = "none";
      return first;
    },
    async "easy-paper"() {
      await go("/entries/new?kind=paperwork", "main");
      await choose('[data-paper-input="pdf"]', files["easy-paper"]);
      const summary = await until(() => page.one('textarea[name="paper-summary"]'), "the paper's check");
      await until(() => !page.one("[data-paper-reading]"), "the paper to be read");
      await page.quiet(1500);
      page.type(page.one('input[name="paper-title"]'), title);
      page.type(page.one('textarea[name="paper-summary"]') ?? summary, paper);
      await page.quiet(800);
      await tap("[data-scan-save]");
      await until(() => page.one("[data-entry-summary]"), "the paper's page");
      // Its file is kept on the server: nothing says it still waits.
      await until(
        () => !/Waiting to upload|Esperando|Pendiente/.test(document.querySelector("main").textContent),
        "the upload",
      );
      await page.quiet(2000);
      for (const toast of page.all("[data-toast]")) toast.style.display = "none";
      // From its files on, so the summary shows too.
      const file = page.one("main [data-region=files]") ?? page.named(/^(Files|Archivos)$/, page.one("main"));
      for (const add of page
        .all("main button")
        .filter((b) => /^(Add image|Agregar imagen)$/.test(b.textContent.trim())))
        add.style.display = "none";
      return file;
    },
  };

  const start = async () => {
    await signIn(page, { group, password, title: timeline });
    page.group = group;
    for (const name of names) {
      try {
        const from = await SCREENS[name]();
        await document.fonts.ready;
        document.activeElement?.blur();
        await page.quiet(1500);
        await tell("/shoot", { name, top: from.getBoundingClientRect().top, width: innerWidth });
      } catch (error) {
        const seen = [
          ...new Set(
            page
              .all("*")
              .flatMap((el) => el.getAttributeNames().filter((a) => /^data-(scan|display|paper)/.test(a))),
          ),
        ];
        await tell("/missed", { name, error: `${error?.message ?? error}`, seen: seen.join(" ") });
      }
      // A fresh page for the next: nothing hidden, no sheet open.
      if (name !== names.at(-1)) {
        sessionStorage.setItem("easy-entry-left", names.slice(names.indexOf(name) + 1).join());
        location.href = `${group}/timeline`;
        return;
      }
    }
    await tell("/done", {});
  };
  const left = sessionStorage.getItem("easy-entry-left");
  if (left) names = left.split(",");
  start().catch((error) => tell("/failed", { error: `${error?.message ?? error}` }).catch(() => {}));
}

await serverAnswers(port);
if (!process.argv.includes("--no-build"))
  buildApp({ out, control: CONTROL_PORT, script: SCRIPT, edit: flagsOn });
if (process.argv.includes("--build-only")) process.exit(0);
if (!names.length) fail("SHOTS names no picture");
mkdirSync(pictures, { recursive: true });
const files = await sources();
for (const [name, { data, type }] of Object.entries(files))
  writeFileSync(join(out, `${name}.${type.split("/")[1]}`), Buffer.from(data, "base64"));

let end;
let lang = "en";
let silence = setTimeout(() => {}, 0);
const heard = () => {
  clearTimeout(silence);
  silence = setTimeout(() => end("the page went silent"), SILENCE_MS);
};
const missed = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function shoot({ name, top, width }) {
  for (const theme of ["light", "dark"]) {
    simctl("ui", udid, "appearance", theme);
    await sleep(1500);
    const file = join(pictures, `${name}-${theme}${lang === "es" ? ".es" : ""}.png`);
    simctl("io", udid, "screenshot", file);
    if (process.env.WHOLE) run("cp", [file, join(out, `whole-${name}-${theme}-${lang}.png`)]);
    const [, w, h] = /pixelWidth: (\d+)\s+pixelHeight: (\d+)/
      .exec(run("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]))
      .map(Number);
    const y = Math.max(0, Math.round((top - 10) * (w / width)));
    run("sips", ["-c", String(Math.min(h - y, w)), String(w), "--cropOffset", String(y), "0", file]);
  }
  simctl("ui", udid, "appearance", "light");
  step(`${name} (${lang})`);
}
const passOn = passOnTo(port);
const control = createServer(async (request, response) => {
  if (!request.url.startsWith("/shots/")) return passOn(request, response);
  response.setHeader("access-control-allow-origin", "*");
  if (request.url.startsWith("/shots/dev/files/")) {
    heard();
    response.setHeader("access-control-allow-methods", "GET, PUT");
    response.setHeader("access-control-allow-headers", "*");
    if (request.method === "OPTIONS") return response.end();
    request.url = request.url.slice("/shots".length);
    delete request.headers.origin;
    return passOn(request, response);
  }
  response.setHeader("content-type", "application/json");
  let body = "";
  for await (const chunk of request) body += chunk;
  heard();
  const said = body ? JSON.parse(body) : {};
  if (request.url === "/shots/shoot")
    await shoot(said).catch((error) => end(`${said.name}: ${error.message}`));
  if (request.url === "/shots/missed") {
    simctl("io", udid, "screenshot", join(out, `missed-${said.name}-${lang}.png`));
    missed.push(`${said.name} (${lang}): ${said.error}`);
    step(`MISSED ${missed.at(-1)}\n  ${said.seen}`);
  }
  response.end("{}");
  if (request.url === "/shots/failed") end(said.error);
  if (request.url === "/shots/done") end();
});
control.keepAliveTimeout = 0;
await new Promise((resolve, reject) => {
  control.once("error", reject).listen(CONTROL_PORT, "127.0.0.1", resolve);
}).catch((error) => fail(`port ${CONTROL_PORT} (SHOTS_CONTROL_PORT): ${error.message}`));

const udid = simulator({ name: process.env.PHONE ?? "iPhone 17 Pro" });
const member = psql(`SELECT id FROM "user" WHERE email = 'member@example.com'`);
const kept = psql(`SELECT coalesce(preferences, '{}'::jsonb) FROM "user" WHERE id = '${member}'`);
// The phone's zone is the Mac's: with the family in it too, no time shows twice.
const zone = psql(`SELECT time_zone FROM care_recipient WHERE group_id = '${DEV_FAMILY}' LIMIT 1`);
const setZone = (to) =>
  psql(`UPDATE care_recipient SET time_zone = '${to}' WHERE group_id = '${DEV_FAMILY}'`);
let problem;
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => end?.(`stopped (${signal})`));
try {
  setZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  simctl("ui", udid, "appearance", "light");
  for (lang of langs) {
    const since = psql("SELECT now()");
    psql(
      `UPDATE "user" SET preferences = coalesce(preferences, '{}'::jsonb) || '${JSON.stringify({ language: lang, daySummary: "off" })}'::jsonb WHERE id = '${member}'`,
    );
    const app = builtApp({
      out,
      script: SCRIPT,
      source: `${tapSource()}\n(${pageDriver})(${signInPage}, ${JSON.stringify({
        control: `http://localhost:${CONTROL_PORT}/shots`,
        group: `/app/groups/${DEV_FAMILY}`,
        password: PASSWORD,
        names,
        files,
        said: JOT_SAID,
        cuff: CUFF,
        list: LIST,
        paper: PAPER.summary[lang],
        title: PAPER.title,
        timeline: lang === "es" ? "Cronología" : "Timeline",
      })});`,
    });
    install(udid, app);
    const finished = new Promise((resolve) => (end = resolve));
    heard();
    simctl("launch", udid, APP_ID, "-AppleLanguages", lang === "es" ? "(es-MX)" : "(en-US)");
    problem = await finished;
    if (problem) simctl("io", udid, "screenshot", join(out, "failed.png"));
    for (const table of ["timeline_entry", "medication"])
      psql(`UPDATE ${table} SET deleted_at = now() WHERE ${LIVE} AND created_at > '${since}'`);
    if (problem) break;
  }
} finally {
  clearTimeout(silence);
  setZone(zone);
  psql(`UPDATE "user" SET preferences = '${kept.replaceAll("'", "''")}'::jsonb WHERE id = '${member}'`);
  simctl("uninstall", udid, APP_ID);
  control.closeAllConnections();
  control.close();
}
if (problem) fail(`${problem} (${join(out, "failed.png")})`);
if (missed.length) fail(missed.join("\n"));
console.log(`the app's halves: ${pictures}`);
