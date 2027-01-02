import type { i18n } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { Namespace } from "./namespace";

import { createInstance } from "i18next";
import { MAX_FILE_SIZE_TEXT } from "../domain/documents/fileLimit";
import { LANGUAGES } from "../db/schema/app-shell/language";
import { SOURCE_LANGUAGE } from "./namespace";

/**
 * Two things are "both", never "all 2": a count of 2 looks for its key's `_two` first, which no rule of
 * English or Spanish asks for. Without one i18next goes on to `_other`, as it does for any missing form.
 */
const sayBoth = (text: i18n) => {
  const plurals = text.services.pluralResolver as {
    getSuffix: (code: string, count: unknown, options?: { ordinal?: boolean }) => string;
  };
  const suffixOf = plurals.getSuffix.bind(plurals);
  plurals.getSuffix = (code, count, options) =>
    count === 2 && !options?.ordinal ? "_two" : suffixOf(code, count, options);
};

/**
 * A new i18next instance, ready at once (nothing loads by itself). A key with
 * no Spanish shows English. One with no English either shows the key, or
 * throws with `throwOnMissing` (development and tests).
 */
export const createText = ({
  language,
  english,
  throwOnMissing = false,
}: {
  language: Language;
  english: readonly Namespace[];
  throwOnMissing?: boolean;
}): i18n => {
  const text = createInstance();
  void text.init({
    lng: language,
    fallbackLng: SOURCE_LANGUAGE,
    supportedLngs: LANGUAGES,
    defaultNS: "common",
    ns: english.map(({ ns }) => ns),
    resources: {
      [SOURCE_LANGUAGE]: Object.fromEntries(english.map(({ ns, text: entries }) => [ns, entries])),
    },
    initAsync: false,
    // React escapes what it renders; emails escape their own.
    interpolation: { escapeValue: false, defaultVariables: { maxFileSize: MAX_FILE_SIZE_TEXT } },
    saveMissing: throwOnMissing,
    missingKeyHandler: (_languages, ns, key) => {
      if (throwOnMissing) throw new Error(`No text for ${ns}:${key}`);
    },
  });
  sayBoth(text);
  return text;
};
