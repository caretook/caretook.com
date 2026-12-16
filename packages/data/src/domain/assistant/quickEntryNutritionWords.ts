import type { Portion } from "../../db/schema/timeline/nutrition";
import type { UnitFor } from "../../db/schema/timeline/vitals";

// The words quick entry reads as nutrition: verbs that say something was eaten
// or drunk, how much of a food, and the units a drink or a food's energy is
// measured in. Kept off the domain entry point (index.ts), like the vital words.

/** Verbs that say a food was eaten: "ate half lunch". */
export const FOOD_VERBS: ReadonlySet<string> = new Set(["ate", "eaten"]);

/** Verbs that say a drink was had: "drank 8 oz water". */
export const DRINK_VERBS: ReadonlySet<string> = new Set(["drank", "drink"]);

/** How much of a food was eaten, by its words (longest first); an "of" after any of them is theirs too. */
export const PORTION_WORDS: [string[], Portion][] = [
  [["three", "quarters"], "threeQuarters"],
  [["a", "quarter"], "quarter"],
  [["quarter"], "quarter"],
  [["a", "half"], "half"],
  [["half"], "half"],
  [["all"], "all"],
  [["none"], "none"],
  [["nothing"], "none"],
];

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
