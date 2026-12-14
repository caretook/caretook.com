import { describe, expect, test } from "vitest";
import { compareFloors, percentOf, raiseFloors } from "./floors";

// The recorded rates, on made-up numbers.

describe("compareFloors", () => {
  const floors = {
    "doses-a": { version: 2, bare: 90 },
    typed: { versions: { "doses-a": 2 }, "2": 50, joining: 80 },
  };

  test("a rate under its floor is under, an equal one isn't", () => {
    const rows = compareFloors(
      { "doses-a": { version: 2, bare: 89.9 }, typed: { versions: { "doses-a": 2 }, "2": 50, joining: 85 } },
      floors,
    );
    expect(rows.map((r) => [r.metric, r.under, r.change])).toEqual([
      ["bare", true, -0.1],
      ["2", false, 0],
      ["joining", false, 5],
    ]);
  });

  test("a rate with no floor, or one recorded for another version, is new and never under", () => {
    const rows = compareFloors(
      {
        "doses-a": { version: 3, bare: 10 },
        typed: { versions: { "doses-a": 2, "doses-b": 1 }, "2": 1 },
        other: { version: 1, bare: 1 },
      },
      floors,
    );
    expect(rows.every((r) => r.floor === undefined && !r.under)).toBe(true);
  });
});

describe("raiseFloors", () => {
  test("never lowers a floor, and keeps one the run didn't read", () => {
    const floors = {
      "doses-a": { version: 2, bare: 90 },
      typed: { versions: { "doses-a": 2 }, "2": 50, "3": 40 },
    };
    const raised = raiseFloors(
      { "doses-a": { version: 2, bare: 80 }, typed: { versions: { "doses-a": 2 }, "2": 60 } },
      floors,
    );
    expect(raised).toEqual({
      "doses-a": { version: 2, bare: 90 },
      typed: { versions: { "doses-a": 2 }, "2": 60, "3": 40 },
    });
  });

  test("a new list version starts again, even lower", () => {
    const raised = raiseFloors(
      { "doses-a": { version: 3, bare: 70 } },
      { "doses-a": { version: 2, bare: 90 } },
    );
    expect(raised).toEqual({ "doses-a": { version: 3, bare: 70 } });
  });

  test("a voice's versions in another order are the same version", () => {
    const floors = { typed: { versions: { a: 1, b: 2 }, "2": 5 } };
    expect(raiseFloors({ typed: { versions: { b: 2, a: 1 }, "2": 3 } }, floors)).toEqual(floors);
  });
});

describe("percentOf", () => {
  test("rounds down to one decimal", () => {
    expect(percentOf({ right: 2, of: 3 })).toBe(66.6);
    expect(percentOf({ right: 999, of: 1000 })).toBe(99.9);
    expect(percentOf({ right: 0, of: 0 })).toBeUndefined();
  });
});
