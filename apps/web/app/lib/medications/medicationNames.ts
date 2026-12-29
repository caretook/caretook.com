import type { IngredientNames } from "./drugNames";

import { foldSearchText } from "@caretook/data/domain";
import { suggestNames } from "../core/nameSuggestions";
import { MEDICATION_NAMES } from "./medicationNameList";

// Name suggestions for the medication name field (`NameField`): names the
// group has used before (any status, most recently saved first, as
// `medicationNamesQuery` reads them), so a restart is quick and spelled the
// same, then the curated list, then the long one's (`useDrugNames`). Through the shared matcher (`suggestNames`).
// Pure: web:unit tests it.

/** How many names are suggested at most. */
export const MEDICATION_SUGGESTION_LIMIT = 20;

const SHORT = new Set(MEDICATION_NAMES);

/**
 * Up to `limit` medication names for what's typed: the group's first, then the curated list, its names that
 * start with what's typed before those where a later word does (a combination's second medicine, a brand), so
 * "hydr" shows hydrochlorothiazide before any combination that holds it; then the long list's.
 */
export const medicationNameSuggestions = (
  query: string,
  groupMedications: readonly { name: string }[],
  { names = MEDICATION_NAMES, limit = MEDICATION_SUGGESTION_LIMIT } = {},
): string[] => {
  const typed = foldSearchText(query.trim());
  const starts = typed
    ? names.filter((name) => SHORT.has(name) && foldSearchText(name).startsWith(typed))
    : [];
  return suggestNames(
    query,
    groupMedications.map((m) => m.name),
    // The matcher keeps the first of a name said twice.
    starts.length ? [...starts, ...names] : names,
    limit,
  );
};

/**
 * Up to `limit` ingredient names (`useDrugNames`) for what's typed: the supplements that start with it, the
 * medicines that do, then those where only a later word matches, supplements before medicines again (the two are
 * spelled differently, as a scan spells them). Of the supplements, the common ones first. Where both kinds start
 * with it, each has at least half the places, as far as it fills them.
 */
export const ingredientNameSuggestions = (
  query: string,
  [common, others, medicines]: IngredientNames,
  limit = MEDICATION_SUGGESTION_LIMIT,
): string[] => {
  const typed = foldSearchText(query.trim());
  const supplements = [...common, ...others];
  const starting = (some: readonly string[]) =>
    typed ? some.filter((name) => foldSearchText(name).startsWith(typed)) : [];
  const startingMedicines = starting(medicines);
  const kept = Math.min(startingMedicines.length, Math.floor(limit / 2));
  const first = [...starting(supplements).slice(0, limit - kept), ...startingMedicines];
  return suggestNames(query, first, [...supplements, ...medicines], limit);
};
