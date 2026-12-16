import type { NutritionDetails } from "./nutrition";
import type { UnitChoices } from "./vitals";

import { describe, expect, it } from "vitest";
import { serverText } from "../../../i18n/server";
import { ENGLISH, wordsOf } from "../../../i18n/words";
import { DEFAULT_UNITS, unitChoicesZSchema } from "../app-shell/userPreferences";
import { PORTIONS } from "./nutrition";
import { nutritionLine, nutritionTitle } from "./nutritionText";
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
