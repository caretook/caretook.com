import type { DeviceRoute } from "../../../../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../../test/found";
import { getByCss } from "../../../../../../test/locators";
import { renderWithDevice } from "../../../../../../test/device";
import { allergy, condition, fx, TEST_TIME_ZONE } from "../../../../../../test/fixtures";
import { clockText, dayInZone, zonedInstant } from "@caretook/data/domain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { applyLanguage } from "~/lib/i18n/language";
import { activeWords } from "~/lib/i18n/useWords";
import { GROUP, LIST, MEDICATION_ROUTES, MEDS, SCHEDULE, world } from "../medicationWorld";
import * as weekSheet from "./week/route";

// The printable sheets (medications.mjs's print, weekly and their offline
// steps): the list's Print menu with both sheets; the medication list's
// recipient, date of birth, group and day, current medications with their
// prescribers, stopped ones with how and why, and the prescriber's and
// pharmacy's first phones (their order, groups and wording are
// printSheet.test.ts's); Print calling window.print(); the link to the care
// booklet and the controls at phone width (on the weekly chart: the sheets
// share them); the weekly chart's
// days in the recipient's zone, its passes with amounts, times of their own,
// the "Every few hours" group (times from the due time, blank from when
// given) and as-needed lines, a G, S and R box in each dose cell with the legend,
// no allergies or conditions (the list's only), and the week picker (across the
// fall clock change); and in print media at 420 in the dark theme, no frame
// or controls, everything within the page, black on white, the weekly chart
// on a landscape page. The device is offline
// throughout, so the sheets here open offline too. How many sheets of paper
// the chart takes is a by-hand check (headless Chrome's PDF is the outer
// page's, not this frame's); printSheet.test.ts and weeklySheet.test.ts have
// the sheets' rules.

/** A stored time as the sheet writes it: the clock of the language in use. */
const clockAs = (time: string) => clockText(time, activeWords());
const PENICILLIN = allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" });
const DIABETES = condition({ name: "Type 2 diabetes", sinceYear: 2015 });
const PAST = condition({ name: "Hip fracture", status: "resolved", sinceYear: 2019 });
const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: MEDICATION_ROUTES,
    url,
    fixtures: [world(), PENICILLIN, DIABETES, PAST],
    frame: true,
    ...options,
  });

const PRINT_MENU = () =>
  [...document.querySelectorAll<HTMLButtonElement>("main button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === "Print",
  );
/** A Print menu item, by the start of its text (its description follows). */
const printItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) =>
    m.textContent?.trim().startsWith(label),
  );
const choosePrint = async (label: string) => {
  await waitUntil(() => !!PRINT_MENU(), "the Print menu");
  await userEvent.click(await found(PRINT_MENU));
  await waitUntil(() => !!printItem(label), `the menu item ${label}`);
  await userEvent.click(await found(() => printItem(label)));
};

const printField = (f: string) =>
  document.querySelector<HTMLElement>(`main [data-print-field="${f}"]`)?.textContent?.trim() ?? null;
const titleOf = (r: Element) => r.querySelector("[data-print-title]")?.firstChild?.textContent?.trim() ?? "";
const sheetState = () => ({
  name: printField("name"),
  dob: printField("dateOfBirth"),
  group: printField("group"),
  printed: printField("printed"),
  current: [...document.querySelectorAll<HTMLElement>("main tr[data-print-medication]")].map(titleOf),
  prescribers: Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>("main tr[data-print-medication]")].map((r) => [
      titleOf(r),
      r.querySelector("[data-print-prescriber]")?.textContent?.trim(),
    ]),
  ),
  stopped: [...document.querySelectorAll<HTMLElement>("main tr[data-print-stopped]")].map((r) => [
    r.querySelector("[data-print-title]")?.textContent?.trim(),
    r.querySelector("[data-print-when]")?.textContent?.trim(),
    r.querySelector("[data-print-why]")?.textContent?.trim(),
  ]),
  contacts: [...document.querySelectorAll<HTMLElement>("main tr[data-print-contact]")].map((r) => [
    r.querySelector("[data-print-title]")?.textContent?.trim(),
    r.querySelector("[data-print-phone]")?.firstChild?.textContent?.trim(),
  ]),
});

