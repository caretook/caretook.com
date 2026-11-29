import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { at, fx } from "../../../../../test/fixtures";
import {
  button,
  chip,
  closeFilters,
  openFilters,
  openTimeline,
  rows,
  rowWith,
  TIMELINE_URL,
  world,
} from "./timelineWorld";
import { found, waitUntil } from "../../../../../test/found";
import { endOfListText } from "~/lib/core/paging";

// Back from a page outside the timeline (B-174): the entry page isn't one of
// the timeline's child routes, so going to it unmounts the timeline, and Back
// mounts it again. It starts from the window it left (`timelinePaging.ts`),
// rows and all, so the scroll position has somewhere to come back to; a new
// navigation to the timeline starts at one page (timelinePaging.test.ts).
// Sheets, which keep it mounted, are timelineScroll.browser.test.tsx's.

const LOADING = endOfListText({ empty: false, loading: true, hasOlder: true });
const status = () => document.querySelector("[data-older-entries] [role=status]");
const probe = () => document.querySelector("h1")?.textContent?.startsWith("Entry page") ?? false;
const ids = () =>
  rows().map(
    (li) =>
      li.querySelector<HTMLAnchorElement>('a[aria-label^="Open "], a[aria-label^="Edit "]')?.href ??
      li.textContent,
  );

/** Scroll down until at least `count` rows are loaded and no page is loading. */
const scrollTo = async (count: number) => {
  await waitUntil(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return rows().length >= count;
  }, `${count} rows`);
  await waitUntil(() => status()?.textContent !== LOADING, "the page to load");
  expect(rows().length).toBeGreaterThanOrEqual(count);
};

/** Tap a note of the loaded pages' last one (its entry page), and wait for the page. */
const openLastNote = async () => {
  const note = rows()
    .slice(60)
    .find((li) => li.querySelector('a[aria-label^="Open "]'))!;
  expect(note).toBeTruthy();
  note.scrollIntoView({ block: "center" });
  await userEvent.click(await found(() => note.querySelector('a[aria-label^="Open "]')), { force: true });
  await waitUntil(probe, "the entry page");
};

describe("back from the entry page", () => {
  test("three pages down, an entry's page and Back: all three pages' rows are there at once, and the next page still loads", async () => {
    const device = await openTimeline({ fixtures: world(130) });
    await waitUntil(() => rows().length > 0);
    await scrollTo(90);
    await device.settle();
    const before = ids();

    await openLastNote();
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

  test("Back, then the filter that's on picked again: a dose still names its medication (B-235)", async () => {
    const medication = fx.medication({ name: "Quinapril", strength: "20 mg" });
    const dose = fx.dose({ medicationId: medication.id, occurredAt: at(new Date(Date.now() - 5 * 60_000)) });
    const device = await openTimeline({ fixtures: [...world(130), medication, dose] });
    await waitUntil(() => !!rowWith("Quinapril"), "the dose's row");
    await scrollTo(90);
    await device.settle();

    await openLastNote();
    await userEvent.click(await found(() => button("Go back")));
    await waitUntil(() => rows().length > 0, "the timeline");
    await device.settle();
    expect(rowWith("Quinapril")).toBeTruthy();

    // "All" is on: picking it again is new loader data for the same queries.
    await openFilters();
    await expect.poll(() => chip("All").getAttribute("aria-current")).toBe("true");
    await userEvent.click(chip("All"));
    await closeFilters();
    await device.settle();
    await expect.poll(() => !!rowWith("Quinapril")).toBe(true);
    // Settled again: the names don't fall back to "Medication" after the screen settles.
    await device.settle();
    expect(rowWith("Quinapril")).toBeTruthy();
  });
});
