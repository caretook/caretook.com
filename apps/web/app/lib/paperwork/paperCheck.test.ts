import type { Translation } from "@caretook/data/i18n";

import { describe, expect, it } from "vitest";
import { loadTranslations, scan } from "@caretook/data/i18n";
import { LANGUAGES } from "@caretook/data/language";
import { HOSPITAL_TAGS } from "./paperCheck";

describe("the hospital's tag", () => {
  it.each(LANGUAGES)("is what the catalog calls it: %s", async (language) => {
    const catalogs = [...(await loadTranslations(language, "app")), scan];
    const own = catalogs.find((one): one is Translation<typeof scan> => one.ns === scan.ns);
    expect(HOSPITAL_TAGS[language]).toBe(own!.text.paper.tag);
  });
});
