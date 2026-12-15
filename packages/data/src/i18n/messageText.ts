import type { i18n } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { Text } from "./namespace";

import { messageKey } from "./messageKey";
import { localeOf, SOURCE_LANGUAGE } from "./namespace";

/** How a message finds its words; null when they aren't known. */
export type TranslateMessage = (text: i18n, message: string, language: Language) => string | null;

/** A key looked up by value, which `t`'s own types can't check. */
type Say = (key: string, values?: Record<string, string>) => string;

const english = (text: i18n, ns: string) => text.getResourceBundle(SOURCE_LANGUAGE, ns) as Text | undefined;

/** The label maps a placeholder's words come from: a message made of other words has English ones inside. */
const LABELLED: Record<string, readonly string[]> = {
  vital: ["vitalField", "vital"],
  kind: ["quickEntryKind"],
};

/** A fixed value's label in `language`, in the case the message had it in. */
const label = (text: i18n, language: Language, maps: readonly string[], word: string) => {
  const say = text.getFixedT(language, "labels") as unknown as Say;
  const all = english(text, "labels") ?? {};
  for (const map of maps) {
    const entries = Object.entries(all[map] ?? {}) as [string, string][];
    const value = entries.find(([, name]) => name.toLowerCase() === word.toLowerCase())?.[0];
    if (!value) continue;
    const found = say(`${map}.${value}`);
    return word === word.toLowerCase() ? found.toLowerCase() : found;
  }
  return word;
};

/** An English list of names ("A, B and C") as the language writes one. */
const list = (language: Language, names: string) => {
  const last = names.lastIndexOf(" and ");
  if (last < 0) return names;
  const items = [...names.slice(0, last).split(", "), names.slice(last + " and ".length)];
  return new Intl.ListFormat(localeOf(language)).format(items);
};

/** What a placeholder held, in `language`: numbers and what people wrote stay as they are. */
const held = (text: i18n, language: Language, name: string, value: string) => {
  if (name === "names") return list(language, value);
  const maps = LABELLED[name];
  return maps ? label(text, language, maps, value) : value;
};

/**
 * A message a schema or a service wrote, in `language`, or null when the
 * catalog doesn't know it. `text` holds `errors` and `labels` in English and
 * in `language`.
 */
export const translatedMessage: TranslateMessage = (text, message, language) => {
  const source = language === SOURCE_LANGUAGE ? undefined : english(text, "errors");
  const match = source && messageKey(source, message);
  if (!match) return null;
  const values = Object.entries(match.values).map(([name, value]) => [
    name,
    held(text, language, name, value),
  ]);
  return (text.getFixedT(language, "errors") as unknown as Say)(
    match.key,
    Object.fromEntries(values) as Record<string, string>,
  );
};
