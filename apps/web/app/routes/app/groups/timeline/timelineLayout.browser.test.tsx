import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { at, fx, newId, TEST_USER } from "../../../../../test/fixtures";
import { found, stopsMoving, TEST_NOW, waitUntil } from "../../../../../test/found";
import { cacheSettings } from "~/lib/app-shell/me";
import { applyLanguage } from "~/lib/i18n/language";
import {
  chooseAuthorAvatars,
  authorOf,
  button,
  frames,
  LONG_TEXT,
  openOf,
  openTimeline,
  rowOf,
  rows,
  setView,
  tapAt,
  TIMELINE_URL,
  view,
  world,
} from "./timelineWorld";

// The timeline's layout and taps on the test device (from phase2.mjs: the
// first screen, row taps by role, More and Less, the ⋯ menu, day headings,
// the wide layout and the author tooltip), in real Chromium with the app's
// stylesheet, at the widths phase2 used: behaviour, not pixels or classes.
// What a row opens per kind and role is entryOpen.test.ts's; the ⋯ items
// entryActionItems.test.ts's; sheets' and confirms' size by width the
// probe's (ui/inScreens.browser.test.tsx); the Live now banner
// timelineStrips.browser.test.tsx's.

const width = async (w: number) => {
  await page.viewport(w, 900);
  await frames();
};
const noHorizontalScroll = () => document.documentElement.scrollWidth <= document.documentElement.clientWidth;
const ready = () => waitUntil(() => rows().length > 0, "rows");
const dialog = () => document.querySelector<HTMLElement>("[role=dialog]");
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const actionsOf = (li: Element) => li.querySelector<HTMLButtonElement>('button[aria-label^="Actions"]')!;
/** The author chip is the row's last part, after the ⋯ menu, and is still the author filter. */
const expectAuthorChipLast = (li: Element) => {
  const aside = li.querySelector<HTMLElement>(":scope > [data-entry-aside]")!;
  const menu = aside.querySelector<HTMLElement>('button[aria-label^="Actions"]')!;
  const end = li.querySelector<HTMLElement>(":scope > [data-row-end]")!;
  const chip = end.querySelector<HTMLElement>("a[data-author]")!;
  expect(menu.compareDocumentPosition(chip)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(li.lastElementChild).toBe(end);
  expect(chip.getAttribute("aria-label")).toMatch(/^Show only .+'s entries$/);
};

// The rows' author avatars on (unset, they're off): these tests read them.
beforeEach(() => chooseAuthorAvatars());

describe("the first screen and row taps", () => {
  test("the first entry above the fold, one page of 30, the newest day named Today or Yesterday in the browser's zone; writer, rows: the author chip is the row's last column; a note's open link is named and Enter opens it; an event's tap opens its page; a symptom its edit sheet; Escape closes it; More and Less toggle long text without opening it; ⋯ on a note is Manage tags, Print, Copy link and Delete; on cards a note opens its page and a vital's reading its edit sheet; the view toggle: cards, and the choice comes back on the next visit", async () => {
    const device = await openTimeline();
    await ready();
    expect(rows()[0]?.getBoundingClientRect().top).toBeLessThan(900);
    expect(noHorizontalScroll()).toBe(true);
    expect(rows().length).toBe(30);
    const key = (daysAgo: number) => {
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      return d.toLocaleDateString("en-CA");
    };
    const newest = document.querySelector("section h3")!;
    const day = newest.id.replace("day-", "");
    expect(day === key(0) ? newest.textContent : day === key(1) ? newest.textContent : "?").toBe(
      day === key(0) ? "Today" : "Yesterday",
    );
    expect(view()).toBe("rows");
    expectAuthorChipLast(rowOf("Note")!);
    const link = rowOf("Note")!.querySelector<HTMLAnchorElement>("a")!;
    expect(link.getAttribute("aria-label")).toMatch(/^Open .+ at /);
    link.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await ready();
    await tapAt(() => rowOf("Event")?.querySelector("p"));
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await ready();
    await tapAt(() => rowOf("Symptom")?.querySelector("p"));
    await waitUntil(() => !!dialog()?.textContent?.includes("Edit symptom"), "the edit sheet");
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !dialog(), "the sheet to close");
    expect(device.location()).toBe(TIMELINE_URL);
    await waitUntil(() => !!button("More"), "More");
    await userEvent.click(await found(() => button("More")));
    await waitUntil(() => !!button("Less"));
    expect(device.location()).toBe(TIMELINE_URL);
    await userEvent.click(await found(() => button("Less")));
    await waitUntil(() => !button("Less"));
    expect(device.location()).toBe(TIMELINE_URL);

    await userEvent.click(await found(() => actionsOf(rowOf("Note")!)));
    await waitUntil(() => menuItems().length > 0, "the menu");
    expect(menuItems()).toEqual(["Manage tags", "Print", "Copy link", "Delete"]);
    expect(device.location()).toBe(TIMELINE_URL);
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector("[role=menu]"));

    await setView("Full");
    await tapAt(() => rowOf("Note")?.querySelector("p"));
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await ready();
    await tapAt(() => rowOf("Vitals")?.querySelector("li"));
    await waitUntil(() => !!dialog()?.textContent?.includes("Edit vitals"), "the vitals sheet");
    await device.screen.unmount();
    // The next visit reads the device's settings copy (lib/app-shell/me.ts): no server needed.
    await openTimeline();
    await waitUntil(() => view() === "cards", "cards on the next visit");
  });

  test("viewer: a symptom does nothing and its ⋯ is Copy link; a note's is Print and Copy link; the author chip is still the filter", async () => {
    const device = await openTimeline({ role: "viewer" });
    await ready();
    expectAuthorChipLast(rowOf("Note")!);
    expect(openOf(await found(() => rowOf("Symptom")))).toBeNull();
    await tapAt(() => rowOf("Symptom")?.querySelector("p"));
    await device.settle();
    expect(dialog()).toBeNull();
    expect(device.location()).toBe(TIMELINE_URL);
    await userEvent.click(await found(() => actionsOf(rowOf("Symptom")!)));
    await waitUntil(() => menuItems().length > 0, "the symptom's menu");
    expect(menuItems()).toEqual(["Copy link"]);
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector("[role=menu]"));
    await stopsMoving(() => actionsOf(rowOf("Note")!));
    await userEvent.click(await found(() => actionsOf(rowOf("Note")!)));
    await waitUntil(() => menuItems().length > 0, "the menu");
    expect(menuItems()).toEqual(["Print", "Copy link"]);
    await userEvent.keyboard("{Escape}");
  });
});

