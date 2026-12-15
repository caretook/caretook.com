import { describe, expect, it } from "vitest";
import {
  KEPT_SUMMARIES_MAX,
  keptSchedulesMetadata,
  keptSummariesMetadata,
  parseKeptSchedules,
  parseKeptSummaries,
} from "./keptSummaries";

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const entry = (conditionName: string) => ({
  id: ID,
  details: { conditionId: ID, conditionName, change: "added" },
});

describe("parseKeptSummaries", () => {
  it("reads what keptSummariesMetadata writes", () => {
    expect(parseKeptSummaries(keptSummariesMetadata([entry("Gout")]))).toEqual([entry("Gout")]);
  });

  it("takes anything else as malformed", () => {
    for (const metadata of [
      null,
      "",
      "{not json",
      JSON.stringify([entry("Gout")]),
      JSON.stringify({ entries: [entry("Gout")], extra: 1 }),
      JSON.stringify({ entries: [{ ...entry("Gout"), id: "not-a-uuid" }] }),
      JSON.stringify({ entries: [entry("Gout\u0000")] }),
      JSON.stringify({ entries: [entry("Gout\uD800")] }),
      JSON.stringify({ entries: [entry("Gout\uDC00x")] }),
      JSON.stringify({ entries: [{ ...entry("Gout"), details: { "\u0000": 1 } }] }),
      `{"entries":[],"pad":"${"x".repeat(KEPT_SUMMARIES_MAX)}"}`,
    ])
      expect(parseKeptSummaries(metadata)).toBeNull();
  });

  it("keeps a paired surrogate (an emoji)", () => {
    expect(parseKeptSummaries(keptSummariesMetadata([entry("Gout \u{1F9B6}")]))).toEqual([
      entry("Gout \u{1F9B6}"),
    ]);
  });
});

describe("keptSummariesMetadata", () => {
  it("keeps the newest entries that fit, in order", () => {
    const big = (n: number) => entry(String(n).repeat(KEPT_SUMMARIES_MAX / 3));
    const text = keptSummariesMetadata([big(1), big(2), big(3), big(4)])!;
    expect(text.length).toBeLessThanOrEqual(KEPT_SUMMARIES_MAX);
    expect(parseKeptSummaries(text)).toEqual([big(1), big(2)]);
    expect(keptSummariesMetadata([])).toBeNull();
  });
});

describe("parseKeptSchedules", () => {
  const kept = { medicationId: ID, schedule: { type: "scheduled", slots: [{ passId: ID }] } };

  it("reads what keptSchedulesMetadata writes", () => {
    expect(parseKeptSchedules(keptSchedulesMetadata([kept]))).toEqual([kept]);
    expect(keptSchedulesMetadata([])).toBeNull();
  });

  it("takes anything else as malformed", () => {
    for (const metadata of [
      null,
      "{not json",
      JSON.stringify([kept]),
      JSON.stringify({ schedules: [kept], extra: 1 }),
      JSON.stringify({ schedules: [{ ...kept, medicationId: "not-a-uuid" }] }),
      JSON.stringify({ schedules: [{ ...kept, schedule: "scheduled" }] }),
      JSON.stringify({ schedules: [{ ...kept, schedule: { type: "x\u0000" } }] }),
      keptSummariesMetadata([entry("Gout")]),
    ])
      expect(parseKeptSchedules(metadata)).toBeNull();
  });
});
