import type { TimelineEntryDetails } from "./timelineEntry";

import { z } from "zod";

// What the care recipient ate or drank (kind "nutrition"): one entry is one
// food or one drink. Client-safe: the same definitions drive the form, the
// row, the server and Jot.
//
// Amounts are stored canonical (a drink's volume in mL, energy in kcal) and
// converted only at the edges, as vitals are. The other totals of a Nutrition
// Facts panel are kept in the unit the label prints.

/** How much of a food was eaten, in order from nothing to all of it. */
export const PORTIONS = ["none", "quarter", "half", "threeQuarters", "all"] as const;
export type Portion = (typeof PORTIONS)[number];

/** Hard limits on the canonical amounts. */
export const NUTRITION_LIMITS = {
  /** A drink's volume, in mL. */
  volume: { min: 0, max: 5000 },
  /** The energy of what was eaten or drunk, in kcal. */
  energy: { min: 0, max: 5000 },
  /** The label's serving, in letters, and how many of them were had. */
  serving: { max: 60 },
  servings: { max: 100 },
} as const;

const amount = (limit: { min: number; max: number }) => z.number().finite().min(limit.min).max(limit.max);

/**
 * A Nutrition Facts panel's rows after its calories, in the panel's order:
 * each one's unit, and the row it is listed under where it is part of another.
 * A new one needs a line here and its name in `nutritionText`.
 */
export const NUTRIENTS = {
  totalFat: { unit: "g" },
  saturatedFat: { unit: "g", parent: "totalFat" },
  transFat: { unit: "g", parent: "totalFat" },
  cholesterol: { unit: "mg" },
  sodium: { unit: "mg" },
  totalCarbohydrate: { unit: "g" },
  dietaryFiber: { unit: "g", parent: "totalCarbohydrate" },
  totalSugars: { unit: "g", parent: "totalCarbohydrate" },
  addedSugars: { unit: "g", parent: "totalSugars" },
  protein: { unit: "g" },
  vitaminD: { unit: "mcg" },
  calcium: { unit: "mg" },
  iron: { unit: "mg" },
  potassium: { unit: "mg" },
} as const satisfies Record<string, { unit: "g" | "mg" | "mcg"; parent?: string }>;
export type Nutrient = keyof typeof NUTRIENTS;

/** The most of one nutrient, by its unit: it catches a slip, not an unusual meal. */
export const NUTRIENT_MAX = { g: 1_000, mg: 50_000, mcg: 10_000 } as const;

const nutrientShape = Object.fromEntries(
  Object.entries(NUTRIENTS).map(([nutrient, { unit }]) => [
    nutrient,
    amount({ min: 0, max: NUTRIENT_MAX[unit] }).optional().describe(`In ${unit}.`),
  ]),
) as Record<Nutrient, z.ZodOptional<z.ZodNumber>>;

/** The known nutrients; one that isn't known is left out, and 0 is a real 0. */
export const nutrientsZSchema = z.strictObject(nutrientShape);
export type Nutrients = z.infer<typeof nutrientsZSchema>;

/** The nutrients without the unknown ones, or undefined when none is known: an empty object is never stored. */
export const knownNutrients = (nutrients: Nutrients | null | undefined): Nutrients | undefined => {
  const known = Object.entries(nutrients ?? {}).filter(([, value]) => value !== undefined);
  return known.length ? Object.fromEntries(known) : undefined;
};

/**
 * The nutrition totals, all optional: one shape for a food and a drink, tied to
 * neither, so that a saved meal would carry this same one.
 *
 * The totals are always what was eaten or drunk, never the whole plate's or one
 * serving's. `serving` and `servings` only say where they came from: the totals
 * divided by `servings` are the label's own numbers.
 */
export const nutritionTotalsShape = {
  energy: amount(NUTRITION_LIMITS.energy).nullish(),
  nutrients: nutrientsZSchema.nullish(),
  /** The serving the label's numbers are for: "1 bottle (237 mL)". */
  serving: z.string().trim().min(1).max(NUTRITION_LIMITS.serving.max).optional(),
  /** How many of those servings were had. */
  servings: z.number().finite().positive("Enter more than 0").max(NUTRITION_LIMITS.servings.max).optional(),
};
export type NutritionTotals = z.infer<z.ZodObject<typeof nutritionTotalsShape>>;

export const foodDetailsZSchema = z.strictObject({
  item: z.literal("food"),
  portion: z.enum(PORTIONS),
  ...nutritionTotalsShape,
});

export const drinkDetailsZSchema = z.strictObject({
  item: z.literal("drink"),
  volume: amount(NUTRITION_LIMITS.volume),
  ...nutritionTotalsShape,
});

export const nutritionDetailsZSchema = z.discriminatedUnion("item", [
  foodDetailsZSchema,
  drinkDetailsZSchema,
]);

export type FoodDetails = z.infer<typeof foodDetailsZSchema>;
export type DrinkDetails = z.infer<typeof drinkDetailsZSchema>;
export type NutritionDetails = z.infer<typeof nutritionDetailsZSchema>;

/** A day's food and drink added up (`nutritionDay`), in the stored units. */
export type NutritionDay = {
  /** How many foods and drinks were logged. */
  entries: number;
  /** The drinks' volume; null when nothing was drunk. */
  volume: number | null;
  /** The known calories; null when some are missing and the rest add up to nothing. */
  energy: number | null;
  /** How many of the entries have no calories. */
  missing: number;
};

/** A nutrition entry's details (a food or a drink), told from every other kind's. */
export const isNutritionDetails = (d: TimelineEntryDetails | null | undefined): d is NutritionDetails =>
  !!d && "item" in d && (d.item === "food" || d.item === "drink");
