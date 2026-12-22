import type { DeviceOptions } from "../../../../../test/device";
import { boxedFocus } from "../../../../../test/focusRing";
import { plainInputFontSize } from "../../../../../test/inputProbe";
import type { Fixture } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { commands, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { shortHold } from "../../../../../test/holdTimers";
import { SEARCH_DEBOUNCE_MS } from "./useSearchField";
import { renderWithDevice } from "../../../../../test/device";
import { common, timelineFilters } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { emptyTimelineText } from "~/lib/timeline/entryLabels";
import { searchEndText } from "./timelineSearch";
import { at, fx, TEST_USER } from "../../../../../test/fixtures";
import {
  closeFilters,
  filterButton,
  openFilters,
  sheetChips,
  TIMELINE_ROUTES,
  TIMELINE_URL,
  frames,
  setView,
  unfold,
  world,
} from "./timelineWorld";

// The timeline's search on the test device (from search.mjs):
// the always-open field narrowing the list as you type,
// `?q=` through a reload and Back, with the kind filter and its result line,
// the empty state and the announcement, the Today card's appointment
// showing only a match, paging to the oldest match and a new search
// starting from one page, cards at 1280, a viewer, a search used there
// joining the recent searches; marks and snippets in rows and cards, with
// contrast in light and dark; and the Filter sheet's care period with its
// When chip. The device is
// offline throughout, so every test is also "search works offline". The
// states and announcements are timelineSearch.test.ts's, the URL rules
// timelineFilters.test.ts's.

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const DAY = 86_400_000;

/** Three symptoms with the tag word, and an appointment two days ahead. */
const tagged = {
  alpha: fx.symptom({ name: "Quince alpha", severity: 2, occurredAt: minutesAgo(2) }),
  beta: fx.symptom({ name: "Quince beta", severity: 2, occurredAt: minutesAgo(3) }),
  gamma: fx.symptom({ name: "Quince gamma", severity: 2, occurredAt: minutesAgo(4) }),
  visit: fx.event({ title: "Quince visit", occurredAt: at(new Date(Date.now() + 2 * DAY)) }),
};
/** 35 matches for "paged", older than the tagged ones. */
const paged = Array.from({ length: 35 }, (_, i) =>
  fx.symptom({ name: `Paged ${i}`, severity: 1, occurredAt: minutesAgo(10 + i) }),
);

const open = (query = "", options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({
    route: TIMELINE_ROUTES,
    url: `${TIMELINE_URL}${query}`,
    fixtures: [world(), Object.values(tagged)],
    search: true,
    ...options,
  });

// --- DOM helpers (search.mjs's selectors) ------------------------------------

const rows = () => [...document.querySelectorAll<HTMLLIElement>("[data-view] > li:not([data-marker])")];
const texts = () => rows().map((li) => li.textContent ?? "");
const rowWith = (text: string) => rows().find((li) => li.textContent?.includes(text));
const field = () => document.querySelector<HTMLInputElement>("[data-search-field]");
/** A removable chip under the Filter button (the row is there only with a filter on). */
const chipStarting = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("[data-active-filters] button")].find((a) =>
    (a.getAttribute("aria-label") ?? a.textContent ?? "").startsWith(text),
  );
/** The result line under the chips, and the number in it (NaN while it has none). */
const resultText = () => document.querySelector("[data-filter-result]")?.textContent ?? "";
const resultCount = () => Number(/\d+/.exec(resultText())?.[0]);
const statusText = () => document.querySelector("[data-search-status]")?.textContent ?? "";
const params = (location: string) => new URLSearchParams(location.split("?")[1] ?? "");
const vitals = () => document.querySelector('[data-today-row="vitals"]')?.textContent ?? "";

// --- The field ---------------------------------------------------------------

// The typing pause, shortened: these tests wait it out and say nothing of its length.
beforeEach(() => shortHold(SEARCH_DEBOUNCE_MS));

describe("searching the timeline", () => {
  test("typing in the field narrows the list, carries q in the URL, is announced, and keeps narrowing; the Today card's appointment and vitals; the Filter sheet over it; Enter keeps it as a recent search", async () => {
    const device = await open();
    await expect.poll(vitals).toMatch(/Latest vitals: /);
    await device.settle();
    const vitalsBefore = vitals();

    await userEvent.type(await found(field), "quince");
    await expect.poll(() => texts().length).toBe(3);
    expect(texts().every((t) => t.includes("Quince"))).toBe(true);
    expect(params(device.location()).get("q")).toBe("quince");
    await expect.poll(statusText).toMatch(/^3 entries match/);
    // The Today card's appointment row names the matching appointment.
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-next]")?.dataset.next)
      .toBe(tagged.visit.id);

    await userEvent.type(await found(field), " alpha");
    await expect.poll(texts).toEqual([expect.stringContaining("Quince alpha")]);
    // The appointment doesn't match "alpha": no appointment row.
    expect(document.querySelector("[data-next]")).toBeNull();
    expect(vitals()).toBe(vitalsBefore);

    // The Filter sheet opens and closes over the field, which keeps the search.
    await userEvent.click(filterButton());
    await expect.element(device.screen.getByRole("dialog", { name: "Filter entries" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    expect(field()).not.toBeNull();
    expect(params(device.location()).get("q")).toBe("quince alpha");

    // A search used in the field (Enter) joins the recent searches the search page lists.
    await userEvent.type(await found(field), "{Enter}");
    expect(JSON.parse(localStorage.getItem(`caretook:recentSearches:${TEST_USER.id}`) ?? "[]")).toEqual([
      "quince alpha",
    ]);
  });

  test("the field shows at once, first in the row, before Filter, the date button and View options, with its own placeholder (naming the timeline) and no search button; the row fits 320 px", async () => {
    const device = await open("", { width: 320 });
    const box = await found(field);
    expect(box.checkVisibility()).toBe(true);
    expect(box.closest("[inert]")).toBeNull();
    expect(box.placeholder).toBe(textOf(timelineFilters)("search.placeholder"));
    expect(device.screen.getByRole("button", { name: "Search entries" }).elements()).toEqual([]);
    const dayButton = device.screen.getByRole("button", { name: "Go to a day" }).element();
    const view = await found(() => document.querySelector('button[aria-label="View options"]'));
    const [s, f, d, v] = [box, filterButton(), dayButton, view].map((el) => el.getBoundingClientRect()) as [
      DOMRect,
      DOMRect,
      DOMRect,
      DOMRect,
    ];
    expect(s.right).toBeLessThanOrEqual(f.left);
    expect(f.right).toBeLessThanOrEqual(d.left);
    expect(d.right).toBeLessThanOrEqual(v.left);
    expect(v.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    // The field keeps room to type in.
    expect(s.width).toBeGreaterThan(80);
    // It's as tall as the Filter button, and level with it, its text not shrunk.
    const outer = box.closest(".input")!.getBoundingClientRect();
    expect([outer.height, outer.top]).toEqual([f.height, f.top]);
    expect(getComputedStyle(box).fontSize).toBe(plainInputFontSize());
    // Focused, it shows one ring, round the whole box.
    box.focus();
    const { rings, oneRing } = boxedFocus(box);
    expect(rings).toEqual(oneRing);
  });

  test("a reload keeps the search with the kind filter, shown in the field; the result line counts the search's matches within the filter, follows a changed search, and says none match when nothing does; the empty state names it; emptying the field clears only the search", async () => {
    const device = await open("?kind=symptom&q=quince");
    await expect.poll(() => texts().length).toBe(3);
    expect((await found(field)).value).toBe("quince");
    // The result line counts the search's matches within the filter; the search alone adds no chip.
    expect(chipStarting("Matching")).toBeUndefined();
    await expect.poll(resultCount).toBe(3);
    await userEvent.type(await found(field), " alpha");
    await expect.poll(() => texts().length).toBe(1);
    await expect.poll(resultCount).toBe(1);
    await userEvent.type(await found(field), " zzzz");
    await expect.poll(() => document.querySelector("[data-empty]")).not.toBeNull();
    await expect.poll(resultText).toBe(activeWords().of(common)("kit.filterSheet.showNone.entries"));
    await device.screen.unmount();

    const empty = await open("?kind=vital&q=quince");
    await expect
      .poll(() => document.querySelector("[data-empty]")?.textContent)
      .toBe(emptyTimelineText("vital", null, "quince"));
    await userEvent.clear(await found(field));
    await expect.poll(() => params(empty.location()).has("q")).toBe(false);
    expect(params(empty.location()).get("kind")).toBe("vital");
  });

  test("the search alone adds no chip", async () => {
    await open("?q=quince");
    await expect.poll(() => texts().length).toBe(3);
    expect(document.querySelector("[data-active-filters]")).toBeNull();
  });

  test("Back after opening a match comes back to the search", async () => {
    const device = await open("?q=quince%20beta");
    await expect.poll(() => texts().length).toBe(1);
    await userEvent.click(await found(() => rows()[0]?.querySelector("a[aria-label^='Edit']")));
    await expect.poll(() => device.location()).toMatch(/\/edit/);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => device.location()).not.toMatch(/\/edit/);
    expect(params(device.location()).get("q")).toBe("quince beta");
    await expect.poll(() => texts().length).toBe(1);
  });

  test("35 matches show one page first, announced 30+; scrolling reaches the oldest, then says so; a new search starts again from one page", async () => {
    await open("?q=paged", { fixtures: [world(), Object.values(tagged), paged] });
    await expect.poll(() => texts().length).toBe(30);
    expect(statusText()).toMatch(/^30\+ entries match/);
    await waitUntil(() => {
      document.querySelector("[data-older-entries]")?.scrollIntoView({ block: "end" });
      return texts().length >= 35;
    }, "the older matches");
    expect(texts().length).toBe(35);
    await expect
      .poll(() => document.querySelector("[data-older-entries]")?.textContent)
      .toContain(searchEndText());

    // A changed search (still more than a page of matches) starts from one page.
    await userEvent.fill(await found(field), "paged");
    await userEvent.type(await found(field), " -quince");
    await expect.poll(() => texts().length).toBe(30);
  });

  test("a viewer's timeline searches too", async () => {
    await open("?q=quince", { role: "viewer" });
    await expect.poll(() => texts().length).toBe(3);
    expect(texts().every((t) => t.includes("Quince"))).toBe(true);
  });
});

// --- Highlights and snippets -------------------------------------------------

describe("highlights and snippets", () => {
  const LONG = `${"A long quiet morning with tea and the radio. ".repeat(4)}Then the plumber came by to fix the step.`;
  const deepNote = fx.note({ occurredAt: minutesAgo(3), title: "Visit note", text: LONG });
  const sore = fx.symptom({ name: "Plumber sore knee", severity: 3, occurredAt: minutesAgo(4) });
  const marked: Fixture[] = [deepNote, sore];

  /** Each mark in `li`: its text, and whether it's a whole word (no letter or digit right before or after). */
  const marksIn = (li: Element | undefined) =>
    [...(li?.querySelectorAll("mark") ?? [])].map((m) => {
      const block = m.closest("p, li")!;
      const r = document.createRange();
      r.setStart(block, 0);
      r.setEndBefore(m);
      const before = block.textContent[r.toString().length - 1] ?? " ";
      const after = block.textContent[r.toString().length + m.textContent.length] ?? " ";
      return { text: m.textContent, whole: !/[\p{L}\p{N}]/u.test(before + after) };
    });

  /** The contrast of a mark's text on its background (canvas turns any CSS colour into RGB). */
  const contrast = (m: Element) => {
    const cs = getComputedStyle(m);
    const rgb = (c: string) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const x = cv.getContext("2d")!;
      x.fillStyle = "#fff";
      x.fillRect(0, 0, 1, 1);
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const lum = (c: number[]) =>
      c
        .map((v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        })
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const [a, b] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))].sort((x, y) => y - x);
    return (a! + 0.05) / (b! + 0.05);
  };

  afterEach(async () => {
    await commands.colorScheme(null);
  });

  test("rows mark whole matched words, in 4.5:1 contrast, and a note matched deep in its text gets a snippet line around it", async () => {
    await open("?q=plumber", { fixtures: [world(), marked] });
    await expect.poll(() => !!rowWith("Visit note") && !!rowWith("Plumber sore knee")).toBe(true);
    expect(marksIn(rowWith("Plumber sore knee"))).toEqual([{ text: "Plumber", whole: true }]);
    const snippet = rowWith("Visit note")!.querySelector("[data-snippet]")!;
    expect(snippet.querySelector("mark")?.textContent).toBe("plumber");
    expect(snippet.textContent.startsWith("…")).toBe(true);
    expect(snippet.textContent.length).toBeLessThanOrEqual(125);
    const marks = marksIn(rowWith("Visit note"));
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(marks.every((m) => m.text === "plumber" && m.whole)).toBe(true);
    // Marks keep 4.5:1 contrast in the light theme.
    const mark = await found(() => rowWith("Plumber sore knee")?.querySelector("mark"));
    expect(contrast(mark)).toBeGreaterThanOrEqual(4.5);
  });

  test("marks keep 4.5:1 contrast in dark", async () => {
    await commands.colorScheme("dark");
    await open("?q=plumber", { fixtures: [world(), marked], theme: "dark" });
    await expect.poll(() => !!rowWith("Plumber sore knee")?.querySelector("mark")).toBe(true);
    expect(
      contrast(await found(() => rowWith("Plumber sore knee")?.querySelector("mark"))),
    ).toBeGreaterThanOrEqual(4.5);
  });

  test("cards at 1280 mark matches with no snippet (all the text shows); without a search nothing is marked", async () => {
    await open("?q=plumber", { fixtures: [world(), marked], width: 1280 });
    await expect.poll(() => !!rowWith("Visit note")).toBe(true);
    await found(() => document.querySelector('button[aria-label="View options"]'));
    await setView("Full");
    await expect.poll(() => document.querySelector<HTMLElement>("[data-view]")?.dataset.view).toBe("cards");
    await frames();
    const card = rowWith("Visit note")!;
    expect(card.querySelectorAll("mark").length).toBeGreaterThanOrEqual(1);
    expect(card.querySelector("[data-snippet]")).toBeNull();
    // Without a search nothing is marked.
    await userEvent.clear(await found(field));
    await expect.poll(() => marksIn(rowWith("Plumber sore knee")).length).toBe(0);
    expect(rowWith("Plumber sore knee")).toBeDefined();
  });
});