describe("the wide layout and day headings", () => {
  test("1280: the day heading spans the list and sticks; a day heading stays stuck to the top while scrolling, with no row control above it; rows and cards at 1024, 1280 and 1536, and back at 420: nothing scrolls sideways", async () => {
    await openTimeline({ width: 1280, fixtures: world(60) });
    await ready();
    const box = (el: Element) => el.getBoundingClientRect();
    for (const ol of document.querySelectorAll("section > ol")) {
      const [h, list] = [box(ol.parentElement!.querySelector("[data-day-header]")!), box(ol)];
      expect(h.left <= list.left && h.right >= list.right).toBe(true);
    }
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const day = [...document.querySelectorAll("section > ol")]
      .map((ol) => ol.parentElement!)
      .find(
        (s) =>
          s.getBoundingClientRect().height > 120 &&
          s.getBoundingClientRect().top + window.scrollY + 30 <= max,
      )!;
    window.scrollTo(0, day.getBoundingClientRect().top + window.scrollY + 30);
    await frames();
    const h = day.querySelector("[data-day-header]")!.getBoundingClientRect();
    expect(Math.abs(h.top)).toBeLessThan(1);
    expect(h.top - day.getBoundingClientRect().top).toBeGreaterThan(20);

    window.scrollTo(0, 0);
    await width(420);
    const probe = () => {
      const hs = [...document.querySelectorAll("section [data-day-header]")].map((h) => ({
        h,
        r: h.getBoundingClientRect(),
        s: h.parentElement!.getBoundingClientRect(),
      }));
      const held = hs.find(({ r, s }) => r.top - s.top > 1 && r.bottom > 0);
      const arriving = hs.some(({ r }) => r.top >= 0 && r.top < 60);
      if (!held) return { held: null, arriving, through: [] as string[], top: NaN };
      const { h, r } = held;
      const top = Math.max(r.top, 0);
      const xs = [r.left + 12, r.left + r.width / 2, r.right - 20, r.right - 4];
      const ys = r.bottom - top < 6 ? [] : [top + 2, (top + r.bottom) / 2, r.bottom - 2];
      const through = xs
        .flatMap((x) => ys.map((y) => document.elementFromPoint(x, y)))
        .filter((el) => el && !h.contains(el))
        .map((el) => `${el!.tagName}.${el!.className}`);
      return { held: h.querySelector("h3")!.textContent, arriving, through, top: r.top };
    };
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const seen = new Set<string>();
    const gaps: number[] = [];
    const above: string[] = [];
    let atTop = 0;
    for (let y = 500; y < Math.min(end, 6000); y += 130) {
      window.scrollTo(0, y);
      await frames();
      const at = probe();
      if (at.held) seen.add(at.held);
      if (at.held && Math.abs(at.top) < 1) atTop += 1;
      if (!at.held && !at.arriving) gaps.push(y);
      above.push(...at.through);
    }
    expect({ gaps, many: atTop > 3, days: seen.size > 1 }).toEqual({ gaps: [], many: true, days: true });
    expect(above).toEqual([]);
    window.scrollTo(0, 0);
    await width(1280);

    for (const to of ["Condensed", "Full"] as const) {
      if (to === "Full") await setView("Full");
      for (const w of [1024, 1280, 1536, 420]) {
        await width(w);
        expect({ to, w, scroll: noHorizontalScroll() }).toEqual({ to, w, scroll: true });
      }
    }
  });
});

