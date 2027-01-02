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

  it.each([
    ["an ingredients list on its right", "Ingredients: Made-up oats,", 0.7, 0.4],
    ["a footnote on its right", "*The % Daily Value (DV) tells you", 0.6, 0.3],
  ])("keeps every row beside %s", (_, text, x, y) => {
    const beside = { text, box: { x, y, width: 0.25, height: 0.02 } };
    expect(amounts([...PLAIN, beside])).toEqual(PLAIN_SAYS);
    // Nor where its heading wasn't read, or the list stands on its left.
    expect(amounts([...PLAIN.slice(1), beside])).toEqual(PLAIN_SAYS);
    // Nor on a tilted photo, where it begins just inside the heading's width.
    expect(amounts([...PLAIN, { ...beside, box: { ...beside.box, x: 0.39 } }])).toEqual(PLAIN_SAYS);
    const left = { ...beside, box: { ...beside.box, x: 0 } };
    const moved = PLAIN.map((line) => ({ ...line, box: { ...line.box!, x: line.box!.x + 0.3 } }));
    expect(amounts([...moved, left])).toEqual(PLAIN_SAYS);
  });

  it("is one column where its servings are read in two pieces, and knows a serving said as about so many", () => {
    const at = (text: string, x: number, y: number) => ({ text, box: { x, y, width: 0.2, height: 0.02 } });
    const said = nutritionIn([
      ...PLAIN.filter(({ text }) => !/^(?:8 servings|Serving size)/.test(text)),
      at("About 8 servings", 0.1, 0.11),
      at("per container", 0.32, 0.11),
      at("Serving size About 15 chips (28g)", 0.1, 0.14),
    ]);
    expect(said).toMatchObject({
      servingsPerContainer: 8,
      serving: { text: "15 chips (28g)", row: "Serving size About 15 chips (28g)" },
      calories: { amount: 230 },
    });
    expect(said.unread).toBeUndefined();
  });

  it("has two columns where one is headed by a serving and the other by the container", () => {
    const at = (text: string, x: number) => ({ text, box: { x, y: 0.17, width: 0.15, height: 0.02 } });
    const heads = [at("Per 1 serving", 0.3), at("Per container", 0.55)];
    expect(nutritionIn([...PLAIN, ...heads]).unread).toBe("columns");
  });

  it("names what a small panel says it leaves out, over two lines", () => {
    const at = (text: string, y: number) => ({ text, box: { x: 0.1, y, width: 0.4, height: 0.02 } });
    const small = [
      ...PLAIN.slice(0, 10),
      at("Not a significant source of trans fat, dietary", 0.7),
      at("fiber, vitamin D and", 0.72),
      { text: "iron.", box: { x: 0.1, y: 0.74, width: 0.03, height: 0.02 } },
    ];
    expect(nutritionIn(small).insignificant).toEqual(["transFat", "dietaryFiber", "vitaminD", "iron"]);
    expect(nutritionIn(PLAIN).insignificant).toBeUndefined();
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

  it.each([
    ["1/2 fl oz", 15],
    ["1/2 L", 500],
    ["1 1/2 L", 1500],
    ["1½ fl oz", 44],
    ["8 fl oz / 240 mL", 240],
    [".5 L", 500],
    ["1,000 mL", 1000],
    ["1/0 L", null],
    ["1.5/2 L", null],
    ["1⁄2 L", 500],
    ["approx.240 mL", 240],
    ["approx.5 L", null],
    ["Serving size....5 L", null],
    ["(about).5 L (17 fl oz)", 503],
    ["Serving size....240 mL", 240],
    ["~.5 L", 500],
    ["=.5 L", 500],
  ])("reads the whole of a volume's number: %s", (serving, volume) => {
    expect(servingVolume(serving)).toBe(volume);
  });
});
