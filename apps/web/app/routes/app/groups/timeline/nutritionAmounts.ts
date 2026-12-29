import type { CaloriesEvent, EatenCalories, OtherTotals } from "@caretook/data/domain";
import type { Measure, NutritionDetails, Portion, UnitChoices } from "@caretook/data/schema";

import { useState } from "react";
import {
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
 * and Drink keeps what was typed.
 */
export function useCalories(stored: NutritionDetails | undefined, units: UnitChoices) {
  const [{ calories, amount }, setState] = useState<{ calories: EatenCalories; amount: AmountShown }>(() => ({
    calories: startCalories(storedPortion(stored), stored?.energy ?? null),
    amount: put("energy", stored?.energy, units),
  }));
  // A number that stays the same keeps the text as it was typed.
  const send = (event: CaloriesEvent) =>
    setState((now) => {
      const next = nextCalories(now.calories, event);
      const same = next.kcal === now.calories.kcal;
      return { calories: next, amount: same ? now.amount : put("energy", next.kcal, units) };
    });
  return {
    portion: calories.portion,
    amount,
    pickPortion: (portion: Portion) => send({ type: "portion", portion }),
    suggest: (suggestion: Extract<CaloriesEvent, { type: "suggestion" }>["suggestion"]) =>
      send({ type: "suggestion", suggestion }),
    type: (text: string) =>
      setState((now) => ({
        calories: nextCalories(now.calories, {
          type: "typed",
          kcal: amountFromInput("energy", text, now.amount.put, units),
        }),
        amount: { ...now.amount, text },
      })),
  };
}

const NO_TOTALS: OtherTotals = {};

/** The totals stored beside the calories, which follow the portion as they do; removed all at once, and put back. */
export function useOtherTotals(stored: NutritionDetails | undefined) {
  const [held, setHeld] = useState(() => startNutrients(storedPortion(stored), stored ?? NO_TOTALS));
  const [removed, setRemoved] = useState(false);
  return {
    totals: removed ? NO_TOTALS : nutrientsAt(held),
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
