import type { DeviceRoute } from "../../../test/device";

import { VITAL_TYPES, VITALS } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as entry from "~/routes/app/groups/entry/route";
import * as providerEdit from "~/routes/app/groups/providers/edit/route";
import * as providerNew from "~/routes/app/groups/providers/new/route";
import * as providers from "~/routes/app/groups/providers/route";
import * as editSheet from "~/routes/app/groups/timeline/edit/route";
import * as newDose from "~/routes/app/groups/timeline/new-dose/route";
import * as newSheet from "~/routes/app/groups/timeline/new/route";
import * as timeline from "~/routes/app/groups/timeline/route";
import { renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { condition, fx, hoursAgo, TEST_GROUP } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { sheetFits } from "../../../test/sheet";
import { openProfile, PROFILE_URL } from "~/routes/app/groups/profile/profileWorld";
import { closeFilters } from "~/routes/app/groups/timeline/timelineWorld";

// The ui/ primitives where the screens use them (ui.mjs's steps). First in
// the /app frame on the probe route (test/probe.tsx), about no one screen: a
// menu, then the sheet and the confirm it opens. Then each screen's own:
// every menu, sheet, popover and confirm on the timeline, the entry page, the
// providers directory and a condition's sheet, by tap and by keyboard, named,
// focus in on open and back on the opener after Escape; the field's error,
// and the date field on narrow phones (a row's tooltip is
// timelineLayout.browser.test.tsx's). The primitives' own contracts, their
// surfaces and sizes are primitives.browser.test.tsx's and
// sheetPlacement.browser.test.tsx's; the frame's menus are
// frame.browser.test.tsx's.

const T = "/app/groups/:groupId/timeline";
const P = "/app/groups/:groupId/providers";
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
  {
    path: P,
    module: providers,
    children: [
      { path: `${P}/new`, module: providerNew },
      { path: `${P}/:providerId/edit`, module: providerEdit },
    ],
  },
];
const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;
const PROVIDERS = `/app/groups/${TEST_GROUP.id}/providers`;

