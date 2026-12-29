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
 * and Drink keeps what was typed; a drink's number follows no portion.
 */
export function useCalories(stored: NutritionDetails | undefined, units: UnitChoices) {
  type State = { calories: EatenCalories; drink: boolean; amount: AmountShown };
  const [{ calories, amount }, setState] = useState<State>(() => ({
    calories: startCalories(storedPortion(stored), stored?.energy ?? null),
    drink: stored?.item === "drink",
    amount: put("energy", stored?.energy, units),
  }));
  const kcalOf = ({ calories, drink }: Pick<State, "calories" | "drink">) =>
    drink ? drinkCalories(calories) : calories.kcal;
  // A number that stays the same keeps the text as it was typed.
  const change = (to: (now: State) => Pick<State, "calories" | "drink">) =>
    setState((now) => {
      const next = to(now);
      const kcal = kcalOf(next);
      return { ...next, amount: kcal === kcalOf(now) ? now.amount : put("energy", kcal, units) };
    });
  const send = (event: CaloriesEvent) =>
    change(({ calories, drink }) => ({ calories: nextCalories(calories, event), drink }));
  return {
    portion: calories.portion,
    amount,
    pickItem: (item: NutritionDetails["item"]) =>
      change(({ calories }) => ({ calories, drink: item === "drink" })),
    pickPortion: (portion: Portion) => send({ type: "portion", portion }),
    suggest: (suggestion: Extract<CaloriesEvent, { type: "suggestion" }>["suggestion"]) =>
      send({ type: "suggestion", suggestion }),
    type: (text: string) =>
      setState((now) => ({
        ...now,
        calories: nextCalories(now.calories, {
          type: "typed",
          drink: now.drink,
          kcal: amountFromInput("energy", text, now.amount.put, units),
        }),
        amount: { ...now.amount, text },
      })),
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
