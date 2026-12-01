import type { Language } from "@caretook/data/language";

import { localeOf } from "@caretook/data/i18n";

/** The device's own locale: what `Intl` uses when it's given none. */
const deviceLocale = new Intl.DateTimeFormat().resolvedOptions().locale;

/**
 * The locale dates, times and numbers are written in, for a language: the
 * device's own when it's one of that language's (`en-GB`, `es-MX`), else the
 * language's.
 */
export const localeFor = (language: Language, device = deviceLocale): string => {
  if (device === language || device.startsWith(`${language}-`)) return device;
  return localeOf(language);
};
