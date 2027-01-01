import type { MedicationType } from "@caretook/data/schema";
import type { IngredientNames } from "./drugNames";

import { foldSearchText } from "@caretook/data/domain";
import { suggestNames } from "../core/nameSuggestions";
import { genericName, MEDICATION_NAMES } from "./medicationNameList";

// Name suggestions for the medication name field (`NameField`): names the
// group has used before (any status, most recently saved first, as
// `medicationNamesQuery` reads them), so a restart is quick and spelled the
// same, then the curated list, then the long one's (`useDrugNames`). Through the shared matcher (`suggestNames`).
// Pure: web:unit tests it.

/** How many names are suggested at most. */
export const MEDICATION_SUGGESTION_LIMIT = 20;

/** By the generic: a chosen type leaves some of an entry's brands out. */
const SHORT = new Set(MEDICATION_NAMES.map(genericName));

/** A name the group has used, with the types it was saved under, joined by commas (`medicationNamesQuery`). */
type GroupName = { name: string; types?: string | null };
/**
 * One as it is suggested under the chosen type, or none: as it is where it was saved under that type; one saved under
 * none or Other as the lists know it (`shown`). One no list has is shown under each, first: the family wrote it, and
 * nothing says it is of another type (B-4653, the coordinator's ruling).
 */
const underType = (
  { name, types }: GroupName,
  type: MedicationType | null,
  shown: (name: string) => string | null,
): string[] => {
  const saved = (types ?? "").split(",");
  if (!type || type === "other" || saved.includes(type)) return [name];
  const known = saved.some((one) => !one || one === "other") ? shown(name) : null;
  return known ? [known] : [];
};

/**
 * Up to `limit` medication names for what's typed: the group's first, then the curated list, its names that
 * start with what's typed before those where a later word does (a combination's second medicine, a brand), so
 * "hydr" shows hydrochlorothiazide before any combination that holds it; then the long list's. With a `type`
 * chosen, the group's of that type (`names` are its own already: `suggestedFor`), and `untyped` after all.
 */
export const medicationNameSuggestions = (
  query: string,
  groupMedications: readonly GroupName[],
  {
    names = MEDICATION_NAMES,
    untyped = [],
    shown = (name) => name,
    type = null,
    limit = MEDICATION_SUGGESTION_LIMIT,
  }: {
    names?: readonly string[];
    untyped?: readonly string[];
    shown?: (name: string) => string | null;
    type?: MedicationType | null;
    limit?: number;
  } = {},
): string[] => {
  const typed = foldSearchText(query.trim());
  const starts = typed
    ? names.filter((name) => SHORT.has(genericName(name)) && foldSearchText(name).startsWith(typed))
    : [];
  return suggestNames(
    query,
    groupMedications.flatMap((m) => underType(m, type, shown)),
    // The matcher keeps the first of a name said twice.
    [...starts, ...names, ...untyped],
    limit,
  );
};

/**
 * Up to `limit` ingredient names (`useDrugNames`) for what's typed: the supplements that start with it, the
 * medicines that do, then those where only a later word matches, supplements before medicines again (the two are
 * spelled differently, as a scan spells them). Of the supplements, the common ones first. Where both kinds start
 * with it, each has at least half the places, as far as it fills them. Those of no known type come last.
 */
export const ingredientNameSuggestions = (
  query: string,
  [common, others, medicines, untyped]: IngredientNames,
  limit = MEDICATION_SUGGESTION_LIMIT,
): string[] => {
  const typed = foldSearchText(query.trim());
  const supplements = [...common, ...others];
  const starting = (some: readonly string[]) =>
    typed ? some.filter((name) => foldSearchText(name).startsWith(typed)) : [];
  const startingMedicines = starting(medicines);
  const kept = Math.min(startingMedicines.length, Math.floor(limit / 2));
  const first = [...starting(supplements).slice(0, limit - kept), ...startingMedicines];
  return suggestNames(query, first, [...supplements, ...medicines, ...untyped], limit);
};