/** What printing shows: the frame and every control hidden, black on white, nothing wider than the page. */
const shown = (el: Element | null) =>
  !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
const printLayout = (sheet: string, cell: string) => {
  const tables = [...document.querySelectorAll<HTMLElement>(`main ${sheet} table`)];
  return {
    header: shown(document.querySelector<HTMLElement>("header.navbar")),
    tabBar: shown(document.querySelector<HTMLElement>('nav[data-tab-bar][aria-label="Group sections"]')),
    controls: [...document.querySelectorAll<HTMLElement>("button, a.btn, input, [role=button]")]
      .filter(shown)
      .map((el) => el.textContent?.trim() || el.tagName),
    tables: tables.length,
    fits: tables.every(
      (t) =>
        t.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5 &&
        t.scrollWidth <= t.clientWidth + 1,
    ),
    pageFits: document.documentElement.scrollWidth <= innerWidth,
    background: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.querySelector<HTMLElement>(`main ${sheet} h1`)!).color,
    cell: getComputedStyle(document.querySelector<HTMLElement>(`main ${sheet} ${cell}`)!).color,
  };
};
const BLACK_ON_WHITE = { background: "rgb(255, 255, 255)", color: "rgb(0, 0, 0)", cell: "rgb(0, 0, 0)" };

afterEach(async () => {
  await applyLanguage("en");
  vi.restoreAllMocks();
  await commands.media(null);
});

/** The page's Back link ("← Medications"). */
const backHref = () =>
  [...document.querySelectorAll<HTMLElement>("[data-page-back]")]
    .find((a) => a.textContent?.trim() === "Medications")
    ?.getAttribute("href") ?? null;