describe("a row's time", () => {
  test("at 1280 an entry's, a long note's and a round's end together at the text's edge, clear of the ⋯; at 420 at the text column's end", async () => {
    const ago = (m: number) => at(new Date(TEST_NOW - m * 60_000));
    const pills = fx.medication({ name: "Lisinopril" });
    const passLogId = newId();
    await openTimeline({
      width: 1280,
      fixtures: [
        pills,
        fx.note({ occurredAt: ago(1), text: "Nap" }),
        fx.note({ occurredAt: ago(2), text: `${LONG_TEXT} ${LONG_TEXT}` }),
        fx.dose({
          medicationId: pills.id,
          occurredAt: ago(3),
          details: JSON.stringify({ medicationId: pills.id, status: "given", passLogId }),
        }),
      ],
    });
    await waitUntil(() => rows().length === 3, "the rows");
    const right = (el: Element) => Math.round(el.getBoundingClientRect().right);
    const times = () => rows().map((li) => right(li.querySelector("time")!));
    const text = () => rows()[1]!.querySelector("p")!;
    const lineEnds = () => {
      const range = document.createRange();
      range.selectNodeContents(text());
      return [...range.getClientRects()].map((r) => Math.floor(r.right));
    };

    expect(new Set(times()).size).toBe(1);
    const end = Math.max(...times());
    for (const li of rows()) expect(right(li) - end, "well inside the row").toBeGreaterThan(100);
    expect(Math.max(...lineEnds())).toBeLessThanOrEqual(end);

    await width(420);
    expect(new Set(times()).size).toBe(1);
    const columns = rows().map((li) => right(li.querySelector("time")!.closest("li > div")!));
    expect(times()).toEqual(columns);
  });
});

