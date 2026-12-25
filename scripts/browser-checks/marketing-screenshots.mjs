// The marketing site's app pictures. A generator, not a check: it signs in as
// the seed users and captures set screens on a 420 px phone (the booklet on a
// 1280 px desktop screen), in light and dark, as WebP into SCREENSHOTS_DIR (a `caretook-screenshots` folder in the OS temp
// folder, outside the repo). Then scripts/project/screenshots-upload.mjs puts
// them on the image host and rewrites the site's manifest: generator, then
// uploader, as ops/runbook.md's "Marketing pictures (Vercel Blob)" says.
//
//   BASE=http://localhost:<WEB_PORT> PG_CONTAINER=<container> [SHOTS=name,…] [LANGS=en,es] \
//     [SHOT_NOW=<ISO time>] node scripts/browser-checks/marketing-screenshots.mjs
//
// SHOTS takes only the named pictures (the keys of `SCREENSHOTS` in
// apps/web/app/routes/marketing/site/screenshots.ts); without it, every one.
// LANGS takes the languages to shoot in (default both): each picture is taken
// once per language. A pass sets each signed-in seed user's saved language,
// the browser's locale and the language cookie to it; the seeded entries and
// the typed lines stay English.
// It is a Playwright script, not a spec: it is not in the manifest and
// `risa browser` doesn't run it. Needs a freshly reset stack
// (`pnpm datastore:reset`) so only seed data shows, and a running check build
// (`risa serve --built`). Fictional seed data only.
//
// Each screen is written twice, 840 and 420 px wide:
// <name>-<theme>-840.webp (a phone's 2x render; the desktop's scaled down) and
// <name>-<theme>-420.webp, for `srcset`; Spanish ones end `.es.webp` (the uploader's `pictureFile`). Each
// file's width is read back from its header and the run fails on a mismatch;
// one over the uploader's size cap is captured again a quality step lower,
// down to QUALITY_FLOOR, past which the run fails. The
// names, sizes and alt text the site uses are in site/screenshots.ts: keep the
// two in step.
//
// The section screens (medications to profile, search; symptoms is the
// timeline filtered to them) are each one page in All the bells and whistles, as member@ (an
// owner), once its first item shows. timeline-rows is the timeline as it loads:
// the Today card collapsed to its line (the run fails unless it shows an
// overdue count) and member@'s day summaries off. note-full is a seeded note on its
// full-screen entry page. The booklet is BOOKLET_SHEETS, each captured as it
// prints (black on white), laid out as a fan on one desktop picture; quick-entry is Jot's sheet with a line typed, never
// saved; easy-mode is the timeline as easyhelper@ and members the timeline as
// easyviewer@ (family with the right access); offline is the timeline with the
// browser offline and PowerSync stopped, once the offline banner shows (after
// its grace, about 10 s on a built server; every other picture waits for a
// connection, so shows none). assistants is no app page: it is
// marketing-chat.html, a staged chat with Claude using Caretook (fictional;
// marketing-chat.es.html in Spanish).
//
// A staged picture (STAGES: vitals, planner and the three med- ones) first
// changes some of the group's rows in SQL, so the screen shows what it's for and
// little else (todos and events moved weeks out of view, two Med times added),
// is taken on a device signed in after that, and puts every row back as it was.
//
// The easy- pictures are pairs (marketing-pair.mjs): what someone starts with,
// drawn, above what Caretook makes of it, captured here from a narrower phone
// (PAIRS). A bottle, a list and a report go in by the website's own way,
// pasted, and the real review reads them. Jot's line and the list are saved,
// for the timeline and the medications to show, and soft-deleted after.
//
// For the live pictures it writes one note, a routine checkup (caretaker@
// typing in it, for the Live now banner), and one event, a family lunch
// (caretaker@ and member@ typing in it, for the editor), then soft-deletes
// both at the end of each language's pass; it changes the seed users' saved
// preferences (language, member@'s timeline layout and day summaries), then
// restores them. Captures are viewport-only (a full-page capture once hung headless
// Chrome for an hour) and give up after 10 s.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { chromium } from "@playwright/test";

import { SCREENSHOT_FRAMES } from "../../apps/web/app/routes/marketing/site/screenshotFrames.ts";
import { LANGUAGE_COOKIE } from "../../packages/data/src/db/schema/app-shell/language.ts";
import {
  MAX_BYTES,
  SCREENSHOTS_DIR as OUT,
  SCREENSHOTS_FILE,
  WIDTHS,
  languageSuffix,
  pictureFile,
  pictureFrames,
  standInNames,
  webpSize,
} from "../project/screenshots-upload.mjs";
import { CUFF, JOT_SAID, LAB_TEXT, LABEL_TEXT, LIST, pairPage } from "./marketing-pair.mjs";
import { captureUnderCap } from "./capture-under-cap.mjs";
import { BASE, DEV_FAMILY as GROUP, PASSWORD as PW, psql, randomIp, signIn, waitFor } from "./fixtures.mjs";