describe("the medication list sheet", () => {
  test("the Print menu offers both sheets, then the booklet's medication sheets; the list opens with the recipient, date of birth, group and day printed, each current medication with its prescriber, the stopped ones with why, the contacts' phones, and the active conditions after the allergies; Back goes to the list", async () => {
    const device = await open(LIST);
    await waitUntil(() => !!PRINT_MENU(), "the Print menu");
    await userEvent.click(await found(PRINT_MENU));
    await waitUntil(() => !!printItem("Weekly chart"), "the menu");
    expect(
      // An item with a description: its label, then the description, in one text block; one without, its label.
      [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].map((m) =>
        (m.querySelector("span > span:first-child") ?? m).textContent?.trim(),
      ),
    ).toEqual(["Medication list", "Weekly chart", "This page's care booklet sheets"]);
    await userEvent.keyboard("{Escape}");
    // The closing menu fades with the same label as its button, so wait for it to go.
    await waitUntil(() => !document.querySelector("[role=menu]"), "the menu to close");
    await choosePrint("Medication list");
    await expect.poll(device.location).toBe(`${MEDS}/print`);
    await waitUntil(
      () => [...document.querySelectorAll<HTMLElement>("main [data-print-medication]")].length >= 4,
      "the sheet",
    );
    const sheet = sheetState();
    expect(sheet.name).toContain("Grandma June");
    expect(sheet.dob).toBe("Mar 14, 1941");
    expect(sheet.group).toBe("Moreno Family");
    expect(sheet.printed).toMatch(/^\w{3} \d{1,2}, \d{4}$/);
    expect(backHref()).toBe(LIST);
    // Their order, grouping and wording are printSheet.test.ts's.
    expect(sheet.current).toHaveLength(4);
    expect(sheet.prescribers["Lisinopril 10 mg"]).toBe("Dr. Mira Lark");
    expect(sheet.stopped).toHaveLength(2);
    expect(sheet.stopped.some(([, , why]) => why?.startsWith("Side effects"))).toBe(true);
    expect(sheet.contacts).toContainEqual(["Elm Street Pharmacy", "(555) 010-4400"]);

    const conditions = await found(() => document.querySelector("main [data-print-conditions]"), {
      message: "the conditions block",
    });
    const allergies = await found(() => document.querySelector("main [data-print-allergies]"));
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-print-condition]")].map((c) =>
        c.textContent?.trim(),
      ),
    ).toEqual(["Type 2 diabetes (since 2015)"]);
    expect(conditions.textContent).not.toContain("Hip fracture");
    expect(allergies.compareDocumentPosition(conditions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("Print calls window.print()", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await open(`${MEDS}/print`);
    await waitUntil(() => !!PRINT_MENU(), "the Print button");
    await userEvent.click(await found(PRINT_MENU));
    expect(print).toHaveBeenCalledTimes(1);
  });

  // The narrowest width and the dark theme at once: the hardest fit and black on white.
  test.each([[420, "dark"]] as const)(
    "opened at %i (%s theme) and printed: no header, tab bar or buttons, the tables within the page, black on white",
    async (width, theme) => {
      const multi = fx.medication({
        name: "Daily Multi",
        type: "prescription",
        ingredients: {
          per: "2 gummies",
          lines: ["zinc", "iron", "iodine", "copper"].map((name) => ({ name, strength: "1 mg" })),
        },
      });
      await open(`${MEDS}/print`, { width, theme, fixtures: [world(), PENICILLIN, DIABETES, PAST, multi] });
      await waitUntil(
        () => [...document.querySelectorAll<HTMLElement>("main [data-print-medication]")].length >= 4,
        "the sheet",
      );
      // On a phone's screen each current medication is its card; on its paper, the table's row.
      const cards = () =>
        [...document.querySelectorAll("main [data-print-card]")]
          .filter(shown)
          .map((c) => c.textContent.replaceAll("\u00a0", " "));
      const rows = () =>
        [...document.querySelectorAll("main tr[data-print-medication]")].filter(shown).length;
      expect([cards().length, rows()]).toEqual([5, 0]);
      expect(cards().find((text) => text?.includes("Lisinopril"))).toContain("Dr. Mira Lark");
      // What is in one, with every amount, as the table says it.
      const inside = document.querySelector(
        `main tr[data-print-medication="${multi.id}"] [data-print-ingredients]`,
      );
      expect(cards().find((text) => text?.includes("Daily Multi"))).toContain(inside!.textContent);
      await commands.media("print");
      // Letter paper's width inside its margins, whatever the screen's.
      await page.viewport(720, 900);
      expect([cards().length, rows()]).toEqual([0, 5]);
      const layout = printLayout("[data-print-sheet]", "td");
      expect(layout).toMatchObject({
        header: false,
        tabBar: false,
        controls: [],
        tables: 3, // the current ones (their types are rows of it), the stopped ones and the contacts
        fits: true,
        pageFits: true,
        ...BLACK_ON_WHITE,
      });
    },
  );
});

