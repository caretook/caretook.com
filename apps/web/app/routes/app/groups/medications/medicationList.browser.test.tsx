import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { pageHeader } from "../../../../../test/pageHeader";
import { fx } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { appUrls } from "~/lib/app-shell/appUrls";
import { MEDICATION_TYPE_BADGES, MEDICATION_TYPE_LABELS, MEDICATION_TYPES } from "@caretook/data/domain";
import { FORM_LABELS, STATUS_LABELS, STOP_REASON_LABELS } from "@caretook/data/schema";
import {
  dayAgo,
  DOSES_SQL,
  GROUP,
  LIST,
  LISINOPRIL,
  listNames,
  MEDICATION_ROUTES,
  medicationUrl,
  OXYBUTYNIN,
  rowText,
  SCHEDULE,
  SEEDED_CURRENT,
  SEEDED_STOPPED,
  world,
  openAddMedication,
} from "./medicationWorld";

// The medication list (medications.mjs's list, search, status, tab, viewer
// and offline steps): current medications first by name and then the
// completed and discontinued ones with how and when they stopped, search and
// the Filter menu's status and type in the URL (kept when the page loads
// again), the filter chips and Clear filters, a viewer's
// list, and a medication stopped on another device moving down. The device
// is offline throughout, so every screen here is the offline one too. The
// section current in the tab bar and the header is frame.browser.test.tsx's;
// the list's order and matching
// rules are medicationList.test.ts's. Log on a scheduled medication opens
// the Dose sheet over the list, and closing or saving it comes back to the
// list (B-783); the card's own Log controls are medicationCard.browser.test.tsx's.

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: MEDICATION_ROUTES, url: LIST, fixtures: world(), ...options });

const CURRENT = "Current medications";
const STOPPED = "Completed and discontinued medications";
const SEARCH = () => document.querySelector<HTMLInputElement>('main input[type="search"]')!;
/** The Filter button, by its exact name: the menu ("Filter medications") and the chips ("Filters on") are named alike. */
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const openFilters = async () => {
  await expect.element(filterButton()).toBeVisible();
  await userEvent.click(filterButton());
};
/** The labels of the "Filters on" chips (without their ✕). */
const chips = () =>
  [...document.querySelectorAll<HTMLElement>('main nav[aria-label="Filters on"] a')].map((a) =>
    a.textContent?.trim(),
  );
/** Opens the Filter menu and chooses an option (the menu closes). */
const choose = async (option: string) => {
  await openFilters();
  await userEvent.click(page.getByRole("menuitemradio", { name: option, exact: true }));
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
};

