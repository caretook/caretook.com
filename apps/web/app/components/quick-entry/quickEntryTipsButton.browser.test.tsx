import type { DeviceOptions, DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { TIPS_FOCUSES } from "~/lib/assistant/quickEntryTips";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { quickEntryExamples } from "./quickEntryCopy";
import { QUICK_TIPS } from "./QuickEntryHelpRow";

// The box's ? button: it opens the quick tips on request, whatever the
// automatic showing's count and dismissal say, and leaves both alone.

const PROVIDERS_URL = `/app/groups/${TEST_GROUP.id}/providers`;
const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  PROBE,
];
const KEY = `caretook:quickEntryTips:${TEST_USER.id}`;
const DISMISSED = { seen: 1, dismissed: true };
const SPENT = { seen: TIPS_FOCUSES, dismissed: false };
const FRESH = { seen: 1, dismissed: false };

const store = (tips: object) => localStorage.setItem(KEY, JSON.stringify(tips));
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const box = () => page.getByRole("textbox", { name: "What happened?" });
const ask = () => page.getByRole("button", { name: QUICK_TIPS, exact: false });
const panel = () => document.querySelector<HTMLElement>("[data-quick-tips-panel]");
const tips = async () => page.elementLocator(await found(panel));
const closeX = async () => (await tips()).getByRole("button", { name: "Close", exact: true });
const hideX = async () => (await tips()).getByRole("button", { name: "Hide these tips for good" });
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const focused = () => document.activeElement === box().element();

const openSheet = async (options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({ route: ROUTES, url: PROVIDERS_URL, ...options });
  openQuickEntry();
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  await waitUntil(focused, "the box to have focus");
  return device;
};

