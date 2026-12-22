import type { DeviceRoute } from "../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as entry from "~/routes/app/groups/entry/route";
import * as editSheet from "~/routes/app/groups/timeline/edit/route";
import * as newDose from "~/routes/app/groups/timeline/new-dose/route";
import * as newSheet from "~/routes/app/groups/timeline/new/route";
import * as timeline from "~/routes/app/groups/timeline/route";
import { renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { fx, hoursAgo, TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";

// The ui/ primitives where the screens use them (ui.mjs's steps). First in
// the /app frame on the probe route (test/probe.tsx), about no one screen: a
// menu, then the sheet and the confirm it opens. Then on the timeline: a row's
// menu, a sheet from a link and one from the + menu, the field's error and a
// menu inside a sheet; and the date field on narrow phones. What each screen's
// menus, filters and sheets hold is its own tests'. The primitives' own
// contracts, their surfaces and sizes are primitives.browser.test.tsx's and
// sheetPlacement.browser.test.tsx's; the frame's menus are
// frame.browser.test.tsx's.

const T = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  PROBE,
  {
    path: T,
    module: timeline,
    children: [
      { path: `${T}/new/dose`, module: newDose },
      { path: `${T}/new/:kind`, module: newSheet },
      { path: `${T}/:entryId/edit`, module: editSheet },
    ],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: entry },
];
const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;

const NOTE = fx.note({ text: "Slept well", occurredAt: hoursAgo(2) });
const SYMPTOM = fx.symptom({ name: "Sore knee", occurredAt: hoursAgo(1) });
const EVENT = fx.event({ title: "Physical therapy", occurredAt: hoursAgo(5) });
const FIXTURES = [
  NOTE,
  SYMPTOM,
  EVENT,
  fx.event({ title: "Eye exam", occurredAt: hoursAgo(30) }),
  fx.medication(),
];

const LAYOUT = { width: 420, theme: "light" } as const;
const open = (url: string, layout: { width: number; theme: "light" | "dark" }, frame = true) =>
  renderWithDevice({ route: ROUTES, url, fixtures: FIXTURES, frame, ...layout });

// ---- What the checks read ---------------------------------------------------

const active = () => document.activeElement;
const must = <E extends Element = HTMLElement>(selector: string) => {
  const el = document.querySelector<E>(selector);
  if (!el) throw new Error(`nothing matches ${selector}`);
  return el;
};

/** An element's accessible name as ui.mjs read it: aria-label, else what labels it. */
const nameOf = (el: Element | null | undefined) =>
  !el
    ? ""
    : el.getAttribute("aria-label") ||
      (el.getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((id) => {
          const by = document.getElementById(id);
          return by?.getAttribute("aria-label") || by?.textContent?.trim() || "";
        })
        .join(" ")
        .trim();

const MENU = '[role="menu"]';
const ITEMS = '[role="menu"] [role^="menuitem"]';
const OVERLAYS = '[role="dialog"], dialog[open]';
const overlays = () => [...document.querySelectorAll(OVERLAYS)];
const top = () => overlays().at(-1) ?? null;

/**
 * One menu, by tap then by keyboard: named, its items (or how many); Escape
 * closes it and focus returns; Enter opens it with focus on an item, and an
 * arrow moves it.
 */
async function menu(
  trigger: () => HTMLElement,
  want: { name: string | RegExp; items?: string; count?: number },
) {
  await expect.poll(() => document.querySelector(MENU)).toBeNull();
  await userEvent.click(trigger());
  await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
  const m = must(MENU);
  if (typeof want.name === "string") expect(nameOf(m)).toBe(want.name);
  else expect(nameOf(m)).toMatch(want.name);
  const texts = [...document.querySelectorAll(ITEMS)].map((el) => el.textContent?.trim());
  if (want.items !== undefined) expect(texts.join(",")).toBe(want.items);
  if (want.count !== undefined) expect(texts).toHaveLength(want.count);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => document.querySelector(MENU)).toBeNull();
  await expect.poll(active).toBe(trigger());

  trigger().focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => active()?.getAttribute("role") ?? "").toMatch(/^menuitem/);
  const first = active();
  if (texts.length > 1) {
    await userEvent.keyboard("{ArrowDown}");
    await expect.poll(active).not.toBe(first);
    expect(must(MENU).contains(active())).toBe(true);
  }
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => document.querySelector(MENU)).toBeNull();
  await expect.poll(active).toBe(trigger());
}