// The search page's everyday word, and the booklet page pictured (its weekly dose chart).
const SEARCH = "pressure";
// The booklet's sheets in its picture, back to front: the daily log (its Timeline page) on top.
const BOOKLET_SHEETS = ["todos", "weekly", "as-needed-log", "timeline"];
// US Letter at 96 px an inch, and the margin a printer leaves (CSS pixels);
// `zoom` fits the whole daily log on its sheet, as a printer's "fit to page" does.
const PAPER = { long: 1056, short: 816, margin: 40, zoom: 1.28 };
// A section's screen: its page in All the bells and whistles, and what shows once its data has synced.
const PAGES = {
  medications: ["medications/schedule", "main li"],
  todos: ["todos", "main li"],
  calendars: ["settings/calendar", 'main [data-section="reminders"]'],
  providers: ["contacts", "main li"],
  "care-periods": ["periods", "main li"],
  search: [`search?q=${SEARCH}`, "main [data-result]"],
  // Scrolled to the search and filter chips (the optional third item), so at
  // least three ratings show above the bottom bar.
  symptoms: ["timeline?kind=symptom", "main ol > li", "[data-timeline-filters]"],
};
const ALL = [
  "timeline-rows",
  "timeline-cards",
  "members",
  "live-now",
  "live-note",
  "note-full",
  ...Object.keys(PAGES),
  "profile",
  "vitals",
  "planner",
  "med-schedules",
  "med-details",
  "med-changes",
  "assistants",
  "booklet",
  "quick-entry",
  "easy-mode",
  "offline",
  "easy-jot",
  "easy-reading",
  "easy-bottle",
  "easy-list",
  "easy-lab",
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
// The app's own modules, loaded as they are: plain Node resolves only full
// file paths, so an import without its `.ts` (or a folder's `index.ts`) is
// tried with it.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".")) throw error;
      try {
        return next(`${specifier}.ts`, context);
      } catch {
        return next(`${specifier}/index.ts`, context);
      }
    }
  },
});
const APP = new URL("../../apps/web/app/", import.meta.url);
const TEXT = new URL("../../packages/data/src/i18n/", import.meta.url);
// When Jot reads a line into cards (English) or is a plain box.
const { jotMode } = await import(new URL("lib/assistant/jotMode.ts", APP).href);
// The entry page's Title (EntryHeader) and Place (EntryPlaceRow) field labels, per language.
const { entryPage } = await import(new URL("en/entryPage.ts", TEXT).href);
const { entrySections } = await import(new URL("en/entrySections.ts", TEXT).href);
const { default: entryPageEs } = await import(new URL("es/entryPage.ts", TEXT).href);
const { default: entrySectionsEs } = await import(new URL("es/entrySections.ts", TEXT).href);
// Each language: its browser locale, its staged chat, the entry page's field
// labels the live pictures type into, and whether Jot shows cards.
const language = (code, locale, page, sections) => ({
  locale,
  chat: `marketing-chat${languageSuffix(code)}.html`,
  title: page.titleLabel,
  place: sections.place.label,
  jotCards: jotMode(code) === "parse",
});
const LANGUAGES = {
  en: language("en", "en-US", entryPage.text, entrySections.text),
  es: language("es", "es-MX", entryPageEs.text, entrySectionsEs.text),
};
const LANGS = (process.env.LANGS ?? "en,es")
  .split(",")
  .map((l) => l.trim())
  .filter(Boolean);
const unknownLangs = LANGS.filter((l) => !(l in LANGUAGES));
if (!LANGS.length || unknownLangs.length) {
  console.log(`FAIL LANGS names no language: ${unknownLangs.join(", ") || "(none)"}`);
  process.exit(1);
}
// The seed users the run signs in as: their saved language follows the pass.
const USERS = ["member", "easyhelper", "easyviewer", "caretaker"].map((u) => `${u}@example.com`);
// The phones' clock: SHOT_NOW is its time as the run starts, for a stack
// seeded as if then (reset with the seed's SEED_NOW at the same instant first:
// `SEED_NOW=<ISO time> pnpm datastore:reset`). Each device's clock keeps that
// one offset from the real clock, so a later device's runs no further from
// the server's. Who's typing counts only edits within two minutes of a
// device's now, and the server stamps them with the real time, so the live
// pictures move those stamps by the same offset (`typedNow`).
const SHOT_NOW = process.env.SHOT_NOW ? new Date(process.env.SHOT_NOW) : null;
if (SHOT_NOW && Number.isNaN(SHOT_NOW.getTime())) {
  console.log(`FAIL SHOT_NOW is no time: ${process.env.SHOT_NOW}`);
  process.exit(1);
}
const SHOT_OFFSET = SHOT_NOW ? SHOT_NOW.getTime() - Date.now() : 0;
// The pictures are of a late morning where the seed lives: the morning round
// given, the day's events (the first at 2 PM) still ahead. Any other hour is
// refused here, rather than timing out on a row that's already past.
const shotHour = Number(
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    hourCycle: "h23",
  }).format(Date.now() + SHOT_OFFSET),
);
if (shotHour < 9 || shotHour >= 13) {
  console.log(
    `FAIL it's ${shotHour}:00 or later in Los Angeles: set SHOT_NOW (and the reset's SEED_NOW) to a time from 9 AM to 1 PM there`,
  );
  process.exit(1);
}
// A screen: the site's frame (its viewport) with a pixel ratio, a phone's 2x
// so one render gives both widths.
const FRAMES = {
  phone: { ...SCREENSHOT_FRAMES.phone, scale: 2, mobile: true },
  desktop: { ...SCREENSHOT_FRAMES.desktop, scale: 1, mobile: false },
  pair: { ...SCREENSHOT_FRAMES.pair, scale: 2, mobile: true },
};
// The phone a pair's result is captured on: narrow, so its words are large in the pair.
const RESULT_PHONE = { width: 340, height: 900, scale: 3, mobile: true };
// Each picture's frame, from site/screenshots.ts (read as text: plain Node can't load it).
const FRAME_OF = pictureFrames(readFileSync(SCREENSHOTS_FILE, "utf8"));
const STAND_INS = standInNames(readFileSync(SCREENSHOTS_FILE, "utf8"));
// WebP quality: a file over the uploader's cap is taken again a step lower, down to the floor.
const QUALITY = 78;
const QUALITY_STEP = 6;
const QUALITY_FLOOR = 60;
// The seeded note note-full opens.
const FULL_NOTE = "Phone call with Maria about today";
// Jot's typed line: a walk and a reading, two everyday logs.
const JOT_LINE = "Walked to the mailbox with the walker; bp 128/76";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });
const written = [];
let failures = 0;

const timeline = `/app/groups/${GROUP}/timeline`;
const EDITOR = ".ProseMirror";
const BANNER = "main section[data-live-banner]";
const TODAY = "main [data-today-card]";
const rowsShown = () => document.querySelectorAll("main ol > li").length > 3;
// The language of the pass being shot.
let lang = "en";

