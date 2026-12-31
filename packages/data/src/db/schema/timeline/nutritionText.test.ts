import type { NutritionDay, NutritionDetails } from "./nutrition";
import type { UnitChoices } from "./vitals";

import { describe, expect, it } from "vitest";
import { serverText } from "../../../i18n/server";
import { ENGLISH, wordsOf } from "../../../i18n/words";
import { DEFAULT_UNITS, unitChoicesZSchema } from "../app-shell/userPreferences";
import { NUTRIENTS, PORTIONS } from "./nutrition";
import {
  nutrientLines,
  nutrientsText,
  nutritionDayText,
  nutritionLine,
  nutritionTitle,
  servingLine,
} from "./nutritionText";
import { measureFromDisplay } from "./vitals";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es", "es-419");
const METRIC: UnitChoices = { ...DEFAULT_UNITS, volume: "mL", energy: "kcal" };
const IMPERIAL: UnitChoices = { ...DEFAULT_UNITS, volume: "fl oz", energy: "kJ" };

describe("nutritionLine", () => {
  it.each(PORTIONS)("writes the portion %s in each language, energy or not", (portion) => {
    const english = nutritionLine({ item: "food", portion }, METRIC);
    const spanish = nutritionLine({ item: "food", portion }, METRIC, SPANISH);
    expect(english).not.toBe(spanish);
    expect(nutritionLine({ item: "food", portion, energy: 600 }, METRIC)).toBe(`${english} · 600 kcal`);
    expect(nutritionLine({ item: "food", portion, energy: null }, METRIC)).toBe(english);
    expect(nutritionLine({ item: "food", portion, energy: 600 }, METRIC, SPANISH)).toBe(
      `${spanish} · 600 kcal`,
    );
  });

  it("gives every portion its own words", () => {
    const lines = PORTIONS.map((portion) => nutritionLine({ item: "food", portion }, METRIC));
    expect(new Set(lines).size).toBe(PORTIONS.length);
    expect(nutritionLine({ item: "food", portion: "half", energy: 600 }, METRIC)).toBe("Ate half · 600 kcal");
  });

  const cases: [NutritionDetails, UnitChoices, string][] = [
    [{ item: "food", portion: "half", energy: 600 }, IMPERIAL, "Ate half · 2510 kJ"],
    [{ item: "drink", volume: 240 }, METRIC, "240 mL"],
    [{ item: "drink", volume: 240, energy: 150 }, METRIC, "240 mL · 150 kcal"],
    [{ item: "drink", volume: 240, energy: null }, METRIC, "240 mL"],
    [{ item: "drink", volume: 240 }, IMPERIAL, "8.1 fl oz"],
  ];
  it.each(cases)("%j in the user's units", (details, units, line) => {
    expect(nutritionLine(details, units)).toBe(line);
  });

  it("stores kJ typed as kcal, and writes the decimal as the locale does", () => {
    expect(measureFromDisplay("energy", 2510, IMPERIAL)).toBeCloseTo(599.9, 1);
    const spain = wordsOf(serverText("es", { throwOnMissing: true }), "es", "es-ES");
    expect(nutritionLine({ item: "drink", volume: 240 }, IMPERIAL, spain)).toBe("8,1 fl oz");
  });
});

describe("nutritionDayText", () => {
  const FULL: NutritionDay = { entries: 5, volume: 1200, energy: 600, missing: 0 };
  const said = (day: Partial<NutritionDay>, units = METRIC, words = ENGLISH) =>
    nutritionDayText({ ...FULL, ...day }, units, words);

  it("says about, never a bare number", () => {
    expect(said({})).toEqual([
      { text: "Drinks about 1200\u00a0mL", highlight: true },
      { text: "About 600\u00a0kcal", highlight: true },
    ]);
  });

  it("says at least when calories are missing, and on how many", () => {
    expect(said({ volume: null, missing: 2 })).toEqual([
      { text: "At least 600\u00a0kcal", detail: "calories missing on 2 of 5", highlight: true },
    ]);
  });

  it("gives no number when no calories are known, and doesn't stand out", () => {
    expect(said({ volume: null, energy: null, missing: 5 })).toEqual([
      { text: "Calories missing on 5 of 5", highlight: false },
    ]);
  });

  it("is in the user's units and language", () => {
    expect(said({ volume: 240 }, IMPERIAL).map((p) => p.text)).toEqual([
      "Drinks about 8.1\u00a0fl\u00a0oz",
      "About 2510\u00a0kJ",
    ]);
    const spanish = said({ missing: 2 }, METRIC, SPANISH);
    expect(spanish[1]?.text).toContain("600\u00a0kcal");
    expect(spanish[1]?.text).not.toBe(said({ missing: 2 })[1]?.text);
    expect(spanish[1]?.detail).toMatch(/2 .* 5$/);
  });
});