/**
 * A sheet, popover or dialog opened from `trigger`, by tap then by keyboard
 * (focus, Enter): named, focus inside. Escape closes only it, and focus
 * returns to the opener.
 */
async function overlay(trigger: () => HTMLElement, want: { name: string | RegExp }) {
  for (const how of ["tap", "keyboard"] as const) {
    const before = overlays().length;
    if (how === "tap") await userEvent.click(trigger());
    else {
      trigger().focus();
      await userEvent.keyboard("{Enter}");
    }
    await expect.poll(() => overlays().length).toBe(before + 1);
    const box = top()!;
    if (typeof want.name === "string") await expect.poll(() => nameOf(top())).toBe(want.name);
    else await expect.poll(() => nameOf(top())).toMatch(want.name);
    await expect.poll(() => box.contains(active())).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => overlays().length).toBe(before);
    await expect.poll(active).toBe(trigger());
  }
}

const rowActions = (kind: string) => () => must(`main ol > li button[aria-label^="Actions for ${kind} at"]`);
const addButton = () => must('main [data-day-header] button[aria-label="Add to Today"]');
/** Pick `label` from today's + menu. */
const quickAdd = async (label: string) => {
  await userEvent.click(addButton());
  await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
  await userEvent.click(
    await found(() =>
      [...document.querySelectorAll<HTMLElement>(ITEMS)].find((el) => el.textContent?.trim() === label),
    ),
  );
};
const inSheet = (label: string) => () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) =>
    b.textContent?.trim().startsWith(label),
  )!;
const TIME_CHIP = () => must('main header button[aria-label="Change when it happened"]');
const PICK = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] [aria-label="Pick a date"]')].at(-1)!;
const rows = () => document.querySelectorAll("main ol > li:not([data-marker])").length;

// ---- In the frame, on the probe ---------------------------------------------

describe("on the probe at 420, light", () => {
  const PROBE_URL = `/app/groups/${TEST_GROUP.id}/probe`;
  const actions = () => page.getByRole("button", { name: "Probe actions" }).element() as HTMLElement;
  const chooseAction = async (label: string) => {
    await userEvent.click(actions());
    await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
    await userEvent.click(page.getByRole("menuitem", { name: label }));
  };

  test("a menu, then the sheet and the confirm it opens: named, focus in, Escape closes only it and focus returns to the menu's button", async () => {
    await open(PROBE_URL, LAYOUT);
    // settle covers the database only: the first render can still be on its way.
    await expect.element(page.getByRole("button", { name: "Probe actions" })).toBeVisible();
    await menu(actions, { name: "Probe actions", items: "Open the sheet,Delete" });
    // The sheet opens from a menu item: by tap only (`overlay` reopens it from its trigger).
    await chooseAction("Open the sheet");
    await expect.poll(() => nameOf(top())).toBe("Probe sheet");
    await expect.poll(() => top()?.contains(active()) ?? false).toBe(true);
    expect(top()?.querySelector('button[aria-label="Close"]')).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => overlays().length).toBe(0);
    await expect.poll(active).toBe(actions());

    await chooseAction("Delete");
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    const dialog = must("dialog[open]");
    await expect.poll(() => nameOf(dialog)).toBe("Delete the probe?");
    await expect.poll(() => dialog.contains(active())).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    await expect.poll(active).toBe(actions());
  });
});

// ---- The screens, at a phone's width -----------------------------------------

