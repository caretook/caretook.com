import type { DeviceOptions, DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { TIPS_FOCUSES } from "~/lib/assistant/quickEntryTips";
import { renderInRouter, renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found, stopsMoving, waitUntil } from "../../../test/found";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { Sheet } from "../ui";
import { DICTATION_HINT } from "./QuickEntryBox";
import { QUICK_TIPS } from "./QuickEntryHelpRow";
import { TryJot } from "./TryJot";

// The quick entry sheet's help: the ? button that is its title, the tips
// as wide as the sheet allows, and their line about the keyboard's microphone
// where the device has one.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  PROBE,
];
const KEY = `caretook:quickEntryTips:${TEST_USER.id}`;
const TIPS = "[data-quick-tips-panel]";

const dialog = () => page.getByRole("dialog", { name: "Jot" });
const box = () => page.getByRole("textbox", { name: "What happened?" });
const ask = () => page.getByRole("button", { name: QUICK_TIPS, exact: false });
const tips = () => document.querySelector<HTMLElement>(TIPS);
const sheet = () => found(() => document.querySelector<HTMLElement>("[data-sheet=panel]"));
const focused = () => document.activeElement === box().element();
const rect = (el: Element) => el.getBoundingClientRect();

const openSheet = async (options: Partial<DeviceOptions> = {}) => {
  localStorage.setItem(KEY, JSON.stringify({ seen: 0, dismissed: false }));
  const device = await renderWithDevice({
    route: ROUTES,
    url: PROVIDERS_URL,
    fixtures: [fx.medication({ name: "Metformin" })],
    ...options,
  });
  openQuickEntry();
  await expect.element(dialog()).toBeVisible();
  await waitUntil(focused, "the box to have focus");
  // The sheet focuses the box again a frame after it opens (`focusWhenThere`, asked for before this frame):
  // until then, focus a test puts elsewhere is brought back to the box.
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return device;
};

/** Asked for with ?, or by itself: a real focus, by Tab from the header. */
const SHOWINGS: [string, () => Promise<void>][] = [
  ["asked for", () => userEvent.click(ask())],
  [
    "by itself",
    async () => {
      (dialog().getByRole("button", { name: "Close", exact: true }).element() as HTMLElement).focus();
      await userEvent.tab();
      await waitUntil(focused, "the box to have focus");
    },
  ],
];

/** A phone: a coarse pointer and an Android user agent. */
const phone = () => {
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((q) =>
    q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q),
  );
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8)");
};

class FakeViewport extends EventTarget {
  height = 900;
  offsetTop = 0;
  scale = 1;
}
const ownViewport = Object.getOwnPropertyDescriptor(window, "visualViewport");
/** The keyboard is up: this much of the 900px screen is left. */
const keyboardLeaves = (height: number) => {
  const viewport = new FakeViewport();
  viewport.height = height;
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
};

afterEach(() => {
  closeQuickEntry();
  vi.restoreAllMocks();
  if (ownViewport) Object.defineProperty(window, "visualViewport", ownViewport);
  else delete (window as { visualViewport?: unknown }).visualViewport;
});

describe("the ? in the sheet's header", () => {
  test("the title and its ? are one button: it opens and closes the tips, and the box keeps focus", async () => {
    await openSheet();
    const close = dialog().getByRole("button", { name: "Close", exact: true });
    const title = ask().element();
    const q = rect(title);
    const icon = await found(() => title.querySelector("svg"));
    const text = document.createRange();
    text.selectNodeContents(title);
    text.setEndBefore(icon);
    const t = text.getBoundingClientRect();
    const i = rect(icon);
    const c = rect(close.element());
    expect(i.left - t.right).toBeGreaterThanOrEqual(0);
    expect(i.left - t.right).toBeLessThanOrEqual(6);
    expect(Math.abs((q.top + q.bottom) / 2 - (c.top + c.bottom) / 2)).toBeLessThanOrEqual(1);
    expect(q.bottom).toBeLessThanOrEqual(rect(box().element()).top);
    expect(page.getByRole("button", { name: QUICK_TIPS, exact: false }).elements()).toHaveLength(1);
    expect(document.querySelector("[data-quick-help]")).toBeNull();

    await userEvent.click(ask());
    await expect.element(ask()).toHaveAttribute("aria-expanded", "true");
    const shown = await found(tips);
    expect(focused()).toBe(true);
    expect([...document.querySelectorAll("[data-quick-help]")].every((el) => shown.contains(el))).toBe(true);
    await stopsMoving(() => shown);
    expect(rect(shown).top).toBeGreaterThanOrEqual(rect(title).bottom);
    expect(rect(title).top).toBeGreaterThanOrEqual(rect(await sheet()).top);

    await userEvent.click(ask());
    await expect.poll(tips).toBeNull();
    expect(focused()).toBe(true);
    await expect.element(dialog()).toBeVisible();
  });

  test("closed with the tips open, it opens again with them shut", async () => {
    await openSheet();
    await userEvent.click(ask());
    await found(tips);
    closeQuickEntry();
    await waitUntil(() => !document.querySelector("[role=dialog]"), "the sheet to close");
    openQuickEntry();
    await expect.element(ask()).toHaveAttribute("aria-expanded", "false");
    expect(tips()).toBeNull();
  });

  test("another sheet's header holds only its title and Close", async () => {
    await renderInRouter(
      <Sheet isOpen onOpenChange={() => undefined} title="Other" placement="center">
        <p>Content</p>
      </Sheet>,
    );
    const heading = page.getByRole("heading", { name: "Other" });
    await expect.element(heading).toBeVisible();
    expect([...(heading.element().parentElement?.children ?? [])].map((el) => el.tagName)).toEqual([
      "H2",
      "BUTTON",
    ]);
  });
});

