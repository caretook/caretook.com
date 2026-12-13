// The marketing site's app pictures. A generator, not a check: it signs in as
// the seed users and captures set screens on a 420 px phone (the booklet on a
// 1280 px desktop screen), in light and dark, as WebP into SCREENSHOTS_DIR (a `caretook-screenshots` folder in the OS temp
// folder, outside the repo). Then scripts/project/screenshots-upload.mjs puts
// them on the image host and rewrites the site's manifest: generator, then
// uploader, as ops/runbook.md's "Marketing pictures (Vercel Blob)" says.
//
//   BASE=http://localhost:<WEB_PORT> PG_CONTAINER=<container> [SHOTS=name,…] [SHOT_NOW=<ISO time>] \
//     node scripts/browser-checks/marketing-screenshots.mjs
//
// SHOTS takes only the named pictures (the keys of `SCREENSHOTS` in
// apps/web/app/routes/marketing/site/screenshots.ts); without it, every one.
// It is a Playwright script, not a spec: it is not in the manifest and
// `risa browser` doesn't run it. Needs a freshly reset stack
// (`pnpm datastore:reset`) so only seed data shows, and a running check build
// (`risa serve --built`). Fictional seed data only.
//
// Each screen is written twice, scaled to 840 and 420 px wide:
// <name>-<theme>-840.webp (a phone's 2x render; the desktop's scaled down) and
// <name>-<theme>-420.webp, for `srcset`. The
// names, sizes and alt text the site uses are in site/screenshots.ts: keep the
// two in step.
//
// The section screens (medications to profile, search; symptoms is the
// timeline filtered to them) are each one page in Edie's Family, as member@ (an
// owner), once its first item shows. timeline-rows
// opens the Today card when it's collapsed; note-full is a seeded note on its
// full-screen entry page. The booklet is its weekly dose chart's print preview
// on a desktop screen (print media: black on white in both themes); quick-entry is Jot's sheet with a line typed, never
// saved; easy-mode is the timeline as easyhelper@ and members the timeline as
// easyviewer@ (family with the right access); offline is the timeline with the
// browser offline and PowerSync stopped, once the offline banner shows (after
// its grace, about 10 s on a built server; every other picture waits for a
// connection, so shows none). assistants is no app page: it is
// marketing-chat.html, a staged chat with Claude using Caretook (fictional).
//
// For the live pictures it writes one note, a routine checkup (caretaker@
// typing in it, for the Live now banner), and one event, a family lunch
// (caretaker@ and member@ typing in it, for the editor), then soft-deletes
// both; for the cards shot it sets member@'s timeline layout, then restores
// it. Captures are viewport-only (a full-page capture once hung headless
// Chrome for an hour) and give up after 10 s.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

import { SCREENSHOT_FRAMES } from "../../apps/web/app/routes/marketing/site/screenshotFrames.ts";
import {
  SCREENSHOTS_DIR as OUT,
  SCREENSHOTS_FILE,
  WIDTHS,
  pictureFrames,
} from "../project/screenshots-upload.mjs";
import { BASE, DEV_FAMILY as GROUP, PASSWORD as PW, psql, randomIp, signIn, waitFor } from "./fixtures.mjs";

// The search page's everyday word, and the booklet page pictured (its weekly dose chart).
const SEARCH = "pressure";
const BOOKLET_PAGES = "weekly";
// The margin round the booklet's sheet in its picture (CSS pixels).
const BOOKLET_MARGIN = 32;
// A section's screen: its page in Edie's Family, and what shows once its data has synced.
const PAGES = {
  medications: ["medications/schedule", "main li"],
  todos: ["todos", "main li"],
  planner: ["planner", "main li"],
  calendars: ["settings/calendar", 'main [data-section="reminders"]'],
  providers: ["providers", "main li"],
  "care-periods": ["periods", "main li"],
  profile: ["profile", "main[data-profile] h2"],
  search: [`search?q=${SEARCH}`, "main [data-result]"],
  // Scrolled to the filter chips (the optional third item), so at least three
  // ratings show above the bottom bar.
  symptoms: ["timeline?kind=symptom", "main ol > li", "[data-timeline-filters] > :nth-child(2)"],
};
const ALL = [
  "timeline-rows",
  "vitals",
  "timeline-cards",
  "members",
  "live-now",
  "live-note",
  "note-full",
  ...Object.keys(PAGES),
  "assistants",
  "booklet",
  "quick-entry",
  "easy-mode",
  "offline",
];
const SHOTS =
  process.env.SHOTS?.split(",")
    .map((n) => n.trim())
    .filter(Boolean) ?? ALL;
