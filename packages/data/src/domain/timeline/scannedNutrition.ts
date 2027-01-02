import type {
  Nutrient,
  NUTRIENT_MAX,
  NUTRITION_LIMITS,
  NutritionDetails,
  Nutrients,
} from "../../db/schema/timeline/nutrition";
import type { ScannedNutrition } from "../scan/nutritionTarget";

import { NUTRIENT_UNITS, servingVolume } from "../scan/nutritionFacts";

// A scanned Nutrition Facts panel says what one serving has; an entry holds what was eaten or drunk. This is the one
// place that multiplies.

/** The most of each total an entry holds: typed as the schema's, so a change there fails here. */
const ENERGY_MAX: (typeof NUTRITION_LIMITS)["energy"]["max"] = 5000;
const VOLUME_MAX: (typeof NUTRITION_LIMITS)["volume"]["max"] = 5000;
const MOST: typeof NUTRIENT_MAX = { g: 1_000, mg: 50_000, mcg: 10_000 };
const SERVINGS_MAX: (typeof NUTRITION_LIMITS)["servings"]["max"] = 100;

/** What the person says over what was read. `volume`: one serving's, in mL. */
export type NutritionSaid = { item?: "food" | "drink"; volume?: number };
/** `over`: the totals past what an entry holds, left out of `details` and to be asked. */
export type NutritionHad = { over: readonly ("calories" | Nutrient)[] } & (
  | { details: NutritionDetails; missing?: undefined }
  /** A drink's entry holds how much was drunk, and nothing says how much a serving is. */
  | { details?: undefined; missing: "volume" }
);

const rounded = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** What was eaten or drunk of a scanned food: `had` servings of it. */
export function nutritionAsHad(
  {
    item: read,
    serving,
    calories,
    nutrients,
  }: Pick<ScannedNutrition, "item" | "serving" | "calories" | "nutrients">,
  had: number,
  said: NutritionSaid = {},
): NutritionHad {
  const servings = Math.min(rounded(had, 4), SERVINGS_MAX);
  const over: ("calories" | Nutrient)[] = [];
  const total = (
    key: "calories" | Nutrient,
    one: number | null | undefined,
    max: number,
    decimals: number,
  ) => {
    if (one == null) return undefined;
    const all = rounded(one * servings, decimals);
    if (all <= max) return all;
    over.push(key);
    return undefined;
  };
  const energy = total("calories", calories?.amount, ENERGY_MAX, 0);
  const known = (Object.keys(NUTRIENT_UNITS) as Nutrient[]).flatMap((name) => {
    const all = total(name, nutrients[name]?.amount, MOST[NUTRIENT_UNITS[name]], 2);
    return all === undefined ? [] : [[name, all] as const];
  });
  const totals = {
    ...(energy !== undefined && { energy }),
    ...(known.length > 0 && { nutrients: Object.fromEntries(known) as Nutrients }),
    ...(serving && { serving: serving.text }),
    servings,
  };
  if ((said.item ?? read) === "food") return { over, details: { item: "food", portion: "all", ...totals } };
  const volume = said.volume ?? (serving ? servingVolume(serving.text) : null);
  const drunk = volume && rounded(volume * servings, 0);
  // A misread volume is no volume: asked as one that wasn't read.
  if (!drunk || drunk > VOLUME_MAX) return { over, missing: "volume" };
  return { over, details: { item: "drink", volume: drunk, ...totals } };
}
