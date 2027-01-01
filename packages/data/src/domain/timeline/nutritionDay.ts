import type { NutritionDay, NutritionDetails } from "../../db/schema/timeline/nutrition";

// A day's food and drink, added up. The stored amounts are already what was
// eaten or drunk, so a portion or a number of servings changes nothing here.

/** Nothing was eaten, so there are no calories to be missing. */
const ateNone = (details: NutritionDetails) => details.item === "food" && details.portion === "none";

/** A day's sums from its food and drink; null when none was logged. */
export const nutritionDay = (day: readonly NutritionDetails[]): NutritionDay | null => {
  if (!day.length) return null;
  const drinks = day.flatMap((details) => (details.item === "drink" ? [details.volume] : []));
  const missing = day.filter((details) => details.energy == null && !ateNone(details)).length;
  const known = day.reduce((sum, details) => sum + (details.energy ?? 0), 0);
  return {
    entries: day.length,
    volume: drinks.length ? drinks.reduce((sum, volume) => sum + volume, 0) : null,
    energy: missing && !known ? null : known,
    missing,
  };
};
