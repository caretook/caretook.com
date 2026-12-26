import { describe, expect, it } from "vitest";
import { readLabReport } from "./labRules";
import { unitMisfits } from "./labUnits";
import { pastedText } from "./pastedText";

describe("a unit that can't be its test's", () => {
  it.each([
    ["Chloride", "U/L"],
    ["Sodium", "mg/dL"],
    ["ALT", "mmol/L"],
    ["Hemoglobin", "%"],
    ["Hematocrit", "g/dL"],
    ["Platelets", "mg/dL"],
    ["TSH", "g/dL"],
    ["Potasio", "U/L"],
    ["Glucose, Serum", "U/L"],
  ])("%s in %s", (name, unit) => {
    expect(unitMisfits(name, unit)).toBe(true);
  });

  it.each([
    ["Chloride", "mmol/L"],
    ["Sodium", "mEq/L"],
    ["Glucose", "mg/dL"],
    ["Glucose", "mmol/L"],
    ["Creatinine", "µmol/L"],
    ["Hemoglobin", "g/dL"],
    ["Hemoglobin", "g/L"],
    ["Hemoglobin", "mmol/L"],
    ["ALT", "U/L"],
    ["AST", "IU/L"],
    ["Hematocrit", "%"],
    ["Platelets", "10^3/uL"],
    ["WBC", "K/uL"],
    ["MCV", "fL"],
    ["TSH", "mIU/L"],
    ["TSH", "uIU/mL"],
    ["Calcium", "mg/dL"],
    ["Calcium", "mmol/L"],
    ["WBC", "G/L"],
    ["Platelets", "G/l"],
    ["RBC", "T/L"],
    ["Albumin", "%"],
    ["Globulin", "%"],
    ["HDL %", "%"],
    ["CK", "mIU/mL"],
    ["Hemoglobin", "gm/dL"],
    ["Potassium", "mEq/L"],
    ["WBC", "x10E3/uL"],
    ["WBC", "Thousand/uL"],
    ["Hematocrit", "96"],
    ["Glucose", "rng/dL"],
  ])("never %s in %s", (name, unit) => {
    expect(unitMisfits(name, unit)).toBe(false);
  });

  it("says nothing of a test or a unit it doesn't hold, or of a name that is more than the test", () => {
    for (const [name, unit] of [
      ["Zorvamine", "U/L"],
      ["Sodium", "zorv/L"],
      ["Hemoglobin A1c", "%"],
      ["Urine Sodium", "mg/dL"],
      ["Sodium, Urine", "mg/dL"],
      ["Glucose Tolerance", "U/L"],
      ["Calcium, Ionized", "U/L"],
    ] as const)
      expect(unitMisfits(name, unit), `${name} ${unit}`).toBe(false);
  });
});

describe("a lab report's row whose unit can't be its test's", () => {
  const read = (...lines: string[]) =>
    readLabReport(pastedText(["Collected: Jan 9, 2026", ...lines].join("\n").replaceAll(" | ", "\t"))).map(
      (row) => `${row.reading.values.name} ${row.reading.values.result} ${row.doubt ? "asked" : "ticked"}`,
    );

  it("is for a look, and the rows beside it stay as they were", () => {
    expect(
      read(
        "Test | Result | Units | Reference Range",
        "Sodium | 140 | mmol/L | 135 - 145",
        "Chloride | 22 | U/L | 12.0 - 15.5",
        "Calcium | 9.4 | mg/dL | 8.6 - 10.3",
      ),
    ).toEqual(["Sodium 140 ticked", "Chloride 22 asked", "Calcium 9.4 ticked"]);
  });

  it("two on a page: every row of the page is for a look", () => {
    expect(
      read(
        "Test | Result | Units | Reference Range",
        "Sodium | 9.4 | mg/dL | 8.6 - 10.3",
        "Chloride | 22 | U/L | 7 - 56",
        "Calcium | 4.1 | mmol/L | 3.5 - 5.1",
        "Magnesium | 2.0 | mg/dL | 1.7 - 2.2",
      ),
    ).toEqual(["Sodium 9.4 asked", "Chloride 22 asked", "Calcium 4.1 asked", "Magnesium 2.0 asked"]);
  });

  it("one test's two values are one misfit, and the page's other rows stay as they were", () => {
    expect(
      read(
        "Component | Jan 5, 2026 | Feb 5, 2026 | Units | Reference Range",
        "Sodium | 9.1 | 9.2 | mg/dL | 8.6 - 10.3",
        "Magnesium | 2.0 | 2.1 | mg/dL | 1.7 - 2.2",
      ).filter((row) => row.startsWith("Magnesium")),
    ).toEqual(["Magnesium 2.0 ticked", "Magnesium 2.1 ticked"]);
  });

  it("one test under two of its names is one misfit still", () => {
    expect(
      read(
        "Test | Result | Units | Reference Range",
        "Sodium | 9.1 | mg/dL | 8.6 - 10.3",
        "Sodium, Serum | 9.2 | mg/dL | 8.6 - 10.3",
        "Magnesium | 2.0 | mg/dL | 1.7 - 2.2",
      ).filter((row) => row.startsWith("Magnesium")),
    ).toEqual(["Magnesium 2.0 ticked"]);
  });

  it("a page of fitting units ticks as ever", () => {
    expect(
      read(
        "Test | Result | Units | Reference Range",
        "Sodium | 140 | mmol/L | 135 - 145",
        "ALT | 22 | U/L | 7 - 56",
      ),
    ).toEqual(["Sodium 140 ticked", "ALT 22 ticked"]);
  });
});