describe("the tips in the sheet", () => {
  test.each([320, 390].flatMap((width) => SHOWINGS.map(([name, show]) => ({ width, name, show }))))(
    "$name at $width px: wider than the box, evenly inside the sheet",
    async ({ width, show }) => {
      const device = await openSheet({ width });
      await show();
      const el = await found(tips);
      await device.settle();
      await stopsMoving(() => document.querySelector("[data-sheet=panel]"));
      const panel = await sheet();
      const inner = rect(el);
      const outer = rect(panel);
      const field = rect(box().element());
      expect(inner.width).toBeGreaterThan(field.width + 40);
      const [left, right] = [inner.left - outer.left, outer.right - inner.right];
      expect(left).toBeGreaterThanOrEqual(4);
      expect(left).toBeLessThanOrEqual(16);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
      // All of it is in view: nothing is cut off, or left for the sheet to scroll to.
      expect(inner.bottom).toBeLessThanOrEqual(outer.bottom);
      for (const e of [el, panel]) expect(e.scrollWidth).toBeLessThanOrEqual(e.clientWidth);
      expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight + 1);
    },
  );

  test.each(SHOWINGS)("%s, with the keyboard up: it scrolls inside itself and shows it", async (_, show) => {
    keyboardLeaves(340);
    const device = await openSheet({ width: 320 });
    await show();
    const el = await found(tips);
    await device.settle();
    const panel = await sheet();
    await stopsMoving(() => panel);
    const scroller = await found(() => el.querySelector<HTMLElement>("[data-scroll-fade]"));
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    // The sign that there's more, until its end; the X stays in place.
    const more = (way: "up" | "down") => el.querySelector<HTMLElement>(`[data-scroll-more=${way}]`);
    const masked = () => getComputedStyle(scroller).maskImage !== "none";
    const x = await found(() => el.querySelector<HTMLElement>("button"));
    await found(() => more("down"));
    expect(more("up")).toBeNull();
    expect(masked()).toBe(true);
    const xTop = rect(x).top;
    // A press on a sign scrolls that way, and the box keeps its focus.
    await userEvent.click(await found(() => more("down")));
    await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
    expect(focused()).toBe(true);
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "instant" });
    await expect.poll(() => more("down")).toBeNull();
    expect(masked()).toBe(true);
    expect(rect(x).top).toBe(xTop);
    const end = scroller.scrollTop;
    await userEvent.click(await found(() => more("up")));
    await expect.poll(() => scroller.scrollTop).toBeLessThan(end);
    expect(focused()).toBe(true);
    scroller.scrollTo({ top: 0, behavior: "instant" });
    await expect.poll(() => more("up")).toBeNull();
    expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight + 1);
    expect(rect(panel).bottom).toBeLessThanOrEqual(340);
    expect(rect(el).bottom).toBeLessThanOrEqual(rect(panel).bottom);
  });

  test("shown by itself, it stays as focus leaves the box, so Close doesn't move under a press", async () => {
    await openSheet();
    await SHOWINGS[1]![1]();
    const el = await found(tips);
    (box().element() as HTMLElement).blur();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(tips()).toBe(el);
    await userEvent.click(dialog().getByRole("button", { name: "Close", exact: true }));
    await waitUntil(() => !document.querySelector("[role=dialog]"), "the sheet to close");
  });
});

describe("the tips' microphone line", () => {
  /** The places on screen that say it: the box's hidden description isn't one. */
  const said = () =>
    [...document.querySelectorAll<HTMLElement>("p")].filter(
      (p) => p.textContent === DICTATION_HINT && !p.classList.contains("sr-only"),
    );

  test("in the sheet it shows on a phone", async () => {
    phone();
    await openSheet();
    expect(said()).toEqual([]);
    await userEvent.click(ask());
    await found(tips);
    expect(said().map((p) => !!p.closest(TIPS))).toEqual([true]);
  });

  test("it isn't there on a desktop", async () => {
    await openSheet();
    await userEvent.click(ask());
    await found(tips);
    expect(said()).toEqual([]);
  });

  test("the large box says it already, so its tips don't", async () => {
    phone();
    localStorage.setItem(KEY, JSON.stringify({ seen: TIPS_FOCUSES, dismissed: false }));
    await renderWithDevice({
      element: <TryJot size="lg" />,
      url: `/app/groups/${TEST_GROUP.id}/x`,
    });
    await userEvent.click(ask());
    await found(tips);
    expect(said().map((p) => !!p.closest(TIPS))).toEqual([false]);
  });

  test("Easy mode says it under the box, so its tips don't", async () => {
    phone();
    localStorage.setItem(KEY, JSON.stringify({ seen: TIPS_FOCUSES, dismissed: false }));
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ easyMode: "easy" }));
    await renderWithDevice({
      route: ROUTES,
      url: TIMELINE_URL,
      role: null,
      frame: true,
      fixtures: [fx.member({ userId: TEST_USER.id, role: "caretaker" })],
    });
    await waitUntil(() => document.querySelector("[data-easy-timeline]"), "the easy view");
    await userEvent.click(ask());
    await found(tips);
    expect(said().map((p) => !!p.closest(TIPS))).toEqual([false]);
  });
});
