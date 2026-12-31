// The common taps the tap checks time, one list for the browser check
// (tap-speed.spec.mjs) and the iPhone app's (tap-speed-app.mjs).
//
// Each tap's functions run in the page (`tapSource` writes them there), so they
// use only their arguments: `p`, tap-probe.js's `page`, and `memo`, the tap's own.
//
// - `before`: brings the page to where the tap starts.
// - `target`: the control to press; `at.x`: how far into it, when not its middle.
// - `done`: whether the tap's result shows.
// - `also`: other moments to time, by name (`keyboard`: in the app only).
// - `after`: puts back what the tap changed. What it wrote is tagged `TAP_NOTE`,
//   and the check deletes it.
// - `wide`: only on a wide window (the header's section links; a phone has the tab bar).
import { readFileSync } from "node:fs";

/** In every record these taps make. */
export const TAP_NOTE = "tap speed check";
/** How often a tap is pressed, when a press lands beside its target, before the checks fail. */
export const MAX_PRESSES = 3;

const timeline = (p) => p.go("/timeline", () => p.screen("Timeline"));
const planner = (p) => p.go("/planner", () => p.screen("Planner", { long: true }));

/** The four main screens, by the tab bar or the header; each from the one before it. */
const sections = [
  { title: "Planner", from: "/timeline", old: "Timeline", long: true },
  { title: "Medications", from: "/planner", old: "Planner" },
  { title: "Contacts", from: "/medications/schedule", old: "Medications" },
  { title: "Timeline", from: "/contacts", old: "Contacts", long: true },
];
const sectionTap = ({ title, from, old, long = false }, nav, wide) => ({
  name: `${wide ? "header" : "tab"}: ${title}`,
  wide,
  data: { title, from, old, long, nav },
  before: (p, memo) => p.go(memo.from, () => p.screen(memo.old)),
  target: (p, memo) => p.all(`${memo.nav} a`).find((a) => p.shown(a) && a.title === memo.title),
  done: (p, memo) => p.screen(memo.title, { long: memo.long }),
});

/** Opening a record from its list, and its page's link back. */
const record = (name, { list, title, link }) => [
  {
    name: `open ${name}`,
    data: { list, title, link },
    before: (p, memo) => p.go(memo.list, () => p.screen(memo.title)),
    target(p, memo) {
      const el = p.one(memo.link);
      memo.href = el?.getAttribute("href");
      return el;
    },
    done: (p, memo) => p.path() === memo.href && !!p.title() && p.title() !== memo.title,
  },
  {
    name: `back from ${name}`,
    data: { list, title, link },
    async before(p, memo) {
      await p.go(memo.list, () => p.screen(memo.title));
      const href = p.one(memo.link).getAttribute("href");
      p.one(memo.link).click();
      await p.until(() => p.path() === href && p.title() && p.title() !== memo.title, "the record");
    },
    target: (p) => p.one("[data-page-back]"),
    done: (p, memo) => p.screen(memo.title),
  },
];

/** Press the toast's Undo, once the page is still, and wait for it to go. */
const undo = async (p, what) => {
  await p.quiet();
  (await p.until(() => p.toastButton("Undo"), `${what}'s Undo`)).click();
  await p.until(() => !p.toastButton("Undo"), `${what} undone`);
};

/** Close the open sheet, by its x. */
const closeSheet = async (p, what) => {
  // Once it has finished opening, as a person would.
  await p.quiet();
  const close = p.named("Close", p.one("[data-sheet=panel]"));
  if (!close)
    throw new Error(`${what} has no Close: ${p.one("[data-sheet=panel]")?.outerHTML.slice(0, 600)}`);
  close.click();
  await p.until(() => !p.one("[data-sheet=panel]"), `${what} closed`);
};

/** Jot, open with a note typed. */
const jotTyped = async (p, memo) => {
  // Left by a press that missed.
  if (p.toastButton("Undo")) await undo(p, "the note before");
  await timeline(p);
  p.one("[data-tab-bar-jot], [data-jot-corner]").click();
  const field = await p.until(() => p.one("[data-sheet=panel] textarea"), "Jot");
  // Once it has opened: React Aria never removes a sheet closed while it still fades in.
  await p.quiet();
  p.type(field, `n: ${memo.note}`);
  await p.until(() => p.one("[data-sheet=panel] [data-quick-save-card]"), "Jot's card");
};
/** The note Jot just saved, open: on a busy machine it opens well after the toast shows, over whatever comes next. */
const noteOpen = (p) =>
  p.until(
    () =>
      p.path().includes("/entries/") && p.one("main [contenteditable=true]") && !p.one("[data-sheet=panel]"),
    "the saved note to open",
  );
