import type { DatedLabResult } from "./labHistory.sync";

import { describe, expect, it } from "vitest";
import { latestLabResults } from "./latestLabResults";

const FROM = "2027-01-01T08:00:00.000Z";
const TO = "2027-03-01T08:00:00.000Z";

const dated = (name: string, occurredAt: string, value: number): DatedLabResult => ({
  entryId: `${occurredAt}-${value}`,
  occurredAt,
  timeZone: "UTC",
  allDay: false,
  result: { name, value },
});
const found = (...results: DatedLabResult[]) =>
  latestLabResults(results, { from: FROM, to: TO }).map(({ latest, previous }) => [
    latest.result.name,
    latest.result.value,
    previous?.result.value ?? null,
  ]);

describe("latestLabResults", () => {
  it("gives each test's newest result in the span, its names told apart by key alone", () => {
    expect(
      found(
        dated("sodium", "2027-01-10T08:00:00Z", 1),
        dated(" SODIUM ", "2027-02-10T08:00:00Z", 2),
        dated("Sodium, urine", "2027-01-20T08:00:00Z", 3),
      ),
    ).toEqual([
      [" SODIUM ", 2, 1],
      ["Sodium, urine", 3, null],
    ]);
  });

  it("counts a result at each end, and none after it", () => {
    expect(found(dated("A", FROM, 1), dated("B", TO, 2))).toEqual([
      ["B", 2, null],
      ["A", 1, null],
    ]);
    expect(found(dated("A", FROM, 1), dated("A", "2027-03-01T08:00:00.001Z", 2))).toEqual([["A", 1, null]]);
  });

  it("finds the one before from any time, and leaves out a test with nothing in the span", () => {
    const old = dated("A", "2019-05-01T08:00:00Z", 1);
    expect(found(old)).toEqual([]);
    expect(found(dated("A", TO, 2), old, dated("A", "2018-05-01T08:00:00Z", 0))).toEqual([["A", 2, 1]]);
  });
});