describe("a narrow phone", () => {
  afterEach(() => applyLanguage("en"));

  test("320: long readings keep number and unit together, clear of the time and the ⋯, in both looks and in Spanish; 375: the time is beside them", async () => {
    cacheSettings(TEST_USER.id, {
      authorAvatars: "show",
      units: { temperature: "f", weight: "lb", glucose: "mmol/L", volume: "fl oz", energy: "kJ" },
    });
    const ago = (m: number) => at(new Date(TEST_NOW - m * 60_000));
    const pressure = { type: "bloodPressure", systolic: 188, diastolic: 112 } as const;
    const glucose = { type: "bloodGlucose", value: 412 } as const;
    const pulse = { type: "heartRate", value: 128 } as const;
    await openTimeline({
      width: 320,
      fixtures: [
        fx.vital({ occurredAt: ago(1), readings: [pressure, pulse] }),
        fx.vital({ occurredAt: ago(2), readings: [glucose] }),
        fx.vital({ occurredAt: ago(3), readings: [pulse, pressure, glucose] }),
        fx.vital({ occurredAt: ago(4), readings: [{ type: "urineOutput", value: null }] }),
        fx.nutrition({ occurredAt: ago(5), food: { item: "food", portion: "half", energy: 900 } }),
      ],
    });
    await waitUntil(() => rows().length === 5, "the rows");

    const box = (el: Element) => el.getBoundingClientRect();
    const meet = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    /** How many lines a stretch of a reading's text takes, from `start`. */
    const linesFrom = (reading: Element, start: number) => {
      const text = document.createRange();
      text.setStart(reading.firstChild!, start);
      text.setEndAfter(reading.lastChild!);
      return new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size;
    };
    /** Each reading that parts its number from its unit, meets the time or runs under the ⋯, by its row's text. */
    const faults = () =>
      rows().flatMap((li) => {
        const [time, menu] = [
          box(li.querySelector("time")!),
          box(li.querySelector("[data-entry-aside] button")!),
        ];
        return [...li.querySelectorAll("ul > li")].flatMap((reading) => {
          const text = document.createRange();
          text.selectNodeContents(reading);
          const value = text.getBoundingClientRect();
          // "188/112 mmHg" in "BP 188/112 mmHg"; a reading with no number, all of it.
          const amount = Math.max(0, reading.textContent.search(/\S*\d\S*\s\S+$/));
          const fine = linesFrom(reading, amount) === 1 && !meet(value, time) && value.right <= menu.left;
          return fine ? [] : [`${reading.textContent} in ${li.textContent}`];
        });
      });
    const readings = () => document.querySelectorAll("ol > li ul > li").length;
    const check = async (where: string) => {
      await width(320);
      expect(readings(), where).toBe(8);
      expect(faults(), where).toEqual([]);
      expect(noHorizontalScroll(), where).toBe(true);
      await width(375);
      expect(faults(), `${where}, 375`).toEqual([]);
      for (const li of rows().filter((row) => row.querySelector("div.flex ul"))) {
        const [first, time] = [box(li.querySelector("ul > li")!), box(li.querySelector("time")!)];
        expect(Math.abs(first.bottom - time.bottom), where).toBeLessThan(12);
      }
    };
    await check("Condensed");
    await setView("Full");
    await check("Full");
    await applyLanguage("es");
    await waitUntil(() => !!document.querySelector("ol")?.textContent?.includes("PA 188/112"), "Spanish");
    await check("Spanish");
  });
});

