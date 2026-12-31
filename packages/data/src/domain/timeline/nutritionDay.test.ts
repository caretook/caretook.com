import type { NutritionDetails, Portion } from "../../db/schema/timeline/nutrition";

import { describe, expect, it } from "vitest";
import { nutritionDay } from "./nutritionDay";

const food = (portion: Portion, energy?: number | null): NutritionDetails => ({
  item: "food",
  portion,
  energy,
});
const drink = (volume: number, energy?: number | null): NutritionDetails => ({
  item: "drink",
  volume,
  energy,
});

describe("nutritionDay", () => {
  it("is null for a day with no food or drink", () => {
    expect(nutritionDay([])).toBeNull();
  });

  it("adds food and drink calories as stored, whatever the portion or servings", () => {
    const shake: NutritionDetails = { item: "drink", volume: 240, energy: 150, servings: 2 };
    expect(nutritionDay([food("half", 600), shake, drink(200, 0)])).toEqual({
      entries: 3,
      volume: 440,
      energy: 750,
      missing: 0,
    });
  });

  it("counts an entry with no calories as missing, water too", () => {
    expect(nutritionDay([food("all", 300), food("quarter", null), drink(240)])).toEqual({
      entries: 3,
      volume: 240,
      energy: 300,
      missing: 2,
    });
  });

  it("takes Ate none with no calories as 0", () => {
    expect(nutritionDay([food("none")])).toEqual({ entries: 1, volume: null, energy: 0, missing: 0 });
  });

  it("has no calories to give when all that is known is 0 and some are missing", () => {
    expect(nutritionDay([food("all"), food("none", 0)])).toMatchObject({ energy: null, missing: 1 });
  });
});
