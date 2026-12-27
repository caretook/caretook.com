import type { MedicationSchedule, PassMovedDetails, PassTiming } from "./medication";

import { describe, expect, it } from "vitest";
import {
  canAddPass,
  medicationPassContentZSchema,
  medicationPassCreateZSchema,
  medicationPassUpdateZSchema,
  medicationPassUpsertZSchema,
  medicationsInPass,
  nextSortOrder,
  passMoved,
  passMovedId,
  passNameTaken,
  passTimingText,
  passTimingZSchema,
  scheduleWithPasses,
  slotTimes,
  sortPasses,
  withoutPass,
} from "./medicationPass";
import { medicationScheduleZSchema } from "./medication";
import { passMovedText, scheduleText } from "./medicationDisplay";
import { timelineEntryContentZSchema } from "../timeline/timelineEntry";
import { serverText } from "../../../i18n/server";
import { ENGLISH, wordsOf } from "../../../i18n/words";

const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
const EVENING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1002";
const NOON = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1003";

const pass = (
  id: string,
  name: string,
  time: string,
  sortOrder: number,
  deletedAt: string | null = null,
) => ({
  id,
  name,
  time,
  sortOrder,
  deletedAt,
});
const morning = pass(MORNING, "Morning", "08:00", 0);
const evening = pass(EVENING, "Evening", "20:00", 1);
const noon = pass(NOON, "Noon", "12:00", 2);

const scheduled = (...slots: object[]) => ({ type: "scheduled", slots }) as MedicationSchedule;

describe("pass content", () => {
  it("needs a name and an HH:MM time", () => {
    expect(medicationPassContentZSchema.parse({ name: " Bedtime ", time: "21:30" })).toEqual({
      name: "Bedtime",
      time: "21:30",
      sortOrder: 0,
    });
    expect(medicationPassContentZSchema.safeParse({ name: " ", time: "21:30" }).success).toBe(false);
    expect(medicationPassContentZSchema.safeParse({ name: "Late", time: "9pm" }).success).toBe(false);
    expect(medicationPassContentZSchema.safeParse({ name: "x".repeat(41), time: "09:00" }).success).toBe(
      false,
    );
  });
});

describe("sortPasses", () => {
  it("orders by time, then name, whatever the sort order says", () => {
    const tied = pass(NOON, "Brunch", "08:00", 9);
    const early = pass(EVENING, "Evening", "20:00", 0);
    expect(sortPasses([early, noon, tied, pass(MORNING, "Morning", "08:00", 5)]).map((p) => p.name)).toEqual([
      "Brunch",
      "Morning",
      "Noon",
      "Evening",
    ]);
    expect(
      sortPasses([pass(NOON, "b", "08:00", 0), pass(EVENING, "A", "08:00", 0)]).map((p) => p.name),
    ).toEqual(["A", "b"]);
  });
});

describe("names and the cap", () => {
  it("takes a live pass's name, whatever its case; a deleted one's is free", () => {
    const passes = [morning, evening, pass(NOON, "Noon", "12:00", 2, "2026-11-01T00:00:00.000Z")];
    expect(passNameTaken(passes, " morning ")).toBe(true);
    expect(passNameTaken(passes, "MORNING", MORNING)).toBe(false);
    expect(passNameTaken(passes, "Noon")).toBe(false);
    expect(passNameTaken(passes, "Bedtime")).toBe(false);
  });

  it("allows at most eight live passes", () => {
    const seven = Array.from({ length: 7 }, (_, i) => pass(`p${i}`, `P${i}`, "08:00", i));
    expect(canAddPass(seven)).toBe(true);
    expect(canAddPass([...seven, pass("p7", "P7", "09:00", 7)])).toBe(false);
    expect(canAddPass([...seven, pass("p7", "P7", "09:00", 7, "2026-11-01T00:00:00.000Z")])).toBe(true);
  });

  it("puts a new pass last", () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([morning, evening])).toBe(2);
    expect(nextSortOrder([morning, pass(NOON, "Noon", "12:00", 5, "2026-11-01T00:00:00.000Z")])).toBe(1);
  });
});