describe("the author tooltip", () => {
  const TIP = () => document.querySelector<HTMLElement>('[role="tooltip"]');
  const firstLink = () =>
    document.querySelector<HTMLAnchorElement>("section > ol > li:not([data-marker]) a[data-author]")!;

  test("hover shows the avatar and full name as the link's description, above the sticky heading; moving away hides it; the keyboard shows and hides it too; a touch tap filters by the author, and shows no tooltip", async () => {
    const device = await openTimeline({ width: 1280 });
    await ready();
    const link = firstLink();
    const name = link.getAttribute("aria-label")!.replace(/^Show only (.+)'s entries$/, "$1");
    expect([link, ...link.querySelectorAll("*")].filter((el) => el.hasAttribute("title")).length).toBe(0);
    expect(link.getAttribute("aria-describedby")).toBeNull();
    // A pointer press first: after keys (an earlier test's), React Aria shows tooltips on hover only once the pointer is used again.
    await userEvent.click(await found(() => document.querySelector("section h3")));
    // What loads after the rows can still push the list down: hover once the link has stopped moving.
    await stopsMoving(() => link);
    // The avatar at the row's bottom right: scroll it a little under its day's stuck header, so the tooltip
    // opens over it. Close enough that the tooltip reaches the header, far enough that it fits above the
    // avatar (its 6px offset and the viewport's 12px padding): with less room it rightly flips below.
    const day = link.closest("section")!;
    const header = day.querySelector<HTMLElement>("[data-day-header]")!;
    const stuckBottom =
      (parseFloat(getComputedStyle(header).top) || 0) + header.getBoundingClientRect().height;
    window.scrollTo(0, link.getBoundingClientRect().top + scrollY - stuckBottom - 24);
    await frames();
    await userEvent.hover(link);
    await waitUntil(() => !!TIP(), "the tooltip");
    const t = TIP()!;
    const r = t.getBoundingClientRect();
    const h = day.querySelector("[data-day-header]")!.getBoundingClientRect();
    expect(t.textContent?.trim().endsWith(name)).toBe(true);
    expect(t.querySelector('[aria-hidden="true"]')).toBeTruthy();
    expect((link.getAttribute("aria-describedby") ?? "").split(" ")).toContain(t.id);
    expect(link.getAttribute("aria-label")).toBe(`Show only ${name}'s entries`);
    expect(r.bottom > h.top && r.top < h.bottom).toBe(true);
    expect(t.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))).toBe(true);
    expect(t.closest("ol")).toBeNull();
    await userEvent.unhover(link);
    await waitUntil(() => !TIP(), "the tooltip to hide");

    // Keyboard: Tab reaches the initials and shows it; Escape hides it, keeping focus and the URL; Tab away hides it.
    const fromIcon = async () => {
      link
        .closest("li")!
        .querySelector<HTMLElement>('a[aria-label^="Show only"]:not([data-author])')!
        .focus();
      // Past More (when clamped), the copy link and the ⋯ menu, in reading order.
      for (let i = 0; i < 4 && document.activeElement !== link; i++) await userEvent.keyboard("{Tab}");
      expect(document.activeElement).toBe(link);
    };
    await fromIcon();
    await waitUntil(() => !!TIP(), "the tooltip");
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !TIP(), "Escape to hide it");
    expect(document.activeElement).toBe(link);
    expect(device.location()).toBe(TIMELINE_URL);
    await fromIcon();
    await waitUntil(() => !!TIP(), "the tooltip again");
    await userEvent.keyboard("{Tab}");
    await waitUntil(() => !TIP(), "Tab away to hide it");

    // A touch tap filters by the author, and shows no tooltip.
    const id = authorOf(link.closest("li")!).dataset.author;
    let seen = false;
    const watch = new MutationObserver(() => (seen ||= !!TIP()));
    watch.observe(document.body, { childList: true, subtree: true });
    const touch = { pointerType: "touch", bubbles: true, isPrimary: true, pointerId: 7 } as const;
    for (const type of ["pointerover", "pointerenter", "pointerdown", "pointerup"])
      link.dispatchEvent(new PointerEvent(type, touch));
    link.click();
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${id}`);
    // eslint-disable-next-line caretook/no-fixed-sleep -- past the tooltip's 500 ms hover delay: a touch tap shows none
    await new Promise((r) => setTimeout(r, 800));
    watch.disconnect();
    expect(seen).toBe(false);
  });
});
