import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { at, fx } from "../../../../../test/fixtures";
import { openTimeline, rows, SAM, setView, showDaySummaries, TIMELINE_URL } from "./timelineWorld";
import { found, waitUntil } from "../../../../../test/found";

// The day summaries on the test device: the line in each day's sticky header,
// what it says (arrows in words), expanding by tap and keyboard, live updates
// (a local add and another device's entry), a kind filter and a search hiding it, and the
// setting: off by default, On (the day's highlights) or Off in View options. What a day's line holds (no
// highlights, doses or notes alone) is daySummary.test.ts's; the header
// staying stuck is timelineLayout.browser.test.tsx's.

// Tens of seconds, not minutes: the entries stay on today for a run just after midnight (B-225, B-227).
const minutesAgo = (m: number) => at(new Date(Date.now() - m * 10_000));
const daysAgo = (d: number, hour = 10) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hour, 0, 0, 0);
  return at(t);
};

const TODAY = [
  fx.vital({
    occurredAt: minutesAgo(40),
    readings: [{ type: "bloodPressure", systolic: 150, diastolic: 90 }],
  }),
  fx.symptom({ occurredAt: minutesAgo(35), name: "Nausea", severity: 5, createdBy: SAM.id }),
  fx.symptom({ occurredAt: minutesAgo(30), name: "Cough", severity: 2 }),
  fx.event({ occurredAt: minutesAgo(25), title: "Fell in bathroom" }),
  fx.event({ occurredAt: minutesAgo(20), title: "Dialysis", cancelledAt: minutesAgo(21) }),
  fx.note({ occurredAt: minutesAgo(15), text: "Quiet morning." }),
  fx.note({ occurredAt: minutesAgo(10), text: "Ate lunch.", createdBy: SAM.id }),
];
const YESTERDAY = [
  fx.vital({ occurredAt: daysAgo(1), readings: [{ type: "bloodPressure", systolic: 120, diastolic: 80 }] }),
  fx.symptom({ occurredAt: daysAgo(1, 12), name: "Cough", severity: 3 }),
];
const fixtures = [SAM, ...TODAY, ...YESTERDAY];

/** The line: highlights only (Cough 2 is old and mild; notes and authors aren't highlights). */
const TODAY_TEXT = "BP 150/90 ↑ · Nausea 5 (new) · Fell in bathroom";

const summaries = () => [...document.querySelectorAll<HTMLElement>("[data-day-summary]")];
const summaryButton = (i = 0) => summaries()[i]?.querySelector("button");
/** Whether a region shows (a closed `Collapse` is hidden once it has slid shut). */
const shown = (el: HTMLElement) => el.checkVisibility({ visibilityProperty: true });
const lineOf = (i = 0) => summaryButton(i)?.querySelector(".truncate")?.textContent ?? "";