describe("withoutPass", () => {
  it("turns the pass's slot into its time, keeping the amount", () => {
    expect(
      withoutPass(scheduled({ passId: MORNING, amount: "1000 mg" }, { passId: EVENING }), morning, null),
    ).toEqual({
      type: "scheduled",
      slots: [{ passId: EVENING }, { time: "08:00", amount: "1000 mg" }],
    });
  });

  it("joins its amount with a time of its own already at that time, as one dose", () => {
    const joined = (passAmount: string | undefined, amount: string, dose: string | null) => {
      const slot = passAmount ? { passId: MORNING, amount: passAmount } : { passId: MORNING };
      return withoutPass(scheduled(slot, { time: "08:00", amount }), morning, dose);
    };
    const at8 = (amount: string) => ({ type: "scheduled", slots: [{ time: "08:00", amount }] });
    expect(joined("2 tablets", "1 tablet", null)).toEqual(at8("2 tablets + 1 tablet"));
    // The Med time's slot has no amount: it is the usual dose.
    expect(joined(undefined, "2 tablets", "1 tablet")).toEqual(at8("1 tablet + 2 tablets"));
    expect(joined(undefined, "2 tablets", null)).toEqual(at8("2 tablets"));
    // The same amount twice is one.
    expect(joined("1 Tablet", "1 tablet", null)).toEqual(at8("1 Tablet"));
    // Nor is one that's already part of the other: two Med times deleted at one clock time.
    expect(joined("2 tablets", "1 tablet + 2 tablets", null)).toEqual(at8("1 tablet + 2 tablets"));
    expect(joined("1 tablet + 2 tablets", "2 tablets", null)).toEqual(at8("1 tablet + 2 tablets"));
    // Two of the same are never made one.
    expect(joined(undefined, "1 tablet + 1 tablet", "1 tablet")).toEqual(at8("1 tablet + 1 tablet"));
    expect(joined("1 tablet + 1 tablet", "1 tablet", null)).toEqual(at8("1 tablet + 1 tablet"));
  });

  it("gives a time of its own with no amount the pass's", () => {
    expect(
      withoutPass(scheduled({ passId: MORNING, amount: "2" }, { time: "08:00" }), morning, null),
    ).toEqual({
      type: "scheduled",
      slots: [{ time: "08:00", amount: "2" }],
    });
  });

  it("leaves a schedule without the pass alone", () => {
    const schedule = scheduled({ passId: EVENING });
    expect(withoutPass(schedule, morning, null)).toBe(schedule);
    const asNeeded: MedicationSchedule = { type: "asNeeded", maxPerDay: 3 };
    expect(withoutPass(asNeeded, morning, null)).toBe(asNeeded);
  });
});

describe("slotTimes", () => {
  it("gives each slot its time: a pass's, or its own; sorted", () => {
    expect(
      slotTimes(scheduled({ time: "14:00", amount: "5 mg" }, { passId: EVENING }, { passId: MORNING }), [
        morning,
        evening,
      ]),
    ).toEqual([
      { time: "08:00", passId: MORNING, amount: null },
      { time: "14:00", passId: null, amount: "5 mg" },
      { time: "20:00", passId: EVENING, amount: null },
    ]);
  });

  it("follows a retimed pass, keeps a deleted pass's last time, and skips an unknown one", () => {
    const later = { ...morning, time: "08:30" };
    const gone = { ...evening, deletedAt: "2026-11-01T00:00:00.000Z" };
    expect(
      slotTimes(scheduled({ passId: MORNING }, { passId: EVENING }, { passId: NOON }), [later, gone]),
    ).toEqual([
      { time: "08:30", passId: MORNING, amount: null },
      { time: "20:00", passId: EVENING, amount: null },
    ]);
    expect(slotTimes({ type: "asNeeded" }, [morning])).toEqual([]);
  });
});

describe("medicationsInPass", () => {
  it("is the current, live medications with a slot in the pass", () => {
    const meds = [
      { id: "a", status: "current", deletedAt: null, schedule: scheduled({ passId: MORNING }) },
      { id: "b", status: "completed", deletedAt: null, schedule: scheduled({ passId: MORNING }) },
      {
        id: "c",
        status: "current",
        deletedAt: "2026-11-01T00:00:00.000Z",
        schedule: scheduled({ passId: MORNING }),
      },
      { id: "d", status: "current", deletedAt: null, schedule: scheduled({ time: "08:00" }) },
    ];
    expect(medicationsInPass(meds, MORNING).map((m) => m.id)).toEqual(["a"]);
  });
});

