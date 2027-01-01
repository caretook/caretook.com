import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { pageHeader } from "../../../../../test/pageHeader";
import { fx } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { sheetFits } from "../../../../../test/sheet";
import { recordTag, tag } from "../../../../../test/fixtures";
import { textOf } from "~/lib/i18n/text";
import { common } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { MEDICATION_TYPE_LABELS } from "@caretook/data/domain";
import { scheduleText } from "@caretook/data/schema";
import { medicationTypeBadge as MEDICATION_TYPE_BADGES } from "@caretook/data/labels/medicationTypes";
import {
  medicationForm as FORM_LABELS,
  medicationStatus as STATUS_LABELS,
  stopReason as STOP_REASON_LABELS,
} from "@caretook/data/labels/medications";
import {
  dayAgo,
  DOSES_SQL,
  ACETAMINOPHEN,
  GROUP,
  LIST,
  LISINOPRIL,
  listNames,
  MEDICATION_ROUTES,
  MORNING,
  medicationUrl,
  OXYBUTYNIN,
  rowText,
  SEEDED_CURRENT,
  SEEDED_STOPPED,
  world,
} from "./medicationWorld";

// The medication list (medications.mjs's list, search, status, tab, viewer
// and offline steps): current medications first by name and then the
// completed and discontinued ones with how and when they stopped, search and
// the filter sheet's status, type and tag in the URL (kept when the page loads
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
/** The Filter button, by its exact name: the sheet ("Filter medications") and the chips ("Filters on") are named alike. */
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const SHEET = () => page.getByRole("dialog", { name: "Filter medications" });
const openFilters = async () => {
  await expect.element(filterButton()).toBeVisible();
  await userEvent.click(filterButton());
  await expect.element(SHEET()).toBeVisible();
  await sheetFits();
};
const closeSheet = async () => {
  await userEvent.keyboard("{Escape}");
  await expect.element(SHEET()).not.toBeInTheDocument();
};
/** The labels of the "Filters on" chips. */
const chips = () =>
  [...document.querySelectorAll<HTMLElement>('main ul[aria-label="Filters on"] button')].map((b) =>
    b.textContent?.trim(),
  );
/** Taps a choice in the open sheet. */
const tap = (option: string) => userEvent.click(SHEET().getByRole("button", { name: option, exact: true }));
/** Opens the sheet, taps a choice and closes it. */
const choose = async (option: string) => {
  await openFilters();
  await tap(option);
  await closeSheet();
};
const HEART = tag("Heart");
const KNEE = tag("Knee");
const tagged = () => [
  ...world(),
  HEART,
  KNEE,
  recordTag(HEART.id, LISINOPRIL.id, "medicationId"),
  recordTag(KNEE.id, ACETAMINOPHEN.id, "medicationId"),
];

describe("a medication with no schedule", () => {
  const UNSET = fx.medication({ name: "Examplol", dose: "1 tablet", schedule: { type: "unknown" } });
  const STOPPED_UNSET = fx.medication({
    name: "Samplozole",
    schedule: { type: "unknown" },
    status: "completed",
    stoppedOn: dayAgo(3),
  });
  const fixtures = [world(), UNSET, STOPPED_UNSET];
  const unknown = scheduleText({ type: "unknown" });
  const buttons = () =>
    [...document.querySelectorAll<HTMLElement>("[data-set-schedule]")].map(
      (one) => one.closest<HTMLElement>("li")?.dataset.medicationId,
    );

  test("a writer sets it in its row: the button opens the strip there, and a tap changes the row's words and leaves the strip", async () => {
    const device = await open({ fixtures });
    // Current ones with no schedule, and no other.
    await expect.poll(buttons).toEqual([UNSET.id]);
    expect(rowText("Examplol", "summary")).not.toContain(unknown);
    expect(rowText("Samplozole", "summary")).toContain(unknown);

    await userEvent.click(getByCss("[data-set-schedule]"));
    await expect.element(getByCss(`[data-schedule-strip="${UNSET.id}"]`)).toBeVisible();
    expect(device.location()).toBe(LIST);
    expect(document.activeElement).toBe(document.querySelector("[data-schedule-strip] [data-pill]"));
    await userEvent.click(getByCss('[data-schedule-strip] [data-pill="morning"]'));
    await expect.poll(() => rowText("Examplol", "summary")).toContain(MORNING.row.name);
    expect(document.querySelector("[data-schedule-strip]")).not.toBeNull();
    expect(device.location()).toBe(LIST);
  });

  test("a viewer reads that it is unknown, with nothing to tap", async () => {
    await open({ fixtures, role: "viewer" });
    await expect.poll(() => rowText("Examplol", "summary")).toContain(unknown);
    expect(buttons()).toEqual([]);
  });
});

