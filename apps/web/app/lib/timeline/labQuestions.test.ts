import type { LabKey } from "@caretook/data/domain";

import { describe, expect, it } from "vitest";
import { labQuestions, specimenOver } from "./labQuestions";
import { numberMarks } from "./labResultsForm";

// What a scanned result asks of its values in doubt. Every value is made up.

const marks = numberMarks("en-US");
const words = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  flag: (flag: string) => flag.toUpperCase(),
  noFlag: "No flag",
  specimen: { urine: "Urine", blood: "Blood" },
  leaveOut: "may go",
};
const asks = (
  values: Partial<Record<LabKey, string>>,
  unsure: LabKey[],
  source = "Potassium 4.1 mmol/L 3.5-5.1",
) => labQuestions({ values, unsure, source }, marks, words);

describe("a scanned result's questions", () => {
  it("asks whose a test both have is once over its group, the likelier answer first, over the line that heads it", () => {
    const values = { name: "Creatinine", result: "88", specimenAsked: "urine\n0.4\nCreatinine\nUrinalysis" };
    expect(specimenOver({ values, source: "Creatinine 88" }, words)).toMatchObject({
      group: "0.4",
      asked: { ask: "specimen?", printed: "Urinalysis", answers: [{ value: "urine" }, { value: "blood" }] },
    });
    const bare = { ...values, specimenAsked: "blood\n0.4\nCreatinine\n" };
    expect(specimenOver({ values: bare, source: "Creatinine 88" }, words)?.asked).toMatchObject({
      printed: "Creatinine 88",
      answers: [{ value: "blood" }, { value: "urine" }],
    });
    expect(specimenOver({ values: { name: "Ferritin" }, source: "" }, words)).toBeNull();
    // Asked of the row itself: a name can be typed in its "Other".
    const [own] = asks(values, ["specimen"], "Creatinine 88");
    expect(own).toMatchObject({
      key: "specimen",
      printed: "Creatinine 88",
      answers: [{ value: "urine" }, {}],
    });
    expect(own?.only).toBeUndefined();
  });

  it("offers a misread name and a missing unit by what the row is said to be", () => {
    const names = asks({ name: "Creatinin", specimen: "urine" }, ["name"])[0]?.answers.map(
      ({ value }) => value,
    );
    expect(names).toEqual(["Creatinine, Urine", "Creatinin"]);
    const [unit] = asks({ name: "WBC", result: "2", specimen: "urine" }, ["unit"]);
    expect(unit?.answers[0]?.value).toBe("/hpf");
  });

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
    expect(asks({ name: "Zorbium", result: "4.1" }, ["unit"])[0]).toMatchObject({ answers: [], typed: true });
    expect(units({ name: "Potassium", result: "4.1", unit: "mmol" })).toEqual(["mmol"]);
  });

  it("offers a misread name the listed one it can only be, then itself", () => {
    const names = (name: string) =>
      asks({ name, result: "4.1" }, ["name"])[0]?.answers.map(({ value }) => value);
    expect(names("Potasium")).toEqual(["Potassium", "Potasium"]);
    expect(names("Hemo globin A1c")).toEqual(["Hemoglobin A1c", "Hemo globin A1c"]);
    expect(names("Zorbium")).toEqual(["Zorbium"]);
  });

  it("shows only the lines that hold the value of an entry of many", () => {
    const source = "Glucose\nfasting, by finger\n5.4 mmol/L\nchecked twice";
    expect(asks({ name: "Glucose", result: "5.4" }, ["result"], source)[0]?.printed).toBe("5.4 mmol/L");
  });
});
