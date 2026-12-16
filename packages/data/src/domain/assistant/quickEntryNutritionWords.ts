import type { Portion } from "../../db/schema/timeline/nutrition";
import type { UnitFor } from "../../db/schema/timeline/vitals";

// The words quick entry reads as nutrition: verbs that say something was eaten
// or drunk, how much of a food, and the units a drink or a food's energy is
// measured in. Kept off the domain entry point (index.ts), like the vital words.

/** Verbs that say a food was eaten: "ate half lunch". */
export const FOOD_VERBS: ReadonlySet<string> = new Set(["ate", "eaten"]);

/** Verbs that say a drink was had: "drank 8 oz water". */
export const DRINK_VERBS: ReadonlySet<string> = new Set(["drank", "drink"]);

/**
 * Verbs that say a food or a drink was had, but only beside a portion, a food word or a
 * drink's volume ("had half lunch", "had a snack", "had 200 ml juice"); never on a line
 * naming a known medication ("had tylenol" is a dose).
 */
export const HAD_VERBS: ReadonlySet<string> = new Set(["had"]);

/** Words for a medication or its form: "had" on a line with one is no food ("had half of her pills"). */
export const MEDICATION_WORDS: ReadonlySet<string> = new Set([
  ...["med", "meds", "medication", "medications", "medicine", "medicines", "dose", "doses"],
  ...["pill", "pills", "tab", "tabs", "tablet", "tablets", "cap", "caps", "capsule", "capsules"],
]);

/** Words naming a food by when it's eaten: "ate lunch", "had a snack". */
export const MEAL_WORDS: ReadonlySet<string> = new Set([
  "breakfast",
  "lunch",
  "dinner",
  "supper",
  "snack",
  "snacks",
]);

/** Words between a verb and its food word that say nothing of the portion: "had her lunch". */
export const MEAL_LEADS: ReadonlySet<string> = new Set(["a", "the", "her", "his", "their", "my"]);

/** The portion a food named with no portion said was eaten: "ate lunch" ate it all. */
export const MEAL_PORTION: Portion = "all";

/** How much of a food was eaten, by its words (longest first); an "of" after any of them is theirs too. */
export const PORTION_WORDS: [string[], Portion][] = [
  [["three", "quarters"], "threeQuarters"],
  [["a", "quarter"], "quarter"],
  [["quarter"], "quarter"],
  [["a", "half"], "half"],
  [["half"], "half"],
  [["most"], "threeQuarters"],
  [["all"], "all"],
  [["none"], "none"],
  [["nothing"], "none"],
];

/** Words before a drink's amount that only say it's rough: "about 200 ml juice". */
export const ROUGH_AMOUNT_WORDS: ReadonlySet<string> = new Set([
  ...["about", "around", "roughly", "approx", "approximately", "nearly", "almost", "maybe", "~"],
]);

/** Units a drink's volume or a food's energy is said in, lowercase ("fl oz" is two words). */
export const NUTRITION_UNITS: Record<
  string,
  { measure: "volume"; unit: UnitFor<"volume"> } | { measure: "energy"; unit: UnitFor<"energy"> }
> = {
  ml: { measure: "volume", unit: "mL" },
  mls: { measure: "volume", unit: "mL" },
  oz: { measure: "volume", unit: "fl oz" },
  floz: { measure: "volume", unit: "fl oz" },
  "fl oz": { measure: "volume", unit: "fl oz" },
  kcal: { measure: "energy", unit: "kcal" },
  cal: { measure: "energy", unit: "kcal" },
  cals: { measure: "energy", unit: "kcal" },
  calories: { measure: "energy", unit: "kcal" },
  kj: { measure: "energy", unit: "kJ" },
};