describe("the list", () => {
  test("current medications first by name, then the completed and discontinued ones; each row's form, dose, schedule and reason, how a stopped one ended, and its type's badge (none when unset); a medication stopped on another device moves below the current ones; Clear all resets the filters and keeps the search text", async () => {
    const device = await open();
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await expect.poll(() => listNames(STOPPED)).toEqual(SEEDED_STOPPED);
    expect(rowText("Metformin", "summary")).toBe(`${FORM_LABELS.tablet} · 1 tablet · Morning and Evening`);
    expect(rowText("Acetaminophen", "summary")).toBe(
      `${FORM_LABELS.tablet} · 2 tablets · As needed, up to 4 in 24 hours`,
    );
    // The reason as typed, after a label that says what it is.
    expect(rowText("Lisinopril", "reason")).toBe("For: Blood pressure");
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
    expect(badge("Oxybutynin")).toBeNull();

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

    await expect.poll(() => SEARCH()).toBeTruthy();
    await userEvent.fill(SEARCH(), "acet");
    await expect.poll(device.location).toBe(`${LIST}?q=acet`);
    await choose("Current");
    await choose("Over the counter");
    await expect.poll(device.location).toBe(`${LIST}?q=acet&status=current&type=otc`);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    await userEvent.click(page.getByRole("button", { name: "Clear all" }));
    await expect.poll(device.location).toBe(`${LIST}?q=acet`);
    await expect.poll(() => SEARCH().value).toBe("acet");
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    expect(chips()).toEqual([]);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
  });

  test("a medication with many ingredients says how many under its name", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({ name: `vitamin ${i + 1}`, strength: "2 mg" }));
    const multi = fx.medication({ name: "Daily Multi", ingredients: { lines } });
    await open({ fixtures: [world(), multi] });
    const row = await found(() => document.querySelector<HTMLElement>(`[data-medication-id="${multi.id}"]`));
    expect(row.querySelector("[data-medication-name]")?.textContent).toBe("Daily Multi");
    expect(row.querySelector("[data-medication-ingredients]")?.textContent).toBe("20 ingredients");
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

  test("the sheet opens as a card with Status, Type and Tag and no All; Current and Over the counter narrow the list, count 2, both chips; a chip's x keeps the other; an old link with one status and one type lists as before, unknown values dropped", async () => {
    const device = await open({ fixtures: tagged() });
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await openFilters();
    expect(document.querySelector('[data-sheet="overlay"]')?.getAttribute("data-placement")).toBe("center");
    const sections = [...SHEET().element().querySelectorAll("[data-filter-sheet] h3")].map((h) => [
      h.textContent?.trim(),
      [...(h.parentElement?.querySelectorAll("button[aria-pressed]") ?? [])].map((b) =>
        b.textContent?.trim(),
      ),
    ]);
    expect(sections).toEqual([
      ["Status", [STATUS_LABELS.current, STATUS_LABELS.completed, STATUS_LABELS.discontinued]],
      // Only the types the fixture's medications have.
      ["Type", [MEDICATION_TYPE_LABELS.prescription, MEDICATION_TYPE_LABELS.otc]],
      ["Tag", ["Heart", "Knee"]],
    ]);
    await tap("Over the counter");
    await expect.poll(device.location).toBe(`${LIST}?type=otc`);
    await tap("Current");
    await expect.poll(device.location).toBe(`${LIST}?type=otc&status=current`);
    await closeSheet();
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    expect(listNames(STOPPED)).toEqual([]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 2 on");
    expect(chips()).toEqual(["Current", "Over the counter"]);
    // The result line counts the rows shown.
    expect(document.querySelector("main [data-filter-result]")?.textContent).toBe(
      textOf(common)("kit.activeFilters.result.medications", { count: 1 }),
    );
    await device.screen.unmount();

    // Supplement shows nothing here, so the sheet doesn't offer it: its link opens that state.
    const link = await open({ url: `${LIST}?status=current&type=supplement` });
    await expect
      .poll(() => document.querySelector("[data-empty]")?.textContent)
      .toContain("No current supplement");
    // The choice stays in the sheet, on, and can be turned off.
    await openFilters();
    await expect
      .element(SHEET().getByRole("button", { name: "Supplement", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    await tap("Supplement");
    await closeSheet();
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await link.screen.unmount();

    // An old link with one status and one type lists as before; unknown values drop.
    const again = await open({ url: `${LIST}?status=current&type=otc&type=bogus&status=all` });
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    expect(chips()).toEqual(["Current", "Over the counter"]);
    await userEvent.click(page.getByRole("button", { name: "Over the counter: clear this filter" }));
    await expect.poll(again.location).toBe(`${LIST}?status=current`);
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    expect(chips()).toEqual(["Current"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
  });

  test("two types show both; a type and a tag show only the rows with both; a second Status tap clears it", async () => {
    const device = await open({ fixtures: tagged() });
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    await openFilters();
    await tap("Over the counter");
    await tap("Prescription");
    await expect.poll(device.location).toBe(`${LIST}?type=otc&type=prescription`);
    await expect
      .poll(() => [...listNames(CURRENT), ...listNames(STOPPED)].sort())
      .toEqual([...SEEDED_CURRENT, "Amoxicillin 500 mg"].sort());
    await device.screen.unmount();

    // With Over the counter on, Heart (only on a prescription) isn't offered: its link opens that state.
    const link = await open({ fixtures: tagged(), url: `${LIST}?type=otc&tag=${HEART.id}` });
    // Over the counter and Heart: nothing carries both.
    await expect.poll(() => document.querySelector("[data-empty]")).not.toBeNull();
    await openFilters();
    await tap("Knee");
    await expect.poll(link.location).toBe(`${LIST}?type=otc&tag=${HEART.id}&tag=${KNEE.id}`);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Acetaminophen 500 mg"]);
    await tap("Current");
    await expect.poll(link.location).toBe(`${LIST}?type=otc&tag=${HEART.id}&tag=${KNEE.id}&status=current`);
    await tap("Current");
    await expect.poll(link.location).toBe(`${LIST}?type=otc&tag=${HEART.id}&tag=${KNEE.id}`);
  });

  test("the sheet offers only the types and tags that would show something: other filters and the search narrow them, and a choice already on stays to be turned off", async () => {
    const device = await open({ fixtures: tagged() });
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    const offered = (title: string) => {
      const heading = [...SHEET().element().querySelectorAll("[data-filter-sheet] h3")].find(
        (h) => h.textContent?.trim() === title,
      );
      return heading
        ? [...(heading.parentElement?.querySelectorAll("button[aria-pressed]") ?? [])].map((b) =>
            b.textContent?.trim(),
          )
        : undefined;
    };
    await openFilters();
    // Status keeps its three; Tag keeps what the fixture has.
    expect(offered("Status")).toHaveLength(3);
    expect(offered("Tag")).toEqual(["Heart", "Knee"]);
    await tap("Over the counter");
    // Over the counter on: Heart is only on a prescription, so it goes; the types in use stay.
    await expect.poll(() => offered("Tag")).toEqual(["Knee"]);
    expect(offered("Type")).toEqual([MEDICATION_TYPE_LABELS.prescription, MEDICATION_TYPE_LABELS.otc]);
    await closeSheet();
    // A search narrows the choices too: "blood" finds only the prescription.
    await expect.poll(() => SEARCH()).toBeTruthy();
    await userEvent.fill(SEARCH(), "blood");
    await expect.poll(device.location).toBe(`${LIST}?q=blood&type=otc`);
    await openFilters();
    // Over the counter is on and shows nothing under this search, yet it stays and can be turned off.
    await expect
      .poll(() => offered("Type"))
      .toEqual([MEDICATION_TYPE_LABELS.prescription, MEDICATION_TYPE_LABELS.otc]);
    expect(offered("Tag")).toBeUndefined();
    await tap("Over the counter");
    await expect.poll(device.location).toBe(`${LIST}?q=blood`);
    await expect.poll(() => offered("Type")).toEqual([MEDICATION_TYPE_LABELS.prescription]);
    expect(offered("Tag")).toEqual(["Heart"]);
  });
});

describe("Log on a scheduled medication", () => {
  const SHEET = () => page.getByRole("dialog", { name: "Log a dose" });
  const SHEET_OPEN = () => !!document.querySelector('[role="dialog"]');
  const lisinoprilLog = () =>
    document.querySelector<HTMLElement>(`main li[data-medication-id="${LISINOPRIL.id}"] [data-log-dose]`);
  const lisinoprilDoses = async (device: { query: <T>(sql: string) => Promise<T[]> }) =>
    (await device.query<{ medicationId: string }>(DOSES_SQL)).filter((d) => d.medicationId === LISINOPRIL.id);

  test("opened from a bookmark, it closes onto the list, search kept; the Dose sheet opens on it over the list (search kept); Cancel and Escape close back onto the list; saving a dose from it logs the dose and returns there", async () => {
    const device = await open({ url: appUrls.medicationListDose(GROUP, LISINOPRIL.id, "?q=lis") });
    await expect.element(SHEET()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !SHEET_OPEN() && device.location()).toBe(`${LIST}?q=lis`);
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

    const before = (await lisinoprilDoses(device)).length;
    await userEvent.click(await found(lisinoprilLog));
    await expect.element(SHEET()).toBeVisible();
    await userEvent.click(SHEET().getByRole("button", { name: "Log dose" }));
    await expect.poll(async () => (await lisinoprilDoses(device)).length).toBe(before + 1);
    await expect.poll(() => !SHEET_OPEN() && device.location()).toBe(`${LIST}?q=lis`);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
  });

  test("a viewer opening it gets the list, with no Add medication and a header that is just its title, as a writer's is", async () => {
    const device = await open({ role: "viewer", url: appUrls.medicationListDose(GROUP, LISINOPRIL.id) });
    await expect.poll(() => device.location()).toBe(LIST);
    expect(SHEET_OPEN()).toBe(false);
    await expect.poll(() => listNames(CURRENT)).toEqual(SEEDED_CURRENT);
    expect(pageHeader()).toMatchObject({ namesRecipient: false, viewerNote: false });
    expect(pageHeader().h1).toBeTruthy();
    expect(document.querySelector<HTMLElement>("main [data-add-medication]")).toBeNull();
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

  test("its row says its interval and has the scheduled Log, which opens the Dose sheet on it; in a narrow row, its summary never wraps between an amount's number and unit", async () => {
    const device = await open({ fixtures: [...world(), MORPHINE] });
    await expect
      .poll(() => rowText("Morphine", "summary"))
      .toBe(`${FORM_LABELS.liquid} · 2.5 mL · Every 4 hours, from when given`);
    await userEvent.click(await found(log));
    await expect.element(page.getByRole("dialog", { name: "Log a dose" })).toBeVisible();
    expect(device.location()).toBe(appUrls.medicationListDose(GROUP, MORPHINE.id));
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !document.querySelector('[role="dialog"]') && device.location()).toBe(LIST);

    const row = await found(() =>
      document.querySelector<HTMLElement>(`main li[data-medication-id="${MORPHINE.id}"]`),
    );
    const summary = await found(() => row.querySelector("[data-medication-summary]"));
    const text = summary.firstChild!;
    const top = (word: string) => {
      const range = document.createRange();
      const start = text.textContent!.indexOf(word);
      range.setStart(text, start);
      range.setEnd(text, start + word.length);
      return range.getBoundingClientRect().top;
    };
    // Every width, so one of them breaks between the number and its unit if anything can.
    let wrapped = false;
    for (let width = 320; width >= 140; width -= 2) {
      row.style.width = `${width}px`;
      expect(top("mL"), `at ${width}px`).toBe(top("2.5"));
      wrapped ||= top("2.5") > top(FORM_LABELS.liquid);
    }
    expect(wrapped).toBe(true);
  });
});
