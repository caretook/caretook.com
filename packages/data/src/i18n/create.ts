import type { i18n } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { Namespace } from "./namespace";

import { createInstance } from "i18next";
import { MAX_FILE_BYTES } from "../domain/documents/documentRules";
import { LANGUAGES } from "../db/schema/app-shell/language";
import { SOURCE_LANGUAGE } from "./namespace";

/** The largest file in whole MB with its unit (`"20 MB"`): the `maxFileSize` every text may use. */
const MAX_FILE_SIZE_TEXT = `${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB`;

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
  return text;
};
