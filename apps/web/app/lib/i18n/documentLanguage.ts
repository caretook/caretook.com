import type { Language } from "@caretook/data/language";

import { DEFAULT_LANGUAGE, LANGUAGES } from "@caretook/data/language";

/** Routes written in English only: the site's pages and the staff's. */
const ENGLISH_ONLY = /^(routes\/)?(marketing|admin|dev)(\/|$)/;

/**
 * The language a route is written in whatever the device's: a translated
 * public page's route id starts with its language (`es/about`). Null when no
 * route has one.
 */
export const routeLanguage = (routeIds: readonly string[]): Language | null => {
  for (const id of routeIds) {
    const language = LANGUAGES.find((code) => id.startsWith(`${code}/`));
    if (language) return language;
  }
  return null;
};

/** `<html lang>`: the route's own language, else the language on screen, or English for a page that has no other. */
export const documentLanguage = (language: Language, routeIds: readonly string[]): Language =>
  routeLanguage(routeIds) ?? (routeIds.some((id) => ENGLISH_ONLY.test(id)) ? DEFAULT_LANGUAGE : language);
