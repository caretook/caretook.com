import type { LinkedProviderName } from "./entryProviders";

import { ENGLISH, shellText, type Words } from "@caretook/data/i18n";
import { WITH_NAMES_SHOWN, withSummary } from "./entryProviders";

// What an entry's linked providers read as: apart from `entryProviders`, which every app page loads.

/** A linked provider's label: the name, or "Removed provider" once they're deleted. */
export const chipLabel = (provider: { name: string; deletedAt: string | null }, words: Words = ENGLISH) =>
  provider.deletedAt ? words.of(shellText)("removedProvider") : provider.name;

/** The whole line as one string, for screen readers and titles: "with Dr. A, Dr. B and 1 more". */
export const withText = (
  providers: readonly LinkedProviderName[],
  shown = WITH_NAMES_SHOWN,
  words: Words = ENGLISH,
) => {
  const { names, more } = withSummary(providers, shown);
  if (names.length === 0) return "";
  const t = words.of(shellText);
  const list = names.map((p) => chipLabel(p, words)).join(", ");
  return more ? t("withMore", { names: list, count: more }) : t("with", { names: list });
};