/**
 * The device for a picture, in its frame from site/screenshots.ts: a phone at
 * 2x (so one render gives both sizes), or a desktop screen; each with its own
 * client IP for the sign-in limits, and the pass's locale and language cookie.
 * A device can shoot other pictures with the same frame.
 */
async function openDevice(browser, name, frame = FRAMES[FRAME_OF[name]]) {
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width: frame.width, height: frame.height },
    deviceScaleFactor: frame.scale,
    isMobile: frame.mobile,
    timezoneId: "America/Los_Angeles",
    locale: LANGUAGES[lang].locale,
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
  });
  await context.addCookies([{ name: LANGUAGE_COOKIE, value: lang, url: BASE }]);
  if (SHOT_NOW) await context.clock.install({ time: Date.now() + SHOT_OFFSET });
  const page = await context.newPage();
  page.frame = frame;
  page.cdp = await context.newCDPSession(page);
  return page;
}

const scheme = (page, colorScheme) => page.emulateMedia({ colorScheme });

// Playwright's own screenshot has no WebP, so the capture goes through CDP;
// the clip's scale sets the file's width: the viewport's width times scale
// (CDP's clip scale ignores the device pixel ratio).
async function capture(page, width, top = 0, quality = QUALITY) {
  const { width: w, height: h } = page.frame;
  const shot = page.cdp.send("Page.captureScreenshot", {
    format: "webp",
    quality,
    clip: { x: 0, y: top, width: w, height: h, scale: width / w },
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
  // Twice: the header shrinks once the page scrolls.
  for (let i = 0; scrollTo && i < 2; i++) {
    await page.evaluate((selector) => {
      const header = document.querySelector("header");
      const stuck = header && ["sticky", "fixed"].includes(getComputedStyle(header).position);
      const offset = (stuck ? header.getBoundingClientRect().bottom : 0) + 12;
      window.scrollTo(0, document.querySelector(selector).getBoundingClientRect().top + scrollY - offset);
    }, scrollTo);
    await sleep(500);
  }
  await sleep(800);
  // A capture's clip is in page coordinates: start it at the scroll.
  const top = scrollTo ? await page.evaluate(() => window.scrollY) : 0;
  for (const width of WIDTHS) {
    const file = pictureFile({ name, theme, width, language: lang });
    const { bytes, quality, timedOutAt } = await captureUnderCap(
      async (q) => {
        const result = await capture(page, width, top, q);
        return result && Buffer.from(result.data, "base64");
      },
      {
        maxBytes: MAX_BYTES,
        quality: QUALITY,
        step: QUALITY_STEP,
        floor: QUALITY_FLOOR,
        onRetake: (large, next) =>
          console.log(`${file}: ${Math.ceil(large.byteLength / 1024)} KB, again at quality ${next}`),
      },
    );
    if (!bytes) {
      console.log(`FAIL ${file}: capture timed out`);
      failures++;
      continue;
    }
    writeFileSync(join(OUT, file), bytes);
    const kb = Math.ceil(statSync(join(OUT, file)).size / 1024);
    const actual = webpSize(readFileSync(join(OUT, file))).width;
    if (actual !== width) {
      console.log(`FAIL ${file}: ${actual} px wide, its name says ${width}`);
      failures++;
      continue;
    }
    if (bytes.byteLength > MAX_BYTES) {
      const retake = timedOutAt === null ? "" : `; the retake at quality ${timedOutAt} timed out`;
      console.log(
        `FAIL ${file}: ${kb} KB at quality ${quality}, over the ${MAX_BYTES / 1024} KB cap${retake}`,
      );
      failures++;
      continue;
    }
    written.push(file);
    console.log(`wrote ${file} (${kb} KB${quality < QUALITY ? `, quality ${quality}` : ""})`);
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

const userId = (email) => psql(`SELECT id FROM "user" WHERE email = '${email}'`);
const memberId = userId("member@example.com");
// The signed-in users' saved preferences, restored at the end (empty: none).
const savedPrefs = new Map(
  USERS.map(userId).map((id) => [id, psql(`SELECT preferences::text FROM "user" WHERE id = '${id}'`)]),
);
const fullNoteId = psql(
  `SELECT id FROM timeline_entry WHERE group_id = '${GROUP}' AND title = '${FULL_NOTE}' AND deleted_at IS NULL LIMIT 1`,
);
// caretaker@ writes the live pictures' note and event. Its entries in All the bells and whistles
// before the run are kept; any other at the end is the run's own, so the cleanup
// finds one whose id was never read (a step threw between its creation and the read).
const caretakerId = userId("caretaker@example.com");
const caretakerEntries = () =>
  psql(`SELECT id FROM timeline_entry WHERE group_id = '${GROUP}' AND created_by = '${caretakerId}'`)
    .split("\n")
    .filter(Boolean);
const entriesBefore = new Set(caretakerEntries());
const prefer = (id, prefs) =>
  psql(
    `UPDATE "user" SET preferences = coalesce(preferences, '{}'::jsonb) || '${JSON.stringify(prefs)}'::jsonb WHERE id = '${id}'`,
  );
const setView = (view) => prefer(memberId, { timelineView: view });
// member@'s day summaries: off, or back to as saved.
const savedSummary = psql(`SELECT preferences->>'daySummary' FROM "user" WHERE id = '${memberId}'`);
const setSummaries = (off) =>
  off || !savedSummary
    ? psql(
        `UPDATE "user" SET preferences = ${off ? `coalesce(preferences, '{}'::jsonb) || '{"daySummary": "off"}'::jsonb` : `preferences - 'daySummary'`} WHERE id = '${memberId}'`,
      )
    : prefer(memberId, { daySummary: savedSummary });
// Soft-deletes the run's own entries (the browser closed first, so no device uploads one after).
const cleanUp = () => {
  const made = [noteId, eventId, ...caretakerEntries().filter((id) => !entriesBefore.has(id))];
  for (const id of new Set(made.filter(Boolean)))
    psql(`UPDATE timeline_entry SET deleted_at = now() WHERE id = '${id}' AND deleted_at IS NULL`);
  noteId = eventId = null;
};

/**
 * Waits for `shown` (who's typing in a document), the edits' server times moved
 * to the devices' clock first when SHOT_NOW sets it apart from the real one:
 * again until it shows, since the last line may still be uploading.
 */
async function typedNow(documentId, shown) {
  for (let tries = 0; ; tries++) {
    if (Math.abs(SHOT_OFFSET) > 30_000) {
      const at = new Date(Date.now() + SHOT_OFFSET).toISOString();
      psql(`UPDATE note_update SET created_at = '${at}' WHERE document_id = '${documentId}'`);
      psql(
        `UPDATE note_document SET editors = (SELECT coalesce(jsonb_object_agg(key, '${at}'::text), '{}'::jsonb) FROM jsonb_each(editors)) WHERE id = '${documentId}'`,
      );
      await sleep(1500);
    }
    const visible = await shown.waitFor({ timeout: 3000 }).then(
      () => true,
      () => false,
    );
    if (visible) return;
    if (tries === 9) throw new Error(`nobody shows as typing in ${documentId}`);
  }
}

// --- Staged pictures -------------------------------------------------------

const quote = (value) => (value === null ? "NULL" : `'${String(value).replace(/'/g, "''")}'`);
const idsOf = (sql) => psql(sql).split("\n").filter(Boolean);

/**
 * Changes `columns` (column: SQL expression) of the table's rows `where` says,
 * and returns the SQL that puts them back as they were.
 */
function change(table, where, columns) {
  const names = Object.keys(columns);
  const ids = idsOf(`SELECT id FROM ${table} WHERE ${where}`);
  if (!ids.length) throw new Error(`the stage found no ${table} where ${where}`);
  const undo = ids.map((id) => {
    const row = JSON.parse(psql(`SELECT to_jsonb(t) FROM ${table} t WHERE id = '${id}'`));
    const value = (v) => (v !== null && typeof v === "object" ? quote(JSON.stringify(v)) : quote(v));
    return `UPDATE ${table} SET ${names.map((n) => `${n} = ${value(row[n])}`).join(", ")} WHERE id = '${id}'`;
  });
  const set = names.map((n) => `${n} = ${columns[n]}`).join(", ");
  psql(`UPDATE ${table} SET ${set} WHERE id IN (${ids.map(quote).join(", ")})`);
  return undo;
}
/** Deletes the tags on the records `where` says, and returns the SQL that puts them back. */
function untag(where) {
  const rows = idsOf(`SELECT to_jsonb(r) FROM record_tag r WHERE group_id = '${GROUP}' AND (${where})`);
  psql(`DELETE FROM record_tag WHERE group_id = '${GROUP}' AND (${where})`);
  return rows.map(
    (row) => `INSERT INTO record_tag SELECT * FROM jsonb_populate_record(NULL::record_tag, ${quote(row)})`,
  );
}
/** Runs a stage's undo, the last change first. */
const restore = (undo) => {
  for (const sql of [...undo].reverse()) psql(sql);
};

const LIVE = `group_id = '${GROUP}' AND deleted_at IS NULL`;
const SHOT_TIME = new Date(Date.now() + SHOT_OFFSET).toISOString();
// The group's events still ahead, and any on now (the Planner lists it first).
const COMING = `${LIVE} AND kind = 'event' AND coalesce(ends_at, occurred_at) > '${SHOT_TIME}'`;
// Days enough (past a series' 90 days ahead) that neither the Today card nor the Planner's first days show it:
// a todo later, an event earlier (a role in a coming one shows however far off).
const AWAY = 120;
/** Moves the open todos `where` says out of the pictured days. */
const todosAway = (where = "true") =>
  change("todo", `${LIVE} AND done_at IS NULL AND due_on IS NOT NULL AND (${where})`, {
    due_on: `due_on + ${AWAY}`,
  });
/** Moves the coming events `where` says out of the pictured days. */
const eventsAway = (where = "true") =>
  change("timeline_entry", `${COMING} AND (${where})`, {
    occurred_at: `occurred_at - interval '${AWAY} days'`,
    ends_at: `ends_at - interval '${AWAY} days'`,
  });
/** Moves the one coming event with this title a day earlier. */
const dayEarlier = (title) =>
  change(
    "timeline_entry",
    `${LIVE} AND title = ${quote(title)} AND occurred_at > '${SHOT_TIME}' AND series_id IS NULL`,
    {
      occurred_at: "occurred_at - interval '1 day'",
      ends_at: "ends_at - interval '1 day'",
    },
  );
/** A seeded medication's id, by how its name starts. */
const medicationId = (name) =>
  psql(`SELECT id FROM medication WHERE ${LIVE} AND name LIKE ${quote(`${name}%`)} LIMIT 1`);
/** Moves a medication's change entry to this many days before the shot. */
const changeDaysAgo = (name, what, days) =>
  change(
    "timeline_entry",
    `${LIVE} AND kind = 'medicationChange' AND details->>'medicationId' = '${medicationId(name)}' AND details->>'change' = '${what}'`,
    { occurred_at: `timestamptz '${SHOT_TIME}' - interval '${days} days'` },
  );
const recipientId = psql(`SELECT recipient_id FROM medication WHERE ${LIVE} LIMIT 1`);

// The rows the Med times picture adds, beside the seeded Morning and Evening.
const STAGED = {
  dropsPass: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bff1001",
  painPass: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bff1002",
  drops: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bff1003",
  allergy: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bff1004",
};
const insert = (table, row) => {
  const full = { group_id: GROUP, recipient_id: recipientId, created_by: memberId, updated_by: memberId };
  // Added an hour ago, so it has missed nothing.
  const at = new Date(Date.parse(SHOT_TIME) - 3_600_000).toISOString();
  const all = { ...full, created_at: at, updated_at: at, ...row };
  psql(
    `INSERT INTO ${table} (${Object.keys(all).join(", ")}) VALUES (${Object.values(all)
      .map((v) => quote(v !== null && typeof v === "object" ? JSON.stringify(v) : v))
      .join(", ")})`,
  );
  return `DELETE FROM ${table} WHERE id = '${row.id}'`;
};
// The seeded person has no allergy on record; the profile's picture gets one.
const allergy = () =>
  insert("recipient_allergy", {
    id: STAGED.allergy,
    substance: "Penicillin",
    reaction: "Hives",
    severity: "moderate",
  });
const inPass = (passId) => quote(JSON.stringify({ type: "scheduled", slots: [{ passId }] }));

// Each staged picture: the rows it changes (`apply` returns the undo), its
// page, when it's ready, and where it's scrolled to.
const STAGES = {
  profile: {
    path: "profile",
    apply: () => [allergy()],
    ready: async (page) => {
      await page.locator("main[data-profile]", { hasText: "Penicillin" }).waitFor({ timeout: 45_000 });
    },
  },
  // The Today card open with every latest vital, one coming event and the next
  // Med time, and no todos; the timeline below filtered to vitals.
  vitals: {
    path: "timeline?kind=vital",
    scrollTo: TODAY,
    apply: () => [...todosAway(), ...eventsAway("series_id IS NULL")],
    ready: async (page) => {
      await page.locator("main ol > li").first().waitFor({ timeout: 45_000 });
      const card = page.locator(TODAY);
      await card.waitFor({ timeout: 30_000 });
      if ((await page.locator(`${TODAY}[data-collapsed]`).count()) > 0)
        await page.locator("main [data-today-toggle]").click();
      await card.locator('[data-today-row="vitals"]').waitFor({ timeout: 5000 });
    },
  },
  // Todos and events together: a few of each for today and tomorrow (physical
  // therapy, a family dinner, the doctor), their notes, addresses
  // and tags left out so they fit; the rest moved away, every repeating event
  // too (one falls tomorrow only on some weekdays, therapy among them).
  planner: {
    path: "planner",
    apply: () => [
      ...todosAway("title NOT IN ('Pick up groceries', 'Call the pharmacy about the refill')"),
      ...eventsAway(
        "series_id IS NOT NULL OR title NOT IN ('Dinner at Aunt June''s', 'Physical therapy', 'Cardiology follow-up: Dr. Patel')",
      ),
      ...dayEarlier("Cardiology follow-up: Dr. Patel"),
      ...dayEarlier("Physical therapy"),
      ...change("timeline_entry", `${COMING} AND place IS NOT NULL`, { place: "NULL" }),
      // No Call row under the appointment: in Spanish it takes a line of its own.
      ...change("provider", `group_id = '${GROUP}' AND name = 'Maria Reyes'`, { phones: "'[]'" }),
      ...change(
        "note_document",
        `text <> '' AND entry_id IN (SELECT id FROM timeline_entry WHERE ${COMING})`,
        {
          text: "''",
        },
      ),
      ...untag(
        `entry_id IN (SELECT id FROM timeline_entry WHERE ${COMING}) OR todo_id IN (SELECT id FROM todo WHERE ${LIVE})`,
      ),
    ],
    ready: async (page) => {
      for (const text of ["Dinner at Aunt June's", "Dr. Patel", "Physical therapy", "Pick up groceries"])
        await page.locator("main li", { hasText: text }).first().waitFor({ timeout: 45_000 });
    },
  },
  // The Med times tab with one of each kind: set times, every few hours, as needed.
  "med-schedules": {
    path: "medications/passes",
    apply: () => [
      insert("medication_pass", {
        id: STAGED.dropsPass,
        name: "Eye drops",
        time: "08:00",
        sort_order: 2,
        timing: { type: "interval", everyMinutes: 360, from: "due", startsAt: startOfRound(8) },
      }),
      insert("medication_pass", {
        id: STAGED.painPass,
        name: "Knee pain",
        time: "12:00",
        sort_order: 3,
        timing: { type: "asNeeded", maxPerDay: 4, minMinutes: 360 },
      }),
      insert("medication", {
        id: STAGED.drops,
        name: "Artificial tears",
        type: "otc",
        form: "drops",
        dose: "1 drop in each eye",
        reason: "Dry eyes",
        schedule: { type: "scheduled", slots: [{ passId: STAGED.dropsPass }] },
      }),
      ...change("medication", `id = '${medicationId("Acetaminophen")}'`, {
        schedule: inPass(STAGED.painPass),
      }),
    ],
    ready: async (page) => {
      for (const id of [STAGED.dropsPass, STAGED.painPass])
        await page.locator(`[data-pass="${id}"] [data-pass-medication]`).first().waitFor({ timeout: 45_000 });
    },
  },
  // One medication's page, from its name down: what it's for, its prescriber,
  // pharmacy and refills (fewer details, so all of them fit).
  "med-details": {
    scrollTo: "main h1",
    path: `medications/${medicationId("Metformin")}`,
    apply: () => [
      ...change("medication", `id = '${medicationId("Metformin")}'`, {
        name: "'Metformin'",
        dose: "NULL",
        directions: "NULL",
        reason: "NULL",
        started_on: "NULL",
        // No line of its own under the name, so the refills left clear the bottom bar.
        form: "NULL",
        refills_left: "2",
      }),
      ...untag("provider_id IS NOT NULL"),
    ],
    ready: async (page) => {
      await page.locator("main h1", { hasText: /^Metformin 500\smg$/ }).waitFor({ timeout: 45_000 });
    },
  },
  // The timeline filtered to medication changes: the last few days hold a start
  // (calcium), a stop (oxybutynin) and a new strength (lisinopril).
  "med-changes": {
    path: "timeline?kind=medicationChange",
    scrollTo: "[data-timeline-filters]",
    apply: () => [...changeDaysAgo("Calcium", "started", 2), ...changeDaysAgo("Oxybutynin", "stopped", 3)],
    ready: async (page) => {
      for (const text of ["Calcium", "Oxybutynin", "Lisinopril"])
        await page.locator("main ol > li", { hasText: text }).first().waitFor({ timeout: 45_000 });
    },
  },
};
/** Today's `hour` on the pictured day in Los Angeles, as an ISO time. */
function startOfRound(hour) {
  return psql(
    `SELECT to_char(((timestamptz '${SHOT_TIME}' AT TIME ZONE 'America/Los_Angeles')::date + time '${hour}:00') AT TIME ZONE 'America/Los_Angeles' AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
  );
}

// --- The booklet's fan -----------------------------------------------------

/** Each of BOOKLET_SHEETS as it prints, on a sheet of paper its way up: a PNG and its size. */
async function bookletSheets(browser) {
  const d = await openDevice(browser, "booklet");
  await signIn(d, "member@example.com", PW, { home: true });
  const sheets = [];
  for (const id of BOOKLET_SHEETS) {
    await d.goto(`/app/groups/${GROUP}/booklet?pages=${id}`);
    const sheet = d.locator(`main [data-booklet-page="${id}"]`);
    await sheet.waitFor({ timeout: 45_000 });
    await d.emulateMedia({ media: "print", colorScheme: "light" });
    const landscape = await sheet.evaluate((el) => el.className.includes("[page:weekly]"));
    const [width, height] = landscape ? [PAPER.long, PAPER.short] : [PAPER.short, PAPER.long];
    const viewport = { width: Math.round(width * PAPER.zoom), height: Math.round(height * PAPER.zoom) };
    await d.setViewportSize(viewport);
    // A printer's margin (print media alone leaves it to `@page`, which a capture skips).
    await d.addStyleTag({
      content: `@media print { body { padding: ${PAPER.margin}px !important; } }`,
    });
    await waitFor(d, () => window.caretookSync?.powersync.currentStatus.connected, { timeout: 20_000 });
    await sleep(500);
    const png = await d.screenshot({ clip: { x: 0, y: 0, ...viewport } });
    await d.emulateMedia({ media: "screen" });
    sheets.push({ id, width, height, src: `data:image/png;base64,${png.toString("base64")}` });
  }
  await d.context().close();
  return sheets;
}

/** The sheets fanned out, the last in front and whole, each one behind showing its heading. */
function fan(sheets) {
  const { width, height } = FRAMES.desktop;
  const scale = 0.7;
  const last = sheets.length - 1;
  const drawn = sheets.map((sheet, i) => {
    const behind = last - i;
    const left = width - 36 - PAPER.long * scale - behind * 118;
    const bottom = sheet.height > sheet.width ? 22 : 30 + behind * 22;
    return `<img alt="" src="${sheet.src}" style="width:${sheet.width * scale}px;height:${sheet.height * scale}px;left:${left}px;bottom:${bottom}px;transform:rotate(${-behind * 2.5}deg)">`;
  });
  return `<!doctype html><html><head><style>
    :root { color-scheme: light dark; }
    body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; position: relative; background: #e6ebf1; }
    img { position: absolute; background: #fff; border-radius: 3px; transform-origin: 0 100%;
      box-shadow: 0 1px 2px rgb(0 0 0 / .25), 0 10px 28px rgb(0 0 0 / .22); }
    @media (prefers-color-scheme: dark) { body { background: #1d232a; } }
  </style></head><body>${drawn.join("")}</body></html>`;
}

// --- The pairs -------------------------------------------------------------

/** member@'s entries in the group that still stand. */
const memberEntries = () =>
  idsOf(`SELECT id FROM timeline_entry WHERE ${LIVE} AND created_by = '${memberId}'`);
const groupMedications = () => idsOf(`SELECT id FROM medication WHERE ${LIVE}`);
/** Puts `text` in the scan's paste sheet, opened by the page's one scan button, and waits for its review. */
async function pasted(page, text) {
  await page.locator('[data-scan-button="paste"]').click({ timeout: 45_000 });
  await page.locator("[data-scan-paste]").fill(text);
  await page.locator("[data-scan-read]").click();
  // A list or a report goes on to its review; a label's fields show on the sheet until its last button, Done.
  const review = page.locator("[data-scan-review] [data-scan-row]").first();
  const read = page.locator("[data-scan-sheet] li, [data-scan-sheet] dt").first();
  await review.or(read).first().waitFor({ timeout: 30_000 });
  if (!(await review.isVisible())) await page.locator("[data-scan-sheet] button").last().click();
  await review.waitFor({ timeout: 30_000 });
}
/** Hides everything on the page over the element, but the app's header. */
const onlyFrom = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      for (let at = el; at.parentElement && at.tagName !== "MAIN"; at = at.parentElement)
        for (let over = at.previousElementSibling; over; over = over.previousElementSibling)
          over.style.display = "none";
      window.scrollTo(0, 0);
    });
/** Waits until `count()` rows are `needed` more than before: what the app saved has reached the server. */
async function reached(what, count, needed) {
  for (let tries = 0; count() < needed; tries++) {
    if (tries === 60) throw new Error(`${what} never reached the server`);
    await sleep(500);
  }
}
const addMedication = `/app/groups/${GROUP}/medications/list/new`;

// Each pair's result: how the app gets there, and the element the capture starts at,
// with `above` px over it (the screen's top without one).
const PAIRS = {
  "easy-jot": {
    async open(page) {
      await page.goto(timeline);
      await waitFor(page, rowsShown, { timeout: 45_000 });
      const before = memberEntries().length;
      await page.locator("[data-tab-bar-jot]").click();
      const box = page.locator('[data-quick-entry] textarea[name="quickEntry"]');
      await box.waitFor({ timeout: 10_000 });
      await box.fill(JOT_SAID);
      const entries = LANGUAGES[lang].jotCards ? 2 : 1;
      if (entries === 2)
        await page.locator("[data-quick-entry] [data-quick-card]").nth(1).waitFor({ timeout: 10_000 });
      await page.locator('[data-quick-entry] button[type="submit"]').first().click();
      await reached("Jot's line", () => memberEntries().length, before + entries);
      await page.goto(timeline);
      await page.locator("main ol > li", { hasText: "mailbox" }).first().waitFor({ timeout: 30_000 });
      await waitFor(page, () => !document.querySelector("main [data-day-summary]"), { timeout: 30_000 });
      // The app's header (whose timeline it is), the day and its entries.
      await onlyFrom(page, "main [data-day-header]");
      await page.addStyleTag({ content: "[data-day-header] button { display: none !important; }" });
    },
  },
  // No check screen for a cuff's photo yet: the vitals form with the numbers in it.
  "easy-reading": {
    from: '[data-sheet] h2, dialog h2, [role="dialog"] h2',
    async open(page) {
      await page.goto(`/app/groups/${GROUP}/timeline/new/vital?type=bloodPressure`);
      const value = (index, key) => page.locator(`input[name="vital.${index}.${key}"]:not([type="hidden"])`);
      await value(0, "systolic").waitFor({ timeout: 45_000 });
      await value(0, "systolic").fill(String(CUFF.systolic));
      await value(0, "diastolic").fill(String(CUFF.diastolic));
      await page.getByRole("button", { name: /^(Add another reading|Agregar otra)/ }).click();
      await page.getByRole("menuitem", { name: /^(Heart rate|Frecuencia card)/ }).click();
      await page.locator('input[name^="vital.1."]:not([type="hidden"])').first().fill(String(CUFF.pulse));
    },
  },
  "easy-bottle": {
    from: "[data-scan-review] [data-scan-row]",
    above: 0,
    async open(page) {
      await page.goto(addMedication);
      await pasted(page, LABEL_TEXT);
    },
  },
  // Saved: the review's rows are too tall for more than one to show.
  "easy-list": {
    from: "main li",
    // A little wider, so all three medicines show.
    width: 390,
    async open(page) {
      await page.goto(addMedication);
      await pasted(page, LIST.join("\n"));
      const ticked = await page.locator('[data-scan-review] [data-scan-row="ticked"]').count();
      if (ticked !== LIST.length - 1) throw new Error(`easy-list: ${ticked} ticked, not all but hers`);
      const before = groupMedications().length;
      await page.locator("[data-scan-save]").click();
      await reached("The list", () => groupMedications().length, before + ticked);
      await page.goto(`/app/groups/${GROUP}/medications/list`);
      const first = page.locator("main li", { hasText: LIST[0].split(" ")[0] }).first();
      await first.waitFor({ timeout: 30_000 });
      await first.evaluate((el) => {
        while (el.previousElementSibling) el.previousElementSibling.remove();
      });
      await onlyFrom(page, "main li");
    },
  },
  "easy-lab": {
    from: "[data-scan-review] h2",
    async open(page) {
      await page.goto(`/app/groups/${GROUP}/entries/new?kind=labResults`);
      await pasted(page, LAB_TEXT);
    },
  },
};

/** A pair in both themes: the app's own screen from `from` down, under its source. */
async function shootPair(browser, name) {
  const { from, above = 10, width = RESULT_PHONE.width, open } = PAIRS[name];
  const phone = await openDevice(browser, name, { ...RESULT_PHONE, width });
  await signIn(phone, "member@example.com", PW, { home: true });
  await open(phone);
  const pair = await openDevice(browser, name);
  for (const theme of ["light", "dark"]) {
    await scheme(phone, theme);
    await phone.evaluate(() => document.activeElement?.blur?.());
    await sleep(800);
    const top = from ? (await phone.locator(from).first().boundingBox()).y - above : 0;
    const png = await phone.screenshot({
      clip: { x: 0, y: Math.max(0, top), width, height: 300 },
    });
    await scheme(pair, theme);
    await pair.setContent(
      pairPage(name, {
        result: `data:image/png;base64,${png.toString("base64")}`,
        language: lang,
        standIn: STAND_INS.includes(name),
      }),
    );
    await pair.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await shoot(pair, name, theme, { connected: false });
  }
  await phone.context().close();
  await pair.context().close();
}

const browser = await chromium.launch();
let noteId = null;
let eventId = null;
try {
  for (const pass of LANGS) {
    lang = pass;
    for (const id of savedPrefs.keys()) prefer(id, { language: lang });
    const m = await openDevice(browser, "timeline-rows");
    const c = await openDevice(browser, "timeline-rows");
    setView("rows");
    // Straight to All the bells and whistles's timeline by URL (member@ also has Lou's Family).
    await signIn(m, "member@example.com", PW, { home: true });
    await m.goto(timeline);
    await waitFor(m, rowsShown, { timeout: 45_000 });
    // Whether the seeded day summaries show, so they're waited for once restored.
    const summaries = m.locator("main [data-day-summary]");
    const summariesShown = await summaries
      .first()
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);

    // timeline-rows: the timeline as it loads, the Today card collapsed to a
    // line with an overdue count, member@'s day summaries off.
    if (wanted("timeline-rows")) {
      setSummaries(true);
      for (const theme of ["light", "dark"]) {
        await scheme(m, theme);
        await m.goto(timeline);
        await waitFor(m, rowsShown, { timeout: 30_000 });
        // Settings load from the device's copy first, then the server's: wait for the change.
        await waitFor(m, () => !document.querySelector("main [data-day-summary]"), { timeout: 30_000 });
        await m.locator(`${TODAY}[data-collapsed]`).waitFor({ timeout: 5000 });
        const overdue = await m
          .locator(`${TODAY} [data-summary-part="overdue"]`)
          .textContent({ timeout: 5000 })
          .catch(() => "");
        if (!(Number(/\d+/.exec(overdue ?? "")?.[0]) > 0)) {
          console.log(
            `FAIL timeline-rows (${lang}, ${theme}): the collapsed Today card shows no overdue count`,
          );
          failures++;
          continue;
        }
        await shoot(m, "timeline-rows", theme);
      }
      setSummaries(false);
      if (summariesShown) {
        await m.goto(timeline);
        await summaries.first().waitFor({ timeout: 30_000 });
      }
    }

    // 1. Static screens, in both themes.
    for (const theme of ["light", "dark"]) {
      await scheme(m, theme);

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

      // Jot with a line typed and its cards showing (English only has cards); closed unsaved.
      if (wanted("quick-entry")) {
        setView("rows");
        await m.goto(timeline);
        await waitFor(m, rowsShown, { timeout: 30_000 });
        await m.locator("[data-tab-bar-jot]").click();
        const box = m.locator('[data-quick-entry] textarea[name="quickEntry"]');
        await box.waitFor({ timeout: 10_000 });
        await box.fill(JOT_LINE);
        if (LANGUAGES[lang].jotCards)
          await m
            .locator("[data-quick-entry] [data-quick-cards] [data-quick-card]")
            .first()
            .waitFor({ timeout: 10_000 });
        await shoot(m, "quick-entry", theme, { keepFocus: true });
        await box.fill("");
        await m.keyboard.press("Escape");
      }
    }

    // The staged pictures, each on a device signed in once its rows are changed.
    for (const [name, stage] of Object.entries(STAGES)) {
      if (!wanted(name)) continue;
      const before = stage.apply();
      try {
        const d = await openDevice(browser, name);
        await signIn(d, "member@example.com", PW, { home: true });
        for (const theme of ["light", "dark"]) {
          await scheme(d, theme);
          await d.goto(`/app/groups/${GROUP}/${stage.path}`);
          await stage.ready(d);
          await shoot(d, name, theme, { scrollTo: stage.scrollTo });
        }
        await d.context().close();
      } finally {
        restore(before);
      }
    }

    // The booklet: its sheets as they print, fanned out on one desktop picture.
    if (wanted("booklet")) {
      const before = [
        ...change("care_group", `id = '${GROUP}'`, { name: "'Edie''s Family'" }),
        // The daily log's key lists every symptom: the pictures stay everyday.
        ...change("symptom_type", `group_id = '${GROUP}' AND name = 'Fall'`, { archived_at: "now()" }),
      ];
      const sheets = await bookletSheets(browser).finally(() => restore(before));
      const d = await openDevice(browser, "booklet");
      await d.setContent(fan(sheets));
      await d.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
      for (const theme of ["light", "dark"]) {
        await scheme(d, theme);
        await shoot(d, "booklet", theme, { connected: false });
      }
      await d.context().close();
    }

    // The pairs, each on devices of its own.
    for (const name of Object.keys(PAIRS)) {
      if (!wanted(name)) continue;
      const before = new Set([...memberEntries(), ...groupMedications()]);
      if (name === "easy-jot") setSummaries(true);
      try {
        await shootPair(browser, name);
      } finally {
        if (name === "easy-jot") setSummaries(false);
        for (const [table, ids] of [
          ["timeline_entry", memberEntries()],
          ["medication", groupMedications()],
        ])
          for (const id of ids.filter((id) => !before.has(id)))
            psql(`UPDATE ${table} SET deleted_at = now() WHERE id = '${id}'`);
      }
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
      await a.setContent(readFileSync(new URL(LANGUAGES[lang].chat, import.meta.url), "utf8"));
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
      await typeLines(c, ["Dr. Alvarez says her blood pressure looked good today."]);
      await c.waitForURL(/\/entries\/[0-9a-f-]{36}$/, { timeout: 10_000 });
      noteId = new URL(c.url()).pathname.split("/").at(-1);
      const title = c.locator("main header").getByRole("textbox", { name: LANGUAGES[lang].title });
      await title.fill("Yearly checkup");
      await title.blur();
      await typeLines(c, [
        "She's walking to the mailbox and back with the walker, and sleeping well.",
        "Keep up the evening walk, and a glass of water with each meal.",
      ]);

      await scheme(m, "light");
      setView("rows");
      await m.goto(timeline);
      await typedNow(noteId, m.locator(BANNER));
      for (const theme of ["light", "dark"]) {
        await scheme(m, theme);
        await typeLines(c, theme === "light" ? ["Flu shot done; the next one in the fall."] : []);
        await typedNow(noteId, m.locator(BANNER));
        await shoot(m, "live-now", theme);
      }
    }

    if (wanted("live-note")) {
      await c.goto(`/app/groups/${GROUP}/entries/new?kind=event`);
      await c.locator(EDITOR).waitFor({ timeout: 30_000 });
      // An event's page also has its Going to section, with the place field.
      const title = c.locator("main header").getByRole("textbox", { name: LANGUAGES[lang].title });
      await title.fill("Family lunch at the lake house");
      await title.blur();
      await c.waitForURL(/\/entries\/[0-9a-f-]{36}$/, { timeout: 10_000 });
      eventId = new URL(c.url()).pathname.split("/").at(-1);
      const place = c.locator("main [data-place]").getByRole("combobox", { name: LANGUAGES[lang].place });
      // With no place yet, the field is in the closed Going to section.
      await c.locator('main [data-region="place"] [data-section-toggle][aria-expanded="false"]').click();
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
      const editors = m.locator('main [data-region="editors"] [data-person]').first();
      for (const theme of ["light", "dark"]) {
        await scheme(m, theme);
        await typedNow(eventId, editors);
        await shoot(m, "live-note", theme);
      }
    }

    // The pass's devices first, so none uploads an entry after the cleanup.
    await m.context().close();
    await c.context().close();
    cleanUp();
  }
} catch (e) {
  console.log(`FAIL ${e.message}`);
  failures++;
} finally {
  // The browser first, so no device uploads an entry after the cleanup.
  await browser.close().catch((e) => console.log(`FAIL closing the browser: ${e.message}`));
  cleanUp();
  for (const [id, prefs] of savedPrefs)
    psql(
      `UPDATE "user" SET preferences = ${prefs ? `'${prefs.replace(/'/g, "''")}'::jsonb` : "NULL"} WHERE id = '${id}'`,
    );
}
console.log(`${written.length} images in ${OUT}`);
console.log(failures ? `FAILED (${failures})` : "done");
process.exit(failures ? 1 : 0);
