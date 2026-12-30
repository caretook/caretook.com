import type { LabResult } from "@caretook/data/schema";
import type { DatedLabResult } from "./labHistory.sync";

import { describe, expect, it } from "vitest";
import { labGraphs } from "./labGraph";

const dated = (day: string, result: Partial<LabResult>): DatedLabResult => ({
  entryId: `${day}-${JSON.stringify(result)}`,
  occurredAt: `${day}T17:00:00.000Z`,
  timeZone: "America/Los_Angeles",
  allDay: false,
  result: { name: "Sodium", ...result },
});
const drawn = (...history: DatedLabResult[]) =>
  labGraphs(history).map(({ unit, points }) => [unit, points.map(({ value }) => value)]);

describe("labGraphs", () => {
  it("draws the numbers oldest first, whatever their order, and leaves words out", () => {
    const unit = "mmol/L";
    expect(
      drawn(
        dated("2027-02-01", { value: 131, unit }),
        dated("2027-04-01", { value: 138, unit }),
        dated("2027-03-01", { text: "<5", unit }),
        dated("2027-01-01", { value: 0, unit }),
      ),
    ).toEqual([[unit, [0, 131, 138]]]);
  });

  it("never puts two units on one graph, the newest number's unit first", () => {
    expect(
      drawn(
        dated("2027-01-01", { value: 1, unit: "mg" }),
        dated("2027-01-02", { value: 2, unit: "mg" }),
        dated("2027-01-03", { value: 3, unit: "Mg" }),
        dated("2027-01-04", { value: 4, unit: "Mg" }),
        dated("2027-01-01", { value: 5 }),
        dated("2027-01-05", { value: 6, unit: null }),
      ),
    ).toEqual([
      [null, [5, 6]],
      ["Mg", [3, 4]],
      ["mg", [1, 2]],
    ]);
  });

  it("needs two numbers at two moments", () => {
    expect(drawn(dated("2027-01-01", { value: 1 }))).toEqual([]);
    expect(drawn(dated("2027-01-01", { value: 1 }), dated("2027-01-01", { value: 2 }))).toEqual([]);
  });

  it("draws both values of a report that has the test under two names, and they alone make no graph", () => {
    const both = ["Sodium", "Sodium, Serum"].map((name, i) => ({
      ...dated("2027-02-01", { name, value: 140 + i }),
      entryId: "one report",
    }));
    expect(drawn(...both)).toEqual([]);
    const [graph] = labGraphs([dated("2027-01-01", { value: 139 }), ...both]);
    expect(graph?.points.map(({ value }) => value).sort()).toEqual([139, 140, 141]);
    expect(new Set(graph?.points.map(({ key }) => key)).size).toBe(3);
  });

  it("has a range only when every report drawn prints the same one in numbers", () => {
    const rangeOf = (...ranges: Partial<LabResult>[]) =>
      labGraphs(ranges.map((range, i) => dated(`2027-01-0${i + 1}`, { value: i, ...range })))[0]?.range;
    const both = { low: 135, high: 145 };
    expect(rangeOf(both, both)).toEqual(both);
    expect(rangeOf({ high: 5 }, { low: null, high: 5 })).toEqual({ low: null, high: 5 });
    expect(rangeOf(both, { low: 136, high: 145 })).toBeNull();
    expect(rangeOf(both, { low: 135 })).toBeNull();
    expect(rangeOf(both, { rangeText: "135 to 145" })).toBeNull();
    expect(rangeOf(both, {})).toBeNull();
    expect(rangeOf({ rangeText: "Normal" }, { rangeText: "Normal" })).toBeNull();
    // A result in words isn't drawn, so its range doesn't count.
    expect(rangeOf(both, both, { value: null, text: "High", low: 1 })).toEqual(both);
  });
});