const openTimeline = (options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({ route: ROUTES, url: TIMELINE_URL, ...options });

const expectOpen = async (open: boolean) => {
  await expect.element(ask()).toHaveAttribute("aria-expanded", String(open));
  if (open) await found(panel);
  else expect(panel()).toBeNull();
};

afterEach(() => closeQuickEntry());

describe("the ? button", () => {
  test.each([
    ["after the tips were hidden for good", DISMISSED],
    ["after the focuses are spent", SPENT],
  ])(
    "%s, it opens the tips and closes them; what's stored stays and the field keeps focus",
    async (_, tipsState) => {
      store(tipsState);
      await openSheet();
      await expectOpen(false);
      await userEvent.click(ask());
      await expectOpen(true);
      expect(focused()).toBe(true);
      expect(ask().element().getAttribute("aria-controls")).toBe(panel()?.id);
      await userEvent.click(ask());
      await expectOpen(false);
      expect(focused()).toBe(true);
      await userEvent.click(ask());
      await userEvent.click(await closeX());
      await expectOpen(false);
      expect(focused()).toBe(true);
      expect(stored()).toEqual(tipsState);
      // The sheet is still open: that Close was the panel's.
      await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
    },
  );

  test("with a line typed, the cards and the tips both show, the cards first, none over another", async () => {
    store(DISMISSED);
    await openSheet();
    await userEvent.fill(box(), "bp 130/85");
    await waitUntil(() => cards().length === 1, "the card");
    await userEvent.click(ask());
    await expectOpen(true);
    expect(focused()).toBe(true);
    const tipsTop = (await found(panel)).getBoundingClientRect().top;
    const card = (await found(() => cards()[0])).getBoundingClientRect();
    expect(card.bottom).toBeLessThanOrEqual(tipsTop);
    expect(card.top).toBeLessThan(window.innerHeight);
    expect(ask().element().getBoundingClientRect().bottom).toBeLessThanOrEqual(card.top);
    // Typing on and clearing leave it open.
    await userEvent.fill(box(), "bp 130/85, slept well");
    await waitUntil(() => cards().length === 2, "both cards");
    await userEvent.clear(box());
    await waitUntil(() => cards().length === 0, "no cards");
    await expectOpen(true);
  });

  /** Whether `el` comes before the tips panel in the page, and ends above it. */
  const beforeTips = (el: Element) => {
    const tipsEl = panel();
    if (!tipsEl) return false;
    const follows = el.compareDocumentPosition(tipsEl) & Node.DOCUMENT_POSITION_FOLLOWING;
    return !!follows && el.getBoundingClientRect().bottom <= tipsEl.getBoundingClientRect().top;
  };
  const PHONE = { width: 375, height: 667 };

  describe.each([
    ["in the sheet", () => openSheet(PHONE)],
    ["on the timeline", () => openTimeline(PHONE)],
  ])("on a phone, %s", (_, open) => {
    test.each([
      ["a card and Save", "bp 130/85", () => cards()[0], "Save"],
      ["a command and Go", "go to medications", () => document.querySelector("[data-quick-command]"), "Go"],
    ])(
      "with the tips open, a line that makes %s puts them first, in view, focus in the box",
      async (_, line, made, submit) => {
        store(DISMISSED);
        await open();
        await userEvent.click(ask());
        await expectOpen(true);
        await userEvent.fill(box(), line);
        const first = await found(made);
        const button = page.getByRole("button", { name: submit, exact: true });
        await expect.element(button).toBeVisible();
        await expectOpen(true);
        expect(beforeTips(first)).toBe(true);
        expect(beforeTips(button.element())).toBe(true);
        expect(button.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
        expect(focused()).toBe(true);
      },
    );

    test("with no cards the tips show under the box as before, and ? reopens them", async () => {
      store(DISMISSED);
      await open();
      await userEvent.click(ask());
      await expectOpen(true);
      await userEvent.fill(box(), "bp 130/85");
      await waitUntil(() => cards().length === 1, "the card");
      await userEvent.clear(box());
      await waitUntil(() => cards().length === 0, "no cards");
      await expectOpen(true);
      const tipsEl = await found(panel);
      const below = (el: Element) => el.getBoundingClientRect().bottom <= tipsEl.getBoundingClientRect().top;
      expect(below(box().element())).toBe(true);
      expect(below(ask().element())).toBe(true);
      expect(tipsEl.getBoundingClientRect().top).toBeLessThan(window.innerHeight);
      await userEvent.click(ask());
      await expectOpen(false);
      await userEvent.click(ask());
      await expectOpen(true);
      expect(focused()).toBe(true);
    });
  });

  test("its words are read by screen readers when asked for, and its X says Close", async () => {
    await openSheet({ fixtures: [fx.medication({ name: "Metformin" })] });
    await userEvent.click(ask());
    const el = await tips();
    expect(el.element().closest("[aria-hidden='true']")).toBeNull();
    await expect
      .poll(() =>
        el
          .getByRole("listitem")
          .elements()
          .map((li) => li.textContent),
      )
      .toEqual([...quickEntryExamples({ medications: [{ name: "Metformin" }] })]);
    expect(el.element().querySelector(":scope [aria-hidden='true']:not(svg, [data-scroll-more])")).toBeNull();
    await expect.element(await closeX()).toBeVisible();
    expect((await hideX()).query()).toBeNull();
  });

  test.each([
    ["an empty box takes it", "", "pain 4 left knee"],
    ["a typed line keeps its words and gains it", "bp 130/85,", "bp 130/85, pain 4 left knee"],
  ])("a tapped example fills the box and puts the tips away: %s", async (_, typed, line) => {
    store(DISMISSED);
    await openSheet();
    if (typed) await userEvent.fill(box(), typed);
    await userEvent.click(ask());
    await expectOpen(true);
    await userEvent.click((await tips()).getByRole("button", { name: "pain 4 left knee" }));
    await expect.element(box()).toHaveValue(line);
    await expectOpen(false);
    await waitUntil(focused, "the box to have focus");
    const field = box().element() as HTMLTextAreaElement;
    await expect.poll(() => field.selectionStart).toBe(line.length);
    // It waits for Save.
    await waitUntil(() => cards().length > 0, "the card");
  });

  test("a real focus while it's open isn't counted", async () => {
    await openTimeline();
    await userEvent.click(ask());
    await expectOpen(true);
    await userEvent.click(box());
    await frame();
    expect(stored()).toBeNull();
    await userEvent.click(ask());
    await expectOpen(false);
    expect(stored()).toBeNull();
  });

  test("opening it focuses the field when focus was elsewhere, in the press itself, and counts as no focus", async () => {
    await openTimeline();
    (ask().element() as HTMLElement).focus();
    (ask().element() as HTMLElement).click();
    // Not polled: a phone's keyboard needs it before the handler returns.
    expect(focused()).toBe(true);
    await expectOpen(true);
    expect(stored()).toBeNull();
  });

  test("by keyboard, it opens with the field focused, and Close gives focus back to ?", async () => {
    store(DISMISSED);
    // On the timeline: the sheet brings focus back to its field a frame after it opens.
    await openTimeline();
    (ask().element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expectOpen(true);
    expect(focused()).toBe(true);
    ((await closeX()).element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expectOpen(false);
    expect(document.activeElement).toBe(ask().element());
    expect(stored()).toEqual(DISMISSED);
  });

  test("the automatic showing still says for good, isn't the ?'s, and its X hides it for good", async () => {
    await openTimeline();
    await userEvent.click(box());
    await expect.element(await hideX()).toBeVisible();
    expect((await closeX()).query()).toBeNull();
    await expect.element(ask()).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(await hideX());
    await expectOpen(false);
    expect(stored()).toEqual(DISMISSED);
    // Asked for and closed, it is still hidden for good.
    await userEvent.click(ask());
    await userEvent.click(await closeX());
    (box().element() as HTMLElement).blur();
    await userEvent.click(box());
    await frame();
    expect(panel()).toBeNull();
    expect(stored()).toEqual(DISMISSED);
  });

  test("asking takes the automatic showing's place, and closing doesn't bring it back", async () => {
    await openTimeline();
    await userEvent.click(box());
    await found(panel);
    // The automatic panel floats over ?: a press that moves no focus, as a screen reader's.
    (ask().element() as HTMLElement).click();
    await expectOpen(true);
    await expect.element(await closeX()).toBeVisible();
    expect(document.querySelectorAll("[data-quick-tips-panel]")).toHaveLength(1);
    (ask().element() as HTMLElement).click();
    await expectOpen(false);
    expect(stored()).toEqual(FRESH);
  });

  test.each([
    ["empty", ""],
    ["with a line typed", "gave metformin at 8am, bp 130/85"],
  ])("at 320px it fits, %s, and the button's tap area is 44px", async (_, line) => {
    const device = await openSheet({ width: 320, fixtures: [fx.medication({ name: "Metformin" })] });
    if (line) await userEvent.fill(box(), line);
    await userEvent.click(ask());
    await expectOpen(true);
    await device.settle();
    const sheet = await found(() => document.querySelector<HTMLElement>("[data-sheet=panel]"));
    for (const el of [sheet, await found(panel)]) expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    const area = getComputedStyle(ask().element(), "::before");
    expect(parseFloat(area.width)).toBeGreaterThanOrEqual(44);
    expect(parseFloat(area.height)).toBeGreaterThanOrEqual(44);
  });

  test("a reader has no button", async () => {
    await openSheet({ role: "viewer" });
    expect(ask().query()).toBeNull();
  });
});
