import type { Language } from "@caretook/data/language";

/** Spanish as Latin America writes it ("7:00 p.m.", "1,234.5"), for a device set to no Spanish of its own. */
const LATIN_AMERICAN = "es-419";

/** The device's own locale: what `Intl` uses when it's given none. */
const deviceLocale = new Intl.DateTimeFormat().resolvedOptions().locale;

/**
 * The locale dates, times and numbers are written in, for a language: the
 * device's own when it's one of that language's (`en-GB`, `es-MX`), else the
 * language's.
 */
export const localeFor = (language: Language, device = deviceLocale): string => {
  if (device === language || device.startsWith(`${language}-`)) return device;
  return language === "es" ? LATIN_AMERICAN : language;
};
