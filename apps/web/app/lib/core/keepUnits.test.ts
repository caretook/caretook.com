import { describe, expect, test } from "vitest";
import { keepUnits } from "./keepUnits";

const NB = "\u00a0";

describe("keepUnits", () => {
  test("keeps every number with its unit", () => {
    expect(keepUnits("Ibuprofen 600 mg")).toBe(`Ibuprofen 600${NB}mg`);
    expect(keepUnits("0.5 mL")).toBe(`0.5${NB}mL`);
    expect(keepUnits("1,000 IU")).toBe(`1,000${NB}IU`);
    expect(keepUnits("5 mg → 10 mg")).toBe(`5${NB}mg → 10${NB}mg`);
    expect(keepUnits("5 mg/kg, 98.6 °F (50 %)")).toBe(`5${NB}mg/kg, 98.6${NB}°F (50${NB}%)`);
    expect(keepUnits("8.1 fl oz, 600 kcal, 10.5 h")).toBe(`8.1${NB}fl${NB}oz, 600${NB}kcal, 10.5${NB}h`);
  });

  test("leaves other words after a number alone", () => {
    for (const text of ["2 tablets", "10 minutes", "4 good days"]) expect(keepUnits(text)).toBe(text);
  });

  test("never changes the length, and a second pass changes nothing", () => {
    const text = "Xa 5 mg, 2 tablets, 0.5 mL, 120 mmHg";
    const kept = keepUnits(text);
    expect(kept).toHaveLength(text.length);
    expect(keepUnits(kept)).toBe(kept);
  });
});
