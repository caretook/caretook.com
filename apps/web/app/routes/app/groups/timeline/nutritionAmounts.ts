import type { CaloriesEvent, EatenCalories, OtherTotals } from "@caretook/data/domain";
import type { Measure, NutritionDetails, Portion, UnitChoices } from "@caretook/data/schema";

import { useState } from "react";
import {
  drinkCalories,
  drinkNutrients,
  nextCalories,
  nutrientsAt,
  nutrientsPortion,
  startCalories,
  startNutrients,
} from "@caretook/data/domain";
import { amountFromInput, amountInputValue } from "./entryFormData";

/** An amount's box: the text in it, and the canonical value the form last put there itself. */
export type AmountShown = { text: string; put: number | null };

const put = (measure: Measure, value: number | null | undefined, units: UnitChoices): AmountShown => ({
  text: amountInputValue(measure, value, units),
  put: value ?? null,
});

/** The portion stored amounts were eaten at; a drink has none. */
const storedPortion = (stored: NutritionDetails | undefined) =>
  stored?.item === "food" ? stored.portion : null;

/**
 * A food's or drink's calories, in the user's unit, and a food's portion,
 * which they follow (`nextCalories`). One state for both, so switching Food
 * and Drink (`item`) keeps what was typed; a drink's number follows no portion.
 */
export function useCalories(
  stored: NutritionDetails | undefined,
  item: NutritionDetails["item"],
  units: UnitChoices,
) {
  const kcalOf = (calories: EatenCalories) => (item === "drink" ? drinkCalories(calories) : calories.kcal);
  // `box`: the text last typed (or stored), with the number it stands for.
  const [{ calories, box }, setState] = useState(() => {
    const calories = startCalories(storedPortion(stored), stored?.energy ?? null);
    return { calories, box: { ...put("energy", stored?.energy, units), kcal: kcalOf(calories) } };
  });
  // The text stands while its number does; any other number is put there by the form.
  const kcal = kcalOf(calories);
  const amount: AmountShown = kcal === box.kcal ? box : put("energy", kcal, units);
  const send = (event: CaloriesEvent) =>
    setState((now) => ({ ...now, calories: nextCalories(now.calories, event) }));
  return {
    portion: calories.portion,
    amount,
    pickPortion: (portion: Portion) => send({ type: "portion", portion }),
    suggest: (suggestion: Extract<CaloriesEvent, { type: "suggestion" }>["suggestion"]) =>
      send({ type: "suggestion", suggestion }),
    type: (text: string) => {
      const typed = amountFromInput("energy", text, amount.put, units);
      const next = nextCalories(calories, { type: "typed", drink: item === "drink", kcal: typed });
      setState({ calories: next, box: { text, put: amount.put, kcal: kcalOf(next) } });
    },
  };
}

const NO_TOTALS: OtherTotals = {};

/** The totals stored beside the calories, which follow a food's portion as they do; removed all at once, and put back. */
export function useOtherTotals(stored: NutritionDetails | undefined, item: NutritionDetails["item"]) {
  const [held, setHeld] = useState(() => startNutrients(storedPortion(stored), stored ?? NO_TOTALS));
  const [removed, setRemoved] = useState(false);
  return {
    totals: removed ? NO_TOTALS : nutrientsAt(item === "drink" ? drinkNutrients(held) : held),
    pickPortion: (portion: Portion) => setHeld((now) => nutrientsPortion(now, portion)),
    remove: () => setRemoved(true),
    putBack: () => setRemoved(false),
  };
}

/** A drink's amount in the user's unit: a suggested one fills only a box no person filled. */
export function useDrinkAmount(stored: number | undefined, units: UnitChoices) {
  const [amount, setAmount] = useState<AmountShown & { suggested: boolean }>(() => ({
    ...put("volume", stored, units),
    suggested: false,
  }));
  return {
    amount,
    suggest: (volume: number | null) =>
      setAmount((now) =>
        now.suggested || now.text === ""
          ? { ...put("volume", volume, units), suggested: volume !== null }
          : now,
      ),
    type: (text: string) => setAmount((now) => ({ ...now, text, suggested: false })),
  };
}