describe("at 420, light", () => {
  test("the timeline's: a row's ⋯; the edit sheet, and the + menu's add sheet, which closes on Escape with focus back on the + button; the field's error; Add another reading's menu, which closes alone inside its sheet", async () => {
    await open(TIMELINE, LAYOUT);
    await expect.poll(rows).toBe(4);
    await menu(rowActions("note"), {
      name: /^Actions for note at /,
      items: "Manage tags,Print,Copy link,Delete",
    });

    await overlay(() => must('main ol > li a[aria-label^="Edit symptom"]'), { name: "Edit symptom" });

    // A symptom with no name: labelled, invalid, described by its error.
    await quickAdd("Symptom");
    await expect.poll(() => nameOf(top())).toBe("Add symptom");
    await expect.poll(() => top()?.contains(active()) ?? false).toBe(true);
    // Escape closes it and focus returns to the + button.
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    await expect.poll(active).toBe(addButton());
    await quickAdd("Symptom");
    await expect
      .poll(() => document.querySelector('[role="dialog"] input[name="symptomName"]'))
      .not.toBeNull();
    await userEvent.click(must('[role="dialog"] button[type="submit"]'));
    const input = must<HTMLInputElement>('[role="dialog"] input[name="symptomName"]');
    await expect.poll(() => input.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector(`label[for="${input.id}"]`)?.textContent?.trim()).toBe("Symptom*");
    // Described by one line, its error, which says something (its wording is the form's).
    const described = (input.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent?.trim() ?? "");
    expect(described).toHaveLength(1);
    expect(described[0]).not.toBe("");
    // Still empty, so Escape closes it. A vitals sheet opened on a type: its Add another reading menu offers the other types and closes alone.
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    await userEvent.click(addButton());
    await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
    await userEvent.click(page.getByRole("menuitem", { name: "Vitals" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Heart rate" }));
    await expect.poll(() => !!inSheet("Add another reading")()).toBe(true);
    await menu(inSheet("Add another reading"), { name: "Vital type", count: 9 });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

// ---- The date field on narrow phones (B-71) ---------------------------------

/** The last "Pick a date" field: fits its container, its dialog and the window; nothing clipped; a 44 px tap; its calendar inside the window. */
async function dateFieldFits() {
  // Measured once the sheet or popover has finished opening.
  await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  const vw = document.documentElement.clientWidth;
  const button = PICK();
  const group = button.closest('[role="group"]')!;
  const box = (el: Element) => el.getBoundingClientRect();
  const [g, f, d] = [box(group), box(group.parentElement!), box(button.closest('[role="dialog"]')!)];
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(vw);
  expect(g.left).toBeGreaterThanOrEqual(f.left - 0.5);
  expect(g.right).toBeLessThanOrEqual(f.right + 0.5);
  expect(g.left).toBeGreaterThanOrEqual(d.left - 0.5);
  expect(g.right).toBeLessThanOrEqual(d.right + 0.5);
  expect(g.left).toBeGreaterThanOrEqual(0);
  expect(g.right).toBeLessThanOrEqual(vw);
  expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth);
  // A 44 px tap around it (polled: the sheet's choices can still be moving it as they load).
  const taps = () => {
    const r = button.getBoundingClientRect();
    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
    return [
      [-21, 0],
      [0, -21],
      [0, 21],
    ].map(([dx, dy]) => button.contains(document.elementFromPoint(cx + dx!, cy + dy!)));
  };
  await expect.poll(taps).toEqual([true, true, true]);

  await userEvent.click(button);
  await expect.poll(() => document.querySelector('[role="grid"]')).not.toBeNull();
  const pop = must('[role="grid"]').closest('[role="dialog"]')!.parentElement!.getBoundingClientRect();
  expect(pop.left).toBeGreaterThanOrEqual(0);
  expect(pop.right).toBeLessThanOrEqual(vw);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(vw);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => document.querySelector('[role="grid"]')).toBeNull();
}

describe.each([360])("the date field at %i", (width) => {
  test.each(["dose"])("in the %s sheet", async (kind) => {
    await renderWithDevice({
      route: ROUTES,
      url: `${TIMELINE}/new/${kind}`,
      fixtures: FIXTURES,
      width,
      height: 800,
    });
    await expect
      .poll(() => document.querySelector('[role="dialog"] [aria-label="Pick a date"]'))
      .not.toBeNull();
    await dateFieldFits();
  });

  test("in the entry page's time chip", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: `/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`,
      fixtures: FIXTURES,
      width,
      height: 800,
    });
    await expect
      .poll(() => document.querySelector('main header button[aria-label="Change when it happened"]'))
      .not.toBeNull();
    await userEvent.click(TIME_CHIP());
    await expect
      .poll(() => document.querySelector('[role="dialog"] [aria-label="Pick a date"]'))
      .not.toBeNull();
    await dateFieldFits();
  });
});
