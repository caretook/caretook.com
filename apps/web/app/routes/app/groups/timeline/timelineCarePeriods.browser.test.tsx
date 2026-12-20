import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { buttonClass } from "~/components/ui/buttonClass";
import { entries } from "@caretook/data/i18n";
import { at, fx, TEST_USER } from "../../../../../test/fixtures";
import {
  ER,
  field,
  RIVERSIDE,
  FORM,
  HOME_FIRST,
  HOME_NOW,
  HOSPITAL,
  PERIOD_ROUTES,
  periodUrl,
  REHAB,
  SHEET,
  submit,
  track,
} from "../periods/periodWorld";
import { chooseType } from "../periods/periodType";
import { rows, setView, TIMELINE_ROUTES, TIMELINE_URL, world } from "./timelineWorld";

// The care period on the timeline (care-periods.mjs's timeline steps):
// today's header line with Change (writers), the add sheet from it and back
// to the same filtered timeline, the markers among the rows (under kind and
// author filters, in cards, for a viewer), the line and a marker opening the
// period, no line on a group without periods, and markers while scrolling
// back to the beginning. A day header's period is timelineHeader's; which
// markers a window shows is periodMarkers.test.ts's.

const ROUTES: DeviceRoute[] = [
  ...TIMELINE_ROUTES.filter((r) => !r.path.endsWith("/entries/:entryId")),
  ...PERIOD_ROUTES,
];

/** Ten older entries: the first page reaches the beginning, so every marker is in it. */
const open = (query = "", options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: ROUTES,
    url: `${TIMELINE_URL}${query}`,
    fixtures: [...world(10), ...track()],
    ...options,
  });

/** Today's header comes first. */
const lineText = () =>
  document.querySelector("main [data-day-header] [data-period-current]")?.textContent?.trim() ?? null;
const CHANGE = () => document.querySelector<HTMLAnchorElement>("main [data-period-change]");
const markerLi = (id: string) => document.querySelector<HTMLLIElement>(`main ol > li[data-marker="${id}"]`);

/** Every row of the history in DOM order: entries by their time, markers by their start. */
const listOrder = () =>
  [
    ...document.querySelectorAll<HTMLLIElement>('main section[aria-labelledby="timeline-heading"] ol > li'),
  ].map((li) => ({
    marker: li.dataset.marker ?? null,
    at: li.dataset.at ?? li.querySelector("time")?.dateTime ?? null,
    text: li.dataset.marker ? li.textContent?.trim() : null,
    label: li.dataset.marker ? li.querySelector("a")?.getAttribute("aria-label") : null,
    day: li.closest("section")?.querySelector("h3")?.textContent?.trim() ?? null,
  }));
/** Newest first all the way down: no row is newer than the one above it. */
const inOrder = (list: ReturnType<typeof listOrder>) =>
  list.every((r, i) => i === 0 || !r.at || !list[i - 1]!.at || new Date(r.at) <= new Date(list[i - 1]!.at!));

const ready = () => waitUntil(() => rows().length > 0, "the first rows");

/** `Intl` puts a narrow no-break space before AM and PM; read it as a plain one. */
const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, " ");

