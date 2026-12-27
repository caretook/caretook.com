import { describe, expect, it } from "vitest";
import { isPaperworkDetails, PAPERWORK_LIMITS, paperworkDetailsZSchema } from "./paperwork";
import { timelineEntryContentZSchema } from "./timelineEntry";

// A paper's summary. Made-up text only.

const parse = (summary: unknown) => paperworkDetailsZSchema.safeParse({ summary });

describe("a paper's summary", () => {
  it("is stored trimmed, at most the limit after trimming", () => {
    const longest = "a".repeat(PAPERWORK_LIMITS.summary);
    expect(parse("  Home on Tuesday.\n").data).toEqual({ summary: "Home on Tuesday." });
    expect(parse(` ${longest} `).data).toEqual({ summary: longest });
    expect(parse(`${longest}a`).success).toBe(false);
  });

  it("is never blank, and holds nothing else", () => {
    expect(parse("").success).toBe(false);
    expect(parse(" \n ").success).toBe(false);
    expect(parse(null).success).toBe(false);
    expect(paperworkDetailsZSchema.safeParse({ summary: "Home", results: [] }).success).toBe(false);
  });

  it("is told from every other kind's details", () => {
    expect(isPaperworkDetails({ summary: "Home on Tuesday." })).toBe(true);
    expect(isPaperworkDetails(null)).toBe(false);
    expect(isPaperworkDetails({ name: "Headache" })).toBe(false);
    expect(isPaperworkDetails({ results: [{ name: "Sodium", value: 139 }] })).toBe(false);
  });
});

describe("a paperwork entry", () => {
  const entry = (overrides: object = {}) =>
    timelineEntryContentZSchema.safeParse({
      kind: "paperwork",
      occurredAt: "2026-11-17T08:00:00.000Z",
      timeZone: "America/Los_Angeles",
      ...overrides,
    });

  it("needs no title and no summary, and may be all day", () => {
    expect(entry().success).toBe(true);
    expect(entry({ allDay: true, details: { summary: "Home on Tuesday." } }).success).toBe(true);
  });

  it("has no body, no end, no place and no series, and only a summary for details", () => {
    for (const not of [
      { body: "Typed" },
      { endsAt: "2026-11-17T09:00:00.000Z" },
      { place: "Ward 4" },
      { seriesId: "7f4df6a5-6f0c-4d0a-9b55-0d3f1f1f6f10", seriesDay: "2026-11-17" },
      { details: { results: [{ name: "Sodium", value: 139 }] } },
      { details: { summary: " " } },
    ])
      expect(entry(not).success, JSON.stringify(not)).toBe(false);
  });
});
