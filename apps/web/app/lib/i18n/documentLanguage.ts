import type { Language } from "@caretook/data/language";

import { DEFAULT_LANGUAGE } from "@caretook/data/language";

/** Routes written in English only: the site's pages and the staff's. */
const ENGLISH_ONLY = /^(routes\/)?(marketing|admin|dev)(\/|$)/;

/** `<html lang>`: the language on screen, or English for a page that has no other. */
export const documentLanguage = (language: Language, routeIds: readonly string[]): Language =>
  routeIds.some((id) => ENGLISH_ONLY.test(id)) ? DEFAULT_LANGUAGE : language;
