import type { Portion } from "../../db/schema/timeline/nutrition";
import type { CaloriesEvent, EatenCalories, OtherTotals } from "./eatenCalories";

import { describe, expect, it } from "vitest";
import {
  drinkCalories,
  drinkNutrients,
  nextCalories,
  nutrientsAt,
  nutrientsPortion,
  startCalories,
  startNutrients,
} from "./eatenCalories";

const at = (portion: Portion): CaloriesEvent => ({ type: "portion", portion });
const typed = (kcal: number | null): CaloriesEvent => ({ type: "typed", kcal });
const suggest = (kcal: number, portion: Exclude<Portion, "none">): CaloriesEvent => ({
  type: "suggestion",
  suggestion: { kcal, portion },
});
const GONE: CaloriesEvent = { type: "suggestion", suggestion: null };
const NEW = startCalories(null, null);

/** The number shown after each event. */
const shown = (start: EatenCalories, events: CaloriesEvent[]) => {
  let state = start;
  return events.map((event) => (state = nextCalories(state, event)).kcal);
};

describe("calories that follow the portion", () => {
  it.each<[string, EatenCalories, [CaloriesEvent, number | null][]]>([
    [
      "a stored figure scales to each portion and comes back",
      startCalories("quarter", 80),
      [
        [at("half"), 160],
        [at("all"), 320],
        [at("none"), 0],
        [at("quarter"), 80],
      ],
    ],
    [
      "a typed number is the new figure",
      startCalories("quarter", 80),
      [
        [at("half"), 160],
        [typed(200), 200],
        [at("threeQuarters"), 300],
      ],
    ],
    [
      "whole kcal, and the figure's own portion gives it back unrounded",
      startCalories("threeQuarters", 100.5),
      [
        [at("quarter"), 34],
        [at("half"), 67],
        [at("threeQuarters"), 100.5],
      ],
    ],
    [
      "no figure stays empty, None included",
      NEW,
      [
        [at("half"), null],
        [at("none"), null],
        [at("all"), null],
      ],
    ],
    [
      "an emptied box forgets the figure",
      startCalories("half", 200),
      [
        [typed(null), null],
        [at("all"), null],
        [at("half"), null],
      ],
    ],
    [
      "typed before a portion, it is that portion's",
      NEW,
      [
        [typed(150), 150],
        [at("none"), 0],
        [at("half"), 150],
        [at("all"), 300],
      ],
    ],
    ["a stored 0 at None clears", startCalories("none", 0), [[at("half"), null]]],
    [
      "a 0 typed at None clears",
      NEW,
      [
        [at("none"), null],
        [typed(0), 0],
        [at("all"), null],
      ],
    ],
    [
      "a 0 typed at None keeps the earlier figure",
      startCalories("half", 200),
      [
        [at("none"), 0],
        [typed(0), 0],
        [at("all"), 400],
      ],
    ],
    [
      "a number above 0 at None is the next portion's",
      startCalories("none", 50),
      [
        [at("half"), 50],
        [at("none"), 0],
        [at("all"), 100],
      ],
    ],
  ])("%s", (_, start, steps) => {
    expect(
      shown(
        start,
        steps.map(([event]) => event),
      ),
    ).toEqual(steps.map(([, kcal]) => kcal));
  });

  it("never drifts, however often the portion changes", () => {
    const round = [at("quarter"), at("threeQuarters"), at("all"), at("none"), at("half")];
    const last = shown(startCalories("half", 333), Array.from({ length: 20 }, () => round).flat());
    expect(last.slice(-5)).toEqual([167, 500, 666, 0, 333]);
  });
});

describe("a suggested figure", () => {
  it.each<[string, EatenCalories, [CaloriesEvent, number | null][]]>([
    [
      "waits for a portion, scales, and gives way to the next",
      NEW,
      [
        [suggest(80, "quarter"), null],
        [at("half"), 160],
        [suggest(300, "all"), 150],
        [GONE, null],
        [at("all"), null],
      ],
    ],
    [
      "never touches a typed number",
      startCalories("half", null),
      [
        [typed(90), 90],
        [suggest(80, "quarter"), 90],
        [GONE, 90],
      ],
    ],
    ["never touches a stored number", startCalories("half", 90), [[suggest(80, "quarter"), 90]]],
    [
      "is the person's once they type over it",
      startCalories("half", null),
      [
        [suggest(80, "quarter"), 160],
        [typed(170), 170],
        [GONE, 170],
      ],
    ],
    [
      "fills a box the person emptied",
      startCalories("half", 90),
      [
        [typed(null), null],
        [suggest(80, "quarter"), 160],
      ],
    ],
  ])("%s", (_, start, steps) => {
    expect(
      shown(
        start,
        steps.map(([event]) => event),
      ),
    ).toEqual(steps.map(([, kcal]) => kcal));
  });
});