describe("the day summary", () => {
  beforeEach(() => showDaySummaries());

  test("sits in each day's sticky header under the date, is read as text with the arrow in words, and shows in cards; expands and collapses by tap and by keyboard; updates live: another device's entry, then a removal", async () => {
    const device = await openTimeline({ fixtures });
    await waitUntil(() => summaries().length === 2, "two summaries");
    const today = await found(() => summaries()[0]);
    const yesterday = summaries()[1];
    // In the sticky header, after the date's row.
    const header = today.closest("[data-day-header]")!;
    expect(header).toBeTruthy();
    expect(header.querySelector("h3")?.compareDocumentPosition(today)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(yesterday?.closest("[data-day-header]")).toBeTruthy();
    expect(lineOf(0)).toBe(TODAY_TEXT);
    expect(lineOf(1)).toBe("Cough 3 (new)");
    await expect
      .element(device.screen.getByRole("button", { name: /^Day summary: BP 150\/90/ }))
      .toHaveAccessibleName(
        "Day summary: BP 150/90, higher than last week; Nausea 5 (new); Fell in bathroom",
      );

    await setView("Full");
    expect(lineOf(0)).toBe(TODAY_TEXT);
    await setView("Condensed");

    const button = summaryButton()!;
    const details = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await expect.poll(() => shown(details)).toBe(false);
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe("svg");

    await userEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    await expect.poll(() => shown(details)).toBe(true);
    expect([...details.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Vitals: BP 150/90 ↑(higher than last week)",
      "Symptoms: Nausea 5 (new), Cough 2",
      "Events: Fell in bathroom",
      "Logged by: Alex, Sam",
    ]);
    await userEvent.click(button);
    await expect.poll(() => shown(details)).toBe(false);

    button.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => shown(details)).toBe(true);
    await userEvent.keyboard(" ");
    await expect.poll(() => shown(details)).toBe(false);

    expect(lineOf(0)).toBe(TODAY_TEXT);
    const fall = fx.event({ occurredAt: minutesAgo(5), title: "Walk in the garden", createdBy: SAM.id });
    await device.sync([fall]);
    await waitUntil(() => lineOf(0).includes("Fell in bathroom · Walk in the garden"), "the new event");

    const high = fx.vital({ occurredAt: minutesAgo(3), readings: [{ type: "heartRate", value: 140 }] });
    await device.sync([high]);
    await waitUntil(() => lineOf(0).startsWith("BP 150/90 ↑ · HR 140 bpm ↑ ·"), "the reading");

    await device.unsync([fall]);
    await waitUntil(() => !lineOf(0).includes("Walk in the garden"), "the event gone");

    const soup = { item: "food", portion: "all", energy: 600 } as const;
    await device.sync([fx.nutrition({ occurredAt: minutesAgo(4), title: "Soup", food: soup })]);
    await waitUntil(() => lineOf(0).includes("About 600\u00a0kcal"), "the calories");
    const toast = { item: "food", portion: "half" } as const;
    await device.sync([fx.nutrition({ occurredAt: minutesAgo(2), title: "Toast", food: toast })]);
    await waitUntil(() => lineOf(0).includes("At least 600\u00a0kcal"), "the missing calories");
    expect(lineOf(0)).not.toContain("missing");
    await userEvent.click(button);
    await expect.poll(() => shown(details)).toBe(true);
    expect(details.textContent).toContain("At least 600\u00a0kcal (calories missing on 1 of 2)");
  });

  // Every filter but Nutrition alone takes the same branch (`summaryScope`); a kind and a search are its two entry points.
  test.each([
    [
      "a kind",
      "?kind=symptom",
      () => userEvent.click(page.getByRole("button", { name: /^Symptoms: clear this filter$/ })),
    ],
    [
      "a search",
      "?q=cough",
      async () =>
        userEvent.clear(await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"))),
    ],
  ])("%s filter hides every summary; clearing it brings them back", async (_, query, clear) => {
    // With the search index on, a `?q=` load reads it at once, not after the loader's wait for an index.
    const device = await openTimeline({ fixtures, query, search: true });
    await waitUntil(() => rows().length > 0 || !!document.querySelector("[data-empty]"));
    expect(summaries()).toHaveLength(0);

    await clear();
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await waitUntil(() => summaries().length === 2, "summaries back");
  });
});

describe("the day summaries setting", () => {
  test("is off by default; View options offers only On and Off, and On shows the highlights line", async () => {
    const device = await openTimeline({ fixtures });
    await waitUntil(() => rows().length > 0, "rows");
    expect(summaries()).toHaveLength(0);

    const choose = async (mode: string) => {
      await userEvent.click(device.screen.getByRole("button", { name: "View options" }));
      await userEvent.click(device.screen.getByRole("menuitemradio", { name: new RegExp(`^${mode}`) }));
    };
    await userEvent.click(device.screen.getByRole("button", { name: "View options" }));
    const choices = device.screen
      .getByRole("group", { name: "Day summaries" })
      .getByRole("menuitemradio")
      .elements()
      .map((el) => el.textContent ?? "");
    expect(choices).toHaveLength(2);
    expect(choices[0]).toMatch(/^On/);
    expect(choices[1]).toMatch(/^Off/);
    await userEvent.keyboard("{Escape}");

    await choose("On");
    await waitUntil(() => summaries().length === 2 && lineOf(0) === TODAY_TEXT, "the highlights line");
    expect(lineOf(1)).toBe("Cough 3 (new)");

    await choose("Off");
    await waitUntil(() => summaries().length === 0, "no summaries");
  });
});
