import type { CaloriesEvent, EatenCalories } from "@caretook/data/domain";
import type { FoodDetails, Measure, UnitChoices } from "@caretook/data/schema";

import { useState } from "react";
import { nextCalories, startCalories } from "@caretook/data/domain";
import { amountFromInput, amountInputValue } from "./entryFormData";

/** An amount's box: the text in it, and the canonical value the form last put there itself. */
export type AmountShown = { text: string; put: number | null };

const put = (measure: Measure, value: number | null | undefined, units: UnitChoices): AmountShown => ({
  text: amountInputValue(measure, value, units),
  put: value ?? null,
});

/** A food's portion and its calories, which follow it (`nextCalories`), in the user's unit. */
export function useFoodCalories(stored: FoodDetails | undefined, units: UnitChoices) {
  const [{ calories, amount }, setState] = useState<{ calories: EatenCalories; amount: AmountShown }>(() => ({
    calories: startCalories(stored?.portion ?? null, stored?.energy ?? null),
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
    pickPortion: (portion: FoodDetails["portion"]) => send({ type: "portion", portion }),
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
