import type { DeviceOptions, DeviceRoute } from "../../../test/device";

import { jot as jotText } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import * as jot from "~/routes/app/groups/jot/route";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";
import { sheetFits } from "../../../test/sheet";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { QUICK_ENTRY_HELP } from "./QuickEntryHelpLink";
import { QUICK_TIPS } from "./QuickEntryHelpRow";

// The link to the cheat sheet: only in the tips, opened by ?, in the quick
// entry sheet and wherever the box is on a page; none for a reader.

const HELP_URL = appUrls.jotHelp(TEST_GROUP.id);
const TIMELINE_URL = appUrls.timeline(TEST_GROUP.id);
const PROVIDERS_URL = `${appUrls.groupHome(TEST_GROUP.id)}/contacts`;

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", id: "timeline", module: timeline },
  { path: "/app/groups/:groupId/jot", id: "jot", module: jot },
  PROBE,
];

const open = (options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({ route: ROUTES, url: TIMELINE_URL, ...options });

const box = () => page.getByRole("textbox", { name: "What happened?" });
const sheetOpen = () => !!document.querySelector("[role=dialog]");
const panel = () => document.querySelector<HTMLElement>("[data-quick-tips-panel]");
const ask = () => page.getByRole("button", { name: QUICK_TIPS, exact: false });
const link = () => getByCss("[data-quick-tips-panel] [data-quick-help]");
/** What a screen reader hears: the words, and that it opens in a new tab. */
const LINK_NAME = `${QUICK_ENTRY_HELP} ${jotText.text.command.inNewTab}`;
const links = () => document.querySelectorAll("[data-quick-help]").length;
/** Tap the link and answer what the browser would open in a new tab (held back here), or null when the app took the tap. */
const openedTab = async () => {
  let opened: string | null = null;
  const hold = (event: MouseEvent) => {
    const a = (event.target as Element).closest("a");
    if (!event.defaultPrevented && a?.target === "_blank") opened = new URL(a.href).pathname;
    event.preventDefault();
  };
  window.addEventListener("click", hold);
  try {
    await userEvent.click(link());
  } finally {
    window.removeEventListener("click", hold);
  }
  return opened;
};

const openSheet = async () => {
  openQuickEntry();
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
};

afterEach(() => closeQuickEntry());

describe("the link to the cheat sheet", () => {
  // The Easy helper's own tips are checked below.
  test("caretaker: on a page the ? is by the box, and the link is only in the tips", async () => {
    await open({ role: "caretaker" });
    await expect.element(ask()).toBeVisible();
    expect(ask().element().closest("[data-quick-entry]")).not.toBeNull();
    expect(links()).toBe(0);
    await userEvent.click(ask());
    await expect.element(link()).toHaveAttribute("href", HELP_URL);
    await expect.element(link()).toHaveAccessibleName(LINK_NAME);
    expect(links()).toBe(1);
    // The field's row, its ? included: there's no sheet's padding to span.
    const tips = (await found(panel)).getBoundingClientRect();
    const field = box().element().getBoundingClientRect();
    expect(Math.abs(tips.left - field.left)).toBeLessThanOrEqual(1);
    const help = ask().element().getBoundingClientRect();
    expect(Math.abs(tips.right - help.right)).toBeLessThanOrEqual(1);
  });

  test.each([
    ["another page", PROVIDERS_URL],
    ["the cheat sheet itself", HELP_URL],
  ])(
    "in the sheet opened on %s, it opens a new tab, and the sheet stays with what was typed (B-3033)",
    async (_, url) => {
      const device = await open({ url });
      await openSheet();
      await userEvent.fill(box(), "slept badly");
      await userEvent.click(ask());
      await found(panel);
      await sheetFits();
      expect(await openedTab()).toBe(HELP_URL);
      await device.settle();
      expect(sheetOpen()).toBe(true);
      await expect.element(box()).toHaveValue("slept badly");
      expect(device.location()).toBe(url);
    },
  );

  test("the tips panel has it after the X, for screen readers too, and a tap there opens it in a new tab", async () => {
    const device = await open();
    await userEvent.click(box());
    const tips = await found(panel);
    const own = page.elementLocator(tips).getByRole("link", { name: LINK_NAME });
    await expect.element(own).toBeVisible();
    // After the box's own button, the X comes first, then the link, then the examples; focus on any is still in the box.
    await userEvent.tab();
    expect(document.activeElement?.hasAttribute("data-scan-button")).toBe(true);
    await userEvent.tab();
    expect(document.activeElement).toBe(tips.querySelector("button"));
    await userEvent.tab();
    expect(document.activeElement).toBe(own.element());
    for (const example of tips.querySelectorAll("[data-quick-example]")) {
      await userEvent.tab();
      expect(document.activeElement).toBe(example);
    }
    expect(panel()).toBe(tips);
    expect(await openedTab()).toBe(HELP_URL);
    await device.settle();
    expect(device.location()).toBe(TIMELINE_URL);
  });

  test.each([320])("at %ipx it's above the examples in view, clear of the X (B-2623)", async (width) => {
    await open({ url: PROVIDERS_URL, width, height: 700 });
    expect(window.innerWidth).toBe(width);
    await openSheet();
    await userEvent.click(ask());
    const tips = await found(panel);
    await sheetFits();
    const own = link().element().getBoundingClientRect();
    const close = tips.querySelector("button")!.getBoundingClientRect();
    const caption = page.elementLocator(tips).getByText(jotText.text.tips.caption).element();
    expect(own.top).toBeGreaterThanOrEqual(tips.getBoundingClientRect().top);
    expect(own.bottom).toBeLessThanOrEqual(caption.getBoundingClientRect().top);
    expect(own.right).toBeLessThanOrEqual(close.left);
    expect(tips.scrollWidth).toBeLessThanOrEqual(tips.clientWidth);
  });

  test("an Easy helper's tips open it, and the cheat sheet stays open for them", async () => {
    await open({ role: "easy_helper" });
    await userEvent.click(ask());
    expect(await openedTab()).toBe(HELP_URL);
    await cleanup();
    const tab = await open({ role: "easy_helper", url: HELP_URL });
    await found(() => document.querySelector("main[data-jot-help]"));
    await tab.settle();
    expect(tab.location()).toBe(HELP_URL);
  });

  test("a reader's sheet has no link and no ?", async () => {
    await open({ url: PROVIDERS_URL, role: "viewer" });
    await openSheet();
    await expect.element(box()).toBeVisible();
    expect(links()).toBe(0);
    expect(ask().query()).toBeNull();
  });
});
