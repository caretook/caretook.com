import type { Words } from "@caretook/data/i18n";
import type { ProviderType } from "@caretook/data/schema";

import { ENGLISH, providers } from "@caretook/data/i18n";

/**
 * Suggestions for the provider form's specialty field (a native datalist beside it), per type, in the
 * words' language, in the catalog's order. Only suggestions: any typed value saves as typed, in that language.
 */
export const specialtySuggestions = (type: ProviderType, words: Words = ENGLISH): string[] => {
  const t = words.of(providers) as (key: string) => string;
  return Object.keys(providers.text.specialties[type]).map((key) => t(`specialties.${type}.${key}`));
};
