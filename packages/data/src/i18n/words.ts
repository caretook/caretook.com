import type { i18n, TFunction } from "i18next";
import type { Language } from "../db/schema/app-shell/language";
import type { Namespace } from "./namespace";
import type { CatalogName } from "./types";

import { createText } from "./create";
import { labels } from "./en/labels";
import { localeOf, SOURCE_LANGUAGE } from "./namespace";

// What a sentence builder writes in. Builders are shared with the connector, the emails and the calendar text,
// so each takes `words` last and speaks English without it. A screen passes its own (`useWords`).

export type Words = {
  readonly language: Language;
  /** For dates and numbers; undefined is the device's own (English only). */
  readonly locale: string | undefined;
  /** A namespace's `t`. Pass the English namespace itself, so its text ships with the builder. */
  readonly of: <N extends CatalogName>(english: Namespace<N>) => TFunction<N>;
};

/** An instance's words, in `language`. */
export const wordsOf = (
  text: i18n,
  language: Language,
  locale: string | undefined = localeOf(language),
): Words => ({
  language,
  locale,
  of: ({ ns, text: entries }) => {
    if (!text.hasResourceBundle(SOURCE_LANGUAGE, ns)) text.addResourceBundle(SOURCE_LANGUAGE, ns, entries);
    return text.getFixedT(language, ns);
  },
});

let english: Words | undefined;

/** English, with nothing to load: what every builder writes in unless it's given other words. */
export const ENGLISH: Words = {
  language: SOURCE_LANGUAGE,
  locale: undefined,
  of: (ns) =>
    (english ??= wordsOf(
      createText({ language: SOURCE_LANGUAGE, english: [] }),
      SOURCE_LANGUAGE,
      undefined,
    )).of(ns),
};

const lists = new Map<string, Intl.ListFormat>();

/** "a", "a and b", "a, b and c" (English without the comma `Intl` would add before the last). */
export const listWords = (items: readonly string[], words: Words = ENGLISH): string => {
  if (items.length <= 1) return items[0] ?? "";
  if (words.language === SOURCE_LANGUAGE) return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  const locale = words.locale ?? localeOf(words.language);
  let format = lists.get(locale);
  if (!format) lists.set(locale, (format = new Intl.ListFormat(locale)));
  return format.format(items);
};

type Labels = (typeof labels)["text"];
/** A map of `labels`. */
export type LabelMap = keyof Labels;

/** A fixed value's label: `labelWords("medicationForm", "tablet", words)`. English reads the map itself. */
export const labelWords = <M extends LabelMap>(
  map: M,
  value: keyof Labels[M] & string,
  words: Words = ENGLISH,
): string =>
  words.language === SOURCE_LANGUAGE
    ? (labels.text[map][value] as string)
    : (words.of(labels) as unknown as (key: string) => string)(`${map}.${value}`);
