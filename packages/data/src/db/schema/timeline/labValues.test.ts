import { describe, expect, it } from "vitest";
import { serverText } from "../../../i18n/server";
import { wordsOf } from "../../../i18n/words";
import {
  LAB_VALUE_LIMITS,
  TIMELINE_ENTRY_KINDS,
  labFlag,
  labRange,
  labResultsDetailsZSchema,
  timelineEntryContentZSchema,
  timelineEntryUpdateZSchema,
} from "..";

const sodium = { name: "Sodium", value: 140, unit: "mmol/L", low: 135, high: 145 };

/** Where the details are refused; none when they're valid. */
const refusedAt = (...results: unknown[]) => {
  const parsed = labResultsDetailsZSchema.safeParse({ results });
  return parsed.success ? [] : parsed.error.issues.map((i) => i.path.join("."));
};

describe("lab results details", () => {
  it("takes a number or words, with a range at both ends, at one end, in words or none", () => {
    expect(
      refusedAt(
        sodium,
        { name: "Urine nitrite", text: "Negative" },
        { name: "Troponin", text: "<5", unit: "ng/L", high: 14, flag: null },
        { name: "eGFR", value: 0, low: 60, rangeText: null },
        { name: "Urine ketones", text: "Trace", rangeText: "Negative", flag: "abnormal" },
        { name: "Glucose", value: 98, low: 98, high: 98 },
        { name: "Glucose, urine", value: -1.5 },
      ),
    ).toEqual([]);
  });

  it("refuses both or neither of a number and words", () => {
    expect(refusedAt({ name: "Sodium", value: 140, text: "140" })).toEqual(["results.0.text"]);
    expect(refusedAt({ name: "Sodium" })).toEqual(["results.0.value"]);
    expect(refusedAt({ name: "Sodium", text: " " })).toContain("results.0.text");
    expect(refusedAt({ name: "Sodium", value: Infinity })).toContain("results.0.value");
  });

  it("refuses a range upside down, or in numbers and in words", () => {
    expect(refusedAt({ ...sodium, low: 146 })).toEqual(["results.0.high"]);
    expect(refusedAt({ ...sodium, low: null, rangeText: "Up to 145" })).toEqual(["results.0.rangeText"]);
  });

  it("refuses an unknown field or flag, and a list that's empty or too long", () => {
    expect(refusedAt({ ...sodium, note: "Fasting" })).toEqual(["results.0"]);
    expect(refusedAt({ ...sodium, flag: "critical" })).toEqual(["results.0.flag"]);
    expect(refusedAt()).toEqual(["results"]);
    const many = Array.from({ length: LAB_VALUE_LIMITS.results + 1 }, (_, i) => ({
      name: `Test ${i}`,
      value: i,
    }));
    expect(refusedAt(...many.slice(1))).toEqual([]);
    expect(refusedAt(...many)).toEqual(["results"]);
  });

  it("has each test once, whatever its case and spaces", () => {
    expect(refusedAt(sodium, { ...sodium, name: " sodium " })).toEqual(["results.1.name"]);
    expect(refusedAt({ ...sodium, name: "Sodium, urine" }, { ...sodium, name: "sodium,  Urine" })).toEqual([
      "results.1.name",
    ]);
  });
});

describe("labFlag", () => {
  it("is the printed flag, whatever the range says", () => {
    expect(labFlag({ ...sodium, flag: "abnormal" })).toBe("abnormal");
    expect(labFlag({ ...sodium, value: 150, flag: "low" })).toBe("low");
  });

  it("is low below the range and high above it, and none on a bound", () => {
    const at = (value: number) => labFlag({ ...sodium, value });
    expect([134.9, 135, 145, 145.1].map(at)).toEqual(["low", null, null, "high"]);
    expect(labFlag({ value: -1, low: 0 })).toBe("low");
    expect(labFlag({ value: 1, high: 0 })).toBe("high");
    expect(labFlag({ value: 1000 })).toBeNull();
  });

  it("is none for words, with a range or not", () => {
    const words = { name: "Troponin", text: "<5", low: 10, high: 14 };
    expect(labFlag(words)).toBeNull();
  });
});

describe("labRange", () => {
  const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

  it("reads with only a low, only a high, and in words, in each language", () => {
    const ranges = [{ low: 135 }, { high: 5.5 }, { rangeText: "Negative" }];
    expect(ranges.map((range) => labRange(range))).toEqual([
      "Normal range 135 or more",
      "Normal range up to 5.5",
      "Normal range Negative",
    ]);
    expect(ranges.map((range) => labRange(range, SPANISH))).toEqual([
      "Rango normal: 135 o más",
      "Rango normal: hasta 5.5",
      "Rango normal: Negative",
    ]);
  });
});

describe("an entry's content", () => {
  const base = { occurredAt: "2026-11-17T12:00:00.000Z", timeZone: "America/Los_Angeles" };
  const details = { results: [sodium] };
  const refusesDetails = (kind: string, given: unknown) =>
    !!timelineEntryContentZSchema
      .safeParse({ ...base, kind, title: kind === "event" ? "Blood draw" : undefined, details: given })
      .error?.issues.some((i) => i.path[0] === "details");

  it("holds lab values on lab results only, which may have none", () => {
    expect(TIMELINE_ENTRY_KINDS.filter((kind) => !refusesDetails(kind, details))).toEqual(["labResults"]);
    expect(refusesDetails("labResults", null)).toBe(false);
    expect(refusesDetails("labResults", undefined)).toBe(false);
    expect(refusesDetails("labResults", { readings: [{ type: "heartRate", value: 70 }] })).toBe(true);
  });

  it("takes lab values on an update", () => {
    expect(timelineEntryUpdateZSchema.parse({ details })).toEqual({ details });
    expect(timelineEntryUpdateZSchema.safeParse({ details: { results: [] } }).success).toBe(false);
  });
});
