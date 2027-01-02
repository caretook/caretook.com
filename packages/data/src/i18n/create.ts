import type { i18n, Module } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { Namespace } from "./namespace";

import { createInstance } from "i18next";
import { MAX_FILE_SIZE_TEXT } from "../domain/documents/fileLimit";
import { LANGUAGES } from "../db/schema/app-shell/language";
import { SOURCE_LANGUAGE } from "./namespace";

type LookedUp = { count?: unknown; context?: unknown; ordinal?: unknown };

/**
 * Two things are "both", never "all 2": a count of 2 looks for its key's `_two` first, which no rule of
 * English or Spanish asks for. Every other lookup is i18next's own: the count's form, the plain key, `_other`.
 * No text here has a context or an ordinal: asking for one throws, since this looks neither up.
 */
const sayBoth = {
  type: "i18nFormat",
  // As without a format: a key may stand for an object.
  handleAsObject: true,
  /** The last added is looked for first. */
  addLookupKeys: (keys: string[], key: string, code: string, _ns: string, asked: LookedUp) => {
    const { count } = asked;
    if (asked.context !== undefined || asked.ordinal)
      throw new Error(`${key}: no text has a context or an ordinal`);
    if (typeof count !== "number") return keys;
    const form = pluralForm(code, count);
    if (form !== "other") keys.unshift(`${key}_other`);
    keys.push(`${key}_${form}`);
    if (count === 2) keys.push(`${key}_two`);
    return keys;
  },
} satisfies Module & Record<string, unknown>;

const plurals = new Map<string, Intl.PluralRules>();
const pluralForm = (code: string, count: number) => {
  let rules = plurals.get(code);
  if (!rules) plurals.set(code, (rules = new Intl.PluralRules(code)));
  return rules.select(count);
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
  const text = createInstance().use(sayBoth);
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
