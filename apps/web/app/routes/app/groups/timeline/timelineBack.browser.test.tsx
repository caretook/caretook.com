import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { at, fx } from "../../../../../test/fixtures";
import {
  button,
  closeFilters,
  openFilters,
  openTimeline,
  rows,
  rowWith,
  sheetChip,
  TIMELINE_URL,
  unfold,
  world,
} from "./timelineWorld";
import { found, waitUntil } from "../../../../../test/found";
import { sheetFits } from "../../../../../test/sheet";
import { entries } from "@caretook/data/i18n";
import { PAGE_SIZE } from "~/lib/core/paging";

// Back from a page outside the timeline (B-174): the entry page isn't one of
// the timeline's child routes, so going to it unmounts the timeline, and Back
// mounts it again. It starts from the window it left (`timelinePaging.ts`),
// rows and all, so the scroll position has somewhere to come back to; a new
// navigation to the timeline starts at one page (timelinePaging.test.ts).
// Sheets, which keep it mounted, are timelineScroll.browser.test.tsx's.
// Each test checks one thing: together they ran past a slow runner's budget.

const LOADING = entries.text.older.loading;
const status = () => document.querySelector("[data-older-entries] [role=status]");
const probe = () => document.querySelector("h1")?.textContent?.startsWith("Entry page") ?? false;
const ids = () =>
  rows().map(
    (li) =>
      li.querySelector<HTMLAnchorElement>('a[aria-label^="Open "], a[aria-label^="Edit "]')?.href ??
      li.textContent,
  );

/**
 * Scroll down until at least `count` rows are loaded and no page is loading. It scrolls only while rows
 * are missing: a scroll to the bottom once they're in leaves the sentinel in range, and another page
 * loads behind the test's back.
 */
const scrollTo = async (count: number) => {
  await waitUntil(() => {
    if (rows().length >= count) return true;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return false;
  }, `${count} rows`);
  await waitUntil(() => status()?.textContent !== LOADING, "the page to load");
  expect(rows().length).toBeGreaterThanOrEqual(count);
};

/** Tap a note of the loaded pages' last one (rows past `from`, its entry page), and wait for the page. */
const openLastNote = async (from: number) => {
  const note = rows()
    .slice(from)
    .find((li) => li.querySelector('a[aria-label^="Open "]'))!;
  expect(note).toBeTruthy();
  note.scrollIntoView({ block: "center" });
  await userEvent.click(await found(() => note.querySelector('a[aria-label^="Open "]')), { force: true });
  await waitUntil(probe, "the entry page");
};

describe("back from the entry page", () => {
  test("three pages down, an entry's page and Back: all three pages' rows are there at once, and the next page still loads", async () => {
    const device = await openTimeline({ fixtures: world(130) });
    await scrollTo(3 * PAGE_SIZE);
    await device.settle();
    const before = ids();
    // Exactly the three pages: a fourth loading after this read would make Back restore more than it left.
    expect(before).toHaveLength(3 * PAGE_SIZE);

    await openLastNote(2 * PAGE_SIZE);
    expect(device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    // The first rows the timeline shows on its way back, before any watch answers.
    let first: number | null = null;
    const observer = new MutationObserver(() => {
      if (first === null && rows().length > 0) first = rows().length;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await userEvent.click(await found(() => button("Go back")));
    await waitUntil(() => rows().length > 0, "the timeline");
    observer.disconnect();
    await expect.poll(device.location).toBe(TIMELINE_URL);
    expect(first).toBe(before.length);
    await device.settle();
    expect(ids()).toEqual(before);

    // The next page loads as the end comes near.
    window.scrollTo(0, document.documentElement.scrollHeight);
    await waitUntil(() => rows().length > before.length, "the fourth page");
  });

  test("Back to a restored window, then picking the filter that's on again leaves a dose naming its medication (B-235)", async () => {
    const medication = fx.medication({ name: "Quinapril", strength: "20 mg" });
    const dose = fx.dose({ medicationId: medication.id, occurredAt: at(new Date(Date.now() - 5 * 60_000)) });
    // Two pages: a window past one page is the least that's restored with its rows.
    const device = await openTimeline({ fixtures: [...world(40), medication, dose] });
    await waitUntil(() => !!rowWith("Quinapril"), "the dose's row");
    await scrollTo(PAGE_SIZE + 1);
    await device.settle();
    await openLastNote(PAGE_SIZE);
    await userEvent.click(await found(() => button("Go back")));
    await waitUntil(() => rows().length > PAGE_SIZE, "the restored timeline");
    await device.settle();
    expect(rowWith("Quinapril")).toBeTruthy();

    // Custom dates with no dates yet leave the URL as it is: new loader data for the same queries.
    await openFilters();
    await unfold("when");
    await userEvent.click(await found(() => sheetChip("When", "Custom dates")));
    // The date fields grow the sheet and its live count renames the footer's button: click once it's still.
    await sheetFits();
    await closeFilters();
    await device.settle();
    await expect.poll(() => !!rowWith("Quinapril")).toBe(true);
    // Settled again: the names don't fall back to "Medication" after the screen settles.
    await device.settle();
    expect(rowWith("Quinapril")).toBeTruthy();
  });
});