describe("passMoved", () => {
  it("is the move's details when the time changed, and nothing for a rename", () => {
    const details = passMoved(morning, { id: MORNING, name: "Morning", time: "08:30" }, ["b", "a"]);
    expect(details).toEqual({
      change: "passMoved",
      passId: MORNING,
      passName: "Morning",
      beforeTime: "08:00",
      afterTime: "08:30",
      medicationIds: ["a", "b"],
    });
    expect(passMoved(morning, { id: MORNING, name: "Breakfast", time: "08:00" }, [])).toBeNull();
  });

  it("is a valid medication change entry", () => {
    const details = passMoved(morning, { id: MORNING, name: "Morning", time: "08:30" }, [
      "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1001",
    ]);
    const entry = timelineEntryContentZSchema.safeParse({
      kind: "medicationChange",
      occurredAt: "2026-11-17T10:00:00.000Z",
      timeZone: "America/Los_Angeles",
      details,
    });
    expect(entry.success).toBe(true);
  });

  it("gets the same id from the device's timestamp text and the server's ISO time", () => {
    expect(passMovedId(MORNING, "2026-11-17T21:45:25.229000Z")).toBe(
      passMovedId(MORNING, "2026-11-17T21:45:25.229Z"),
    );
    expect(passMovedId(MORNING, "2026-11-17T21:45:25.229Z")).not.toBe(
      passMovedId(EVENING, "2026-11-17T21:45:25.229Z"),
    );
  });
});

const COMFORT = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1004";
const every4 = {
  type: "interval" as const,
  everyMinutes: 240,
  from: "given" as const,
  startsAt: "2026-11-19T16:00:00.000Z",
};
const every6 = { ...every4, everyMinutes: 360 };
const comfort = { ...pass(COMFORT, "Comfort", "08:00", 3), timing: every4 };

describe("a pass's timing", () => {
  const issuePaths = (value: unknown) =>
    passTimingZSchema.safeParse(value).error?.issues.map((i) => i.path.join(".")) ?? [];

  it("is null or an interval; a bad rule is refused at its path", () => {
    expect(passTimingZSchema.parse(null)).toBeNull();
    expect(passTimingZSchema.parse({ ...every4, startsAt: "2026-11-19T08:00:00-08:00" })).toEqual(every4);
    expect(issuePaths({ ...every4, everyMinutes: 90 })).toEqual(["everyMinutes"]);
    expect(issuePaths({ ...every4, from: "taken" })).toEqual(["from"]);
    expect(issuePaths({ ...every4, startsAt: "soon" })).toEqual(["startsAt"]);
    expect(issuePaths({ ...every4, type: "clock" })).toEqual(["type"]);
    expect(passTimingZSchema.safeParse({ ...every4, extra: 1 }).success).toBe(false);
  });

  it("is optional on create, upsert and update", () => {
    const input = { id: COMFORT, groupId: MORNING, name: "Comfort", time: "08:00" };
    for (const schema of [medicationPassCreateZSchema, medicationPassUpsertZSchema]) {
      expect(schema.parse({ ...input, timing: every4 }).timing).toEqual(every4);
      expect(schema.parse({ ...input, timing: null }).timing).toBeNull();
      expect("timing" in schema.parse(input)).toBe(false);
      expect(
        schema
          .safeParse({ ...input, timing: { ...every4, everyMinutes: 90 } })
          .error?.issues.map((i) => i.path),
      ).toEqual([["timing", "everyMinutes"]]);
    }
    expect(medicationPassUpdateZSchema.parse({ timing: every4 })).toEqual({ timing: every4 });
    expect(medicationPassUpdateZSchema.parse({ timing: null })).toEqual({ timing: null });
    expect(medicationPassUpdateZSchema.parse({ name: "Comfort" })).toEqual({ name: "Comfort" });
  });

  it("reads as its interval, a clock time as none", () => {
    expect(passTimingText(every4)).toBe("every 4 hours, from when given");
    expect(passTimingText(null)).toBeNull();
  });
});

