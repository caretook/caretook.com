import type { LabKey } from "@caretook/data/domain";

import { describe, expect, it } from "vitest";
import { labQuestions } from "./labQuestions";
import { numberMarks } from "./labResultsForm";

// What a scanned result asks of its values in doubt. Every value is made up.

const marks = numberMarks("en-US");
const words = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  flag: (flag: string) => flag.toUpperCase(),
  noFlag: "No flag",
  specimen: { ask: "whose?", urine: "Urine", blood: "Blood" },
  leaveOut: "may go",
};
const asks = (
  values: Partial<Record<LabKey, string>>,
  unsure: LabKey[],
  source = "Potassium 4.1 mmol/L 3.5-5.1",
) => labQuestions({ values, unsure, source }, marks, words);

describe("a scanned result's questions", () => {
  it("asks each value in doubt in its turn, never the day, and offers what was read", () => {
    const got = asks({ name: "Potassium", result: "4.1", unit: "mmol/L" }, ["day", "unit", "result"]);
    expect(got.map(({ key, answers }) => [key, answers])).toEqual([
      ["result", [{ value: "4.1" }]],
      ["unit", [{ value: "mmol/L" }]],
    ]);
    // A result needs its number; it can do without a unit.
    expect(got.map(({ none }) => none)).toEqual([undefined, "may go"]);
    expect(got[0]?.printed).toBe("Potassium 4.1 mmol/L 3.5-5.1");
  });

  it("offers both numbers one may be, each with the range that follows it, and never the one printed", () => {
    const [got] = asks({ name: "Platelets", result: "250.000", low: "150.000" }, ["result"]);
    expect(got?.answers).toEqual([
      { value: "250", label: "250", values: { result: "250", low: "150" } },
      { value: "250000", label: "250,000", values: { result: "250000", low: "150000" } },
    ]);
  });

  it("offers the one number a refused one can be, else opens its box", () => {
    expect(asks({ name: "Glucose", result: "1.234.567" }, ["result"])[0]?.answers).toEqual([
      { value: "1234567", label: "1,234,567" },
    ]);
    expect(asks({ name: "Glucose" }, ["result"])[0]).toMatchObject({ answers: [], typed: true });
  });

  it("asks a flag by its few words alone, the one read first", () => {
    const [got] = asks({ name: "Potassium", result: "4.1", flag: "high" }, ["flag"]);
    expect(got?.only).toBe(true);
    expect(got?.answers.map(({ value }) => value)).toEqual(["high", "low", "abnormal", ""]);
  });

  it("offers a missing unit its test's usual ones, and none where it doesn't know the test", () => {
    const units = (values: Partial<Record<LabKey, string>>) =>
      asks(values, ["unit"])[0]?.answers.map(({ value }) => value);
    expect(units({ name: "Potassium", result: "4.1" })).toEqual(["mmol/L", "mEq/L"]);
    expect(units({ name: "WBC", result: "12" })?.[0]).toBe("x10E3/uL");
    expect(units({ name: "WBC", result: "12", specimen: "urine" })?.[0]).toBe("/hpf");
    // Under urine, but blood's by its range: blood's units.
    const glucose = { name: "Glucose", result: "92", specimen: "urine", low: "70", high: "99" };
    expect(units(glucose)).toEqual(units({ name: "Glucose", result: "92" }));
    expect(asks({ name: "Zorbium", result: "4.1" }, ["unit"])[0]).toMatchObject({ answers: [], typed: true });
    expect(units({ name: "Potassium", result: "4.1", unit: "mmol" })).toEqual(["mmol"]);
  });

  it("offers a misread name the listed one it can only be, then itself, the urine test's under urine", () => {
    const names = (name: string, specimen?: string) =>
      asks({ name, result: "4.1", ...(specimen && { specimen }) }, ["name"])[0]?.answers.map(
        ({ value }) => value,
      );
    expect(names("Potasium")).toEqual(["Potassium", "Potasium"]);
    expect(names("Hemo globin A1c")).toEqual(["Hemoglobin A1c", "Hemo globin A1c"]);
    expect(names("Glucase", "urine")).toEqual(["Glucose, Urine", "Glucase"]);
    expect(names("Glucase", "either")).toEqual(["Glucose, Urine", "Glucose", "Glucase"]);
    expect(names("Zorbium")).toEqual(["Zorbium"]);
  });

  it("asks a test that may be urine's or blood's which it is, once, by its two names", () => {
    const [got, ...more] = asks({ name: "Creatinine", result: "88", specimen: "either" }, ["name"]);
    expect(more).toEqual([]);
    expect(got).toMatchObject({
      ask: "whose?",
      answers: [
        { value: "Creatinine, Urine", label: "Urine" },
        { value: "Creatinine", label: "Blood" },
      ],
    });
    // A test only one of the two has asks what it did.
    expect(asks({ name: "Ferritin", result: "88", specimen: "either" }, ["name"])[0]?.ask).toBe("name?");
  });

  it("shows only the lines that hold the value of an entry of many", () => {
    const source = "Glucose\nfasting, by finger\n5.4 mmol/L\nchecked twice";
    expect(asks({ name: "Glucose", result: "5.4" }, ["result"], source)[0]?.printed).toBe("5.4 mmol/L");
  });
});
