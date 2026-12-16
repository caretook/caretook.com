import type { VitalDetails } from "..";

import { describe, expect, it } from "vitest";
import { scrubEntryDetails } from "../../../domain/sync/scrub";
import {
  isNutritionDetails,
  isVitalDetails,
  NUTRITION_LIMITS,
  nutritionDetailsZSchema,
  PORTIONS,
  timelineEntryContentZSchema,
} from "..";

const parses = (details: unknown) => nutritionDetailsZSchema.safeParse(details).success;

const entry = (details: unknown) => ({
  kind: "nutrition",
  title: "lunch",
  occurredAt: "2026-03-04T12:30:00.000Z",
  timeZone: "America/Los_Angeles",
  details,
});

const VITALS: VitalDetails = { readings: [{ type: "heartRate", value: 70 }] };

describe("nutrition details", () => {
  it("takes a food with each portion, with or without energy, and a drink", () => {
    for (const portion of PORTIONS) {
      expect(parses({ item: "food", portion })).toBe(true);
      expect(parses({ item: "food", portion, energy: 450 })).toBe(true);
    }
    expect(parses({ item: "food", portion: "half", energy: null })).toBe(true);
    expect(parses({ item: "drink", volume: 240 })).toBe(true);
    expect(parses({ item: "drink", volume: NUTRITION_LIMITS.volume.max })).toBe(true);
  });

  it("refuses a missing main value, a mixed shape, and amounts past the limits", () => {
    const refused = [
      { item: "food" },
      { item: "food", portion: "most" },
      { item: "drink" },
      { item: "drink", volume: 240, portion: "half" },
      { item: "food", portion: "all", volume: 240 },
      { item: "drink", volume: -1 },
      { item: "drink", volume: NUTRITION_LIMITS.volume.max + 1 },
      { item: "food", portion: "all", energy: -5 },
      { item: "food", portion: "all", energy: NUTRITION_LIMITS.energy.max + 1 },
      { item: "snack", portion: "all" },
    ];
    for (const details of refused) expect(parses(details), JSON.stringify(details)).toBe(false);
  });
});

describe("a nutrition entry", () => {
  it("takes nutrition details and refuses vital readings", () => {
    expect(timelineEntryContentZSchema.safeParse(entry({ item: "drink", volume: 240 })).success).toBe(true);
    expect(timelineEntryContentZSchema.safeParse(entry(VITALS)).success).toBe(false);
    expect(
      timelineEntryContentZSchema.safeParse({ ...entry({ item: "food", portion: "all" }), allDay: true })
        .success,
    ).toBe(false);
  });

  it("tells nutrition details from vital readings", () => {
    const food = { item: "food", portion: "half" } as const;
    expect(isNutritionDetails(food)).toBe(true);
    expect(isVitalDetails(food)).toBe(false);
    expect(isNutritionDetails(VITALS)).toBe(false);
    expect(isNutritionDetails(null)).toBe(false);
  });

  it("scrubs its details to null once deleted", () => {
    const details = { item: "food", portion: "all", energy: 600 };
    expect(scrubEntryDetails("nutrition", details, { medicationLive: true })).toBeNull();
  });
});
