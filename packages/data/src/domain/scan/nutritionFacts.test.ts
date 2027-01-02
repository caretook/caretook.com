import { describe, expect, it } from "vitest";
import { isNutritionFacts, measureVolume, nutritionIn, servingVolume } from "./nutritionFacts";
import {
  APART,
  AS_PREPARED,
  CAN,
  DRINK,
  PLAIN,
  PLAIN_SAYS,
  POWDER,
  RUNNING,
  RUNNING_SAYS,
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
      // Its g may be read as a 9.
      rivals: [8, 89],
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

  it("reads a small bottle's, one text whose facts go on from line to line, a line read in pieces or not", () => {
    expect(amounts(RUNNING)).toEqual(RUNNING_SAYS);
    const said = nutritionIn(RUNNING);
    expect(said).toMatchObject({ serving: { text: "1 tsp (5mL)" }, servingsPerContainer: 47 });
    expect(Object.values(said.nutrients).filter(({ doubt }) => doubt)).toEqual([]);
    expect(said.nutrients.totalCarbohydrate!.row).toBe([RUNNING[3]!.text, RUNNING[4]!.text].join("\n"));
    const halves = RUNNING.flatMap(({ text, box }) => {
      const cut = text.indexOf(" ", text.length / 2);
      const width = box!.width / 2;
      return [
        { text: text.slice(0, cut), box: { ...box!, width } },
        { text: text.slice(cut), box: { ...box!, x: box!.x + width, y: box!.y + 0.004, width } },
      ];
    });
    expect(amounts(halves)).toEqual(RUNNING_SAYS);
  });

  it("pairs no name with an amount over a line of running text that wasn't read", () => {
    const { nutrients } = nutritionIn(RUNNING.filter((_, i) => i !== 3));
    expect(nutrients.totalCarbohydrate).toBeUndefined();
    expect(nutrients).toMatchObject({ transFat: { amount: 0 }, dietaryFiber: { amount: 0 } });
  });

  it("doubts what running text says twice with two amounts, and one with its unit misread", () => {
    const lines = [
      "Calories 5, Sodium 190mg, Total Fat 89, Protein 1g,",
      "Calories 9, Sodium 380mg, Iron 0mg,",
    ];
    expect(nutritionIn(lines.map((text) => ({ text }))).nutrients).toMatchObject({
      sodium: { amount: 190, doubt: true, rivals: [380] },
      totalFat: { amount: null, doubt: true, rivals: [8, 89] },
      protein: { amount: 1 },
    });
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

  it.each([
    ["1 cup", 240],
    ["1 1/2 cups", 360],
    ["2 Tbsp (30g)", 30],
    ["1 can", null],
    ["1/0 cup", null],
  ])("knows what a kitchen measure holds: %s", (serving, volume) => {
    expect(measureVolume(serving)).toBe(volume);
  });
});