const unknown = SHOTS.filter((n) => !ALL.includes(n));
if (unknown.length) {
  console.log(`FAIL SHOTS names no picture: ${unknown.join(", ")}`);
  process.exit(1);
}
const wanted = (...names) => names.some((n) => SHOTS.includes(n));
// The phones' clock: SHOT_NOW starts it at that instant (it then runs on), for
// a stack seeded as if then, so the pictures show daytime whenever they're
// taken: reset with the seed's SEED_NOW at the same instant first
// (`SEED_NOW=<ISO time> pnpm datastore:reset`).
const SHOT_NOW = process.env.SHOT_NOW ? new Date(process.env.SHOT_NOW) : null;
if (SHOT_NOW && Number.isNaN(SHOT_NOW.getTime())) {
  console.log(`FAIL SHOT_NOW is no time: ${process.env.SHOT_NOW}`);
  process.exit(1);
}
// A screen: the site's frame (its viewport) with a pixel ratio, a phone's 2x
// so one render gives both widths.
const FRAMES = {
  phone: { ...SCREENSHOT_FRAMES.phone, scale: 2, mobile: true },
  desktop: { ...SCREENSHOT_FRAMES.desktop, scale: 1, mobile: false },
};
// Each picture's frame, from site/screenshots.ts (read as text: plain Node can't load it).
const FRAME_OF = pictureFrames(readFileSync(SCREENSHOTS_FILE, "utf8"));
const QUALITY = 78;
// The staged chat the assistants picture shows, and the seeded note note-full opens.
const CHAT = readFileSync(new URL("marketing-chat.html", import.meta.url), "utf8");
const FULL_NOTE = "Phone call with Maria about today";
// Jot's typed line: a walk and a reading, two everyday logs.
const JOT_LINE = "Walked to the mailbox with the walker; bp 128/76";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const written = [];
let failures = 0;

const timeline = `/app/groups/${GROUP}/timeline`;
const EDITOR = ".ProseMirror";
const BANNER = 'main section[aria-label="Live now"]';
const rowsShown = () => document.querySelectorAll("main ol > li").length > 3;

/**
 * The device for a picture, in its frame from site/screenshots.ts: a phone at
 * 2x (so one render gives both sizes), or a desktop screen; each with its own
 * client IP for the sign-in limits. A device can shoot other pictures with the
 * same frame.
 */
async function openDevice(browser, name) {
  const frame = FRAMES[FRAME_OF[name]];
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width: frame.width, height: frame.height },
    deviceScaleFactor: frame.scale,
    isMobile: frame.mobile,
    timezoneId: "America/Los_Angeles",
    locale: "en-US",
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  if (SHOT_NOW) await context.clock.install({ time: SHOT_NOW });
  const page = await context.newPage();
  page.frame = frame;
  page.cdp = await context.newCDPSession(page);
  return page;
}

const scheme = (page, colorScheme) => page.emulateMedia({ colorScheme });

// Playwright's own screenshot has no WebP, so the capture goes through CDP;
// the clip's scale sets the file's width (the viewport times scale and pixel ratio).
async function capture(page, width, top = 0) {
  const { width: w, height: h, scale: ratio } = page.frame;
  const shot = page.cdp.send("Page.captureScreenshot", {
    format: "webp",
    quality: QUALITY,
    clip: { x: 0, y: top, width: w, height: h, scale: width / (w * ratio) },
  });
  return Promise.race([shot, sleep(10_000).then(() => null)]);
}