describe("the other totals", () => {
  it("come in the panel's order, as far in as the panel lists them, rounded as a label's or exact", () => {
    const totals = { nutrients: { iron: 0, addedSugars: 2.345, totalSugars: 13.75, sodium: 1500 } };
    expect(nutrientLines(totals)).toEqual([
      { nutrient: "sodium", name: "Sodium", amount: "1500 mg", depth: 0 },
      { nutrient: "totalSugars", name: "Total sugars", amount: "14 g", depth: 1 },
      { nutrient: "addedSugars", name: "Added sugars", amount: "2.3 g", depth: 2 },
      { nutrient: "iron", name: "Iron", amount: "0 mg", depth: 0 },
    ]);
    expect(nutrientsText(totals)).toBe(
      "Sodium 1500 mg · Total sugars 13.75 g · Added sugars 2.35 g · Iron 0 mg",
    );
    expect(nutrientLines({ nutrients: null })).toEqual([]);
  });

  it("have a name of their own in each language", () => {
    const nutrients = Object.fromEntries(Object.keys(NUTRIENTS).map((nutrient) => [nutrient, 1]));
    const spanish = nutrientLines({ nutrients }, SPANISH).map((line) => line.name);
    expect(new Set(spanish).size).toBe(Object.keys(NUTRIENTS).length);
    expect(spanish).toContain("Proteína");
    const spain = wordsOf(serverText("es", { throwOnMissing: true }), "es", "es-ES");
    expect(nutrientsText({ nutrients: { protein: 7.5 } }, spain)).toBe("Proteína 7,5 g");
  });

  it.each([
    [
      { serving: "1 bottle (237 mL)", servings: 2 },
      { name: "Servings", amount: "2 × 1 bottle (237 mL)" },
    ],
    [{ serving: "1 bottle (237 mL)" }, { name: "Serving", amount: "1 bottle (237 mL)" }],
    [{ servings: 1.5 }, { name: "Servings", amount: "1.5" }],
    [{}, undefined],
  ])("the serving %j", (totals, line) => {
    expect(servingLine(totals)).toEqual(line);
  });

  it("join on one line, the serving first", () => {
    const totals = { nutrients: { protein: 12, sodium: 480 }, serving: "1 bottle (237 mL)", servings: 2 };
    expect(nutrientsText(totals)).toBe("Servings: 2 × 1 bottle (237 mL) · Sodium 480 mg · Protein 12 g");
    expect(nutrientsText({ energy: 150 })).toBe("");
  });
});

describe("nutritionTitle", () => {
  it("is the title, else Food or Drink, else the kind", () => {
    const food = { item: "food", portion: "all" } as const;
    expect(nutritionTitle({ title: "Lunch", details: food })).toBe("Lunch");
    expect(nutritionTitle({ title: "  ", details: food })).toBe("Food");
    expect(nutritionTitle({ title: null, details: { item: "drink", volume: 200 } })).toBe("Drink");
    expect(nutritionTitle({ details: food }, SPANISH)).toBe("Comida");
    expect(nutritionTitle({ title: null, details: null }, ENGLISH)).toBe("Nutrition");
  });
});

describe("the energy unit choice", () => {
  it("defaults to kcal and takes kJ", () => {
    expect(DEFAULT_UNITS.energy).toBe("kcal");
    expect(unitChoicesZSchema.safeParse({ ...DEFAULT_UNITS, energy: "kJ" }).success).toBe(true);
    expect(unitChoicesZSchema.safeParse({ ...DEFAULT_UNITS, energy: "cal" }).success).toBe(false);
  });
});