describe("the weekly chart", () => {
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  /** A day moved by `n` (by the day's noon, so any device zone counts whole days). */
  const shiftDay = (day: string, n: number) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() + n);
    return ymd(d);
  };
  /** This week's Monday in the recipient's zone, the chart's, whatever the device's. */
  const monday = () => {
    const today = dayInZone(new Date(), TEST_TIME_ZONE);
    return shiftDay(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
  };
  /** A wall-clock time on `day` in the recipient's zone, where the chart prints due times. */
  const recipientTime = (day: string, time: string) => zonedInstant(day, time, TEST_TIME_ZONE).toISOString();
  const weekOf = (start: string) => Array.from({ length: 7 }, (_, i) => shiftDay(start, i));

  /** A medicine's name as it is read: without the marks where a long word may break. */
  const weekTitle = (title: Element | null) => title?.textContent?.replaceAll("\u00ad", "").trim();
  const weekState = () => ({
    days: [...document.querySelectorAll<HTMLElement>("main th[data-week-day]")].map((d) => d.dataset.weekDay),
    weekdays: [...document.querySelectorAll<HTMLElement>("main th[data-week-day]")].map((d) =>
      d.firstChild?.textContent?.trim(),
    ),
    groups: [...document.querySelectorAll<HTMLElement>("main tbody[data-week-group]")].map((g) => [
      g.querySelector("[data-week-group-name]")?.textContent?.trim(),
      [...g.querySelectorAll("tr[data-week-row], tr[data-week-as-needed] th")]
        .map((r) => {
          const th = r.matches("th") ? r : r.querySelector("th")!;
          return [
            weekTitle(th.querySelector("[data-week-title]")),
            [...th.querySelectorAll(".block")].map((m) => m.textContent?.trim()),
          ];
        })
        .filter(([t]) => t),
    ]),
    asNeededLines: [...document.querySelectorAll<HTMLElement>("main tr[data-week-as-needed]")].length,
    boxes: [...document.querySelectorAll<HTMLElement>("main tr[data-week-row] td[data-week-cell]")].length,
    rows: [...document.querySelectorAll<HTMLElement>("main tr[data-week-row]")].length,
    marks: [
      ...new Set(
        [...document.querySelectorAll<HTMLElement>("main tr[data-week-row] td[data-week-cell]")].map((c) =>
          [...c.querySelectorAll<HTMLElement>("[data-week-mark]")].map((m) => m.textContent?.trim()).join(""),
        ),
      ),
    ],
    initials: document.querySelectorAll("main tr[data-week-row] td[data-week-cell] [data-week-initials]")
      .length,
    legend: [
      ...document.querySelectorAll<HTMLElement>("main [data-week-legend] [data-week-legend-mark]"),
    ].map((m) => m.textContent?.trim()),
  });
  const firstDay = () => document.querySelector<HTMLElement>("main th[data-week-day]")?.dataset.weekDay;
  const onWeek = () =>
    !!document.querySelector<HTMLElement>("main [data-week-sheet]") &&
    [...document.querySelectorAll<HTMLElement>("main tr[data-week-row]")].length >= 4;

  test("from Schedule's Print menu: this week, Monday to Sunday; the scheduled medications under their passes with amounts, then times of their own, then as-needed lines; G, S and R boxes and initials a day, the legend before the table; no allergies or conditions; Back goes to Schedule", async () => {
    const device = await open(SCHEDULE);
    await choosePrint("Weekly chart");
    await waitUntil(onWeek, "the weekly chart");
    expect(device.location()).toBe(`${MEDS}/print/week`);
    expect(backHref()).toBe(SCHEDULE);
    const sheet = weekState();
    expect(sheet.days).toEqual(weekOf(monday()));
    expect([sheet.weekdays[0], sheet.weekdays[6]]).toEqual(["Mon", "Sun"]);
    expect(sheet.groups).toEqual([
      [
        `Morning · ${clockAs("08:00")}`,
        [
          ["Lisinopril 10 mg", ["1 tablet"]],
          ["Metformin 500 mg", ["1 tablet"]],
        ],
      ],
      [`Evening · ${clockAs("20:00")}`, [["Metformin 500 mg", ["1 tablet"]]]],
      [clockAs("21:00"), [["Latanoprost 0.005%", ["1 drop in each eye"]]]],
      ["As needed · write the time", [["Acetaminophen 500 mg", ["2 tablets", "Up to 4 in 24 hours"]]]],
    ]);
    expect(sheet.boxes).toBe(sheet.rows * 7);
    expect(sheet.asNeededLines).toBeGreaterThanOrEqual(2);
    // Every dose cell has its own G, S and R boxes, in that order, and a line for initials.
    expect(sheet.marks).toEqual(["GSR"]);
    expect(sheet.initials).toBe(sheet.boxes);
    expect(sheet.legend).toEqual(["GGiven", "SSkipped", "RRefused"]);
    const legend = await found(() => document.querySelector("main [data-week-legend]"));
    const table = await found(() => document.querySelector("main [data-week-table]"));
    expect(legend.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(printField("name")).toContain("Grandma June");
    // Allergies and conditions are the medication list's alone (its tests above).
    expect(document.querySelector("main [data-print-allergies], main [data-print-conditions]")).toBeNull();
    expect(document.querySelector("main [data-week-sheet]")?.textContent).not.toContain("Penicillin");
  });

  test("medications every few hours are their own group before the as-needed lines: a line per dose a day with G, S and R, the time printed from the due time, left to write from when given", async () => {
    const start = monday();
    // Mondays never change the clock, so Monday's doses read as the rule's hours.
    const midnight = recipientTime(start, "00:00");
    const ninth = recipientTime(start, "09:00");
    const ONDANSETRON = fx.medication({
      name: "Ondansetron",
      strength: "4 mg",
      dose: "1 tablet",
      schedule: { type: "interval", everyMinutes: 480, from: "due", startsAt: midnight },
    });
    const LORAZEPAM = fx.medication({
      name: "Lorazepam",
      strength: "0.5 mg",
      dose: "1 tablet",
      schedule: { type: "interval", everyMinutes: 360, from: "given", startsAt: ninth },
    });
    await open(`${MEDS}/print/week`, { fixtures: [world(), ONDANSETRON, LORAZEPAM] });
    await waitUntil(onWeek, "the weekly chart");
    await waitUntil(
      () => !!document.querySelector(`main tr[data-week-interval="${LORAZEPAM.id}"]`),
      "the interval group",
    );
    const names = [...document.querySelectorAll<HTMLElement>("main [data-week-group-name]")].map((n) =>
      n.textContent?.trim(),
    );
    expect(names.slice(-2)).toEqual(["Every few hours", "As needed · write the time"]);
    const group = await found(() =>
      document.querySelector<HTMLElement>('main tbody[data-week-group="interval"]'),
    );
    expect([...group.querySelectorAll("[data-week-title]")].map(weekTitle)).toEqual([
      "Lorazepam 0.5 mg",
      "Ondansetron 4 mg",
    ]);
    const lines = (id: string) => [...group.querySelectorAll<HTMLElement>(`tr[data-week-interval="${id}"]`)];
    /** The column of day `d`'s cells, one per line (the first line's row also has the medication's heading). */
    const dayCells = (id: string, d: number) =>
      lines(id).map((row) => row.querySelectorAll<HTMLElement>("td")[d]!);

    // From the due time: three a day, Monday's at 0:00, 8:00 and 16:00, each with its boxes.
    expect(lines(ONDANSETRON.id)).toHaveLength(3);
    expect(dayCells(ONDANSETRON.id, 0).map((c) => c.querySelector("[data-week-time]")?.textContent)).toEqual([
      clockAs("00:00"),
      clockAs("08:00"),
      clockAs("16:00"),
    ]);
    // From when given: four a day, no time printed.
    expect(lines(LORAZEPAM.id)).toHaveLength(4);
    const given = lines(LORAZEPAM.id).flatMap((row) => [
      ...row.querySelectorAll<HTMLElement>("td[data-week-cell]"),
    ]);
    expect(given).toHaveLength(28);
    expect(given.some((c) => c.querySelector("[data-week-time]"))).toBe(false);
    const marks = [...group.querySelectorAll<HTMLElement>("td[data-week-cell]")].map((c) =>
      [...c.querySelectorAll<HTMLElement>("[data-week-mark]")].map((m) => m.textContent?.trim()).join(""),
    );
    expect(new Set(marks)).toEqual(new Set(["GSR"]));
    expect(group.textContent).toContain("Every 6 hours, from when given");
  });

  test("Next, Previous and This week move it by a week; a start day of its own shows that week (seven days across a clock change is weeklySheet.test.ts's)", async () => {
    const device = await open(`${MEDS}/print/week`);
    await waitUntil(onWeek, "the weekly chart");
    const start = monday();
    await userEvent.click(getByCss("main [data-week-next]"));
    await expect.poll(firstDay).toBe(shiftDay(start, 7));
    await userEvent.click(getByCss("main [data-week-previous]"));
    await userEvent.click(getByCss("main [data-week-previous]"));
    await expect.poll(firstDay).toBe(shiftDay(start, -7));
    await userEvent.click(getByCss("main [data-week-this]"));
    await expect.poll(firstDay).toBe(start);
    expect(document.querySelector<HTMLElement>("main [data-week-this]")?.getAttribute("aria-current")).toBe(
      "true",
    );

    await userEvent.fill(getByCss("main input[data-week-start]"), "2026-10-26");
    await expect.poll(firstDay).toBe("2026-10-26");
    expect(device.location()).toBe(`${MEDS}/print/week?start=2026-10-26`);
  });

  test("taps made before the last one's week has opened each move it by a week", async () => {
    // The chart's loader waits on each move, so the taps all land while the first is pending.
    let moving: Promise<void> | null = null;
    const held: DeviceRoute = {
      path: "/app/groups/:groupId/medications/print/week",
      module: {
        ...weekSheet,
        shouldRevalidate: () => true,
        clientLoader: async (args: Parameters<typeof weekSheet.clientLoader>[0]) => {
          await moving;
          return weekSheet.clientLoader(args);
        },
      },
    };
    const device = await open(`${MEDS}/print/week`, { route: held });
    await waitUntil(onWeek, "the weekly chart");
    const start = monday();
    const whileHeld = async (taps: () => Promise<void>) => {
      let release = () => {};
      moving = new Promise((resolve) => (release = resolve));
      const before = firstDay();
      await taps();
      expect(firstDay()).toBe(before);
      release();
    };

    await whileHeld(async () => {
      await userEvent.click(getByCss("main [data-week-previous]"));
      await userEvent.click(getByCss("main [data-week-previous]"));
      await userEvent.click(getByCss("main [data-week-previous]"));
    });
    await expect.poll(firstDay).toBe(shiftDay(start, -21));

    // The other way, with This week and the start day among them.
    await whileHeld(async () => {
      await userEvent.click(getByCss("main [data-week-this]"));
      await userEvent.click(getByCss("main [data-week-next]"));
    });
    await expect.poll(firstDay).toBe(shiftDay(start, 7));
    await whileHeld(async () => {
      await userEvent.fill(getByCss("main input[data-week-start]"), "2026-10-26");
      await userEvent.click(getByCss("main [data-week-next]"));
    });
    await expect.poll(firstDay).toBe("2026-11-02");
    expect(device.location()).toBe(`${MEDS}/print/week?start=2026-11-02`);
  });

  test("links to the care booklet beside Print, never printed", async () => {
    await open(`${MEDS}/print/week`);
    await waitUntil(onWeek, "the weekly chart");
    const link = await found(() => document.querySelector<HTMLElement>("main [data-print-link]"));
    await expect.element(page.getByRole("link", { name: "Care booklet" })).toBeVisible();
    expect(link.getAttribute("href")).toBe(appUrls.booklet(GROUP));
    expect(link.closest("[class~='print:hidden']")).not.toBeNull();
    await commands.media("print");
    expect(link.getClientRects()).toHaveLength(0);
  });

  // The booklet's tests have the browsers; here, which of the print pages say it.
  test.each([
    ["the chart's page", `${MEDS}/print/week`, "main tr[data-week-row]", true],
    ["the list's, upright", `${MEDS}/print`, "main tr[data-print-medication]", false],
  ])("the line about choosing landscape in an iPhone's browser: %s", async (_page, url, row, said) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1",
    );
    await open(url);
    await waitUntil(() => !!document.querySelector(row), "the sheet");
    expect(document.querySelector("[data-landscape-hint]") !== null).toBe(said);
  });

  test.each([
    ["en", 320],
    ["es", 320],
  ] as const)(
    "in %s at %i wide, Back, the booklet's link and Print fit without sideways scroll, and each word to write a time by stays in its cell",
    async (language, width) => {
      await applyLanguage(language);
      await open(`${MEDS}/print/week`, { width });
      await waitUntil(onWeek, "the weekly chart");
      await found(() => document.querySelector("main [data-print-controls]"));
      const ends = [
        ...document.querySelectorAll(
          "[data-print-controls] a, [data-print-controls] button, [data-page-back]",
        ),
      ].map((el) => el.getBoundingClientRect());
      expect(ends).toHaveLength(3);
      expect(ends.every((r) => r.width > 0 && r.left >= 0 && r.right <= width)).toBe(true);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      const room = [...document.querySelectorAll("main tr[data-week-as-needed] td[data-week-cell]")].map(
        (cell) => {
          const word = document.createRange();
          word.selectNodeContents(cell.querySelector("span > span")!);
          return cell.getBoundingClientRect().right - word.getBoundingClientRect().right;
        },
      );
      expect(room.length).toBeGreaterThan(0);
      expect(Math.min(...room)).toBeGreaterThan(0);
    },
  );

  // The narrowest width and the dark theme at once: the hardest fit and black on white.
  test.each([[420, "dark"]] as const)(
    "printed at %i (%s theme): no frame or controls, within the page, each dose's time inside its day's box, black on white, on a landscape page",
    async (width, theme) => {
      // One dose a day at ten at night: the widest a time gets ("10:00 PM").
      const NIGHTLY = fx.medication({
        name: "Melatonin",
        strength: "3 mg",
        dose: "1 tablet",
        schedule: {
          type: "interval",
          everyMinutes: 1440,
          from: "due",
          startsAt: recipientTime(monday(), "22:00"),
        },
      });
      await open(`${MEDS}/print/week`, { width, theme, fixtures: [world(), NIGHTLY] });
      await waitUntil(onWeek, "the weekly chart");
      await waitUntil(() => !!document.querySelector("main [data-week-time]"), "the nightly dose's times");
      await commands.media("print");
      // The paper is a landscape sheet, whatever the screen: 10 inches inside its margins.
      await page.viewport(960, 900);
      const layout = printLayout("[data-week-sheet]", "th[data-week-day]");
      expect(layout).toMatchObject({
        header: false,
        tabBar: false,
        controls: [],
        fits: true,
        pageFits: true,
        ...BLACK_ON_WHITE,
      });
      const times = [...document.querySelectorAll<HTMLElement>("main [data-week-time]")];
      expect(times).toHaveLength(7);
      expect(times[0]?.textContent).toBe(clockAs("22:00"));
      expect(times[0]?.textContent).toMatch(/^10:00\sPM$/);
      // The text's own lines, not its element's box, which stays in the cell while its text runs out.
      const outside = times.filter((time) => {
        const cell = time.closest("td")!.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(time);
        const lines = [...text.getClientRects()];
        return !lines.length || lines.some((l) => l.left < cell.left || l.right > cell.right);
      });
      expect(outside.map((time) => time.textContent)).toEqual([]);
      const box = document.querySelector<HTMLElement>("main td[data-week-cell] [data-week-mark]");
      expect(box && getComputedStyle(box).borderTopColor).toBe("rgb(0, 0, 0)");
      // Its page is the landscape `@page weekly`.
      const sheet = await found(() => document.querySelector("main:has([data-week-sheet])"));
      expect(getComputedStyle(sheet).getPropertyValue("page")).toBe("weekly");
      const rules = [...document.styleSheets].flatMap((s) => {
        try {
          return [...s.cssRules];
        } catch {
          return [];
        }
      });
      const pageRules = rules.flatMap((r) => (r instanceof CSSMediaRule ? [...r.cssRules] : [r]));
      const weekly = pageRules.find(
        (r): r is CSSPageRule => r instanceof CSSPageRule && r.selectorText === "weekly",
      );
      expect(weekly?.style.getPropertyValue("size")).toBe("landscape");
    },
  );
});
