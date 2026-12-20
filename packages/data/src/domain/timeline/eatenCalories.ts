import type { Portion } from "../../db/schema/timeline/nutrition";

// A food's calories are what was eaten, so they follow how much was eaten:
// 80 at a quarter is 160 at half. Pure: the nutrition form sends what happened
// and draws `kcal`. Only the eaten figure is saved, never the whole plate's.

const SHARE: Record<Portion, number> = { none: 0, quarter: 0.25, half: 0.5, threeQuarters: 0.75, all: 1 };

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
  /** A number typed over the box's; null when it was emptied. */
  | { type: "typed"; kcal: number | null }
  /** A past entry's number and the portion it was eaten at, or null once it no longer applies. */
  | { type: "suggestion"; suggestion: { kcal: number; portion: Exclude<Portion, "none"> } | null };

/** A figure given at None (or before any portion) says nothing about the whole plate. */
const isPlaced = (figure: Figure) => figure.portion !== null && figure.portion !== "none";

const kcalAt = (portion: Portion | null, figure: Figure | null): number | null => {
  if (!figure) return null;
  if (figure.portion === portion) return figure.kcal;
  // A suggestion waits for the portion.
  if (portion === null) return null;
  if (!figure.portion || figure.portion === "none") return portion === "none" ? 0 : figure.kcal;
  return Math.round((figure.kcal * SHARE[portion]) / SHARE[figure.portion]);
};

const show = (portion: Portion | null, figure: Figure | null): EatenCalories => ({
  portion,
  figure,
  kcal: kcalAt(portion, figure),
});

/** An entry's stored portion and calories, or a new one's (nulls). */
export const startCalories = (portion: Portion | null, kcal: number | null): EatenCalories =>
  show(portion, kcal === null ? null : { kcal, portion, suggested: false });

const portionPicked = ({ portion: from, figure }: EatenCalories, portion: Portion): EatenCalories => {
  if (!figure || isPlaced(figure) || portion === "none" || portion === from) return show(portion, figure);
  // A 0 at None is no plate's number; any other belongs to the portion picked next.
  if (figure.portion === "none" && figure.kcal === 0) return show(portion, null);
  return show(portion, { ...figure, portion });
};

const numberTyped = ({ portion, figure }: EatenCalories, kcal: number | null): EatenCalories => {
  if (kcal === null) return show(portion, null);
  // 0 is what None means, so an earlier figure is kept for the next portion.
  if (kcal === 0 && portion === "none" && figure && figure.portion !== "none")
    return show(portion, { ...figure, suggested: false });
  return show(portion, { kcal, portion, suggested: false });
};

/** The state after something happened in the form. */
export const nextCalories = (state: EatenCalories, event: CaloriesEvent): EatenCalories => {
  switch (event.type) {
    case "portion":
      return portionPicked(state, event.portion);
    case "typed":
      return numberTyped(state, event.kcal);
    case "suggestion":
      // A number a person gave is theirs.
      if (state.figure && !state.figure.suggested) return state;
      return show(state.portion, event.suggestion && { ...event.suggestion, suggested: true });
  }
};
