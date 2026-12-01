import type { DeviceOptions } from "../../../../../test/device";

import { QUICK_ENTRY_CHEAT_SHEET } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { PROBE } from "../../../../../test/probe";
import * as jot from "./route";

// The cheat sheet: every section and example of the guide, for every role,
// with no connection; Back to the timeline; narrow phones.

const ROUTES = [{ path: "/app/groups/:groupId/jot", module: jot }, PROBE];

const open = async (options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({ route: ROUTES, url: appUrls.jotHelp(TEST_GROUP.id), ...options });
  await found(() => document.querySelector("main[data-jot-help]"));
  return device;
};

const text = (el: Element | null) => el?.textContent;

/** The page as its sections, each its heading and its examples. */
const shown = () =>
  [...document.querySelectorAll("main [data-section]")].map((section) => ({
    id: section.getAttribute("data-section"),
    title: text(section.querySelector("h2")),
    examples: [...section.querySelectorAll("[data-jot-example]")].map((row) => ({
      line: text(row.querySelector("[data-jot-line]")),
      says: text(row.querySelector("[data-jot-says]")),
    })),
  }));

const guide = QUICK_ENTRY_CHEAT_SHEET.map(({ id, title, examples }) => ({
  id,
  title,
  examples: examples.map(({ line, says }) => ({ line, says })),
}));

describe("the cheat sheet", () => {
  test.each(["owner", "viewer"] as const)("shows every section and example, offline (%s)", async (role) => {
    const device = await open({ role, connected: false });
    expect(shown()).toEqual(guide);
    expect(await device.queued()).toEqual([]);
  });

  test("Back goes to the timeline", async () => {
    const device = await open();
    const timeline = appUrls.timeline(TEST_GROUP.id);
    await userEvent.click(getByCss(`main a[href="${timeline}"]`));
    await expect.poll(() => device.location()).toBe(timeline);
  });

  test("no horizontal overflow at 320px", async () => {
    await open({ width: 320 });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});
