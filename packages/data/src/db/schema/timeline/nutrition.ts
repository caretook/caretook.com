import type { TimelineEntryDetails } from "./timelineEntry";

import { z } from "zod";

// What the care recipient ate or drank (kind "nutrition"): one entry is one
// food or one drink. Client-safe: the same definitions drive the form, the
// row, the server and Jot.
//
// Amounts are stored canonical (a drink in mL, a food's energy in kcal) and
// converted only at the edges, as vitals are.

/** How much of a food was eaten, in order from nothing to all of it. */
export const PORTIONS = ["none", "quarter", "half", "threeQuarters", "all"] as const;
export type Portion = (typeof PORTIONS)[number];

/** Hard limits on the canonical amounts. */
export const NUTRITION_LIMITS = {
  /** A drink's volume, in mL. */
  volume: { min: 0, max: 5000 },
  /** A food's energy, in kcal. */
  energy: { min: 0, max: 5000 },
} as const;

const amount = (limit: { min: number; max: number }) => z.number().finite().min(limit.min).max(limit.max);

export const foodDetailsZSchema = z.strictObject({
  item: z.literal("food"),
  portion: z.enum(PORTIONS),
  energy: amount(NUTRITION_LIMITS.energy).nullish(),
});

export const drinkDetailsZSchema = z.strictObject({
  item: z.literal("drink"),
  volume: amount(NUTRITION_LIMITS.volume),
});

export const nutritionDetailsZSchema = z.discriminatedUnion("item", [
  foodDetailsZSchema,
  drinkDetailsZSchema,
]);

export type FoodDetails = z.infer<typeof foodDetailsZSchema>;
export type DrinkDetails = z.infer<typeof drinkDetailsZSchema>;
export type NutritionDetails = z.infer<typeof nutritionDetailsZSchema>;

/** A nutrition entry's details (a food or a drink), told from every other kind's. */
export const isNutritionDetails = (d: TimelineEntryDetails | null | undefined): d is NutritionDetails =>
  !!d && "item" in d && (d.item === "food" || d.item === "drink");