const NOTE = fx.note({ text: "Slept well", occurredAt: hoursAgo(2) });
const SYMPTOM = fx.symptom({ name: "Sore knee", occurredAt: hoursAgo(1) });
const EVENT = fx.event({ title: "Physical therapy", occurredAt: hoursAgo(5) });
const CLINIC = fx.provider({ name: "Lakeside Clinic", type: "practice" });
const CONDITION = condition({ name: "Asthma" });
const FIXTURES = [
  NOTE,
  SYMPTOM,
  EVENT,
  fx.event({ title: "Eye exam", occurredAt: hoursAgo(30) }),
  CLINIC,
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
  const layout = LAYOUT;
  test("the timeline's menus: each row's ⋯, and the + menu (which stays on the timeline)", async () => {
    const device = await open(TIMELINE, layout);
    await expect.poll(rows).toBe(4);
    await menu(rowActions("note"), {
      name: /^Actions for note at /,
      items: "Manage tags,Print,Copy link,Delete",
    });
    await menu(rowActions("symptom"), {
      name: /^Actions for symptom at /,
      items: "Edit,Manage tags,Copy link,Delete",
    });
    await menu(addButton, { name: "Add to Today", count: 5 });
    expect(device.location()).toBe(TIMELINE);
  });

  test("the + menu's Vitals: a group that expands in place to the vital types, the menu staying open; Blood pressure opens the vital sheet for it", async () => {
    const device = await open(TIMELINE, layout);
    await expect.poll(rows).toBe(4);
    await userEvent.click(addButton());
    const vitals = page.getByRole("menuitem", { name: "Vitals" });
    await expect.element(vitals).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(vitals);
    await expect.element(vitals).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelector(MENU)).not.toBeNull();
    const types = [...document.querySelectorAll(`${ITEMS}[data-menu-group-item]`)].map((el) =>
      el.textContent?.trim(),
    );
    expect(types).toEqual(VITAL_TYPES.map((t) => VITALS[t].label));
    await userEvent.click(page.getByRole("menuitem", { name: "Blood pressure" }));
    await expect.poll(() => document.querySelector(MENU)).toBeNull();
    await expect.poll(device.location).toBe(`${TIMELINE}/new/vital?type=bloodPressure`);
    await expect.poll(() => nameOf(top())).toBe("Add vitals");
  });

  test("the timeline's chips and toggles: Filter opens a sheet whose kind filter is a list of toggles, none on; a tap filters and presses it; Show N entries returns focus; View options a named menu with the layouts, one checked", async () => {
    const device = await open(TIMELINE, layout);
    const filter = page.getByRole("button", { name: "Filter", exact: true });
    await userEvent.click(filter);
    await expect.element(page.getByRole("dialog", { name: "Filter entries" })).toBeVisible();
    const kinds = page.getByRole("list", { name: "Kind" });
    const symptoms = kinds.getByRole("button", { name: "Symptoms", exact: true });
    await expect.element(symptoms).toHaveAttribute("aria-pressed", "false");
    expect(kinds.element().querySelectorAll('button[aria-pressed="true"]')).toHaveLength(0);
    await userEvent.click(symptoms);
    await expect.poll(device.location).toBe(`${TIMELINE}?kind=symptom`);
    await expect.element(symptoms).toHaveAttribute("aria-pressed", "true");
    await closeFilters();
    await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Filter, 1 on");
    const viewOptions = () => page.getByRole("button", { name: "View options" }).element() as HTMLElement;
    await menu(viewOptions, { name: "View options" });
    await userEvent.click(viewOptions());
    await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
    const layouts = [...document.querySelectorAll('[role="menuitemradio"]')].slice(0, 2);
    expect(layouts.map((r) => r.textContent?.trim())).toEqual(["Condensed", "Full"]);
    expect(layouts.filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
  });

  test("the add and edit sheets (the + menu's closes on Escape with focus back on the + button); the field's error; the calendar inside a sheet (Escape closes only it); Add another reading's menu", async () => {
    await open(TIMELINE, layout);
    await expect.poll(rows).toBe(4);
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
    await overlay(PICK, { name: /\S/ });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    // A vitals sheet opened on a type: its Add another reading menu offers the other types and closes alone.
    await userEvent.keyboard("{Escape}");
    await expect
      .poll(() => !document.querySelector('[role="dialog"]') || !!document.querySelector("dialog[open]"))
      .toBe(true);
    if (document.querySelector("dialog[open]"))
      await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    await userEvent.click(addButton());
    await expect.poll(() => document.querySelector(MENU)).not.toBeNull();
    await userEvent.click(page.getByRole("menuitem", { name: "Vitals" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Heart rate" }));
    await expect.poll(() => !!inSheet("Add another reading")()).toBe(true);
    await menu(inSheet("Add another reading"), { name: "Vital type", count: 9 });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    // Once a value is typed, Escape asks first.
    await userEvent.fill(must<HTMLInputElement>('[role="dialog"] input[name="vital.0.value"]'), "72");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("the entry page: its ⋯ has the row's items; the time chip's popover and its inline calendar (Escape closes only the calendar)", async () => {
    await open(`/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`, layout);
    const pageActions = () =>
      must('main header [data-region="actions"] button[aria-label^="Actions for this"]');
    await expect
      .poll(() =>
        document.querySelector('main header [data-region="actions"] button[aria-label^="Actions for this"]'),
      )
      .not.toBeNull();
    await menu(pageActions, { name: "Actions for this note", items: "Manage tags,Add people,Print,Delete" });
    await overlay(TIME_CHIP, { name: "When it happened" });
    await userEvent.click(TIME_CHIP());
    await expect
      .poll(() => document.querySelector('[role="dialog"] [aria-label="Pick a date"]'))
      .not.toBeNull();
    // The calendar opens inline in the chip's panel (B-691): no second overlay.
    const before = overlays().length;
    await userEvent.click(PICK());
    await expect.poll(() => document.querySelector('[role="grid"]')).not.toBeNull();
    expect(overlays()).toHaveLength(before);
    expect(top()?.contains(document.querySelector('[role="grid"]'))).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="grid"]')).toBeNull();
    expect(document.querySelector('[role="dialog"] [aria-label="Pick a date"]')).not.toBeNull();
    await expect.poll(active).toBe(PICK());
    await userEvent.keyboard("{Escape}");
  });

  test("an event's page ⋯: Manage tags, Add people, Reschedule, Cancel event, Print, Delete", async () => {
    await open(`/app/groups/${TEST_GROUP.id}/entries/${EVENT.id}`, layout);
    await expect
      .poll(() =>
        document.querySelector('main header [data-region="actions"] button[aria-label^="Actions for this"]'),
      )
      .not.toBeNull();
    await menu(() => must('main header [data-region="actions"] button[aria-label^="Actions for this"]'), {
      name: "Actions for this event",
      items: "Manage tags,Add people,Reschedule,Cancel event,Print,Delete",
    });
  });

  test("providers: the Filter sheet's Type section with nothing pressed; the add sheet", async () => {
    await open(PROVIDERS, layout);
    await userEvent.click(page.getByRole("button", { name: /^Filter(, \d+ on)?$/ }));
    const sheet = page.getByRole("dialog", { name: "Filter providers" });
    await expect.element(sheet).toBeVisible();
    await sheetFits();
    // The sheet offers only the types in use, and the one provider here is a practice.
    await expect
      .element(sheet.getByRole("button", { name: "Practices", exact: true }))
      .toHaveAttribute("aria-pressed", "false");
    expect(sheet.element().querySelectorAll('button[aria-pressed="true"]')).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    // The sheet fades out before it leaves the DOM.
    await expect.element(sheet).not.toBeInTheDocument();
    await overlay(() => must("main a[data-add-provider]"), { name: "Add a provider" });
  });

  test("a condition's Delete confirm: named, Escape closes only it, focus back on Delete", async () => {
    await openProfile({
      url: `${PROFILE_URL}/conditions/${CONDITION.id}`,
      fixtures: [CONDITION],
      frame: true,
      ...layout,
    });
    const del = () => document.querySelector<HTMLElement>('[role="dialog"] [data-delete-condition]')!;
    await expect.poll(() => !!document.querySelector('[role="dialog"] [data-delete-condition]')).toBe(true);
    await userEvent.click(del());
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    await expect.poll(() => nameOf(document.querySelector("dialog[open]"))).toMatch(/^Delete .+\?$/);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    await expect.poll(active).toBe(del());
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
  test.each(["symptom", "dose"])("in the %s sheet", async (kind) => {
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
