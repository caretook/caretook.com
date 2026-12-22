import type { Language } from "@caretook/data/language";

import { isPersonType, PROVIDER_TYPES, sharesContactDetails } from "@caretook/data/schema";
import { providers, wordsOf } from "@caretook/data/i18n";
import { LANGUAGES } from "@caretook/data/language";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { specialtySuggestions } from "./specialties";

const wordsIn = (language: Language) => wordsOf(serverText(language, { throwOnMissing: true }), language);

describe("specialtySuggestions", () => {
  it("has suggestions for each provider type in each language", () => {
    for (const language of LANGUAGES) {
      // The people with no usual roles to suggest have none.
      for (const type of PROVIDER_TYPES.filter((t) => !isPersonType(t) || sharesContactDetails(t))) {
        const list = specialtySuggestions(type, wordsIn(language));
        expect(list.length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the English lists' count and order from the catalog", () => {
    for (const type of PROVIDER_TYPES) {
      const english = Object.values(providers.text.specialties[type]);
      expect(specialtySuggestions(type)).toEqual(english);
      for (const language of LANGUAGES) {
        expect(specialtySuggestions(type, wordsIn(language))).toHaveLength(english.length);
      }
    }
  });

  it("lists each suggestion once per type, ignoring case", () => {
    for (const language of LANGUAGES) {
      // The people with no usual roles to suggest have none.
      for (const type of PROVIDER_TYPES.filter((t) => !isPersonType(t) || sharesContactDetails(t))) {
        const list = specialtySuggestions(type, wordsIn(language)).map((s) => s.toLowerCase());
        expect(new Set(list).size).toBe(list.length);
      }
    }
  });
});