describe("scheduleWithPasses", () => {
  const passes = [morning, evening, comfort];

  it("reads a medication in an interval pass as its rule, with the pass and the amount", () => {
    expect(scheduleWithPasses(scheduled({ passId: COMFORT, amount: "5 mg" }), passes)).toEqual({
      ...every4,
      passId: COMFORT,
      amount: "5 mg",
    });
    expect(scheduleWithPasses(scheduled({ passId: COMFORT }), passes)).toEqual({
      ...every4,
      passId: COMFORT,
    });
  });

  it("keeps a deleted interval pass's rule", () => {
    const gone = { ...comfort, deletedAt: "2026-11-20T00:00:00.000Z" };
    expect(scheduleWithPasses(scheduled({ passId: COMFORT }), [gone])).toEqual({
      ...every4,
      passId: COMFORT,
    });
  });

  it("leaves clock passes, unknown passes, own intervals and as needed alone", () => {
    const own: MedicationSchedule = { ...every6, amount: "1" };
    for (const schedule of [
      scheduled({ passId: MORNING }, { time: "14:00" }),
      scheduled({ passId: NOON }),
      own,
      { type: "asNeeded" } as MedicationSchedule,
    ])
      expect(scheduleWithPasses(schedule, passes)).toBe(schedule);
  });

  it("reads a mix as the interval alone", () => {
    expect(
      scheduleWithPasses(
        scheduled({ passId: MORNING }, { passId: COMFORT, amount: "2" }, { time: "14:00" }),
        passes,
      ),
    ).toEqual({ ...every4, passId: COMFORT, amount: "2" });
  });

  it("sets a passId no save accepts", () => {
    const read = scheduleWithPasses(scheduled({ passId: COMFORT }), passes);
    expect(medicationScheduleZSchema.safeParse(read).success).toBe(false);
  });
});

describe("an interval pass's slots", () => {
  it("has no clock time in slotTimes", () => {
    expect(slotTimes(scheduled({ passId: MORNING }, { passId: COMFORT }), [morning, comfort])).toEqual([
      { time: "08:00", passId: MORNING, amount: null },
    ]);
  });

  it("becomes the medication's own interval schedule without the pass", () => {
    expect(withoutPass(scheduled({ passId: COMFORT, amount: "5 mg" }), comfort, null)).toEqual({
      ...every4,
      amount: "5 mg",
    });
    expect(withoutPass(scheduled({ passId: COMFORT }, { passId: EVENING }), comfort, null)).toEqual(every4);
    const elsewhere = scheduled({ passId: EVENING });
    expect(withoutPass(elsewhere, comfort, null)).toBe(elsewhere);
  });
});

describe("a timing change's entry", () => {
  const clock = { ...comfort, timing: null };
  const moved = (before: typeof comfort | typeof clock, after: typeof comfort | typeof clock) =>
    passMoved(before, after, [MORNING]);

  it("carries both timings: clock to interval, interval to interval, interval to clock", () => {
    const details = {
      change: "passMoved",
      passId: COMFORT,
      passName: "Comfort",
      beforeTime: "08:00",
      afterTime: "08:00",
      medicationIds: [MORNING],
    };
    expect(moved(clock, comfort)).toEqual({ ...details, beforeTiming: null, afterTiming: every4 });
    expect(passMoved({ time: "08:00" }, comfort, [MORNING])).toEqual({
      ...details,
      beforeTiming: null,
      afterTiming: every4,
    });
    expect(moved({ ...comfort, timing: every6 }, comfort)).toEqual({
      ...details,
      beforeTiming: every6,
      afterTiming: every4,
    });
    expect(moved(comfort, { ...clock, time: "09:00" })).toEqual({
      ...details,
      afterTime: "09:00",
      beforeTiming: every4,
      afterTiming: null,
    });
  });

  it("is nothing for an unchanged save, the same moment written another way, or no timing given", () => {
    expect(moved(comfort, { ...comfort, name: "Comfort meds" })).toBeNull();
    expect(
      moved(comfort, { ...comfort, timing: { ...every4, startsAt: "2026-11-19T08:00:00-08:00" } }),
    ).toBeNull();
    expect(passMoved(comfort, { id: COMFORT, name: "Comfort", time: "08:00" }, [])).toBeNull();
  });

  it("is a valid medication change entry that keeps its timings", () => {
    const details = moved(clock, comfort);
    const entry = timelineEntryContentZSchema.parse({
      kind: "medicationChange",
      occurredAt: "2026-11-17T10:00:00.000Z",
      timeZone: "America/Los_Angeles",
      details,
    });
    expect(entry.details).toEqual(details);
  });

  it("reads as the change of timing", () => {
    const text = (...args: Parameters<typeof moved>) => passMovedText(moved(...args) as PassMovedDetails);
    expect(text(clock, comfort)).toBe("Comfort: from 8:00 to every 4 hours, from when given");
    expect(text({ ...comfort, timing: every6 }, comfort)).toBe(
      "Comfort: from every 6 hours, from when given to every 4 hours, from when given",
    );
    expect(text(comfort, { ...clock, time: "09:00" })).toBe(
      "Comfort: from every 4 hours, from when given to 9:00",
    );
    expect(text(comfort, { ...comfort, timing: { ...every4, startsAt: "2026-11-19T18:00:00.000Z" } })).toBe(
      "Comfort: next dose time changed",
    );
    expect(text(clock, { ...clock, time: "08:30" })).toBe("Comfort moved 8:00 → 8:30");
  });
});