async function shoot(page, name, theme, { connected = true, keepFocus = false, scrollTo = null } = {}) {
  if (!wanted(name)) return;
  if (page.frame !== FRAMES[FRAME_OF[name]]) {
    console.log(`FAIL ${name}: shot on a device not in its frame (${FRAME_OF[name]})`);
    failures++;
    return;
  }
  // Connected, so the header shows no "Offline" chip (but in the offline and
  // chat pictures); then let fonts and transitions settle, and hide the caret.
  if (connected)
    await waitFor(page, () => window.caretookSync?.powersync.currentStatus.connected, { timeout: 20_000 });
  await page.evaluate((keep) => {
    if (!keep) document.activeElement?.blur?.();
    window.scrollTo(0, 0);
  }, keepFocus);
  // Scroll so the element's top sits 12 px under the app's header (when it sticks, else 12 px from the top).
  if (scrollTo)
    await page.evaluate((selector) => {
      const header = document.querySelector("header");
      const stuck = header && ["sticky", "fixed"].includes(getComputedStyle(header).position);
      const offset = (stuck ? header.getBoundingClientRect().bottom : 0) + 12;
      window.scrollTo(0, document.querySelector(selector).getBoundingClientRect().top + scrollY - offset);
    }, scrollTo);
  await sleep(800);
  // A capture's clip is in page coordinates: start it at the scroll.
  const top = scrollTo ? await page.evaluate(() => window.scrollY) : 0;
  for (const width of WIDTHS) {
    const result = await capture(page, width, top);
    const file = `${name}-${theme}-${width}.webp`;
    if (!result) {
      console.log(`FAIL ${file}: capture timed out`);
      failures++;
      continue;
    }
    writeFileSync(join(OUT, file), Buffer.from(result.data, "base64"));
    written.push(file);
    console.log(`wrote ${file} (${Math.round(statSync(join(OUT, file)).size / 1024)} KB)`);
  }
}

async function typeLines(page, lines) {
  const editor = page.locator(EDITOR);
  await editor.evaluate((el) => {
    el.focus();
    const sel = getSelection();
    sel.selectAllChildren(el);
    sel.collapseToEnd();
  });
  for (const [i, line] of lines.entries()) {
    if (i > 0 || (await editor.evaluate((el) => el.textContent.length > 0)))
      await page.keyboard.press("Enter");
    await page.keyboard.insertText(line);
    await sleep(150);
  }
}

const memberId = psql(`SELECT id FROM "user" WHERE email = 'member@example.com'`);
const savedPrefs = psql(`SELECT preferences::text FROM "user" WHERE id = '${memberId}'`);
const fullNoteId = psql(
  `SELECT id FROM timeline_entry WHERE group_id = '${GROUP}' AND title = '${FULL_NOTE}' AND deleted_at IS NULL LIMIT 1`,
);
// caretaker@ writes the live pictures' note and event. Its entries in Edie's Family
// before the run are kept; any other at the end is the run's own, so the cleanup
// finds one whose id was never read (a step threw between its creation and the read).
const caretakerId = psql(`SELECT id FROM "user" WHERE email = 'caretaker@example.com'`);
const caretakerEntries = () =>
  psql(`SELECT id FROM timeline_entry WHERE group_id = '${GROUP}' AND created_by = '${caretakerId}'`)
    .split("\n")
    .filter(Boolean);
const entriesBefore = new Set(caretakerEntries());
const setView = (view) =>
  psql(
    `UPDATE "user" SET preferences = coalesce(preferences, '{}'::jsonb) || '{"timelineView": "${view}"}'::jsonb WHERE id = '${memberId}'`,
  );

