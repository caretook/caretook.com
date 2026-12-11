import type { Words } from "@caretook/data/i18n";

const collators = new Map<string, Intl.Collator>();

/** Names sort by the language's own rules; one collator per language. */
export const collatorFor = (language: string) => {
  let collator = collators.get(language);
  if (!collator)
    collators.set(language, (collator = new Intl.Collator(language, { sensitivity: "base", numeric: true })));
  return collator;
};

/** The collator for a sheet's words: its locale, else its language. */
export const collatorOf = ({ language, locale }: Words) => collatorFor(locale ?? language);

/** By name in the language's order, then by id so equal names stay stable. */
export const byNameIn =
  (collator: Intl.Collator) => (a: { name: string; id: string }, b: { name: string; id: string }) =>
    collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
