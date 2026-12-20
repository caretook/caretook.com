import { describe, expect, test, afterEach, beforeEach, vi } from "vitest";
import { userEvent, page, cdp } from "vitest/browser";
import {
  at,
  fx,
  TEST_GROUP,
  medicationPass,
  todo,
  TEST_TIME_ZONE,
  TEST_USER,
  series,
} from "../../../../../test/fixtures";
import type { Fixture } from "../../../../../test/fixtures";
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
  chooseEasyMode,
  setView,
  frames,
} from "./timelineWorld";
import { found, waitUntil, fixClock } from "../../../../../test/found";
import { sheetFits } from "../../../../../test/sheet";
import { entries } from "@caretook/data/i18n";
import { PAGE_SIZE } from "~/lib/core/paging";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { Link } from "react-router";
import { CLOCK, clockAt } from "../medications/medicationWorld";
import * as timeline from "./route";
import { addDays, localDate } from "@caretook/data/domain";

describe("timeline back", () => {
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
      const dose = fx.dose({
        medicationId: medication.id,
        occurredAt: at(new Date(Date.now() - 5 * 60_000)),
      });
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
});

describe("timeline copy link", () => {
  // Copy link (B-737, B-899): a day header has no button;
  // each entry's ⋯ menu has Copy link (every role, the full and easy views; no
  // button on the row), copying its page (a symptom, with no page, its day), as
  // absolute URLs; "Link copied" is a polite status, and where the clipboard
  // fails a dialog shows the link to copy by hand.

  const hoursAgo = (h: number) => at(new Date(Date.now() - h * 3_600_000));
  const daysAgo = (d: number) => {
    const t = new Date();
    t.setDate(t.getDate() - d);
    t.setHours(10, 0, 0, 0);
    return t;
  };
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const NOTE = fx.note({ occurredAt: hoursAgo(1), text: "Walked to the mailbox" });
  const SYMPTOM = fx.symptom({ occurredAt: at(daysAgo(3)), name: "Sore knee" });
  const fixtures = [NOTE, SYMPTOM];

  const headerOf = (label: string) =>
    [...document.querySelectorAll<HTMLElement>("[data-day-header]")].find(
      (h) => h.querySelector("h3")?.textContent === label,
    );
  const copyButton = (within: Element | null | undefined) =>
    within?.querySelector<HTMLButtonElement>("[data-copy-link] button") ?? null;
  const statusOf = (within: Element | null | undefined) =>
    within?.querySelector("[data-copy-link] [role=status]")?.textContent ?? null;
  const actionsOf = (row: Element | null | undefined) =>
    row?.querySelector<HTMLButtonElement>('button[aria-label^="Actions for"]') ?? null;
  const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
  const noCopyButton = (row: Element | null | undefined) =>
    !row?.querySelector('button[aria-label^="Copy link"]') &&
    !row?.querySelector('a[aria-label^="Copy link"]');
  /** The last ⋯ menu has finished closing, so the next one's items are its own. */
  const menuClosed = () => waitUntil(() => !document.querySelector("[role=menu]"), "the menu closed");
  /** Opens `row`'s ⋯ and taps Copy link. */
  const copyFromMenu = async (row: () => Element | null | undefined) => {
    await userEvent.click(await found(() => actionsOf(row())));
    await userEvent.click(page.getByRole("menuitem", { name: "Copy link" }));
  };

  const own = ["clipboard"] as const;
  const stubClipboard = (value: unknown) =>
    Object.defineProperty(navigator, "clipboard", { value, configurable: true, writable: true });
  const copying = () => {
    const copied: string[] = [];
    stubClipboard({ writeText: (t: string) => (copied.push(t), Promise.resolve()) });
    return copied;
  };
  afterEach(() => {
    for (const key of own) delete (navigator as unknown as Record<string, unknown>)[key];
  });

  describe("copy link", () => {
    test("a day header has no copy-link button; a failing clipboard shows an entry's link to copy by hand", async () => {
      const device = await openTimeline({ fixtures });
      await waitUntil(() => rows().length === 2, "two rows");
      for (const header of document.querySelectorAll("[data-day-header]")) {
        expect(copyButton(header)).toBeNull();
        expect(header.querySelector('[aria-label^="Copy link"]')).toBeNull();
      }
      expect(headerOf("Today")).toBeTruthy();
      expect(device.location()).toBe(TIMELINE_URL);

      // A clipboard that rejects shows the entry's link to copy by hand.
      stubClipboard({ writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) });
      await copyFromMenu(() => rowWith("Walked to the mailbox"));
      const dialog = await found(() => document.querySelector<HTMLDialogElement>("dialog[open]"));
      const field = dialog.querySelector<HTMLInputElement>("[data-copy-link-url]");
      expect(field?.value).toBe(`${location.origin}/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`);
      expect(statusOf(rowWith("Walked to the mailbox"))).toBe("");
      await userEvent.click(
        await found(() => [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Done")),
      );
      await waitUntil(() => !document.querySelector("dialog[open]"), "the dialog closed");
    });

    test("an entry has no copy-link button; a reader's ⋯ Copy link copies its page, a symptom's its day, on rows and cards", async () => {
      const copied = copying();
      await openTimeline({ fixtures, role: "viewer" });
      await waitUntil(() => rows().length === 2, "two rows");
      const note = () => rowWith("Walked to the mailbox");
      expect(noCopyButton(note())).toBe(true);
      expect(noCopyButton(rowWith("Sore knee"))).toBe(true);
      await userEvent.click(await found(() => actionsOf(note())));
      await waitUntil(() => menuItems().length > 0, "the menu");
      expect(menuItems()).toEqual(["Print", "Copy link"]);
      await userEvent.click(page.getByRole("menuitem", { name: "Copy link" }));
      await expect.poll(() => statusOf(note())).toBeTruthy();
      expect(copied).toEqual([`${location.origin}/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`]);
      // The tap didn't open the entry under the row's stretched link.
      expect(document.querySelector("h1")?.textContent ?? "").not.toContain("Entry page");
      await menuClosed();

      // A symptom gives a reader a ⋯ with Copy link alone.
      await userEvent.click(await found(() => actionsOf(rowWith("Sore knee"))));
      await waitUntil(() => menuItems().length > 0, "the menu");
      expect(menuItems()).toEqual(["Copy link"]);
      await userEvent.click(page.getByRole("menuitem", { name: "Copy link" }));
      await expect.poll(() => copied.length).toBe(2);
      expect(copied[1]).toBe(
        `${location.origin}${TIMELINE_URL}?day=${dayKeyIn(daysAgo(3).toISOString(), zone())}`,
      );
      await menuClosed();

      await setView("Full");
      await waitUntil(() => !!actionsOf(note()), "the card's menu");
      expect(noCopyButton(note())).toBe(true);
      await copyFromMenu(note);
      await expect.poll(() => copied.length).toBe(3);
      expect(copied[2]).toBe(copied[0]);
    });

    test("in the easy view, a writer's ⋯ has Copy link and no row button", async () => {
      const copied = copying();
      chooseEasyMode();
      await openTimeline({ fixtures });
      const note = () =>
        [...document.querySelectorAll("[data-easy-list] li")].find((li) =>
          li.textContent?.includes("Walked to the mailbox"),
        );
      await waitUntil(() => !!note(), "the easy view's row");
      expect(noCopyButton(note())).toBe(true);
      await userEvent.click(await found(() => actionsOf(note())));
      await waitUntil(() => menuItems().length > 0, "the menu");
      expect(menuItems()).toContain("Copy link");
      expect(menuItems().at(-1)).toBe("Delete");
      await userEvent.click(page.getByRole("menuitem", { name: "Copy link" }));
      await expect.poll(() => statusOf(note())).toBeTruthy();
      expect(copied).toEqual([`${location.origin}/app/groups/${TEST_GROUP.id}/entries/${NOTE.id}`]);
    });
  });
});

describe("timeline remembered", () => {
  // The tile cache (B-166): the header tiles never pop
  // in. Mounted again in the same session (Back from another page), a Today
  // card row paints what it showed before at once, dimmed with `data-stale`,
  // and the live answer replaces it, whatever it says. A first mount shows a
  // skeleton of the row's own height, so what's below doesn't move; an empty
  // answer collapses it. The same for easy mode's todos and tiles. The store's
  // keys and clearing are remembered.test.ts's and index.test.ts's.

  /** Stands in for any other page: a link back to the timeline. */
  function Elsewhere() {
    return (
      <main>
        <h1>Elsewhere</h1>
        <Link to={TIMELINE_URL}>Back to the timeline</Link>
      </main>
    );
  }

  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/timeline", module: timeline },
    { path: "/app/groups/:groupId/todos", module: { default: Elsewhere } },
  ];

  const LATE = medicationPass({ name: "Late", time: clockAt(-65), sortOrder: 0 });
  const SA = fx.medication({
    name: "Sa",
    strength: "5 mg",
    schedule: { type: "scheduled", slots: [{ passId: LATE.id }] },
  });

  const day = (n: number) => addDays(localDate(new Date(), TEST_TIME_ZONE), n);

  /** What a tile looked like at one moment: absent, a skeleton, or there (dimmed or not) with its text. */
  type Seen = "none" | "skeleton" | { stale: boolean; text: string };

  const seen = (selector: string, skeleton: string, words?: string): Seen => {
    if (
      document.querySelector(
        `main [data-today-skeleton="${skeleton}"], main [data-easy-skeleton="${skeleton}"]`,
      )
    )
      return "skeleton";
    const el = document.querySelector<HTMLElement>(`main ${selector}`);
    if (!el) return "none";
    const text = words ? el.querySelector(words)?.textContent : el.textContent;
    return { stale: !!el.closest("[data-stale]"), text: text ?? "" };
  };

  /** Every state the page passed through from now on (each DOM change, as committed), until `stop()`. */
  const watchPage = <T,>(read: () => T) => {
    const states: T[] = [read()];
    const observer = new MutationObserver(() => states.push(read()));
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    return {
      states,
      stop: () => {
        observer.takeRecords();
        observer.disconnect();
        states.push(read());
      },
    };
  };

  const TODOS = '[data-today-row="todos"]';
  const MEDS = '[data-today-row="medications"]';
  const todoStrip = () => seen(TODOS, "todos", "[data-todo]");
  // The entry list's top, below the card (and the search and chips row): it
  // moves only when the card's height does.
  const listTop = () =>
    document.querySelector("main ol") &&
    (document.querySelector('main section[aria-labelledby="timeline-heading"]')?.getBoundingClientRect()
      .top ??
      null);

  describe("the header tiles remember", () => {
    // A pass overdue at 10:00 on the fixed clock.
    beforeEach(() => {
      fixClock(CLOCK);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    test("mounted again in the session, a row paints its last answer at once, dimmed, then the live one, even when it differs", async () => {
      const device = await renderWithDevice({
        route: ROUTES,
        url: TIMELINE_URL,
        fixtures: [fx.note({ text: "A day" }), todo({ title: "Call the pharmacy", dueOn: day(-2) })],
      });
      await waitUntil(() => typeof todoStrip() === "object", "the todo strip");
      expect(todoStrip()).toEqual({ stale: false, text: "Overdue: Call the pharmacy" });

      // Away to another page, where the answer changes (another device's todo arrives).
      // The card starts collapsed: open it to reach See all.
      await userEvent.click(
        await found(() => document.querySelector<HTMLElement>("main [data-today-toggle]")),
      );
      await userEvent.click(
        await found(() => document.querySelector<HTMLElement>('[data-today-row="todos"] a[data-see-all]')),
      );
      await waitUntil(() => !!document.querySelector("h1")?.textContent?.includes("Elsewhere"));
      await device.sync([todo({ title: "Refill the pill box", dueOn: day(-3) })]);

      const page = watchPage(todoStrip);
      await userEvent.click(await found(() => document.querySelector<HTMLElement>("main a")));
      await waitUntil(() => {
        const s = todoStrip();
        return typeof s === "object" && !s.stale && s.text.includes("Refill");
      }, "the live answer");
      page.stop();
      // Opened before, the card is collapsed again on this mount.
      expect(document.querySelector("main [data-today-toggle]")?.getAttribute("aria-expanded")).toBe("false");

      const shown = page.states.filter((s) => s !== "none");
      // Never a skeleton: the remembered answer, dimmed, came first.
      expect(shown).not.toContain("skeleton");
      expect(shown[0]).toEqual({ stale: true, text: "Overdue: Call the pharmacy" });
      expect(shown.at(-1)).toEqual({ stale: false, text: "Overdue: Refill the pill box · +1 more" });
    });

    test("a first mount holds each row's height with a skeleton, so what's below them doesn't move when they answer", async () => {
      const page = watchPage(() => ({ meds: seen(MEDS, "medications"), todos: todoStrip(), top: listTop() }));
      await renderWithDevice({
        route: ROUTES,
        url: TIMELINE_URL,
        role: "caretaker",
        fixtures: [
          fx.note({ text: "A day" }),
          LATE,
          SA,
          todo({ title: "Call the pharmacy", dueOn: day(-2) }),
        ],
      });
      await waitUntil(
        () => typeof seen(MEDS, "medications") === "object" && typeof todoStrip() === "object",
        "both strips",
      );
      page.stop();

      const withList = page.states.filter((s) => s.top !== null);
      // The list's first paint had both skeletons above it.
      expect(withList[0]).toMatchObject({ meds: "skeleton", todos: "skeleton" });
      expect(withList.at(-1)).toMatchObject({ meds: { stale: false }, todos: { stale: false } });
      // And its top never moved.
      expect(new Set(withList.map((s) => s.top)).size).toBe(1);
    });

    test("an empty answer collapses the row's skeleton (and the card, with nothing else in it)", async () => {
      const page = watchPage(() => ({ meds: seen(MEDS, "medications"), todos: todoStrip(), top: listTop() }));
      await renderWithDevice({
        route: ROUTES,
        url: TIMELINE_URL,
        fixtures: [fx.note({ text: "A day" }), todo({ title: "Fax the form", dueOn: day(3) })],
      });
      await waitUntil(
        () => listTop() !== null && seen(MEDS, "medications") === "none" && todoStrip() === "none",
        "the skeletons to go",
      );
      page.stop();
      const withList = page.states.filter((s) => s.top !== null);
      expect(withList[0]).toMatchObject({ meds: "skeleton", todos: "skeleton" });
      // Collapsed once, never a strip.
      expect(page.states.some((s) => typeof s.meds === "object" || typeof s.todos === "object")).toBe(false);
    });
  });

  describe("easy mode's tiles remember", () => {
    const EASY: Fixture[] = [
      fx.member({ userId: TEST_USER.id, role: "owner" }),
      fx.note({ occurredAt: at(new Date(Date.now() - 10 * 60_000)), text: "Slept well after lunch" }),
      todo({ title: "Water the plants", dueOn: day(-1), assigneeId: TEST_USER.id }),
    ];
    const todos = () => seen("[data-easy-todos]", "todos");
    const tiles = () => seen("[data-easy-tiles]", "tiles");
    beforeEach(chooseEasyMode);

    test("skeletons on a first mount; mounted again, the todos card and tiles paint dimmed, then fresh", async () => {
      const first = watchPage(() => ({ todos: todos(), tiles: tiles() }));
      const device = await renderWithDevice({ route: ROUTES, url: TIMELINE_URL, role: null, fixtures: EASY });
      await waitUntil(
        () => typeof todos() === "object" && typeof tiles() === "object",
        "the todos card and tiles",
      );
      first.stop();
      expect(first.states.find((s) => s.todos !== "none")).toMatchObject({ todos: "skeleton" });
      expect(first.states.find((s) => s.tiles !== "none")).toMatchObject({ tiles: "skeleton" });
      expect(todos()).toMatchObject({ stale: false });
      expect(tiles()).toMatchObject({ stale: false });

      await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-easy-todos-all]")));
      await waitUntil(() => !!document.querySelector("h1")?.textContent?.includes("Elsewhere"));
      const again = watchPage(() => ({ todos: todos(), tiles: tiles() }));
      await userEvent.click(await found(() => document.querySelector<HTMLElement>("main a")));
      await waitUntil(() => {
        const [t, l] = [todos(), tiles()];
        return typeof t === "object" && !t.stale && typeof l === "object" && !l.stale;
      }, "the live answers");
      await device.settle();
      again.stop();

      const shown = again.states.filter((s) => s.todos !== "none");
      expect(shown.some((s) => s.todos === "skeleton" || s.tiles === "skeleton")).toBe(false);
      expect(shown[0]).toMatchObject({ todos: { stale: true }, tiles: { stale: true } });
      expect(shown.at(-1)).toMatchObject({ todos: { stale: false }, tiles: { stale: false } });
    });
  });
});

describe("timeline sideways", () => {
  // B-1381: at phone widths the timeline never scrolls sideways. A repeating
  // event or todo with a long title in the Today card (collapsed, as every load
  // starts) used to widen the page: its "Repeats" for screen readers escaped the
  // line that cuts the title off. The day headings' bands still reach the window's edges.

  const LONG = "Senior center exercise class with the whole Thursday morning walking group by the lake";
  const UNBROKEN = "Pneumonoultramicroscopicsilicovolcanoconiosis".repeat(4);
  const tomorrow = () => new Date(Date.now() + 24 * 3_600_000).toISOString();
  const WIDTHS = [320, 360, 375, 402, 430];

  const visits = series({ title: LONG });
  const nextVisit = (title: string) =>
    fx.event({ title, occurredAt: tomorrow(), seriesId: visits.id, seriesDay: tomorrow().slice(0, 10) });
  const dueTodo = (title: string) =>
    todo({ title, dueOn: "2027-06-08", repeatRule: "FREQ=DAILY;INTERVAL=1" });
  const provider = fx.provider({ name: UNBROKEN });
  const event = fx.event({ title: UNBROKEN, occurredAt: at(), text: UNBROKEN });
  const UNBROKEN_ROWS: Fixture[] = [
    fx.person({ name: UNBROKEN, role: "caretaker" }),
    provider,
    event,
    fx.link(event.id, provider.id),
    fx.note({ occurredAt: at(), text: `https://example.com/${UNBROKEN}` }),
    fx.symptom({ name: UNBROKEN, occurredAt: at(), severity: 3 }),
  ];

  const mark = (row: string) =>
    document.querySelector<HTMLElement>(`[data-today-row="${row}"] [data-repeat-mark] .sr-only`);

  /** Each width's sideways room (0: none), and where a scroll to the right ends up. */
  const sideways = async () => {
    const result: Record<number, [number, number]> = {};
    const root = document.documentElement;
    for (const width of WIDTHS) {
      await page.viewport(width, 874);
      await frames();
      window.scrollTo(600, window.scrollY);
      result[width] = [root.scrollWidth - root.clientWidth, window.scrollX];
      window.scrollTo(0, window.scrollY);
    }
    return result;
  };
  const NONE = Object.fromEntries(WIDTHS.map((width) => [width, [0, 0]]));

  afterEach(async () => {
    window.scrollTo(0, 0);
    await page.viewport(420, 900);
  });

  describe("no sideways scroll at phone widths", () => {
    // A long title there: the next test's card.
    test.each([["an unbroken title", UNBROKEN]])(
      "the next visit of a repeating event and a repeating todo, each with %s, in the Today card",
      async (_, title) => {
        const device = await openTimeline({
          fixtures: [...world(6), visits, nextVisit(title), dueTodo(title)],
          frame: true,
        });
        // The card is there with both marks, still read to a screen reader.
        await found(() => mark("appointment"));
        await found(() => mark("todos"));
        await device.settle();
        expect(await sideways()).toEqual(NONE);
      },
    );

    test("Condensed and Full: wrapped rows, long names and unbroken text", async () => {
      const device = await openTimeline({
        fixtures: [...world(6), ...UNBROKEN_ROWS, visits, nextVisit(LONG), dueTodo(LONG)],
        frame: true,
      });
      await waitUntil(() => rows().length > 0, "the rows");
      for (const to of ["Condensed", "Full"] as const) {
        // Each view starts at the phone width the first one did.
        await page.viewport(420, 900);
        window.scrollTo(0, 0);
        await setView(to);
        await found(() => mark("appointment"));
        await device.settle();
        expect(await sideways()).toEqual(NONE);
      }
    });
  });

  const devtools = () =>
    cdp() as unknown as { send: (method: string, params: object) => Promise<{ data: string }> };

  /** The colour painted at points of this window, read from a capture of the tab (its frame sits inside, perhaps scaled). */
  const pixels = async (points: [number, number][]) => {
    const frame = window.frameElement?.getBoundingClientRect();
    if (!frame) throw new Error("no test frame");
    const { data } = await devtools().send("Page.captureScreenshot", { format: "png" });
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const scale = image.width / window.parent.innerWidth;
    const zoom = frame.width / window.innerWidth;
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    if (!context) throw new Error("no 2d canvas");
    context.drawImage(image, 0, 0);
    return points.map(([x, y]) => {
      const at = [(frame.left + x * zoom) * scale, (frame.top + y * zoom) * scale] as const;
      return [...context.getImageData(Math.floor(at[0]), Math.floor(at[1]), 1, 1).data].slice(0, 3).join(",");
    });
  };

  test("a day's heading sticks under the header, and its band paints to both edges of the window", async () => {
    await page.viewport(402, 874);
    await openTimeline({ fixtures: world(60), frame: true });
    await waitUntil(() => rows().length > 20, "the rows");
    const headings = () => [...document.querySelectorAll<HTMLElement>("[data-day-header]")];
    // A page colour the band isn't, so the band shows against it.
    document.body.style.backgroundColor = "rgb(255, 0, 0)";
    try {
      const second = await found(() => headings()[1]);
      window.scrollTo(0, second.getBoundingClientRect().top + window.scrollY + 40);
      const header = await found(() => document.querySelector("[data-app-header]"));
      await waitUntil(
        () => Math.abs(second.getBoundingClientRect().top - header.getBoundingClientRect().bottom) < 1.5,
        "the heading to stick",
      );
      const band = second.getBoundingClientRect();
      const middle = band.top + band.height / 2;
      const below = band.bottom + 4;
      const right = document.documentElement.clientWidth - 2;
      const [bandLeft, bandRight, pageLeft, pageRight] = await pixels([
        [1, middle],
        [right, middle],
        [1, below],
        [right, below],
      ]);
      expect([pageLeft, pageRight]).toEqual(["255,0,0", "255,0,0"]);
      expect(bandLeft).not.toBe("255,0,0");
      expect(bandRight).toBe(bandLeft);
    } finally {
      document.body.style.backgroundColor = "";
    }
  });
});
