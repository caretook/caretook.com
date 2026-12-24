import type { LabResult } from "@caretook/data/schema";

import { describe, expect, it } from "vitest";
import { numberMarks } from "./labResultsForm";
import { checkLabRows, isLabHere, labsOnDays, likelyNumber, planLabSave } from "./labScan";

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
const plan = (
  ticked: Record<string, string>[],
  entry: { isNew: boolean; results: LabResult[]; day?: string },
  /** The page's rows, where fewer are ticked. */
  found: Record<string, string>[] = ticked,
) =>
  planLabSave({
    ticked: ticked.map((values) => ({ values })),
    days: found.flatMap(({ day }) => (day ? [day] : [])),
    entry,
    marks,
    words,
  });

describe("planLabSave", () => {
  it("reads the rows as the by-hand form would, and a new entry takes the report's day", () => {
    expect(plan([SODIUM, CRP], { isNew: true, results: [] })).toEqual({
      mine: [
        { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145, flag: "low" },
        { name: "CRP", text: "<5", unit: "mg/L", rangeText: "<10" },
      ],
      mineAdded: 2,
      added: 2,
      day: "2026-12-03",
      others: [],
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

describe("planLabSave, a page with several dates", () => {
  const A1C = (day: string, result: string) => ({ name: "Hemoglobin A1c", result, unit: "%", day });
  const page = [
    A1C("2026-12-01", "7.1"),
    A1C("2026-09-02", "7.6"),
    A1C("2026-06-03", "8.2"),
    { name: "Glucose", result: "142", day: "2026-12-01" },
    { name: "Glucose", result: "151", day: "2026-09-02" },
  ];
  const a1c = (value: number) => ({ name: "Hemoglobin A1c", value, unit: "%" });

  it("gives a new entry the newest date and makes a report of every other, oldest first", () => {
    expect(plan(page, { isNew: true, results: [] })).toEqual({
      mine: [a1c(7.1), { name: "Glucose", value: 142 }],
      mineAdded: 2,
      added: 5,
      day: "2026-12-01",
      others: [
        { day: "2026-06-03", results: [a1c(8.2)] },
        { day: "2026-09-02", results: [a1c(7.6), { name: "Glucose", value: 151 }] },
      ],
    });
  });

  it("gives a stored entry the column of its own day, and moves no date", () => {
    // The entry holds Glucose already: in the review that day's Glucose comes unticked, "already here".
    const got = plan(page.slice(0, 4), { isNew: false, results: [STORED], day: "2026-09-02" });
    expect(got).toMatchObject({ mineAdded: 1, added: 4 });
    expect("mine" in got && got.mine).toEqual([STORED, a1c(7.6)]);
    expect("others" in got && got.others.map(({ day }) => day)).toEqual(["2026-06-03", "2026-12-01"]);
    expect(got).not.toHaveProperty("day");
  });

  it("leaves a stored entry of another day as it is, every date a report of its own", () => {
    const got = plan(page, { isNew: false, results: [STORED], day: "2026-01-15" });
    expect(got).toMatchObject({ mine: [STORED], mineAdded: 0, added: 5 });
    expect("others" in got && got.others).toHaveLength(3);
  });

  it("keeps a report a date when only one of the page's dates is still ticked: a stored entry of another day takes none of it", () => {
    const june = [page[2]!];
    const got = plan(june, { isNew: false, results: [STORED], day: "2026-01-15" }, page);
    expect(got).toMatchObject({ mine: [STORED], mineAdded: 0, added: 1 });
    expect("others" in got && got.others).toEqual([{ day: "2026-06-03", results: [a1c(8.2)] }]);
    // Its own day's column is still its own.
    const own = plan(june, { isNew: false, results: [STORED], day: "2026-06-03" }, page);
    expect(own).toMatchObject({ mine: [STORED, a1c(8.2)], mineAdded: 1, others: [] });
    // A new entry takes the one date left, as its day.
    expect(plan(june, { isNew: true, results: [] }, page)).toMatchObject({
      mine: [a1c(8.2)],
      day: "2026-06-03",
      others: [],
    });
  });

  it("puts a one-date report whole into a stored entry of another day", () => {
    const got = plan([SODIUM, CRP], { isNew: false, results: [STORED], day: "2026-01-15" });
    expect(got).toMatchObject({ mineAdded: 2, added: 2, others: [] });
    expect(got).not.toHaveProperty("day");
  });

  it("keeps a row with no day with the entry in hand", () => {
    const got = plan([...page, { name: "Ferritin", result: "88" }], { isNew: true, results: [] });
    expect("mine" in got && got.mine.map(({ name }) => name)).toEqual([
      "Hemoglobin A1c",
      "Glucose",
      "Ferritin",
    ]);
  });

  it("stops on the row another date's report would refuse, and at more than one date holds", () => {
    expect(plan([...page, A1C("2026-06-03", "8.4")], { isNew: true, results: [] })).toMatchObject({ row: 5 });
    const many = Array.from({ length: 101 }, (_, i) => ({
      name: `Test ${i}`,
      result: "1",
      day: "2026-06-03",
    }));
    expect(plan([A1C("2026-12-01", "7.1"), ...many], { isNew: true, results: [] })).toEqual({
      failed: "too many",
      row: 1,
    });
  });
});

describe("checkLabRows", () => {
  it("makes a row whose number can't be told unsure, and leaves it as printed", () => {
    const row = (values: Record<string, string>) => ({ reading: { values, unsure: [] }, source: "" });
    const checked = checkLabRows([row(SODIUM), row({ ...SODIUM, result: "1,200" }), row(CRP)], marks);
    expect(checked.map(({ doubt }) => doubt ?? null)).toEqual([null, "unsure", null]);
    // The doubt names its value, and is all its own: retyped, the row is as read.
    expect(checked[1]).toMatchObject({ reading: { unsure: ["result"] }, byField: true });
    expect(checked[1]?.reading.values.result).toBe("1,200");
  });
});

describe("likelyNumber", () => {
  it("is the refused number without its thousands marks, and nothing where that is no number", () => {
    expect(likelyNumber("1,200", marks)).toBe("1200");
    expect(likelyNumber("1,234,567.5", marks)).toBe("1234567.5");
    expect(likelyNumber("1.2.3", marks)).toBeNull();
  });
});

describe("isLabHere", () => {
  it("knows a test the entry holds by its key, not its letters' case", () => {
    expect(isLabHere({ name: " glucose " }, [STORED])).toBe(true);
    expect(isLabHere({ name: "Glucose, urine" }, [STORED])).toBe(false);
  });

  it("knows a value the group has for that test on that day, in any entry", () => {
    const onDays = labsOnDays([{ name: "Sodium", day: "2026-12-03" }]);
    expect(isLabHere({ name: "sodium", day: "2026-12-03" }, [], onDays)).toBe(true);
    expect(isLabHere({ name: "Sodium", day: "2026-12-04" }, [], onDays)).toBe(false);
    expect(isLabHere({ name: "Sodium" }, [], onDays)).toBe(false);
  });
});