/**
 * The undone note, deleted: its page has no text to write in. The toast goes as Undo is pressed, the
 * delete is written a moment later, and a timeline opened between the two (nobody is that quick)
 * still lists the note, then drops its row.
 */
const noteGone = (p) => p.until(() => !p.one("main [contenteditable=true]"), "the undone note to go");
const jotSave = (p) => p.all("[data-sheet=panel] button[type=submit]").find((b) => p.shown(b) && !b.disabled);

export const TAPS = [
  ...sections.map((s) => sectionTap(s, "[data-tab-bar]", false)),
  ...sections.map((s) => sectionTap(s, "header nav", true)),

  ...record("an entry", {
    list: "/timeline",
    title: "Timeline",
    link: 'main a[data-entry-open][href*="/entries/"]',
  }),
  ...record("a todo", { list: "/planner", title: "Planner", link: "main a[data-todo-title]" }),
  ...record("a medication", {
    list: "/medications/list",
    title: "Medications",
    link: "main a[data-medication-name]",
  }),
  ...record("a contact", { list: "/contacts", title: "Contacts", link: "main a[data-provider-name]" }),

  {
    name: "a page's tab",
    before: planner,
    target: (p) => p.named("Todos", document.querySelector("main")),
    done: (p) => p.path().endsWith("/todos") && p.screen("Planner"),
  },
  {
    name: "tick a todo",
    before: planner,
    target(p, memo) {
      if (!memo.tick?.isConnected)
        memo.tick = p.all("main input[data-todo-tick]").find((i) => p.shown(i) && !i.checked && !i.disabled);
      return memo.tick;
    },
    done: (p, memo) => memo.tick.checked,
    after: (p) => undo(p, "the tick"),
  },
  {
    name: "log a dose",
    before: (p) => p.go("/medications/schedule", () => p.screen("Medications")),
    // A due dose's Given, else an as-needed one's Log (every dose of the day may be given).
    target: (p) => p.one("main [data-give]") ?? p.one("main [data-log-as-needed]"),
    done: (p) => !!p.toastButton("Undo") || !!p.one("dialog[open]"),
    async after(p) {
      const dialog = p.one("dialog[open]");
      if (dialog) p.named("Cancel", dialog).click();
      else await undo(p, "the dose");
    },
  },

  {
    name: "Jot: open",
    before: timeline,
    target: (p) => p.one("[data-tab-bar-jot]"),
    done: (p) => !!p.one("[data-sheet=panel] textarea"),
    also: {
      focus: (p) => {
        const field = p.one("[data-sheet=panel] textarea");
        return !!field && field === document.activeElement;
      },
      // The keyboard's own height; the bar a hardware keyboard leaves is under 100px.
      keyboard: () => visualViewport.height < innerHeight - 150,
    },
    after: (p) => closeSheet(p, "Jot"),
  },
  {
    name: "Jot: save",
    data: { note: TAP_NOTE },
    before: jotTyped,
    target: jotSave,
    done: (p) => !!p.toastButton("Undo"),
    async after(p) {
      await noteOpen(p);
      await undo(p, "the note");
      await noteGone(p);
    },
  },
  {
    name: "Jot: undo",
    data: { note: TAP_NOTE },
    async before(p, memo) {
      await jotTyped(p, memo);
      jotSave(p).click();
      await p.until(() => p.toastButton("Undo"), "the note saved");
      await noteOpen(p);
    },
    target: (p) => p.toastButton("Undo"),
    done: (p) => !p.toastButton("Undo"),
    after: noteGone,
  },

  {
    name: "a row's menu",
    async before(p) {
      // Another row's, opened by a press that missed: it covers the page.
      if (p.one("[role=menu]")) {
        p.escape();
        await p.until(() => !p.one("[role=menu]"), "the other row's menu closed");
      }
      await timeline(p);
    },
    target: (p) => p.one("main [data-entry-actions]"),
    done: (p) => !!p.one("[role=menu]"),
    async after(p) {
      p.escape();
      await p.until(() => !p.one("[role=menu]"), "the menu closed");
    },
  },
  {
    name: "a menu item: the add sheet",
    async before(p) {
      await timeline(p);
      window.__tapMenu(p.named("Add to Today"));
      await p.until(() => p.named("Symptom", p.one("[role=menu]")), "the add menu");
    },
    target: (p) => p.named("Symptom", p.one("[role=menu]")),
    done: (p) => !!p.one("[data-sheet=panel] form"),
    after: (p) => closeSheet(p, "the sheet"),
  },
  {
    name: "save a form",
    data: { note: TAP_NOTE },
    async before(p, memo) {
      await timeline(p);
      await p.go("/timeline/new/symptom", () => p.one("[data-sheet=panel] form"));
      const sheet = p.one("[data-sheet=panel]");
      p.type(p.one('[name="symptomName"]', sheet), "Cough");
      p.type(p.one('textarea[name="body"]', sheet), memo.note);
    },
    target: (p) => p.named("Add symptom", p.one("[data-sheet=panel]")),
    done: (p) => !p.one("[data-sheet=overlay]:not([data-exiting], [data-closing])"),
  },
  {
    name: "search",
    before: timeline,
    target: (p) => p.one('header a[href$="/search"]'),
    done: (p) => p.title() === "Search",
  },
  {
    name: "a filter",
    async before(p) {
      await timeline(p);
      p.one("[data-filter-button]").click();
      await p.until(() => p.one("[data-sheet=panel] [data-filter-option]"), "the filters");
    },
    target: (p) => p.named("Notes", p.one("[data-sheet=panel]")),
    done: (p) => p.named("Notes", p.one("[data-sheet=panel]"))?.getAttribute("aria-pressed") === "true",
    also: { url: () => location.search.includes("kind=note") },
    after: (p) => closeSheet(p, "the filters"),
  },
  {
    name: "a day",
    async before(p, memo) {
      await timeline(p);
      const day = new Date(Date.now() - 9 * 86_400_000);
      memo.day = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
        .map((n) => String(n).padStart(2, "0"))
        .join("-");
      window.__tapMenu(p.named("Go to a day"));
      const field = await p.until(() => p.one('[role=dialog] input[name="day"]'), "the day picker");
      p.type(field, memo.day);
    },
    target: (p) => p.named("Go", p.one("[role=dialog]")),
    done: (p, memo) =>
      location.search.includes(memo.day) &&
      !p.one("[role=dialog]:not([data-exiting])") &&
      p.screen("Timeline"),
  },
  {
    name: "another care group",
    async before(p) {
      await timeline(p);
      window.__tapMenu(p.one('header [data-menu-trigger][aria-label*="care group"]'));
      await p.until(() => p.named(/^Grandpa Lou/, p.one("[role=menu]")), "the groups");
    },
    target: (p) => p.named(/^Grandpa Lou/, p.one("[role=menu]")),
    done: (p) =>
      !p.path().startsWith(p.group) && p.title() === "Timeline" && !p.one("[role=menu]:not([data-exiting])"),
  },
];