describe("the list", () => {
  test("current medications first by name, then the completed and discontinued ones; each row's form, dose, schedule and reason, and how a stopped one ended", async () => {
    await open();
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await expect.poll(() => listNames(STOPPED)).toEqual(SEEDED_STOPPED);
    expect(rowText("Metformin", "summary")).toBe(`${FORM_LABELS.tablet} · 1 tablet · Morning and Evening`);
    expect(rowText("Acetaminophen", "summary")).toBe(
      `${FORM_LABELS.tablet} · 2 tablets · As needed, up to 4 a day`,
    );
    // The reason, after a label for screen readers.
    expect(rowText("Lisinopril", "reason")).toMatch(/Blood pressure$/);
    expect(rowText("Oxybutynin", "stopped")).toMatch(
      new RegExp(
        `^${STATUS_LABELS.discontinued} \\w{3} \\d{1,2}, \\d{4} · ${STOP_REASON_LABELS.sideEffects}$`,
      ),
    );
    expect(rowText("Amoxicillin", "stopped")).toMatch(
      new RegExp(`^${STATUS_LABELS.completed} \\w{3} \\d{1,2}, \\d{4}$`),
    );
    // The name's link covers the row: a tap anywhere on it opens the page.
    const row = document.querySelector<HTMLElement>(`main li[data-medication-id="${OXYBUTYNIN.id}"]`)!;
    expect(row.querySelector("a[data-medication-name]")?.getAttribute("href")).toBe(
      medicationUrl(OXYBUTYNIN.id),
    );
  });

  test("each row has a badge with its type, and none when the type isn't set", async () => {
    await open({
      fixtures: [
        world(),
        fx.medication({ name: "Vitamin D3", strength: "1000 IU", type: "supplement" }),
        fx.medication({ name: "Zinc barrier cream", strength: null, type: "other" }),
      ],
    });
    await expect.poll(() => listNames(CURRENT)).toContain("Vitamin D3 1000 IU");
    /** A row's badge: what it shows, and what it says to a screen reader. */
    const badge = (name: string) => {
      const row = [...document.querySelectorAll("main li[data-medication-id]")].find((li) =>
        li.querySelector("[data-medication-name]")?.textContent?.startsWith(name),
      );
      const el = row?.querySelector("[data-medication-type]");
      if (!el) return null;
      return [
        el.querySelector('[aria-hidden="true"]')?.textContent,
        el.querySelector(".sr-only")?.textContent,
      ];
    };
    const says = (type: keyof typeof MEDICATION_TYPE_LABELS) => [
      MEDICATION_TYPE_BADGES[type],
      MEDICATION_TYPE_LABELS[type],
    ];
    expect(badge("Lisinopril")).toEqual(says("prescription"));
    expect(badge("Acetaminophen")).toEqual(says("otc"));
    expect(badge("Vitamin D3")).toEqual(says("supplement"));
    expect(badge("Zinc barrier cream")).toEqual(says("other"));
    expect(badge("Oxybutynin")).toBeNull();
  });

  test("at phone width the type badge sits at the name column's right edge (beside Log), and a long name wraps beside it", async () => {
    const longName = "Hydroxychloroquinesulfateextendedreleaseformulation with a very long descriptive name";
    await open({
      width: 320,
      fixtures: [world(), fx.medication({ name: longName, strength: null, type: "prescription" })],
    });
    await expect.poll(() => listNames(CURRENT)).toContain(longName);
    for (const name of ["Lisinopril", longName]) {
      const row = [...document.querySelectorAll<HTMLElement>("main li[data-medication-id]")].find((li) =>
        li.querySelector("[data-medication-name]")?.textContent?.startsWith(name),
      )!;
      const pill = row.querySelector("[data-medication-type]")!.getBoundingClientRect();
      const link = row.querySelector("[data-medication-name]")!.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      const style = getComputedStyle(row);
      // The text column ends at the row's content edge, or a gap before the
      // card's actions (Log) when it has them.
      const actions = row.querySelector("[data-card-actions]")?.getBoundingClientRect();
      const columnRight = actions
        ? actions.left - parseFloat(style.columnGap)
        : rowBox.right - parseFloat(style.paddingRight);
      expect(Math.abs(pill.right - columnRight)).toBeLessThanOrEqual(1);
      expect(link.right).toBeLessThanOrEqual(pill.left);
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
  });

  test("search filters as it's typed (by reason too) and goes in the URL; the URL's search opens filtered", async () => {
    const device = await open();
    // The search box can render after open() resolves on a loaded machine: wait for it.
    await expect.poll(() => SEARCH()).toBeTruthy();
    await userEvent.fill(SEARCH(), "blood");
    await expect.poll(() => listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
    expect(listNames(STOPPED)).toEqual([]);
    await expect.poll(device.location).toBe(`${LIST}?q=blood`);
    await device.screen.unmount();

    await open({ url: `${LIST}?q=blood` });
    await expect.poll(() => SEARCH()?.value).toBe("blood");
    await expect.poll(() => listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
  });

  test("the search box and the Filter button share one row, with no chip rows above the list", async () => {
    await open();
    await expect.poll(() => SEARCH()).toBeTruthy();
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    expect(SEARCH().closest("form")?.parentElement).toBe(filterButton().element().parentElement);
    expect(document.querySelector<HTMLElement>('main nav[aria-label="Show medications"]')).toBeNull();
    expect(document.querySelector<HTMLElement>('main nav[aria-label="Medication type"]')).toBeNull();
    expect(document.querySelector<HTMLElement>('main nav[aria-label="Filters on"]')).toBeNull();
  });

  test("Discontinued in the Filter menu shows only Oxybutynin and goes in the URL, which opens filtered; All shows everything again", async () => {
    const device = await open();
    await choose("Discontinued");
    await expect.poll(device.location).toBe(`${LIST}?status=discontinued`);
    await expect.poll(() => listNames("Discontinued medications")).toEqual(["Oxybutynin 5 mg"]);
    expect(listNames(CURRENT)).toEqual([]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    expect(chips()).toEqual(["Discontinued"]);
    await device.screen.unmount();

    const again = await open({ url: `${LIST}?status=discontinued` });
    await expect.poll(() => listNames("Discontinued medications")).toEqual(["Oxybutynin 5 mg"]);
    expect(listNames(CURRENT)).toEqual([]);
    await openFilters();
    await expect.element(page.getByRole("menuitemradio", { name: "Discontinued" })).toBeChecked();
    await userEvent.click(page.getByRole("menuitemradio", { name: "All", exact: true }));
    await expect.poll(again.location).toBe(LIST);
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    expect(listNames(STOPPED)).toEqual(SEEDED_STOPPED);
    expect(chips()).toEqual([]);
  });

  test("Status and Type are the menu's sections; Current and Over the counter narrow the list, count 2 and show both chips; a chip's ✕ keeps the other", async () => {
    const device = await open();
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await openFilters();
    const menu = page.getByRole("menu", { name: "Filter medications" });
    await expect.element(menu).toBeVisible();
    const sections = [...menu.element().querySelectorAll('[role="group"]')].map((group) => [
      group.getAttribute("aria-label") ??
        document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent,
      [...group.querySelectorAll('[role="menuitemradio"]')].map((item) => item.textContent?.trim()),
    ]);
    expect(sections).toEqual([
      ["Status", ["All", STATUS_LABELS.current, STATUS_LABELS.completed, STATUS_LABELS.discontinued]],
      ["Type", ["All types", ...MEDICATION_TYPES.map((type) => MEDICATION_TYPE_LABELS[type])]],
    ]);
    await expect.element(page.getByRole("menuitemradio", { name: "All", exact: true })).toBeChecked();
    await expect.element(page.getByRole("menuitemradio", { name: "All types" })).toBeChecked();
    await userEvent.click(page.getByRole("menuitemradio", { name: "Over the counter" }));
    await expect.poll(device.location).toBe(`${LIST}?type=otc`);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    expect(listNames(STOPPED)).toEqual([]);
    await choose("Current");
    await expect.poll(device.location).toBe(`${LIST}?status=current&type=otc`);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 2 on");
    expect(document.querySelector<HTMLElement>("main [data-filter-count]")?.textContent).toBe("2");
    expect(chips()).toEqual(["Current", "Over the counter"]);
    await choose("Supplement");
    await expect.poll(device.location).toBe(`${LIST}?status=current&type=supplement`);
    await expect
      .poll(() => document.querySelector("[data-empty]")?.textContent)
      .toContain("No current supplement");
    await device.screen.unmount();

    const again = await open({ url: `${LIST}?status=current&type=otc` });
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    expect(chips()).toEqual(["Current", "Over the counter"]);
    await userEvent.click(page.getByRole("link", { name: "Over the counter: clear this filter" }));
    await expect.poll(again.location).toBe(`${LIST}?status=current`);
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    expect(chips()).toEqual(["Current"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
  });

  test("Clear filters resets status and type and keeps the search text", async () => {
    const device = await open();
    await expect.poll(() => SEARCH()).toBeTruthy();
    await userEvent.fill(SEARCH(), "acet");
    await expect.poll(device.location).toBe(`${LIST}?q=acet`);
    await choose("Current");
    await choose("Over the counter");
    await expect.poll(device.location).toBe(`${LIST}?q=acet&status=current&type=otc`);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    await openFilters();
    await userEvent.click(page.getByRole("menuitem", { name: "Clear filters" }));
    await expect.poll(device.location).toBe(`${LIST}?q=acet`);
    await expect.poll(() => SEARCH().value).toBe("acet");
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    expect(chips()).toEqual([]);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
  });

  test("an unknown type in the URL shows everything, with no filter on", async () => {
    await open({ url: `${LIST}?type=bogus` });
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    await openFilters();
    await expect.element(page.getByRole("menuitemradio", { name: "All types" })).toBeChecked();
  });

  test("a viewer sees the list with no Add medication; the header is just its title, as a writer's is", async () => {
    await open({ role: "viewer" });
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    expect(pageHeader()).toMatchObject({ namesRecipient: false, viewerNote: false });
    expect(pageHeader().h1).toBeTruthy();
    expect(document.querySelector<HTMLElement>("main [data-add-medication]")).toBeNull();
  });

  test("on Schedule the header's actions run a printer-only Print, then the + (Add); the + opens its menu and Print its", async () => {
    const device = await open({ url: SCHEDULE });
    await expect.poll(() => document.querySelector<HTMLElement>("main [data-today]")).toBeTruthy();
    expect(pageHeader()).toMatchObject({ namesRecipient: false, viewerNote: false });
    expect(pageHeader().h1).toBeTruthy();
    const actions = [...document.querySelectorAll<HTMLElement>("main header a, main header button")];
    expect(actions.map((a) => a.getAttribute("aria-label") ?? a.textContent?.trim())).toEqual([
      "Print",
      "Add",
    ]);
    expect(actions.map((a) => a.textContent?.trim())).toEqual(["", ""]);
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    await expect.element(page.getByRole("menuitem", { name: /Weekly chart/ })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await openAddMedication();
    await expect.poll(device.location).toContain("/medications/schedule/new");
  });

  test("the Print menu's item text fits inside the menu at phone width, and the menu stays on screen", async () => {
    await open({ url: SCHEDULE });
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    await expect.element(page.getByRole("menuitem", { name: /Weekly chart/ })).toBeVisible();
    const items = [...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]')];
    expect(items).toHaveLength(2);
    for (const item of items) {
      for (const text of item.querySelectorAll<HTMLElement>("span.truncate")) {
        expect(text.scrollWidth, text.textContent ?? "").toBeLessThanOrEqual(text.clientWidth);
      }
    }
    const box = document.querySelector<HTMLElement>('[role="menu"]')!.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  });

  test("a medication stopped on another device moves below the current ones", async () => {
    const device = await open();
    // Another device discontinued it: the row arrives changed.
    await device.sync({
      ...LISINOPRIL,
      row: { ...LISINOPRIL.row, status: "discontinued", stop_reason: "ineffective", stopped_on: dayAgo(0) },
    });
    await device.settle();
    await expect
      .poll(() => listNames(CURRENT))
      .toEqual(SEEDED_CURRENT.filter((n) => !n.startsWith("Lisinopril")));
    await expect.poll(() => listNames(STOPPED)).toContain("Lisinopril 10 mg");
  });
});

describe("Log on a scheduled medication", () => {
  const SHEET = () => page.getByRole("dialog", { name: "Log a dose" });
  const SHEET_OPEN = () => !!document.querySelector('[role="dialog"]');
  const lisinoprilLog = () =>
    document.querySelector<HTMLElement>(`main li[data-medication-id="${LISINOPRIL.id}"] [data-log-dose]`);
  const lisinoprilDoses = async (device: { query: <T>(sql: string) => Promise<T[]> }) =>
    (await device.query<{ medicationId: string }>(DOSES_SQL)).filter((d) => d.medicationId === LISINOPRIL.id);

  test("opens the Dose sheet on it over the list (search kept); Cancel and Escape close back onto the list", async () => {
    const device = await open({ url: `${LIST}?q=lis` });
    for (const close of [
      () => userEvent.click(SHEET().getByRole("button", { name: "Cancel" })),
      () => userEvent.keyboard("{Escape}"),
    ]) {
      await userEvent.click(await found(lisinoprilLog));
      await expect.element(SHEET()).toBeVisible();
      expect(device.location()).toBe(appUrls.medicationListDose(GROUP, LISINOPRIL.id, "?q=lis"));
      // The list stays underneath, filtered as it was.
      expect(listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
      await close();
      await expect.poll(() => !SHEET_OPEN() && device.location()).toBe(`${LIST}?q=lis`);
      expect(listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
    }
  });

  test("saving a dose from it logs the dose and returns to the list", async () => {
    const device = await open();
    const before = (await lisinoprilDoses(device)).length;
    await userEvent.click(await found(lisinoprilLog));
    await expect.element(SHEET()).toBeVisible();
    await userEvent.click(SHEET().getByRole("button", { name: "Log dose" }));
    await expect.poll(async () => (await lisinoprilDoses(device)).length).toBe(before + 1);
    await expect.poll(() => !SHEET_OPEN() && device.location()).toBe(LIST);
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
  });

  test("opened from a bookmark, it closes onto the list, search kept", async () => {
    const device = await open({ url: appUrls.medicationListDose(GROUP, LISINOPRIL.id, "?q=lis") });
    await expect.element(SHEET()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !SHEET_OPEN() && device.location()).toBe(`${LIST}?q=lis`);
  });

  test("a viewer opening it gets the list", async () => {
    const device = await open({ role: "viewer", url: appUrls.medicationListDose(GROUP, LISINOPRIL.id) });
    await expect.poll(() => device.location()).toBe(LIST);
    expect(SHEET_OPEN()).toBe(false);
  });
});

describe("an interval medication", () => {
  const MORPHINE = fx.medication({
    name: "Morphine oral solution",
    strength: "10 mg/5 mL",
    form: "liquid",
    dose: "2.5 mL",
    schedule: { type: "interval", everyMinutes: 240, from: "given", startsAt: "2027-06-09T16:00:00.000Z" },
  });
  const log = () =>
    document.querySelector<HTMLElement>(`main li[data-medication-id="${MORPHINE.id}"] [data-log-dose]`);

  test("its row says its interval and has the scheduled Log, which opens the Dose sheet on it", async () => {
    const device = await open({ fixtures: [...world(), MORPHINE] });
    await expect
      .poll(() => rowText("Morphine", "summary"))
      .toBe(`${FORM_LABELS.liquid} · 2.5 mL · Every 4 hours, from when given`);
    await userEvent.click(await found(log));
    await expect.element(page.getByRole("dialog", { name: "Log a dose" })).toBeVisible();
    expect(device.location()).toBe(appUrls.medicationListDose(GROUP, MORPHINE.id));
  });
});
