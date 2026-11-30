import type { DeviceOptions, DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import * as jot from "~/routes/app/groups/jot/route";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { PROBE } from "../../../test/probe";
import * as timeline from "../../routes/app/groups/timeline/timelineWithBox";
import { QUICK_ENTRY_HELP } from "./QuickEntryHelpLink";

// The box's link to the cheat sheet: under the empty box, at the end of the
// tips panel, in the quick entry sheet and an Easy helper's box; none for a
// reader.

const HELP_URL = appUrls.jotHelp(TEST_GROUP.id);
const TIMELINE_URL = appUrls.timeline(TEST_GROUP.id);
const PROVIDERS_URL = `${appUrls.groupHome(TEST_GROUP.id)}/providers`;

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
/** The box's own link, not the tips panel's. */
const BOX_LINK = "[data-quick-entry] [data-quick-help]:not([data-quick-tips-panel] *)";
const boxLink = () => getByCss(BOX_LINK);
const onCheatSheet = () => found(() => document.querySelector("main[data-jot-help]"));

const openSheet = async () => {
  openQuickEntry();
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
};

afterEach(() => closeQuickEntry());

describe("the box's link to the cheat sheet", () => {
  test("an empty box shows it, and a typed line hides it", async () => {
    await open();
    await expect.element(boxLink()).toBeVisible();
    await expect.element(boxLink()).toHaveAttribute("href", HELP_URL);
    await expect.element(boxLink()).toHaveAccessibleName(QUICK_ENTRY_HELP);
    await userEvent.fill(box(), "slept well");
    await expect.poll(() => document.querySelector("[data-quick-help]")).toBeNull();
    await userEvent.clear(box());
    await expect.element(boxLink()).toBeVisible();
  });

  test.each([
    ["another page", PROVIDERS_URL],
    ["the cheat sheet itself", HELP_URL],
  ])("in the sheet opened on %s, it opens the cheat sheet and closes the sheet", async (_, url) => {
    const device = await open({ url });
    await openSheet();
    await userEvent.click(boxLink());
    await waitUntil(() => !sheetOpen(), "the sheet to close");
    await expect.poll(() => device.location()).toBe(HELP_URL);
    await onCheatSheet();
  });

  test("the tips panel has it after the X, for screen readers too, and a tap there opens the page", async () => {
    const device = await open();
    await userEvent.click(box());
    const tips = await found(panel);
    const link = page.elementLocator(tips).getByRole("link", { name: QUICK_ENTRY_HELP });
    await expect.element(link).toBeVisible();
    // The X comes first, then the link; focus on either is still in the box.
    await userEvent.tab();
    expect(document.activeElement).toBe(tips.querySelector("button"));
    await userEvent.tab();
    expect(document.activeElement).toBe(link.element());
    expect(panel()).toBe(tips);
    await userEvent.click(link);
    await expect.poll(() => device.location()).toBe(HELP_URL);
    await onCheatSheet();
  });

  test("an Easy helper's box shows it, and the page stays", async () => {
    const device = await open({ role: "easy_helper" });
    await userEvent.click(boxLink());
    await onCheatSheet();
    await device.settle();
    expect(device.location()).toBe(HELP_URL);
  });

  test("a reader's box has no link", async () => {
    await open({ url: PROVIDERS_URL, role: "viewer" });
    await openSheet();
    await expect.element(box()).toBeVisible();
    expect(document.querySelector("[data-quick-help]")).toBeNull();
  });
});