const browser = await chromium.launch();
let noteId = null;
let eventId = null;
try {
  const m = await openDevice(browser, "timeline-rows");
  const c = await openDevice(browser, "timeline-rows");
  setView("rows");
  // Straight to Edie's Family's timeline by URL (member@ also has Lou's Family).
  await signIn(m, "member@example.com", PW, { home: true });
  await m.goto(timeline);
  await waitFor(m, rowsShown, { timeout: 45_000 });

  // 1. Static screens, in both themes.
  for (const theme of ["light", "dark"]) {
    await scheme(m, theme);

    if (wanted("timeline-rows", "vitals")) {
      setView("rows");
      await m.goto(timeline);
      await waitFor(m, rowsShown, { timeout: 30_000 });
      // Both show the Today card open, opening it when it's collapsed (and closing it after).
      const collapsed = (await m.locator("main [data-today-card][data-collapsed]").count()) > 0;
      if (collapsed) await m.locator("main [data-today-toggle]").click();
      await m.locator('main [data-today-row="vitals"]').first().waitFor({ timeout: 5000 });
      await shoot(m, "timeline-rows", theme);
      await shoot(m, "vitals", theme);
      if (collapsed) await m.locator("main [data-today-toggle]").click();
    }

    if (wanted("timeline-cards")) {
      setView("cards");
      await m.goto(timeline);
      await waitFor(m, rowsShown, { timeout: 30_000 });
      await shoot(m, "timeline-cards", theme);
      setView("rows");
    }

    // A long seeded note, full screen, its text showing.
    if (wanted("note-full")) {
      await m.goto(`/app/groups/${GROUP}/entries/${fullNoteId}`);
      await m.locator(EDITOR, { hasText: "end-of-day rundown" }).waitFor({ timeout: 30_000 });
      await shoot(m, "note-full", theme);
    }

    for (const [name, [path, ready, scrollTo]] of Object.entries(PAGES)) {
      if (!wanted(name)) continue;
      await m.goto(`/app/groups/${GROUP}/${path}`);
      await m.locator(ready).first().waitFor({ state: "attached", timeout: 30_000 });
      await shoot(m, name, theme, { scrollTo });
    }

    // Jot with a line typed and its cards showing; closed unsaved.
    if (wanted("quick-entry")) {
      setView("rows");
      await m.goto(timeline);
      await waitFor(m, rowsShown, { timeout: 30_000 });
      await m.locator("[data-tab-bar-jot]").click();
      const box = m.locator('[data-quick-entry] textarea[name="quickEntry"]');
      await box.waitFor({ timeout: 10_000 });
      await box.fill(JOT_LINE);
      await m
        .locator("[data-quick-entry] [data-quick-cards] [data-quick-card]")
        .first()
        .waitFor({ timeout: 10_000 });
      await shoot(m, "quick-entry", theme, { keepFocus: true });
      await box.fill("");
      await m.keyboard.press("Escape");
    }
  }

  // The booklet's weekly dose chart as it prints, in its frame (a desktop screen).
  if (wanted("booklet")) {
    const d = await openDevice(browser, "booklet");
    await signIn(d, "member@example.com", PW, { home: true });
    await d.goto(`/app/groups/${GROUP}/booklet?pages=${BOOKLET_PAGES}`);
    await d.locator("main [data-booklet-page]").first().waitFor({ timeout: 45_000 });
    await d.emulateMedia({ media: "print" });
    // A print-like margin round the sheet (print media alone leaves it to `@page`, which a capture skips).
    await d.addStyleTag({ content: `@media print { body { padding: ${BOOKLET_MARGIN}px !important; } }` });
    for (const theme of ["light", "dark"]) {
      await scheme(d, theme);
      await shoot(d, "booklet", theme);
    }
    await d.context().close();
  }

  // 2. Easy mode: the timeline as the easy helper (an easy role is always easy).
  if (wanted("easy-mode")) {
    const e = await openDevice(browser, "easy-mode");
    await signIn(e, "easyhelper@example.com", PW, { home: true });
    await e.goto(timeline);
    await waitFor(e, rowsShown, { timeout: 45_000 });
    for (const theme of ["light", "dark"]) {
      await scheme(e, theme);
      await e.goto(timeline);
      await waitFor(e, rowsShown, { timeout: 30_000 });
      await shoot(e, "easy-mode", theme);
    }
    await e.context().close();
  }

  // Family with the right access: the timeline as the easy viewer (easy mode, read only).
  if (wanted("members")) {
    const v = await openDevice(browser, "members");
    await signIn(v, "easyviewer@example.com", PW, { home: true });
    await v.goto(timeline);
    await waitFor(v, rowsShown, { timeout: 45_000 });
    for (const theme of ["light", "dark"]) {
      await scheme(v, theme);
      await v.goto(timeline);
      await waitFor(v, rowsShown, { timeout: 30_000 });
      await shoot(v, "members", theme);
    }
    await v.context().close();
  }

  // The staged chat: a static page, no app, no sign-in.
  if (wanted("assistants")) {
    const a = await openDevice(browser, "assistants");
    await a.setContent(CHAT);
    for (const theme of ["light", "dark"]) {
      await scheme(a, theme);
      await shoot(a, "assistants", theme, { connected: false });
    }
    await a.context().close();
  }

  // 3. Offline: the timeline after the browser goes offline and PowerSync stops.
  if (wanted("offline")) {
    const o = await openDevice(browser, "offline");
    await signIn(o, "member@example.com", PW, { home: true });
    await o.goto(timeline);
    await waitFor(o, rowsShown, { timeout: 45_000 });
    await waitFor(o, () => window.caretookSync?.powersync.currentStatus.connected, { timeout: 20_000 });
    await o.context().setOffline(true);
    await o.evaluate(() => window.caretookSync.powersync.disconnect());
    // The banner shows once the device has been offline past its grace.
    const banner = o.locator("[data-offline-banner] [data-offline-strip]");
    for (const theme of ["light", "dark"]) {
      await scheme(o, theme);
      await banner.waitFor({ timeout: 30_000 });
      await shoot(o, "offline", theme, { connected: false });
    }
    await o.context().close();
  }

  // 4. Written together: caretaker@ starts a note and member@ sees Live now;
  // caretaker@ starts an event and member@ joins in on its page.
  if (wanted("live-now", "live-note")) {
    await signIn(c, "caretaker@example.com", PW, { home: true });
  }
  if (wanted("live-now")) {
    await c.goto(`/app/groups/${GROUP}/entries/new?kind=note`);
    await c.locator(EDITOR).waitFor({ timeout: 30_000 });
    await typeLines(c, ["Dr. Alvarez's visit: blood pressure looked good today."]);
    await c.waitForURL(/\/entries\/[0-9a-f-]{36}$/, { timeout: 10_000 });
    noteId = new URL(c.url()).pathname.split("/").at(-1);
    const title = c.locator("main header input");
    await title.fill("Yearly checkup");
    await title.blur();
    await typeLines(c, [
      "She's walking to the mailbox and back with the walker, and sleeping well.",
      "Keep up the evening walk, and a glass of water with each meal.",
    ]);

    await scheme(m, "light");
    setView("rows");
    await m.goto(timeline);
    await m.locator(BANNER).waitFor({ timeout: 30_000 });
    for (const theme of ["light", "dark"]) {
      await scheme(m, theme);
      await typeLines(c, theme === "light" ? ["Flu shot done; the next one in the fall."] : []);
      await m.locator(BANNER).waitFor({ timeout: 15_000 });
      await shoot(m, "live-now", theme);
    }
  }

  if (wanted("live-note")) {
    await c.goto(`/app/groups/${GROUP}/entries/new?kind=event`);
    await c.locator(EDITOR).waitFor({ timeout: 30_000 });
    // An event's header also has its Place field.
    const title = c.locator("main header").getByRole("textbox", { name: "Title" });
    await title.fill("Family lunch at the lake house");
    await title.blur();
    await c.waitForURL(/\/entries\/[0-9a-f-]{36}$/, { timeout: 10_000 });
    eventId = new URL(c.url()).pathname.split("/").at(-1);
    const place = c.locator("main header").getByRole("textbox", { name: "Place" });
    await place.fill("The lake house");
    await place.blur();
    await typeLines(c, [
      "Lunch on the porch, then a slow walk by the water if her knee is up to it.",
      "Bring her sun hat, a cardigan and the folding chair.",
    ]);

    // Once it has synced to member@'s device (its timeline shows it), open it there.
    await scheme(m, "light");
    setView("rows");
    await m.goto(timeline);
    await m
      .locator("main ol > li", { hasText: "Family lunch at the lake house" })
      .first()
      .waitFor({ timeout: 30_000 });
    await m.goto(`/app/groups/${GROUP}/entries/${eventId}`);
    await m.locator(EDITOR, { hasText: "folding chair" }).waitFor({ timeout: 30_000 });
    await typeLines(m, ["I'll drive her over; leaving at 11:15."]);
    await typeLines(c, ["Aunt June is bringing the lemon cake."]);
    await m.locator('main [data-region="editors"] [data-person]').first().waitFor({ timeout: 15_000 });
    for (const theme of ["light", "dark"]) {
      await scheme(m, theme);
      await sleep(300);
      await shoot(m, "live-note", theme);
    }
  }
} catch (e) {
  console.log(`FAIL ${e.message}`);
  failures++;
} finally {
  // The browser first, so no device uploads an entry after the cleanup.
  await browser.close().catch((e) => console.log(`FAIL closing the browser: ${e.message}`));
  const made = [noteId, eventId, ...caretakerEntries().filter((id) => !entriesBefore.has(id))];
  for (const id of new Set(made.filter(Boolean)))
    psql(`UPDATE timeline_entry SET deleted_at = now() WHERE id = '${id}' AND deleted_at IS NULL`);
  psql(`UPDATE "user" SET preferences = '${savedPrefs.replace(/'/g, "''")}'::jsonb WHERE id = '${memberId}'`);
}
console.log(`${written.length} images in ${OUT}`);
console.log(failures ? `FAILED (${failures})` : "done");
process.exit(failures ? 1 : 0);
