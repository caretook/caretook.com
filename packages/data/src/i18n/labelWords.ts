import type { Language } from "../db/schema/app-shell/language";
import type { Catalogs } from "./types";
import type { Words } from "./words";

import { SOURCE_LANGUAGE } from "./namespace";
import { ENGLISH } from "./words";

// The one way a screen asks for a fixed value's label: `labelWords({ medicationForm }, value, useWords())`, with the
// map from its area's module (`@caretook/data/labels/<area>`). A builder takes `words` and passes them on. Not an
// English constant (`MEDICATION_TYPE_LABELS`, `groupRoleLabel`): those are for staff pages, the connector and audits. A value
// this build may not know (a role off the wire) is checked first (`isGroupRoleName`): an unknown one has no label.

type Labels = Catalogs["labels"];
/** A map of `labels`. */
export type LabelMap = keyof Labels;
/** A counted map's values: what its plural forms are of. */
type CountedValue<M extends LabelMap> = keyof Labels[M] extends infer K
  ? K extends `${infer Value}_other`
    ? Value
    : never
  : never;

/**
 * A fixed value's label: `labelWords({ medicationForm }, "tablet", words)`. It takes the English of the one map
 * it reads, by the map's name, so a builder brings no other; that is what English says, and what a language
 * whose labels aren't loaded falls back to.
 */
export function labelWords<M extends LabelMap>(
  english: Pick<Labels, M>,
  value: keyof Labels[M] & string,
  words?: Words,
): string;
/** A counted map's label, in the count's plural form: `labelWords({ searchCount }, { value: "entry", count }, words)`. */
export function labelWords<M extends LabelMap>(
  english: Pick<Labels, M>,
  value: { value: CountedValue<M>; count: number },
  words?: Words,
): string;
export function labelWords(
  english: Partial<Record<string, Record<string, string>>>,
  value: string | { value: string; count: number },
  words: Words = ENGLISH,
): string {
  const [map, text = {}] = Object.entries(english)[0] ?? [];
  const key = (language: Language) =>
    typeof value === "string"
      ? value
      : `${value.value}_${new Intl.PluralRules(language).select(value.count)}`;
  // English's own plural form where the language's labels aren't loaded.
  const label = words.label(`${map}.${key(words.language)}`) ?? text[key(SOURCE_LANGUAGE)] ?? "";
  return typeof value === "string" ? label : label.replace("{{count}}", String(value.count));
}
