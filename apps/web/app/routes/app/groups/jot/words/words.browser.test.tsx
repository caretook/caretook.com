import type { DeviceOptions } from "../../../../../../test/device";

import { QUICK_ENTRY_WORDS } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { renderWithDevice } from "../../../../../../test/device";
import { TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { getByCss } from "../../../../../../test/locators";
import * as jot from "../route";
import * as words from "./route";

// The words: every group and word of the guide, under a few headings, for
// every role, with no connection; the tabs to and from the cheat sheet.

const ROUTES = [
  { path: "/app/groups/:groupId/jot", id: "jot", module: jot },
  { path: "/app/groups/:groupId/jot/words", id: "jot-words", module: words },
];
const CHEAT_SHEET = appUrls.jotHelp(TEST_GROUP.id);
const WORDS = appUrls.jotWords(TEST_GROUP.id);

const wordsPage = () => found(() => document.querySelector("main[data-jot-words-page]"));
const open = async (options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({ route: ROUTES, url: WORDS, ...options });
  await wordsPage();
  return device;
};

/** Each group on the page: its nearest heading (its own, else its card's) and its words. */
const shown = () =>
  [...document.querySelectorAll("main [data-section] [data-jot-words]")].map((group) => ({
    id: group.getAttribute("data-jot-words"),
    title: (group.querySelector("h3") ?? group.closest("section")!.querySelector("h2"))?.textContent,
    words: [...group.querySelectorAll("[data-jot-word]")].map((word) => word.textContent),
  }));

const tab = (to: string) => getByCss(`main nav a[href="${to}"]`);
const currentTabs = () =>
  [...document.querySelectorAll("main nav a[aria-current='page']")].map((a) => a.getAttribute("href"));

describe("the words", () => {
  test.each([
    ["the cheat sheet", CHEAT_SHEET, "main[data-jot-help]"],
    ["the words", WORDS, "main[data-jot-words-page]"],
  ])(
    "%s links to the help site's Jot pages, outside the app, a 44px target at 320px",
    async (_name, url, main) => {
      await renderWithDevice({ route: ROUTES, url, width: 320 });
      const link = await found(() =>
        document.querySelector<HTMLAnchorElement>(`${main} a[data-jot-help-site]`),
      );
      expect(link.href).toBe(`${HELP_SITE}/jot/start/`);
      expect(link.target).toBe("_blank");
      expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    },
  );

  test.each(["viewer"] as const)("shows every group and word, offline (%s)", async (role) => {
    const device = await open({ role, connected: false });
    expect(shown()).toEqual(
      QUICK_ENTRY_WORDS.map(({ id, title, words: all }) => ({ id, title, words: all })),
    );
    expect(await device.queued()).toEqual([]);
  });

  test("groups of a kind share one card; no horizontal overflow at 320px; the tabs go between the two pages and mark the current one", async () => {
    const device = await open({ width: 320 });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    const cards = [...document.querySelectorAll("main [data-section]")];
    for (const card of cards) {
      const groups = [...card.querySelectorAll("[data-jot-words]")].map((g) =>
        g.getAttribute("data-jot-words"),
      );
      const prefixes = new Set(groups.map((id) => id!.split("-")[0]));
      expect([...prefixes]).toEqual([card.getAttribute("data-section")]);
    }
    expect(new Set(cards.map((c) => c.getAttribute("data-section"))).size).toBe(cards.length);

    expect(currentTabs()).toEqual([WORDS]);

    await userEvent.click(tab(CHEAT_SHEET));
    await found(() => document.querySelector("main[data-jot-help]"));
    expect(device.location()).toBe(CHEAT_SHEET);
    await expect.poll(currentTabs).toEqual([CHEAT_SHEET]);

    await userEvent.click(tab(WORDS));
    await wordsPage();
    expect(device.location()).toBe(WORDS);
    await expect.poll(currentTabs).toEqual([WORDS]);
  });
});
