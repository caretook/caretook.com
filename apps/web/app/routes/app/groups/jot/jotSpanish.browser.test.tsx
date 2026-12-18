import { jotHelp } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { appUrls } from "~/lib/app-shell/appUrls";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import * as jot from "./route";
import * as words from "./words/route";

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