describe("scheduleText in an interval pass", () => {
  const passes = [morning, comfort];

  it("names the pass with its timing, stored or resolved, with an amount of its own", () => {
    const schedule = scheduled({ passId: COMFORT, amount: "5 mg" });
    const text = "Comfort, every 4 hours, from when given";
    expect(scheduleText(schedule, passes, "5 mg")).toBe(text);
    expect(scheduleText(schedule, passes, "2 mg")).toBe(`${text} (5 mg)`);
    expect(scheduleText(scheduleWithPasses(schedule, passes), passes, "5 mg")).toBe(text);
  });

  it("reads a mix as the interval alone", () => {
    expect(scheduleText(scheduled({ passId: MORNING }, { passId: COMFORT }), passes)).toBe(
      "Comfort, every 4 hours, from when given",
    );
  });
});

const KIT = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1005";
const prn = { type: "asNeeded" as const, maxPerDay: 4, minMinutes: 240 };
const kit = { ...pass(KIT, "Comfort kit", "08:00", 4), timing: prn };
const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("an as-needed pass", () => {
  const passes = [morning, comfort, kit];

  it("is a timing of its own, with the as-needed limits", () => {
    expect(passTimingZSchema.parse(prn)).toEqual(prn);
    expect(passTimingZSchema.parse({ type: "asNeeded" })).toEqual({ type: "asNeeded" });
    expect(passTimingZSchema.parse(every4)).toEqual(every4);
    expect(passTimingZSchema.parse(null)).toBeNull();
    const issues = (value: unknown) =>
      passTimingZSchema.safeParse(value).error?.issues.map((i) => [i.path.join("."), i.message]);
    expect(issues({ ...prn, minMinutes: 90 })).toEqual([["minMinutes", "Use whole hours"]]);
    expect(issues({ ...prn, maxPerDay: 25 })).toEqual([["maxPerDay", "At most 24 in 24 hours"]]);
    expect(passTimingZSchema.safeParse({ ...prn, passId: KIT }).success).toBe(false);
    expect(passTimingZSchema.safeParse({ ...prn, everyMinutes: 240 }).success).toBe(false);
  });

  it("reads a medication in it as as needed, with its limits, the pass and the amount", () => {
    expect(scheduleWithPasses(scheduled({ passId: KIT, amount: "5 mg" }), passes)).toEqual({
      ...prn,
      passId: KIT,
      amount: "5 mg",
    });
    expect(scheduleWithPasses(scheduled({ passId: KIT }, { passId: MORNING }), passes)).toEqual({
      ...prn,
      passId: KIT,
    });
    const plain = { ...kit, timing: { type: "asNeeded" as const } };
    expect(scheduleWithPasses(scheduled({ passId: KIT }), [plain])).toEqual({
      type: "asNeeded",
      passId: KIT,
    });
  });

  it("sets a passId and amount no save accepts", () => {
    const read = scheduleWithPasses(scheduled({ passId: KIT, amount: "5 mg" }), passes);
    expect(medicationScheduleZSchema.safeParse(read).success).toBe(false);
    expect(medicationScheduleZSchema.safeParse({ ...prn, amount: "5 mg" }).success).toBe(false);
  });

  it("leaves clock and interval passes reading as before", () => {
    const clock = scheduled({ passId: MORNING }, { time: "14:00" });
    expect(scheduleWithPasses(clock, passes)).toBe(clock);
    expect(scheduleWithPasses(scheduled({ passId: COMFORT, amount: "2" }), passes)).toEqual({
      ...every4,
      passId: COMFORT,
      amount: "2",
    });
  });

  it("becomes the medication's own as-needed schedule without the pass", () => {
    expect(withoutPass(scheduled({ passId: KIT, amount: "5 mg" }), kit, null)).toEqual(prn);
    expect(withoutPass(scheduled({ passId: KIT }), { ...kit, timing: { type: "asNeeded" } }, null)).toEqual({
      type: "asNeeded",
    });
    const elsewhere = scheduled({ passId: EVENING });
    expect(withoutPass(elsewhere, kit, null)).toBe(elsewhere);
  });

  it("has no clock time in slotTimes", () => {
    expect(slotTimes(scheduled({ passId: MORNING }, { passId: KIT }), [morning, kit])).toEqual([
      { time: "08:00", passId: MORNING, amount: null },
    ]);
  });

  it("reads as as needed with its limits, in English and Spanish", () => {
    expect(passTimingText(prn)).toBe("As needed, up to 4 in 24 hours, at least 4 hours apart");
    expect(passTimingText({ type: "asNeeded", minMinutes: 60 })).toBe("As needed, at least 1 hour apart");
    expect(passTimingText({ type: "asNeeded", maxPerDay: 2 })).toBe("As needed, up to 2 in 24 hours");
    expect(passTimingText({ type: "asNeeded" })).toBe("As needed");
    expect(passTimingText(prn, SPANISH)).toBe(
      "Según se necesite, hasta 4 en 24 horas, con al menos 4 horas entre dosis",
    );
    expect(passTimingText({ type: "asNeeded" }, SPANISH)).toBe("Según se necesite");
  });

  it("is a timing change across kinds and limits, and none for the same limits", () => {
    const moved = (before: PassTiming, after: PassTiming) =>
      passMoved({ time: "08:00", timing: before }, { ...kit, timing: after }, []);
    expect(moved(prn, { ...prn })).toBeNull();
    for (const [before, after] of [
      [prn, every4],
      [every4, prn],
      [null, prn],
      [prn, null],
      [prn, { ...prn, maxPerDay: 3 }],
      [prn, { ...prn, minMinutes: 360 }],
      [prn, { type: "asNeeded" }],
    ] as [PassTiming, PassTiming][])
      expect(moved(before, after)).toMatchObject({ beforeTiming: before, afterTiming: after });
  });

  it("reads a change to or from as needed mid-sentence, in English and Spanish", () => {
    const text = (before: PassTiming, after: PassTiming, words = ENGLISH) =>
      passMovedText(passMoved({ time: "08:00", timing: before }, { ...kit, timing: after }, [])!, words);
    expect(text(every4, prn)).toBe(
      "Comfort kit: from every 4 hours, from when given to as needed (up to 4 in 24 hours, at least 4 hours apart)",
    );
    expect(text(null, { type: "asNeeded" })).toBe("Comfort kit: from 8:00 to as needed");
    expect(text({ type: "asNeeded", maxPerDay: 2 }, { type: "asNeeded", minMinutes: 60 })).toBe(
      "Comfort kit: from as needed (up to 2 in 24 hours) to as needed (at least 1 hour apart)",
    );
    expect(text(prn, null)).toBe(
      "Comfort kit: from as needed (up to 4 in 24 hours, at least 4 hours apart) to 8:00",
    );
    expect(text(every4, prn, SPANISH)).toBe(
      "Comfort kit: antes, cada 4 horas, desde que se dio; ahora, según se necesite (hasta 4 en 24 horas, con al menos 4 horas entre dosis)",
    );
  });

  it("keeps its timings in a valid medication change entry", () => {
    const details = passMoved({ time: "08:00", timing: every4 }, kit, [MORNING]);
    const entry = timelineEntryContentZSchema.parse({
      kind: "medicationChange",
      occurredAt: "2026-11-17T10:00:00.000Z",
      timeZone: "America/Los_Angeles",
      details,
    });
    expect(entry.details).toEqual(details);
  });
});