// --- Within a care period ----------------------------------------------------

describe("within a care period", () => {
  const place = fx.provider({ name: "Oak Hills Rehab", type: "practice", specialty: null });
  const rehabStart = Date.now() - 20 * DAY;
  const homeStart = Date.now() - 10 * DAY;
  const hospital = fx.period({ type: "hospital", startedAt: at(new Date(Date.now() - 30 * DAY)) });
  const rehab = fx.period({ type: "rehab", startedAt: at(new Date(rehabStart)), placeProviderId: place.id });
  const home = fx.period({ type: "home", startedAt: at(new Date(homeStart)) });
  const ankles = {
    before: fx.symptom({ name: "Ankle before", occurredAt: at(new Date(rehabStart - 2 * 60_000)) }),
    inrehab: fx.symptom({ name: "Ankle inrehab", occurredAt: at(new Date(rehabStart + 2 * DAY)) }),
    edge: fx.symptom({ name: "Ankle edge", occurredAt: at(new Date(homeStart)) }),
    now: fx.symptom({ name: "Ankle now", occurredAt: minutesAgo(3) }),
    visit: fx.event({ title: "Ankle visit", occurredAt: at(new Date(Date.now() + 2 * DAY)) }),
  };
  const fixtures = [world(), place, hospital, rehab, home, Object.values(ankles)];
  const names = () =>
    texts()
      .map((t) => /Ankle (\w+)/.exec(t)?.[1])
      .filter(Boolean)
      .sort()
      .join(",");
  /** The When chip: a care period chosen shows there. */
  const during = () => document.querySelector<HTMLButtonElement>('[data-active-filter^="when:"]');

  test("a period in the Filter sheet narrows the matches, with a When chip, kept in the URL and through a reload; its ✕ clears only the period", async () => {
    const device = await open("?q=ankle", { fixtures });
    await expect.poll(names).toBe("before,edge,inrehab,now");
    await openFilters();
    await unfold("when");
    await userEvent.click(
      await found(() => sheetChips("When").find((b) => /Oak Hills Rehab/.test(b.textContent ?? ""))),
    );
    await expect.poll(names).toBe("inrehab");
    await closeFilters();
    expect(params(device.location()).get("period")).toBe(rehab.id);
    await expect.poll(() => during()?.textContent).toMatch(/Oak Hills Rehab/);
    await device.screen.unmount();
    const again = await open(`?q=ankle&period=${rehab.id}`, { fixtures });
    await expect.poll(names).toBe("inrehab");
    await found(during);

    await userEvent.click(await found(during));
    await expect.poll(names).toBe("before,edge,inrehab,now");
    expect(params(again.location()).get("period")).toBeNull();
    expect(params(again.location()).get("q")).toBe("ankle");
  });

  test("the current period's matches run up to now; clearing the search keeps the period and the kind; ?period= alone narrows to that period", async () => {
    const device = await open(`?kind=symptom&q=ankle&period=${home.id}`, { fixtures });
    await expect.poll(names).toBe("edge,now");
    // The Today card's next event keeps to the period too: the current one runs on.
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-next]")?.dataset.next)
      .toBe(ankles.visit.id);
    await userEvent.clear(await found(field));
    await expect.poll(() => params(device.location()).get("q")).toBeNull();
    expect(params(device.location()).get("kind")).toBe("symptom");
    expect(params(device.location()).get("period")).toBe(home.id);
    await expect.poll(names).toBe("edge,now");
    await found(during);
    await device.screen.unmount();

    // With no search, the period still narrows the timeline, with its When chip.
    await open(`?period=${rehab.id}`, { fixtures });
    await expect.poll(names).toBe("inrehab");
    await expect.poll(() => during()?.textContent).toMatch(/Oak Hills Rehab/);
    // A period that has ended has nothing ahead in it (B-1608).
    expect(document.querySelector("[data-next]")).toBeNull();
  });
});
