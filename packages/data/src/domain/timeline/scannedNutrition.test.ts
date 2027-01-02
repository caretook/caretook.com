import type { ScannedNutrition } from "../scan/nutritionTarget";

import { expect, it } from "vitest";
import { nutritionDetailsZSchema } from "../../db/schema/timeline/nutrition";
import { nutritionAsHad } from "./scannedNutrition";

const food: ScannedNutrition = {
  name: null,
  item: "food",
  panel: true,
  serving: { text: "2/3 cup (55g)" },
  servingsPerContainer: 6,
  calories: { amount: 230 },
  nutrients: { totalFat: { amount: 8 }, protein: { amount: 3.5 }, iron: { amount: null, doubt: true } },
};
const drink: ScannedNutrition = { ...food, item: "drink", serving: { text: "12 fl oz (355 mL)" } };

it("a food's totals are the serving's times the servings had, all of it eaten", () => {
  expect(nutritionAsHad(food, 1).details).toEqual({
    item: "food",
    portion: "all",
    energy: 230,
    nutrients: { totalFat: 8, protein: 3.5 },
    serving: "2/3 cup (55g)",
    servings: 1,
  });
  expect(nutritionAsHad(food, 0.5).details).toMatchObject({
    energy: 115,
    nutrients: { totalFat: 4, protein: 1.75 },
    servings: 0.5,
  });
  const whole = nutritionAsHad(food, 6).details;
  expect(whole).toMatchObject({ energy: 1380, servings: 6 });
  expect(nutritionDetailsZSchema.safeParse(whole).success).toBe(true);
});

it("a drink's volume follows its serving, or what the person gave, and with neither it is missing", () => {
  expect(nutritionAsHad(drink, 2).details).toMatchObject({ item: "drink", volume: 710, energy: 460 });
  const can = { ...drink, serving: { text: "1 can" } };
  expect(nutritionAsHad(can, 2)).toEqual({ over: [], missing: "volume" });
  expect(nutritionAsHad(can, 2, { volume: 330 }).details).toMatchObject({ volume: 660 });
  expect(nutritionAsHad(food, 1, { item: "drink" }).missing).toBe("volume");
  expect(nutritionAsHad(drink, 1, { item: "food" }).details).toMatchObject({ item: "food", portion: "all" });
});

it("a total past what an entry holds is left out and named", () => {
  const misread = { ...food, calories: { amount: 2300 }, nutrients: { totalFat: { amount: 800 } } };
  const { over, details } = nutritionAsHad(misread, 3);
  expect(over).toEqual(["calories", "totalFat"]);
  expect(details).toEqual({
    item: "food",
    portion: "all",
    serving: "2/3 cup (55g)",
    servings: 3,
  });
});
