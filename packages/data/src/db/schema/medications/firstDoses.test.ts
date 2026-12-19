import type { DueMedication } from "./dueDoses";

import { describe, expect, it } from "vitest";
import { zonedInstant } from "../../../domain/core/zonedDay";
import { dueDoses } from "./dueDoses";
import { firstDosesTomorrow } from "./firstDoses";

const LA = "America/Los_Angeles";
const DAY = "2026-11-19";
const MORNING = "11111111-1111-4111-8111-111111111111";
const EVENING = "22222222-2222-4222-8222-222222222222";
const PASSES = [
  { id: MORNING, name: "Morning", time: "08:00", sortOrder: 0 },
  { id: EVENING, name: "Evening", time: "20:00", sortOrder: 1 },
];

type Slots = Extract<DueMedication["schedule"], { type: "scheduled" }>["slots"];
const BOTH: Slots = [{ passId: MORNING }, { passId: EVENING }];
const med = (
  id: string,
  slots: Slots,
  createdAt: Date,
  over: Partial<DueMedication> = {},
): DueMedication => ({
  id,
  name: id,
  strength: null,
  dose: "1 tablet",
  schedule: { type: "scheduled", slots },
  status: "current",
  deletedAt: null,
  createdAt: createdAt.toISOString(),
  ...over,
});
const at = (time: string, day = DAY, zone = LA) => zonedInstant(day, time, zone);

/** Each line's name and time, read at `now`. */
const startsAt = (now: Date, medications: DueMedication[], timeZone = LA) => {
  const due = dueDoses({ medications, passes: PASSES, doses: [], lastAnswers: [], now, timeZone });
  return firstDosesTomorrow(due, PASSES).map((f) => `${f.name} ${f.time}`);
};

describe("firstDosesTomorrow", () => {
  it("names each Med time that had passed when its medications were added today", () => {
    const late = at("20:30");
    expect(startsAt(late, [med("a", BOTH, late), med("b", BOTH, late)])).toEqual([
      "Morning 08:00",
      "Evening 20:00",
    ]);
    const noon = at("12:00");
    expect(startsAt(noon, [med("a", BOTH, noon)])).toEqual(["Morning 08:00"]);
    // Still so that evening, once today's Evening is due.
    expect(startsAt(late, [med("a", BOTH, noon)])).toEqual(["Morning 08:00"]);
  });

  it("has none for one added yesterday, one starting later, or a Med time another medication has today", () => {
    const late = at("20:30");
    const yesterday = med("old", BOTH, at("20:30", "2026-11-18"));
    expect(startsAt(late, [yesterday])).toEqual([]);
    expect(startsAt(late, [med("a", BOTH, late, { startedOn: "2026-11-26" })])).toEqual([]);
    expect(startsAt(late, [med("a", BOTH, late, { startedOn: "2026-11-20" })])).toEqual([]);
    expect(startsAt(late, [yesterday, med("a", BOTH, late)])).toEqual([]);
  });

  it("names a medication at times of its own once, at its first, and only with no slot left today", () => {
    const own: Slots = [{ time: "14:00" }, { time: "08:00" }];
    const late = at("20:30");
    expect(startsAt(late, [med("Aspirin", own, late), med("b", [{ passId: MORNING }], late)])).toEqual([
      "Morning 08:00",
      "Aspirin 08:00",
    ]);
    const noon = at("12:00");
    expect(startsAt(noon, [med("Aspirin", own, noon)])).toEqual([]);
  });

  it("reads today in the recipient's zone", () => {
    // 20:30 on the 19th in Los Angeles is already the 20th in UTC, and 13:30 that day in Tokyo.
    const now = at("20:30");
    expect(startsAt(now, [med("a", BOTH, now)], "Asia/Tokyo")).toEqual(["Morning 08:00"]);
    // Added at 23:30 on her yesterday (07:30 UTC today): her slots today stand.
    const added = at("23:30", "2026-11-18");
    expect(startsAt(at("12:00"), [med("a", BOTH, added)])).toEqual([]);
  });
});
