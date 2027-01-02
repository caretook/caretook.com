import { describe, expect, it } from "vitest";
import { isNutritionFacts, nutritionIn, servingVolume } from "./nutritionFacts";
import {
  APART,
  AS_PREPARED,
  CAN,
  DRINK,
  PLAIN,
  PLAIN_SAYS,
  POWDER,
  TWO_COLUMNS,
} from "./nutritionPanels.fixture";
import type { ScanLine } from "./scanText";

const amounts = (lines: readonly ScanLine[]) => {
  const { calories, nutrients } = nutritionIn(lines);
  return Object.fromEntries(
    Object.entries({ calories, ...nutrients }).map(([key, said]) => [key, said?.amount]),
  );
};

describe("a Nutrition Facts panel", () => {
  it("gives every row its own number, none of a percent, a footnote or another row", () => {
    expect(amounts(PLAIN)).toEqual(PLAIN_SAYS);
    const { serving, servingsPerContainer, nutrients, calories } = nutritionIn(PLAIN);
    expect([serving?.text, servingsPerContainer]).toEqual(["2/3 cup (55g)", 8]);
    expect([calories, ...Object.values(nutrients)].filter((one) => one?.doubt)).toEqual([]);
  });

  it("pairs a name with the amount beside or under it, and doubts a wrong unit and a 'less than'", () => {
    const { calories, nutrients } = nutritionIn(APART);
    expect(calories).toMatchObject({ amount: 150, row: "Calories\n150" });
    expect(nutrients).toEqual({
      totalFat: { amount: 7, row: "Total Fat 7g" },
      sodium: { amount: 95, row: "Sodium 95g", doubt: true },
      dietaryFiber: { amount: 1, row: "Dietary Fiber less than 1g", doubt: true },
      protein: { amount: 2, row: "Protin 2g" },
    });
  });

  it("keeps a row whose amount can't be told, in doubt with no number", () => {
    const lines = PLAIN.map((line) =>
      line.text.startsWith("Total Fat 8g") ? { ...line, text: "Total Fat 89 10%" } : line,
    );
    expect(nutritionIn(lines).nutrients.totalFat).toEqual({
      amount: null,
      row: "Total Fat 89 10%",
      doubt: true,
    });
  });

  it.each([
    ["two columns", TWO_COLUMNS],
    ["as prepared", AS_PREPARED],
  ])("reads no number of a panel with %s, and says why", (_, lines) => {
    const said = nutritionIn(lines);
    expect(said).toMatchObject({ unread: "columns", nutrients: {}, serving: { text: "2/3 cup (55g)" } });
    expect(said.calories).toBeUndefined();
  });

  it("is known by its heading, a letter or two misread or not, and never under a supplement's", () => {
    expect(isNutritionFacts(PLAIN)).toBe(true);
    expect(isNutritionFacts([{ text: "Nutrltion Fact" }])).toBe(true);
    expect(isNutritionFacts(PLAIN.slice(1))).toBe(false);
    expect(isNutritionFacts(POWDER)).toBe(false);
    expect(isNutritionFacts([...PLAIN, ...POWDER])).toBe(false);
  });

  it("knows a serving's volume, and that a can has none", () => {
    const volume = (lines: readonly ScanLine[]) => servingVolume(nutritionIn(lines).serving!.text);
    expect(volume(DRINK)).toBe(355);
    expect(volume(CAN)).toBeNull();
    expect([servingVolume("8 fl oz"), servingVolume("1 L"), servingVolume("2/3 cup (55g)")]).toEqual([
      237,
      1000,
      null,
    ]);
  });
});
