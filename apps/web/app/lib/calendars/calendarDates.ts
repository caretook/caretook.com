import type { Language } from "@caretook/data/language";

import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";

// The day or time a calendar card names: "2 Mar 2026", "19 Nov, 9:05". English keeps the day before the month
// whatever the device's own locale is, as `formatOrList` keeps its commas; Spanish is the device's or Latin America's.

const localeOfCard = (language: Language) => (language === "en" ? "en-GB" : localeFor(language));

/** A day with its year ("2 Mar 2026"), in the viewer's zone. */
export const cardDay = (iso: string, language: Language = activeLanguage(), timeZone?: string) =>
  new Date(iso).toLocaleDateString(localeOfCard(language), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });

/** A moment without its year ("19 Nov, 9:05"), in `timeZone` (the viewer's when none). */
export const cardMoment = (iso: string, language: Language = activeLanguage(), timeZone?: string) =>
  new Date(iso).toLocaleString(localeOfCard(language), {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
