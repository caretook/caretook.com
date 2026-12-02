import type { DueDose, DueMedication } from "@caretook/data/schema";

import { dueDoses } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { repeatsDose, slotNameFor } from "./doseSlotWritten";

// The slot a quick entry dose is written against: the nearest within the
// window, answered or not. All data is fictional.

const MED = "66666666-6666-4666-8666-666666666666";
const PRN = "77777777-7777-4777-8777-777777777777";
const medication = (id: string, schedule: DueMedication["schedule"]): DueMedication => ({
  id,
  name: "Metformin",
  strength: null,
  dose: "1 tablet",
  schedule,
  status: "current",
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
});
const given: DueDose = {
  id: "d1",
  occurredAt: "2026-11-19T08:00:00.000Z",
  details: { medicationId: MED, status: "given", scheduledFor: "08:00" },
};
const due = dueDoses({
  medications: [
    medication(MED, { type: "scheduled", slots: [{ time: "08:00" }, { time: "10:00" }] }),
    medication(PRN, { type: "asNeeded" }),
  ],
  doses: [given],
  lastAnswers: [],
  now: new Date("2026-11-19T18:00:00.000Z"),
  timeZone: "UTC",
});
const nameAt = (medicationId: string, iso: string) => slotNameFor(due, medicationId, new Date(iso));

describe("slotNameFor", () => {
  test("names the nearest slot within the window, given or not", () => {
    expect(nameAt(MED, "2026-11-19T08:30:00.000Z")).toEqual({ passId: null, scheduledFor: "08:00" });
    expect(nameAt(MED, "2026-11-19T09:50:00.000Z")).toEqual({ passId: null, scheduledFor: "10:00" });
  });

  test("names none off schedule or as needed", () => {
    expect(nameAt(MED, "2026-11-19T13:30:00.000Z")).toBeNull();
    expect(nameAt(PRN, "2026-11-19T08:30:00.000Z")).toBeNull();
  });
});

describe("repeatsDose", () => {
  const recorded = { amount: "2 tablets", note: "with breakfast" };

  test("a dose saying nothing different repeats the one recorded", () => {
    expect(repeatsDose({}, recorded)).toBe(true);
    expect(repeatsDose({ amount: "2 tablets" }, recorded)).toBe(true);
    expect(repeatsDose({ amount: "2 tablets", note: "with breakfast" }, recorded)).toBe(true);
    expect(repeatsDose({}, { amount: null, note: null })).toBe(true);
  });

  test("a different amount or note is a dose of its own", () => {
    expect(repeatsDose({ amount: "1 tablet" }, recorded)).toBe(false);
    expect(repeatsDose({ note: "late" }, recorded)).toBe(false);
    expect(repeatsDose({ amount: "1 tablet" }, { amount: null, note: null })).toBe(false);
  });
});
