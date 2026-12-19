import { renderWithDevice } from "../../../../../test/device";
import type { DeviceOptions } from "../../../../../test/device";
import { QUICK_ENTRY_CHEAT_SHEET } from "@caretook/data/schema";
import { describe, expect, test, afterEach } from "vitest";
import { userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { PROBE } from "../../../../../test/probe";
import * as jot from "./route";
import { jotHelp } from "@caretook/data/i18n";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import * as words from "./words/route";

describe("cheat sheet", () => {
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
    test.each(["viewer"] as const)("shows every section and example, offline (%s)", async (role) => {
      const device = await open({ role, connected: false });
      expect(shown()).toEqual(guide);
      expect(await device.queued()).toEqual([]);
    });

    test("Back goes to the timeline, and no horizontal overflow at 320px", async () => {
      const device = await open({ width: 320 });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
      const timeline = appUrls.timeline(TEST_GROUP.id);
      await userEvent.click(getByCss(`main a[href="${timeline}"]`));
      await expect.poll(() => device.location()).toBe(timeline);
    });
  });
});

describe("jot spanish", () => {
  // Jot's help pages where its parser isn't read: both say it saves a plain
  // note, with no example line, word list or tabs between the two.

  const ROUTES = [
    { path: "/app/groups/:groupId/jot", id: "jot", module: jot },
    { path: "/app/groups/:groupId/jot/words", id: "jot-words", module: words },
  ];

  afterEach(() => applyLanguage("en"));

  describe("Jot's help pages in Spanish", () => {
    test.each([
      ["the cheat sheet", appUrls.jotHelp(TEST_GROUP.id), "main[data-jot-help]"],
      ["the words", appUrls.jotWords(TEST_GROUP.id), "main[data-jot-words-page]"],
    ])("%s says it saves a plain note, with no example line or word list", async (_name, url, page) => {
      await applyLanguage("es");
      await renderWithDevice({ route: ROUTES, url, connected: false });
      await found(() => document.querySelector(page));
      const about = found(() => document.querySelector("main [data-jot-plain]"));
      expect((await about).textContent).toBe(textOf(jotHelp)("plain.about", { jot: "Jot" }));
      expect(document.querySelector("[data-jot-example], [data-jot-line], [data-jot-word]")).toBeNull();
      expect(document.querySelector("main nav")).toBeNull();
      // The help site describes the full Jot, which this reader doesn't have.
      expect(document.querySelector("[data-jot-help-site]")).toBeNull();
    });
  });
});