describe("today's line", () => {
  test("names the current period with its day, links to it, and gives a writer Change; Change opens the add sheet, and saving comes back to the filtered timeline with the line and a marker for it under Today, read as one sentence", async () => {
    const device = await open("?kind=symptom");
    await ready();
    expect(lineText()).toMatch(/^At home · day \d+$/);
    expect(document.querySelector("main [data-period-current]")?.getAttribute("href")).toBe(
      periodUrl(HOME_NOW.id),
    );
    // Change is an icon button, found by its name.
    await expect.element(page.getByRole("link", { name: "Change care period" })).toBeVisible();
    expect(CHANGE()?.textContent?.trim()).toBe("");
    expect(CHANGE()?.querySelector("svg")).not.toBeNull();

    await userEvent.click(await found(CHANGE));
    await waitUntil(() => !!FORM(), "the add sheet");
    expect(device.location()).toMatch(/\/periods\/new$/);
    await chooseType("Rehab or skilled nursing");
    await userEvent.fill(await found(() => field("label")), "Line stay");
    await userEvent.click(submit());

    await waitUntil(() => !SHEET() && lineText() === "In rehab · Line stay · day 1", "the new line");
    expect(device.location()).toBe(`${TIMELINE_URL}?kind=symptom`);
    await device.settle();
    const [saved] = await device.query<{ id: string }>(
      "SELECT id FROM care_period WHERE label = 'Line stay'",
    );
    const id = saved!.id;
    await waitUntil(() => !!markerLi(id), "the new marker");
    const list = listOrder();
    const mine = list.find((r) => r.marker === id)!;
    expect(mine.day).toBe("Today");
    expect(mine.text).toMatch(/^Home → Rehab · Line stay · \d{1,2}:\d{2}[\s\u00a0\u202f][AP]M$/);
    expect(mine.label).toMatch(
      /^Moved from Home to Rehab, Line stay, at \d{1,2}:\d{2}[\s\u00a0\u202f][AP]M$/,
    );
    expect(inOrder(list)).toBe(true);
  });

  test("the + is the header's last action, on the list box's right edge as the heading is on its left, even with a period long enough to wrap", async () => {
    const label = "A very long stay at the coastal recovery center annex";
    const long = [fx.period({ type: "other", label, startedAt: at(new Date(Date.now() - 5 * 60_000)) })];
    await open("", { fixtures: [...world(10), ...track(), ...long] });
    await ready();
    const header = await found(() => document.querySelector<HTMLElement>("main [data-day-header]"));
    const actions = [
      ...header.querySelectorAll<HTMLElement>("[data-day-actions] a, [data-day-actions] button"),
    ];
    const plus = actions.at(-1)!;
    expect(plus.getAttribute("aria-label")).toBe("Add to Today");
    expect(actions.map((a) => a.getAttribute("aria-label"))).toContain("Change care period");

    const list = await found(() => header.closest("section")!.querySelector<HTMLElement>(":scope > ol"));
    const box = list.getBoundingClientRect();
    const heading = header.querySelector("h3")!.getBoundingClientRect();
    expect(Math.abs(heading.left - box.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(plus.getBoundingClientRect().right - box.right)).toBeLessThanOrEqual(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  test("the + rests with an outlined button's fill and edge, not the primary fill", async () => {
    await open();
    await ready();
    const plus = await found(() =>
      document.querySelector<HTMLElement>('main [data-day-header] button[aria-label="Add to Today"]'),
    );
    const look = (el: Element) => {
      const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(el);
      return { backgroundColor, borderTopColor, borderTopWidth };
    };
    const probe = (variant: "outlined" | "primary") => {
      const button = document.createElement("button");
      button.className = buttonClass({ variant, size: "sm", shape: "square" });
      plus.parentElement!.append(button);
      const result = look(button);
      button.remove();
      return result;
    };
    // The button's own transition fades its fill in.
    await expect.poll(() => look(plus)).toEqual(probe("outlined"));
    expect(look(plus).backgroundColor).not.toBe(probe("primary").backgroundColor);
  });

  // The two extremes: a phone in the Full view, a desktop in the Condensed one.
  test.each([
    [390, "Full"],
    [1280, "Condensed"],
  ] as const)(
    "Change sits right beside the period at %i px in the %s view: its glyph as far from the period's icon as the icon from the text, its hit box full size (B-906, B-925)",
    async (width, view) => {
      await open("", { width });
      await ready();
      await setView(view);
      const change = await found(CHANGE);
      const line = change.closest<HTMLElement>("[data-period-line]")!;
      const [glyph, icon] = [change.querySelector("svg")!, line.querySelector(":scope > svg")!];
      const text = line.querySelector<HTMLElement>("[data-period-current]")!;
      const box = change.getBoundingClientRect();
      // The visible gap, glyph to icon, is the icon-to-text gap.
      const glyphGap = icon.getBoundingClientRect().left - glyph.getBoundingClientRect().right;
      const textGap = text.getBoundingClientRect().left - icon.getBoundingClientRect().right;
      expect(Math.abs(glyphGap - textGap)).toBeLessThanOrEqual(1);
      // The hit box keeps its 32px size; it reaches no more than its padding's spare 2px past the icon's edge.
      expect(Math.round(box.width)).toBe(32);
      expect(Math.round(box.height)).toBe(32);
      expect(box.right).toBeLessThanOrEqual(icon.getBoundingClientRect().left + 2.5);
      expect(change.getAttribute("aria-label")).toBe("Change care period");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    },
  );

  test("the line opens its period", async () => {
    const device = await open();
    await ready();
    await userEvent.click(await found(() => document.querySelector("main [data-period-current]")));
    await expect.poll(device.location).toBe(periodUrl(HOME_NOW.id));
    await waitUntil(() => !!document.querySelector("main[data-period-page]"), "the period page");
  });
});

describe("the markers", () => {
  test("show under an author filter (a kind filter: above), and in cards", async () => {
    await open(`?author=${TEST_USER.id}`);
    await ready();
    await waitUntil(() => !!markerLi(HOME_NOW.id), "the marker under the author filter");
    expect(plain(markerLi(HOME_NOW.id)?.textContent?.trim())).toMatch(/^Rehab → Home · 3:30 PM$/);
    await setView("Full");
    await waitUntil(
      () => !!document.querySelector(`main ol[data-view="cards"] > li[data-marker="${HOME_NOW.id}"]`),
      "the marker in cards",
    );
  });

  test("a viewer sees the line, with no Change, and the marker, which opens its period", async () => {
    const device = await open("", { role: "viewer" });
    await ready();
    expect(lineText()).toMatch(/^At home · day \d+$/);
    expect(CHANGE()).toBeNull();
    await waitUntil(() => !!markerLi(HOME_NOW.id), "the marker");
    await userEvent.click(await found(() => markerLi(HOME_NOW.id)?.querySelector("a")));
    await expect.poll(device.location).toBe(periodUrl(HOME_NOW.id));
    await waitUntil(() => !!document.querySelector("main[data-period-page]"), "the period page");
  });
});

describe("places", () => {
  test("a period at a place: neither its day line nor its marker names the place or the room (its page does)", async () => {
    const stay = fx.period({
      type: "hospital",
      placeProviderId: RIVERSIDE.id,
      placeDetail: "Room 412, bed B",
      startedAt: at(new Date(Date.now() - 10 * 60_000)),
    });
    await open("", { fixtures: [...world(10), RIVERSIDE, stay] });
    await ready();
    await waitUntil(() => !!markerLi(stay.id), "the marker");
    const line = document.querySelector<HTMLElement>(
      `main [data-day-header] [data-period-line="${stay.id}"]`,
    )!;
    const marker = markerLi(stay.id)!;
    expect(line.querySelector("[data-period-current]")?.textContent?.trim()).toBe("In hospital · day 1");
    expect(marker.textContent?.trim()).toMatch(/^Started: Hospital · \d{1,2}:\d{2}[\s\u00a0\u202f][AP]M$/);
    for (const text of [
      line.textContent,
      marker.textContent,
      marker.querySelector("a")!.getAttribute("aria-label"),
    ])
      expect(text).not.toMatch(/Riverside|412|bed/i);
  });
});

describe("a group with no periods", () => {
  test("a writer sees no period line, no Change and no markers", async () => {
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE_URL, fixtures: world() });
    await ready();
    await device.settle();
    expect(document.querySelector("main [data-period-line]")).toBeNull();
    expect(document.querySelector("main ol > li[data-marker]")).toBeNull();
  });
});

describe("scrolling back", () => {
  const END = entries.text.older.end;
  const LOADING = entries.text.older.loading;
  const status = () => document.querySelector("[data-older-entries] [role=status]")?.textContent ?? "";

  test('the first page shows only markers at or after its oldest entry; scrolling back never shows one out of place; at the beginning every one shows, the first "Started: Home", the hospital\'s with its label but no place or room', async () => {
    // Twenty days of entries: the first page ends inside the rehab stay.
    await open("", { fixtures: [...world(120), ...track()] });
    await ready();
    const first = listOrder();
    const oldest = first.filter((r) => !r.marker).at(-1)!.at!;
    expect(first.filter((r) => r.marker).every((r) => new Date(r.at!) >= new Date(oldest))).toBe(true);
    expect(first.some((r) => r.marker === HOME_FIRST.id)).toBe(false);
    expect(inOrder(first)).toBe(true);

    let outOfPlace: unknown = null;
    /** Scroll on (never while a page loads), checking the list's order each time; the status line. */
    const sample = () => {
      const t = status();
      if (t !== LOADING) window.scrollTo(0, document.documentElement.scrollHeight);
      const list = listOrder();
      const low = list.filter((r) => !r.marker).at(-1)?.at;
      if (
        !outOfPlace &&
        (!inOrder(list) ||
          (t !== END && list.some((r) => r.marker && low && new Date(r.at!) < new Date(low))))
      )
        outOfPlace = { t, rows: list.length, low };
      return { t, rows: list.length };
    };
    // A page at a time, each within the harness's timeout.
    while (status() !== END) {
      const loaded = listOrder().length;
      await waitUntil(() => {
        const { t, rows } = sample();
        return t === END || rows > loaded;
      }, `the page after ${loaded} rows`);
    }
    expect(status()).toBe(END);
    expect(outOfPlace).toBeNull();

    const all = listOrder().filter((r) => r.marker);
    expect(all.map((r) => r.marker)).toEqual([HOME_NOW.id, REHAB.id, HOSPITAL.id, ER.id, HOME_FIRST.id]);
    expect(all.at(-1)?.text).toBe("Started: Home");
    expect(plain(all.find((r) => r.marker === HOSPITAL.id)?.text)).toBe(
      "Emergency room → Hospital · Cardiac unit (4 West) · 3:15 AM",
    );
    expect(inOrder(listOrder())).toBe(true);
    await expect.element(page.getByText(END)).toBeVisible();
  });
});