describe("a drink's numbers follow no portion", () => {
  it.each(["none", "half", "all"] as const)(
    "taken for a food, with half and then %s picked, it is as it was stored",
    (last) => {
      const totals = { nutrients: { sodium: 0, protein: 8 }, serving: "1 bottle", servings: 1 };
      const picks = ["half", last] as const;
      const calories = picks.reduce((state, pick) => nextCalories(state, at(pick)), startCalories(null, 150));
      expect(drinkCalories(calories)).toBe(150);
      const eaten = picks.reduce(nutrientsPortion, startNutrients(null, totals));
      expect(nutrientsAt(drinkNutrients(eaten))).toEqual(totals);
    },
  );

  it("a 0 typed for one is its number, with None picked before", () => {
    const none = nextCalories(startCalories("half", 80), at("none"));
    const zero = nextCalories(none, { type: "typed", kcal: 0, drink: true });
    expect(drinkCalories(zero)).toBe(0);
    // Taken for a food again, the None before it says nothing about it.
    expect(drinkCalories(nextCalories(zero, at("half")))).toBe(0);
  });
});

describe("the other totals follow the portion", () => {
  /** The totals after each portion picked. */
  const after = (portion: Portion | null, totals: OtherTotals, picks: Portion[]) => {
    let state = startNutrients(portion, totals);
    return picks.map((pick) => nutrientsAt((state = nutrientsPortion(state, pick))));
  };

  it.each<[string, Portion | null, OtherTotals, [Portion, OtherTotals][]]>([
    [
      "stored at a portion, they scale from it and come back unrounded; nothing had is no servings",
      "quarter",
      { nutrients: { sodium: 120.125, iron: 0 }, serving: "1 cup", servings: 0.5 },
      [
        ["half", { nutrients: { sodium: 240.25, iron: 0 }, serving: "1 cup", servings: 1 }],
        ["none", { nutrients: { sodium: 0, iron: 0 }, serving: "1 cup" }],
        ["quarter", { nutrients: { sodium: 120.125, iron: 0 }, serving: "1 cup", servings: 0.5 }],
      ],
    ],
    [
      "nutrients round to two decimals, servings to four",
      "threeQuarters",
      { nutrients: { protein: 10 }, servings: 1 },
      [["quarter", { nutrients: { protein: 3.33 }, servings: 0.3333 }]],
    ],
    [
      "stored at None, they are the first real portion's, but for the zeros",
      "none",
      { nutrients: { sodium: 0, protein: 6 }, servings: 1 },
      [
        ["half", { nutrients: { protein: 6 }, servings: 1 }],
        ["all", { nutrients: { protein: 12 }, servings: 2 }],
      ],
    ],
    ["only zeros stored at None leave nothing", "none", { nutrients: { sodium: 0 } }, [["all", {}]]],
    [
      "a drink's, turned into a food, are the first real portion's, zeros too",
      null,
      { nutrients: { totalFat: 0, protein: 8 }, serving: "1 bottle", servings: 1 },
      [
        ["none", { nutrients: { totalFat: 0, protein: 0 }, serving: "1 bottle" }],
        ["half", { nutrients: { totalFat: 0, protein: 8 }, serving: "1 bottle", servings: 1 }],
        ["all", { nutrients: { totalFat: 0, protein: 16 }, serving: "1 bottle", servings: 2 }],
      ],
    ],
  ])("%s", (_, portion, totals, steps) => {
    const picks = steps.map(([pick]) => pick);
    expect(after(portion, totals, picks)).toEqual(steps.map(([, shown]) => shown));
  });

  it.each([null, "none", "half"] as const)("left alone at %s, they are what was stored", (portion) => {
    const totals = { nutrients: { sodium: 0, protein: 1.234 }, serving: "1 cup", servings: 1.23456 };
    expect(nutrientsAt(startNutrients(portion, totals))).toEqual(totals);
    expect(nutrientsAt(startNutrients(portion, {}))).toEqual({});
  });

  it("divided by the servings had, they are the label's own numbers, at any portion", () => {
    const label = { sodium: 135, protein: 7.5, saturatedFat: 1.5 };
    const nutrients = Object.fromEntries(Object.entries(label).map(([name, amount]) => [name, amount * 1.5]));
    for (const totals of after("half", { nutrients, servings: 1.5 }, ["half", "all", "quarter"]))
      for (const [name, amount] of Object.entries(label))
        expect(totals.nutrients![name as keyof typeof label]! / totals.servings!).toBeCloseTo(amount, 1);
  });
});
