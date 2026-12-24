import type { LabResult } from "@caretook/data/schema";

import { describe, expect, it } from "vitest";
import { numberMarks } from "./labResultsForm";
import { checkLabRows, isLabHere, planLabSave } from "./labScan";

// A scanned report planned into an entry's values. Every value is made up.

const marks = numberMarks("en-US");
const words = {
  thousands: "no thousands",
  notNumber: "not a number",
  generic: "generic",
  tooMany: "too many",
};
const SODIUM = {
  name: "Sodium",
  result: "131",
  unit: "mmol/L",
  low: "135",
  high: "145",
  flag: "low",
  day: "2026-12-03",
};
const CRP = { name: "CRP", result: "<5", unit: "mg/L", rangeText: "<10", day: "2026-12-03" };
const STORED: LabResult = { name: "Glucose", value: 92, unit: "mg/dL", low: 70, high: 99 };
const plan = (ticked: Record<string, string>[], entry: { isNew: boolean; results: LabResult[] }) =>
  planLabSave({ ticked: ticked.map((values) => ({ values })), entry, marks, words });

describe("planLabSave", () => {
  it("reads the rows as the by-hand form would, and a new entry takes the report's day", () => {
    expect(plan([SODIUM, CRP], { isNew: true, results: [] })).toEqual({
      mine: [
        { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145, flag: "low" },
        { name: "CRP", text: "<5", unit: "mg/L", rangeText: "<10" },
      ],
      added: 2,
      day: "2026-12-03",
    });
  });

  it("adds after a stored entry's values, which stay exactly as stored, and moves no date", () => {
    const got = plan([SODIUM], { isNew: false, results: [STORED] });
    expect(got).toMatchObject({ added: 1 });
    expect("mine" in got && got.mine[0]).toBe(STORED);
    expect(got).not.toHaveProperty("day");
  });

  it("stops at a number the form would refuse, on its row, with the form's message", () => {
    expect(plan([CRP, { ...SODIUM, result: "1,200" }], { isNew: true, results: [] })).toEqual({
      failed: "no thousands",
      row: 1,
    });
    expect(plan([{ ...SODIUM, low: "about 135" }], { isNew: true, results: [] })).toEqual({
      failed: "not a number",
      row: 0,
    });
  });

  it("refuses a test twice, in the scan or against the entry's own, on the later row", () => {
    expect(plan([SODIUM, { ...SODIUM, result: "133" }], { isNew: true, results: [] })).toMatchObject({
      row: 1,
    });
    expect(
      plan([CRP, { name: "glucose", result: "101" }], { isNew: false, results: [STORED] }),
    ).toMatchObject({
      row: 1,
    });
  });

  it("refuses more than a report holds", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `Test ${i}`, result: "1" }));
    expect(plan(many, { isNew: true, results: [] })).toMatchObject({ added: 100 });
    expect(plan(many, { isNew: false, results: [STORED] })).toEqual({ failed: "too many" });
  });
});

describe("checkLabRows", () => {
  it("makes a row whose number can't be told unsure, and leaves it as printed", () => {
    const row = (values: Record<string, string>) => ({ reading: { values, unsure: [] }, source: "" });
    const checked = checkLabRows([row(SODIUM), row({ ...SODIUM, result: "1,200" }), row(CRP)], marks);
    expect(checked.map(({ doubt }) => doubt ?? null)).toEqual([null, "unsure", null]);
    expect(checked[1]?.reading.values.result).toBe("1,200");
  });
});

describe("isLabHere", () => {
  it("knows a test the entry holds by its key, not its letters' case", () => {
    expect(isLabHere({ name: " glucose " }, [STORED])).toBe(true);
    expect(isLabHere({ name: "Glucose, urine" }, [STORED])).toBe(false);
  });
});
