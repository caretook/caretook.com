import type { Words } from "@caretook/data/i18n";
import type { Language } from "@caretook/data/language";

import { useMemo } from "react";
import { wordsOf } from "@caretook/data/i18n";
import { localeFor } from "./locale";
import { activeLanguage, activeText } from "./text";
import { useLanguage } from "./useText";

/** The words in use now, for code that isn't a component: call it where the sentence is shown. */
export const activeWords = (language: Language = activeLanguage()): Words =>
  wordsOf(activeText(), language, localeFor(language));

/**
 * The words on screen, which the sentence builders of `@caretook/data` take last (`scheduleText(…, words)`,
 * `labelWords({ medicationForm }, "tablet", words)`). What they write follows a language switch.
 */
export const useWords = (): Words => {
  const language = useLanguage();
  return useMemo(() => activeWords(language), [language]);
};