/**
 * The page script: the timer and the taps, as source. `__tapMenu` opens a menu
 * by its keys' way (a synthetic click has no pointer, which React Aria takes
 * for a screen reader's press).
 */
export function tapSource() {
  const probe = readFileSync(new URL("./tap-probe.js", import.meta.url), "utf8");
  const helpers = { timeline, planner, undo, closeSheet, jotTyped, jotSave, noteOpen, noteGone };
  const fn = (f) => {
    const text = String(f);
    // A method (`async after(p) {…}`, `target(p) {…}`) as a function.
    if (/^(async\s+)?(\(|\w+\s*=>)/.test(text)) return text;
    return text.replace(/^(async\s+)?\w+\s*\(/, (_, a) => `${a ?? ""}function (`);
  };
  const tap = ({ name, wide, at, data, also, ...rest }) => {
    const parts = Object.entries(rest).map(([key, f]) => `${key}: ${fn(f)}`);
    const moments = Object.entries(also ?? {}).map(([key, f]) => `${key}: ${fn(f)}`);
    return `withData(${JSON.stringify(data ?? {})}, { name: ${JSON.stringify(name)}, wide: ${!!wide}, at: ${JSON.stringify(at ?? null)}, also: { ${moments.join(", ")} }, ${parts.join(", ")} })`;
  };
  return `${probe}
;(() => {
  const withData = (data, tap) => ({ ...tap, before: (p, memo) => tap.before(p, Object.assign(memo, data)) });
  window.__tapMenu = (trigger) => trigger.click();
  ${Object.entries(helpers)
    .map(([name, f]) => `const ${name} = ${fn(f)};`)
    .join("\n  ")}
  window.__taps = [${TAPS.map(tap).join(",\n")}];
})();`;
}
