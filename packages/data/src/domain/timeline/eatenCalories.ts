import type { NutritionTotals, Portion } from "../../db/schema/timeline/nutrition";

// A food's calories are what was eaten, so they follow how much was eaten:
// 80 at a quarter is 160 at half. Its other totals follow by the same rule.
// Pure: the nutrition form sends what happened and draws `kcal` and
// `nutrientsAt`. Only what was eaten is saved, never the whole plate's.

const SHARE: Record<Portion, number> = { none: 0, quarter: 0.25, half: 0.5, threeQuarters: 0.75, all: 1 };

/** An amount given at None (or before any portion) says nothing about the whole plate. */
const isPlaced = (held: Portion | null) => held !== null && held !== "none";

/** The portion an amount held at `held` belongs to once `picked` is: the first real one, if it had none. */
const heldAfter = (held: Portion | null, picked: Portion) =>
  isPlaced(held) || picked === "none" ? held : picked;

/** An amount held at one portion as it is at another, rounded to `decimals`; null while no portion is chosen. */
const amountAt = (amount: number, held: Portion | null, portion: Portion | null, decimals: number) => {
  if (held === portion) return amount;
  if (portion === null) return null;
  if (held === null || held === "none") return portion === "none" ? 0 : amount;
  const scale = 10 ** decimals;
  return Math.round(((amount * SHARE[portion]) / SHARE[held]) * scale) / scale;
};

/**
 * The last number given, which every portion is worked out from, so going back
 * to a portion gives its number again with no rounding carried over.
 */
type Figure = {
  kcal: number;
  /** The portion it was eaten at; null until one is chosen. */
  portion: Portion | null;
  /** Filled in from a past entry, not given by a person (or stored). */
  suggested: boolean;
};

export type EatenCalories = {
  portion: Portion | null;
  figure: Figure | null;
  /** The number to show and save; null for an empty box. */
  kcal: number | null;
};

export type CaloriesEvent =
  | { type: "portion"; portion: Portion }
  /** A number typed over the box's; null when it was emptied. A `drink`'s 0 is a number like any other. */
  | { type: "typed"; kcal: number | null; drink?: boolean }
  /** A past entry's number and the portion it was eaten at, or null once it no longer applies. */
  | { type: "suggestion"; suggestion: { kcal: number; portion: Exclude<Portion, "none"> } | null };

/** Whole kcal; a suggestion waits for the portion. */
const kcalAt = (portion: Portion | null, figure: Figure | null): number | null =>
  figure && amountAt(figure.kcal, figure.portion, portion, 0);

const show = (portion: Portion | null, figure: Figure | null): EatenCalories => ({
  portion,
  figure,
  kcal: kcalAt(portion, figure),
});

/** An entry's stored portion and calories, or a new one's (nulls). */
export const startCalories = (portion: Portion | null, kcal: number | null): EatenCalories =>
  show(portion, kcal === null ? null : { kcal, portion, suggested: false });

const portionPicked = ({ portion: from, figure }: EatenCalories, portion: Portion): EatenCalories => {
  if (!figure || portion === from) return show(portion, figure);
  const held = heldAfter(figure.portion, portion);
  // A 0 at None is no plate's number; any other belongs to the portion picked next.
  if (held !== figure.portion && figure.portion === "none" && figure.kcal === 0) return show(portion, null);
  return show(portion, { ...figure, portion: held });
};

const numberTyped = (
  { portion, figure }: EatenCalories,
  { kcal, drink }: Extract<CaloriesEvent, { type: "typed" }>,
): EatenCalories => {
  if (kcal === null) return show(portion, null);
  // 0 is what None means, so an earlier figure is kept for the next portion.
  if (!drink && kcal === 0 && portion === "none" && figure && figure.portion !== "none")
    return show(portion, { ...figure, suggested: false });
  // Nor is a drink's number given at the None picked while it was a food.
  return show(portion, { kcal, portion: drink && portion === "none" ? null : portion, suggested: false });
};

/** The state after something happened in the form. */
export const nextCalories = (state: EatenCalories, event: CaloriesEvent): EatenCalories => {
  switch (event.type) {
    case "portion":
      return portionPicked(state, event.portion);
    case "typed":
      return numberTyped(state, event);
    case "suggestion":
      // A number a person gave is theirs.
      if (state.figure && !state.figure.suggested) return state;
      return show(state.portion, event.suggestion && { ...event.suggestion, suggested: true });
  }
};

/** A drink's calories: the last number given, for a drink has no portion to scale it by. */
export const drinkCalories = ({ figure }: EatenCalories): number | null => figure?.kcal ?? null;

/** The totals beside the calories, and the serving they came from. */
export type OtherTotals = Omit<NutritionTotals, "energy">;

/** An entry's other totals as they are held, and the portion the form shows. */
export type EatenNutrients = {
  held: OtherTotals & { portion: Portion | null };
  portion: Portion | null;
};

/** An entry's stored totals and the portion they were stored at (null for a drink). */
export const startNutrients = (
  portion: Portion | null,
  { nutrients, serving, servings }: OtherTotals,
): EatenNutrients => ({ held: { nutrients, serving, servings, portion }, portion });

/** The same totals as a drink's: as they were given, whatever portion was picked while it was a food. */
export const drinkNutrients = (state: EatenNutrients): EatenNutrients => ({
  ...state,
  portion: state.held.portion,
});

/** The state after a portion is picked. */
export const nutrientsPortion = ({ held }: EatenNutrients, picked: Portion): EatenNutrients => {
  const portion = heldAfter(held.portion, picked);
  // As with calories, a 0 at None is no plate's number.
  const nutrients =
    held.portion === "none" && portion !== "none"
      ? Object.fromEntries(Object.entries(held.nutrients ?? {}).filter(([, value]) => value !== 0))
      : held.nutrients;
  return { held: { ...held, nutrients, portion }, portion: picked };
};

/**
 * The totals to show and save, always worked out from the ones held, so going
 * back to a portion gives its numbers again. Nothing had is no servings.
 */
export const nutrientsAt = ({ held, portion }: EatenNutrients): OtherTotals => {
  const at = (amount: number, decimals: number) =>
    amountAt(amount, held.portion, portion, decimals) ?? undefined;
  const nutrients = Object.entries(held.nutrients ?? {}).map(([name, amount]) => [name, at(amount, 2)]);
  const servings = held.servings === undefined ? undefined : at(held.servings, 4);
  return {
    ...(nutrients.length > 0 && { nutrients: Object.fromEntries(nutrients) as OtherTotals["nutrients"] }),
    ...(held.serving !== undefined && { serving: held.serving }),
    ...(servings && { servings }),
  };
};
