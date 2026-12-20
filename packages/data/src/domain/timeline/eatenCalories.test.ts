import type { Portion } from "../../db/schema/timeline/nutrition";
import type { CaloriesEvent, EatenCalories } from "./eatenCalories";

import { describe, expect, it } from "vitest";
import { nextCalories, startCalories } from "./eatenCalories";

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
