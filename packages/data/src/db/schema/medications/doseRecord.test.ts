import type { SheetDoseMark } from "./doseRecord";
import type { DoseSlot, DueDose, DueMedication } from "./dueDoses";
import type { PassTiming } from "./medicationPass";

import { describe, expect, it } from "vitest";
import { addDays } from "../../../domain/core/entryTiming";
import { dayInZone, startOfDay, timeInZone, zonedInstant } from "../../../domain/core/zonedDay";
import {
  doseRecord,
  sheetDoseMarkZSchema,
  SHEET_DOSE_MARKS_MAX,
  sheetDoseOutcomes,
  sheetDosePlan,
} from "./doseRecord";
import { dueDoses } from "./dueDoses";
import { duePasses } from "./duePasses";
import { scheduleHistory } from "./scheduleHistory";

// The past days' rounds with their states, on the due-dose tests' fixtures:
// Morning and Evening passes in Los Angeles (PST in November), medications
// added long before the days read. All data is fictional.

const LA = "America/Los_Angeles";
const MORNING = "11111111-1111-4111-8111-111111111111";
const EVENING = "22222222-2222-4222-8222-222222222222";
const PASSES = [
  { id: MORNING, name: "Morning", time: "08:00", sortOrder: 0 },
  { id: EVENING, name: "Evening", time: "20:00", sortOrder: 1 },
];

const med = (
  id: string,
  schedule: DueMedication["schedule"],
  over: Partial<DueMedication> = {},
): DueMedication => ({
  id,
  name: id,
  strength: null,
  dose: "1 tablet",
  schedule,
  status: "current",
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const slots = (...s: ({ passId: string; amount?: string } | { time: string; amount?: string })[]) =>
  ({ type: "scheduled", slots: s }) as DueMedication["schedule"];

let doseId = 0;
const dose = (
  medicationId: string,
  occurredAt: string,
  status: DueDose["details"]["status"],
  name: { passId?: string; scheduledFor?: string } = {},
): DueDose => ({
  id: `d${++doseId}`,
  occurredAt,
  details: { medicationId, status, scheduledFor: name.scheduledFor ?? null, passId: name.passId ?? null },
  createdBy: "user-sam",
});

// 12:00 in Los Angeles on Friday 2026-11-20.
const NOW = new Date("2026-11-20T20:00:00.000Z");

const record = (
  medications: DueMedication[],
  doses: DueDose[],
  from: string,
  days: number,
  now = NOW,
  changes: { id: string; occurredAt: string; details: unknown }[] = [],
) => doseRecord({ medications, passes: PASSES, doses, changes, from, days, now, timeZone: LA });

/** Each day's rounds as "HH:MM name: med state, …". */
const shape = (result: ReturnType<typeof doseRecord>) =>
  result.days.map((d) => ({
    day: d.day,
    rounds: d.rounds.map(
      (r) => `${r.time} ${r.name ?? "-"}: ${r.slots.map((s) => `${s.medication.id} ${s.state}`).join(", ")}`,
    ),
  }));

describe("doseRecord", () => {
  it("gives past days' given, skipped and unanswered slots as given, skipped and missed; today's by the clock", () => {
    const aspirin = med("aspirin", slots({ passId: MORNING }, { passId: EVENING }));
    const doses = [
      // 08:05, 08:10 and 20:02 on the days they answer.
      dose("aspirin", "2026-11-17T16:05:00.000Z", "given", { passId: MORNING, scheduledFor: "08:00" }),
      dose("aspirin", "2026-11-18T04:02:00.000Z", "given", { passId: EVENING, scheduledFor: "20:00" }),
      dose("aspirin", "2026-11-18T16:10:00.000Z", "skipped", { passId: MORNING, scheduledFor: "08:00" }),
    ];
    const result = record([aspirin], doses, "2026-11-17", 4);
    expect(shape(result)).toEqual([
      { day: "2026-11-17", rounds: ["08:00 Morning: aspirin given", "20:00 Evening: aspirin given"] },
      { day: "2026-11-18", rounds: ["08:00 Morning: aspirin skipped", "20:00 Evening: aspirin missed"] },
      { day: "2026-11-19", rounds: ["08:00 Morning: aspirin missed", "20:00 Evening: aspirin missed"] },
      // Today at 12:00: the morning's open slot is overdue, the evening's still upcoming.
      { day: "2026-11-20", rounds: ["08:00 Morning: aspirin overdue", "20:00 Evening: aspirin upcoming"] },
    ]);
    const given = result.days[0]!.rounds[0]!.slots[0]!;
    expect(given.dose).toMatchObject({ id: doses[0]!.id, createdBy: "user-sam" });
    expect(given.amount).toBe("1 tablet");
    expect(result.days[2]!.rounds[0]!.slots[0]!.dose).toBeNull();
  });

  it("has a slot just before now due, not missed", () => {
    const result = record(
      [med("aspirin", slots({ passId: MORNING }))],
      [],
      "2026-11-20",
      1,
      new Date("2026-11-20T16:30:00.000Z"),
    );
    expect(shape(result)).toEqual([{ day: "2026-11-20", rounds: ["08:00 Morning: aspirin due"] }]);
  });

  it("counts a medication discontinued on day 2 on day 1 only", () => {
    const stopped = med("stopped", slots({ passId: MORNING }), {
      status: "discontinued",
      stoppedOn: "2026-11-18",
    });
    expect(shape(record([stopped], [], "2026-11-17", 3))).toEqual([
      { day: "2026-11-17", rounds: ["08:00 Morning: stopped missed"] },
      { day: "2026-11-18", rounds: [] },
      { day: "2026-11-19", rounds: [] },
    ]);
  });

  it("gives each day the schedule it had: a slot moved on day 2 is at the old time on day 1", () => {
    const timed = (time: string) => ({ type: "scheduled" as const, slots: [{ time }] });
    // Moved from 08:00 to 09:00 at 06:00 on 2026-11-18.
    const changes = [
      {
        id: "moved",
        occurredAt: "2026-11-18T14:00:00.000Z",
        details: {
          medicationId: "a",
          change: "changed",
          fields: ["schedule"],
          before: { schedule: timed("08:00") },
          after: { schedule: timed("09:00") },
        },
      },
    ];
    const result = record([med("a", timed("09:00"))], [], "2026-11-17", 2, NOW, changes);
    expect(shape(result)).toEqual([
      { day: "2026-11-17", rounds: ["08:00 -: a missed"] },
      { day: "2026-11-18", rounds: ["09:00 -: a missed"] },
    ]);
  });

  it("groups a day as duePasses does: a pass's slots one round, a medication's own time its own", () => {
    const medications = [
      med("metformin", slots({ passId: MORNING, amount: "500 mg" }, { passId: EVENING })),
      med("aspirin", slots({ passId: MORNING })),
      med("vitamin", slots({ time: "13:00" })),
      med("night", slots({ time: "20:00" })),
    ];
    const result = record(medications, [], "2026-11-19", 1);
    expect(shape(result)[0]!.rounds).toEqual([
      "08:00 Morning: aspirin missed, metformin missed",
      "13:00 -: vitamin missed",
      "20:00 Evening: metformin missed",
      "20:00 -: night missed",
    ]);
    expect(result.days[0]!.rounds[0]!.slots.map((s) => s.amount)).toEqual(["1 tablet", "500 mg"]);
    // The rounds Today showed that day, in its order.
    const today = duePasses(
      dueDoses({
        lastAnswers: [],
        medications,
        passes: PASSES,
        doses: [],
        now: new Date("2026-11-19T15:00:00Z"),
        timeZone: LA,
      }),
      PASSES,
    );
    expect(result.days[0]!.rounds.map((r) => [r.passId, r.name, r.time])).toEqual(
      today.map((p) => [p.passId, p.name, p.time]),
    );
    expect(result.days[0]!.rounds.map((r) => r.slots.map((s) => s.medication.id))).toEqual(
      today.map((p) => p.slots.map((s) => s.medication.id)),
    );
  });

  it("keeps a 00:00 slot on its own day and leaves out as-needed medications", () => {
    const result = record(
      [med("night", slots({ time: "00:00" })), med("pain", { type: "asNeeded", maxPerDay: 3 })],
      [],
      "2026-11-18",
      2,
    );
    expect(shape(result)).toEqual([
      { day: "2026-11-18", rounds: ["00:00 -: night missed"] },
      { day: "2026-11-19", rounds: ["00:00 -: night missed"] },
    ]);
  });

  it("keeps wall-clock times across a DST change", () => {
    const result = record(
      [med("aspirin", slots({ passId: MORNING }))],
      [],
      "2026-10-31",
      3,
      new Date("2026-11-03T20:00:00.000Z"),
    );
    expect(
      result.days.map((d) => [
        d.day,
        d.rounds[0]!.time,
        d.rounds[0]!.slots[0]!.at,
        d.rounds[0]!.slots[0]!.state,
      ]),
    ).toEqual([
      ["2026-10-31", "08:00", "2026-10-31T15:00:00.000Z", "missed"],
      ["2026-11-01", "08:00", "2026-11-01T16:00:00.000Z", "missed"],
      ["2026-11-02", "08:00", "2026-11-02T16:00:00.000Z", "missed"],
    ]);
  });
});

describe("interval doses in the record and on the sheet", () => {
  const every = (hours: number, from: "due" | "given", startsAt: string): DueMedication["schedule"] => ({
    type: "interval",
    everyMinutes: hours * 60,
    from,
    startsAt,
  });
  // Every 4 hours from 00:00 on Thursday 2026-11-19 (08:00Z).
  const START = "2026-11-19T08:00:00.000Z";
  const thursday = (m: DueMedication, doses: DueDose[]) => shape(record([m], doses, "2026-11-19", 1));

  it("lists each dose at its own time, from due and from given", () => {
    const fromDue = med("iv", every(4, "due", START));
    expect(thursday(fromDue, [dose("iv", "2026-11-19T12:05:00.000Z", "given")])).toEqual([
      {
        day: "2026-11-19",
        rounds: [
          "00:00 -: iv missed",
          "04:00 -: iv given",
          "08:00 -: iv missed",
          "12:00 -: iv missed",
          "16:00 -: iv missed",
          "20:00 -: iv missed",
        ],
      },
    ]);
    // From given: 00:10 and 04:20 given, so the next falls at 08:20 and is still open.
    const fromGiven = med("iv", every(4, "given", START));
    expect(
      thursday(fromGiven, [
        dose("iv", "2026-11-19T08:10:00.000Z", "given"),
        dose("iv", "2026-11-19T12:20:00.000Z", "skipped"),
      ]),
    ).toEqual([
      { day: "2026-11-19", rounds: ["00:00 -: iv given", "04:10 -: iv skipped", "08:20 -: iv overdue"] },
    ]);
  });

  it("marks an interval dose like any other: add at its time, noSlot at one it isn't due", () => {
    const iv = med("iv", every(4, "due", START));
    const outcomes = sheetDoseOutcomes({
      record: record([iv], [], "2026-11-19", 1),
      marks: [
        { medicationId: "iv", day: "2026-11-19", time: "04:00", status: "given" },
        { medicationId: "iv", day: "2026-11-19", time: "05:00", status: "given" },
      ],
      now: NOW,
      earliestDay: "2026-11-07",
    });
    expect(outcomes.map((o) => o.outcome)).toEqual(["add", "noSlot"]);
    expect(outcomes[0]).toMatchObject({ slot: { at: "2026-11-19T12:00:00.000Z", passId: null } });
  });

  it("at the fall-back hour a bare 01:30 names the earlier dose, and one with at the later", () => {
    // Every hour from 00:30 PDT on Sunday 2026-11-01: 01:30 comes twice (08:30Z, then 09:30Z in PST).
    const hourly = med("hourly", every(1, "due", "2026-11-01T07:30:00.000Z"));
    const now = new Date("2026-11-03T20:00:00.000Z");
    const sunday = record([hourly], [], "2026-11-01", 1, now);
    const times = sunday.days[0]!.rounds.flatMap((r) => r.slots.map((s) => `${s.time} ${s.at}`));
    expect(times.slice(0, 4)).toEqual([
      "00:30 2026-11-01T07:30:00.000Z",
      "01:30 2026-11-01T08:30:00.000Z",
      "01:30 2026-11-01T09:30:00.000Z",
      "02:30 2026-11-01T10:30:00.000Z",
    ]);
    const outcomes = (marks: { at?: string }[]) =>
      sheetDoseOutcomes({
        record: sunday,
        marks: marks.map((m) => ({
          medicationId: "hourly",
          day: "2026-11-01",
          time: "01:30",
          status: "given" as const,
          ...m,
        })),
        now,
        earliestDay: "2026-10-21",
      }).map((o) => [o.outcome, "slot" in o ? o.slot.at : null]);
    expect(outcomes([{}, { at: "2026-11-01T01:30:00-08:00" }])).toEqual([
      ["add", "2026-11-01T08:30:00.000Z"],
      ["add", "2026-11-01T09:30:00.000Z"],
    ]);
    // The earlier by its at too; a bare mark after it repeats it; an at no dose has is no slot.
    expect(outcomes([{ at: "2026-11-01T01:30:00-07:00" }, {}, { at: "2026-11-01T01:45:00-08:00" }])).toEqual([
      ["add", "2026-11-01T08:30:00.000Z"],
      ["repeated", "2026-11-01T08:30:00.000Z"],
      ["noSlot", null],
    ]);
  });
});

describe("sheetDoseOutcomes", () => {
  // A week of the sheet read on Friday 2026-11-20 at 12:00: aspirin in both
  // passes, a night medication at 00:00. Sam gave Tuesday's morning dose.
  const aspirin = med("aspirin", slots({ passId: MORNING }, { passId: EVENING }));
  const night = med("night", slots({ time: "00:00" }));
  const given = dose("aspirin", "2026-11-17T16:05:00.000Z", "given", {
    passId: MORNING,
    scheduledFor: "08:00",
  });
  const EARLIEST = "2026-11-07";

  const outcomesOf = (
    marks: { medicationId: string; day: string; time: string; status: "given" | "skipped" | "refused" }[],
    { now = NOW, from = "2026-11-16", days = 5 }: { now?: Date; from?: string; days?: number } = {},
  ) =>
    sheetDoseOutcomes({
      record: record([aspirin, night], [given], from, days, now),
      marks,
      now,
      earliestDay: EARLIEST,
    }).map((o) => o.outcome);
  const mark = (
    medicationId: string,
    day: string,
    time: string,
    status: "given" | "skipped" | "refused" = "given",
  ) => ({
    medicationId,
    day,
    time,
    status,
  });

  it.each([
    ["an open past slot", [mark("aspirin", "2026-11-18", "20:00")], ["add"]],
    ["a slot given in the app, marked given", [mark("aspirin", "2026-11-17", "08:00")], ["alreadyLogged"]],
    [
      "a slot given in the app, marked refused",
      [mark("aspirin", "2026-11-17", "08:00", "refused")],
      ["conflict"],
    ],
    ["a time the medication isn't taken", [mark("aspirin", "2026-11-18", "13:00")], ["noSlot"]],
    ["a medication not on the record", [mark("elsewhere", "2026-11-18", "08:00")], ["noSlot"]],
    ["a day before the reach", [mark("aspirin", "2026-11-06", "08:00")], ["tooOld"]],
    // The reach is the day's alone: no slot is looked up.
    ["a day before the reach, for no slot", [mark("elsewhere", "2026-11-06", "13:00")], ["tooOld"]],
    ["the reach's first day", [mark("aspirin", "2026-11-07", "08:00")], ["noSlot"]],
    [
      "a repeat after an add",
      [mark("aspirin", "2026-11-19", "08:00"), mark("aspirin", "2026-11-19", "08:00", "skipped")],
      ["add", "repeated"],
    ],
    [
      "a repeat after an already logged one",
      [mark("aspirin", "2026-11-17", "08:00"), mark("aspirin", "2026-11-17", "08:00")],
      ["alreadyLogged", "repeated"],
    ],
    ["a 00:00 slot, on its own day", [mark("night", "2026-11-18", "00:00")], ["add"]],
    ["today's morning slot, due earlier today", [mark("aspirin", "2026-11-20", "08:00")], ["add"]],
    ["today's evening slot, later today", [mark("aspirin", "2026-11-20", "20:00")], ["notYet"]],
  ])("%s", (_name, marks, expected) => {
    expect(outcomesOf(marks)).toEqual(expected);
  });

  it("reads a record that doesn't reach a day as no slot, and keeps the reach's first day when it does", () => {
    // The record from 2026-11-16 has no 2026-11-07; one from it does.
    expect(outcomesOf([mark("aspirin", "2026-11-07", "08:00")], { from: EARLIEST, days: 14 })).toEqual([
      "add",
    ]);
  });

  it("gives an add its slot, at its time and amount, and a conflict the dose", () => {
    const [add, conflict] = sheetDoseOutcomes({
      record: record([aspirin], [given], "2026-11-17", 2),
      marks: [mark("aspirin", "2026-11-18", "08:00"), mark("aspirin", "2026-11-17", "08:00", "skipped")],
      now: NOW,
      earliestDay: EARLIEST,
    });
    expect(add).toMatchObject({
      outcome: "add",
      slot: {
        day: "2026-11-18",
        time: "08:00",
        passId: MORNING,
        amount: "1 tablet",
        at: "2026-11-18T16:00:00.000Z",
      },
    });
    expect(conflict).toMatchObject({
      outcome: "conflict",
      dose: { id: given.id, details: { status: "given" } },
    });
  });

  it("finds a slot on a DST day at its wall-clock time", () => {
    const now = new Date("2026-11-03T20:00:00.000Z");
    const [out] = sheetDoseOutcomes({
      record: record([aspirin], [], "2026-10-31", 3, now),
      marks: [mark("aspirin", "2026-11-01", "08:00")],
      now,
      earliestDay: "2026-10-21",
    });
    expect(out).toMatchObject({ outcome: "add", slot: { at: "2026-11-01T16:00:00.000Z" } });
  });

  it("takes marks of given, skipped or refused, at most SHEET_DOSE_MARKS_MAX a batch", () => {
    const ok = {
      medicationId: MORNING,
      day: "2026-11-18",
      time: "08:00",
      status: "refused",
      note: "Spat it out",
    };
    expect(sheetDoseMarkZSchema.safeParse(ok).success).toBe(true);
    expect(sheetDoseMarkZSchema.safeParse({ ...ok, status: "missed" }).success).toBe(false);
    expect(sheetDoseMarkZSchema.safeParse({ ...ok, time: "8am" }).success).toBe(false);
    expect(sheetDoseMarkZSchema.safeParse({ ...ok, note: "x".repeat(501) }).success).toBe(false);
    expect(sheetDoseMarkZSchema.safeParse({ ...ok, at: "2026-11-18T08:00:00-08:00" }).success).toBe(true);
    expect(sheetDoseMarkZSchema.safeParse({ ...ok, at: "08:00" }).success).toBe(false);
    expect(SHEET_DOSE_MARKS_MAX).toBe(200);
  });
});

describe("sheetDosePlan", () => {
  const COMFORT = "33333333-3333-4333-8333-333333333333";
  const REST = "44444444-4444-4444-8444-444444444444";
  const HOUR = 3_600_000;
  type Change = { id: string; occurredAt: string; details: unknown };
  type Pass = { id: string; name: string; time: string; timing: PassTiming };
  type Mark = Pick<SheetDoseMark, "medicationId" | "day" | "time" | "at" | "status">;
  type World = {
    medications: DueMedication[];
    passes: Pass[];
    changes: Change[];
    doses: DueDose[];
    from: string;
    days: number;
    now: Date;
    timeZone: string;
  };
  const DAY_19 = "2026-11-19";
  /** A moment on Thursday 2026-11-19 (or `day`) in Los Angeles, as ISO. */
  const t = (time: string, day = DAY_19) => zonedInstant(day, time, LA).toISOString();
  const every = (hours: number, from: "due" | "given", startsAt: string) => ({
    type: "interval" as const,
    everyMinutes: hours * 60,
    from,
    startsAt,
  });
  const IN = slots({ passId: COMFORT });
  const NONE: DueMedication["schedule"] = { type: "asNeeded" };
  const comfort = (timing: PassTiming = every(4, "given", t("10:00"))): Pass => ({
    id: COMFORT,
    name: "Comfort",
    time: timing?.type === "interval" ? timeInZone(new Date(timing.startsAt), LA) : "10:00",
    timing,
  });
  let changeId = 0;
  const changed = (
    medicationId: string,
    occurredAt: string,
    before: DueMedication["schedule"],
    after: DueMedication["schedule"],
  ): Change => ({
    id: `c${++changeId}`,
    occurredAt,
    details: {
      medicationId,
      change: "changed",
      fields: ["schedule"],
      before: { schedule: before },
      after: { schedule: after },
    },
  });
  const joined = (id: string, time: string, day?: string) => changed(id, t(time, day), NONE, IN);
  const left = (id: string, time: string) => changed(id, t(time), IN, NONE);
  /** A dose in the Comfort round due at `round`. */
  const inRound = (id: string, time: string, round = "10:00", day?: string) =>
    dose(id, t(time, day), "given", { passId: COMFORT, scheduledFor: round });
  const marked = (medicationId: string, time = "10:00", day = DAY_19): Mark => ({
    medicationId,
    day,
    time,
    status: "given",
  });
  const world = (over: Partial<World>): World => ({
    medications: [med("A", IN), med("B", IN)],
    passes: [comfort()],
    changes: [],
    doses: [],
    from: DAY_19,
    days: 1,
    now: new Date(t("18:00")),
    timeZone: LA,
    ...over,
  });

  const planned = ({ doses, ...record }: World, marks: Mark[]) =>
    sheetDosePlan({ record, doses, marks, earliestDay: "2026-01-01" });
  /** The world with a plan's doses written, each under an id of its own. */
  const written = (
    w: World,
    marks: Mark[],
    plan = planned(w, marks),
    idOf = (i: number) => `sheet-${i}`,
  ) => ({
    ...w,
    doses: [
      ...w.doses,
      ...plan.flatMap((o, i): DueDose[] =>
        o.outcome === "add"
          ? [
              {
                id: idOf(i),
                occurredAt: o.occurredAt,
                details: {
                  medicationId: o.slot.medication.id,
                  status: marks[i]!.status,
                  scheduledFor: o.slot.time,
                  passId: o.slot.passId,
                },
              },
            ]
          : [],
      ),
    ],
  });
  /** Each outcome, an add with its time in Los Angeles. */
  const told = (plan: ReturnType<typeof planned>) =>
    plan.map((o) => (o.outcome === "add" ? `add ${timeInZone(new Date(o.occurredAt), LA)}` : o.outcome));
  /** Every slot from the range's start through the day after now's. */
  const readAll = (w: World) =>
    doseRecord({
      ...w,
      days: Math.round((Date.parse(dayInZone(w.now, w.timeZone)) - Date.parse(w.from)) / (24 * HOUR)) + 2,
    }).days.flatMap((d) => d.rounds.flatMap((r) => r.slots));
  /** As `dueDoses` reads it now: doses before yesterday are its last answers. */
  const readDue = (w: World) => {
    const yesterday = startOfDay(addDays(dayInZone(w.now, w.timeZone), -1), w.timeZone).getTime();
    const before = (d: DueDose) => Date.parse(d.occurredAt) < yesterday;
    return dueDoses({
      ...w,
      doses: w.doses.filter((d) => !before(d)),
      lastAnswers: w.doses.filter(before),
    }).matched;
  };
  const roundsOf = (w: World) => [...new Set(readAll(w).map((s) => s.at))];
  /** The answered slots of `before` that don't have their dose in `after`. */
  const moved = (before: DoseSlot[], after: DoseSlot[]) =>
    before
      .filter(
        (b) =>
          b.dose &&
          !after.some(
            (a) => a.medication.id === b.medication.id && a.at === b.at && a.dose?.id === b.dose!.id,
          ),
      )
      .map((b) => `${b.medication.id} ${b.at}`);

  it("records a dose of a round answered late at that answer, so the next round stays", () => {
    const w = world({ doses: [inRound("B", "10:20")] });
    const marks = [marked("A")];
    expect(told(planned(w, marks))).toEqual(["add 10:20"]);
    expect(roundsOf(w)).toContain(t("14:20"));
    expect(roundsOf(written(w, marks))).toEqual(roundsOf(w));
    expect(told(planned(written(w, marks), marks))).toEqual(["alreadyLogged"]);
  });

  it("records it at the round's time when the answer was early, and when nobody answered", () => {
    const early = world({ doses: [inRound("B", "09:50")] });
    expect(told(planned(early, [marked("A")]))).toEqual(["add 10:00"]);
    expect(roundsOf(written(early, [marked("A")]))).toEqual(roundsOf(early));

    const open = world({});
    const both = [marked("A"), marked("B")];
    expect(told(planned(open, both))).toEqual(["add 10:00", "add 10:00"]);
    expect(told(planned(written(open, both), both))).toEqual(["alreadyLogged", "alreadyLogged"]);
  });

  it("gives every answer its mark's status, whatever it is", () => {
    const w = world({ doses: [inRound("B", "10:20")] });
    const marks: Mark[] = [{ ...marked("A"), status: "refused" }];
    expect(told(planned(written(w, marks), marks))).toEqual(["alreadyLogged"]);
    expect(told(planned(written(w, marks), [marked("A")]))).toEqual(["conflict"]);
  });

  it("places a dose of one taken out mid-round only if it was answered before", () => {
    const out = { medications: [med("A", NONE), med("B", IN)], changes: [left("A", "10:10")] };
    expect(told(planned(world({ ...out, doses: [inRound("B", "10:05")] }), [marked("A")]))).toEqual([
      "add 10:05",
    ]);
    const late = world({ ...out, doses: [inRound("B", "13:00")] });
    expect(told(planned(late, [marked("A")]))).toEqual(["cantPlace"]);
    expect(roundsOf(late)).toContain(t("17:00"));
    expect(roundsOf(written(late, [marked("A")]))).toEqual(roundsOf(late));
  });

  it("places a dose of one that joined the open round at the answer after, never at the joining", () => {
    const changes = [joined("A", "11:00")];
    const answered = world({ changes, doses: [inRound("B", "12:30")] });
    expect(told(planned(answered, [marked("A")]))).toEqual(["add 12:30"]);
    const after = written(answered, [marked("A")]);
    expect(told(planned(after, [marked("A")]))).toEqual(["alreadyLogged"]);
    expect(roundsOf(after)).toEqual(roundsOf(answered));
    expect(told(planned(world({ changes }), [marked("A")]))).toEqual(["cantPlace"]);
  });

  it.each([[["A", "B"]], [["B", "A"]]])("every hour, joined three rounds late, marked %s", (order) => {
    const w = world({
      passes: [comfort(every(1, "given", t("10:00")))],
      changes: [joined("A", "13:00")],
      now: new Date(t("14:00")),
    });
    const marks = order.map((id) => marked(id));
    const plan = planned(w, marks);
    const after = written(w, marks, plan);
    expect(moved(readAll(w), readAll(after))).toEqual([]);
    expect(moved(readDue(w), readDue(after))).toEqual([]);
    for (const [i, o] of plan.entries())
      if (o.outcome === "add")
        expect(readAll(after).find((s) => s.dose?.id === `sheet-${i}`)).toMatchObject({
          medication: { id: o.slot.medication.id },
          at: o.slot.at,
        });
    expect(plan.map((o) => o.outcome).sort()).toEqual(["add", "cantPlace"]);
  });

  it("counts an answer by one who joined past the marks' days", () => {
    const w = world({
      medications: [med("A", IN), med("D", IN)],
      passes: [comfort(every(4, "given", t("22:00")))],
      changes: [joined("D", "00:30", "2026-11-20")],
      doses: [inRound("D", "01:00", "22:00", "2026-11-20")],
      now: new Date(t("01:00", "2026-11-20")),
    });
    const marks = [marked("A", "22:00")];
    expect(told(planned(w, marks))).toEqual(["add 01:00"]);
    expect(roundsOf(w)).toContain(t("05:00", "2026-11-20"));
    expect(roundsOf(written(w, marks))).toEqual(roundsOf(w));
  });

  it("places no dose of one out and back in the round when two slots share it", () => {
    const changes = [left("A", "10:10"), joined("A", "12:00")];
    const late = world({ changes, doses: [inRound("B", "13:00")] });
    expect(readAll(late).filter((s) => s.medication.id === "A" && s.at === t("10:00"))).toHaveLength(2);
    expect(told(planned(late, [marked("A")]))).toEqual(["cantPlace"]);
    expect(told(planned(written(late, [marked("A")]), [marked("A")]))).toEqual(["cantPlace"]);

    const open = world({ changes });
    expect(told(planned(open, [marked("A")]))).toEqual(["add 10:00"]);
    expect(told(planned(written(open, [marked("A")]), [marked("A")]))).toEqual(["alreadyLogged"]);
  });

  it("moves nothing on the fall-back night", () => {
    const NY = "America/New_York";
    const w = world({
      // Due 01:30 EDT; B early at 00:30 EDT, so the next is due at 01:30 EST.
      passes: [{ ...comfort(every(2, "given", "2026-11-01T05:30:00.000Z")), time: "01:30" }],
      doses: [dose("B", "2026-11-01T04:30:00.000Z", "given", { passId: COMFORT, scheduledFor: "01:30" })],
      from: "2026-11-01",
      now: new Date("2026-11-01T12:00:00.000Z"),
      timeZone: NY,
    });
    const marks = [{ ...marked("A", "01:30", "2026-11-01"), at: "2026-11-01T01:30:00-04:00" }];
    expect(roundsOf(w)).toContain("2026-11-01T06:30:00.000Z");
    expect(planned(w, marks).map((o) => o.outcome)).toEqual(["cantPlace"]);
    expect(roundsOf(written(w, marks))).toEqual(roundsOf(w));
  });

  it("doesn't move the chain a retime began mid-round", () => {
    const before = every(4, "given", t("10:00"));
    const w = world({
      passes: [comfort(every(4, "given", t("13:00")))],
      changes: [
        {
          id: "retimed",
          occurredAt: t("12:00"),
          details: {
            change: "passMoved",
            passId: COMFORT,
            beforeTime: "10:00",
            beforeTiming: before,
            medicationIds: ["A", "B"],
          },
        },
      ],
    });
    const marks = [marked("A"), marked("B")];
    const plan = planned(w, marks);
    const after = written(w, marks, plan);
    const chain = (x: World) => readAll(x).filter((s) => s.at >= t("12:00"));
    expect(plan.every((o) => o.outcome === "add" || o.outcome === "cantPlace")).toBe(true);
    for (const s of chain(w)) expect(chain(after)).toContainEqual(s);
    // Answered late, after the retime: that answer is the new chain's.
    const late = world({ ...w, doses: [inRound("B", "13:10", "13:00")] });
    expect(moved(readAll(late), readAll(written(late, marks)))).toEqual([]);
  });

  it("from due, records each dose at its slot's time", () => {
    const w = world({
      passes: [comfort(every(4, "due", t("10:00")))],
      doses: [inRound("B", "10:20")],
    });
    expect(told(planned(w, [marked("A"), marked("A", "14:00")]))).toEqual(["add 10:00", "add 14:00"]);
  });

  it("keeps the slot's time, unchecked, for a medication never on an interval", () => {
    const w = world({ medications: [med("own", slots({ time: "09:00" })), med("A", IN)] });
    expect(planned(w, [marked("own", "09:00")])).toMatchObject([
      { outcome: "add", occurredAt: t("09:00"), slot: { at: t("09:00") } },
    ]);
  });

  it.each(["given", "due"] as const)(
    "fills each round of an unanswered every-6-hours chain from %s, one sheet",
    (from) => {
      const w = world({
        medications: [med("A", every(6, from, t("00:00"))), med("B", IN)],
        doses: [inRound("B", "10:20")],
        now: new Date(t("12:00", "2026-11-20")),
      });
      const marks = ["00:00", "06:00", "12:00"].map((time) => marked("A", time));
      const plan = planned(w, marks);
      expect(told(plan)).toEqual(["add 00:00", "add 06:00", "add 12:00"]);
      const after = written(w, marks, plan);
      expect(moved(readAll(w), readAll(after))).toEqual([]);
      expect(moved(readDue(w), readDue(after))).toEqual([]);
      // Each in its own round.
      for (const [i, o] of plan.entries())
        expect(readAll(after).find((s) => s.dose?.id === `sheet-${i}`)).toMatchObject({
          medication: { id: "A" },
          at: o.outcome === "add" ? o.slot.at : null,
        });
      expect(told(planned(after, marks))).toEqual(["alreadyLogged", "alreadyLogged", "alreadyLogged"]);
    },
  );

  it("fills an unanswered chain marked out of order, and repeats none", () => {
    const w = world({
      medications: [med("A", every(6, "given", t("00:00")))],
      now: new Date(t("12:00", "2026-11-20")),
    });
    const marks = ["12:00", "06:00", "00:00", "06:00"].map((time) => marked("A", time));
    expect(told(planned(w, marks))).toEqual(["add 12:00", "add 06:00", "add 00:00", "repeated"]);
  });

  it("refuses an answered mark of a clock medication retimed in the range, never adding it again", () => {
    // A was in the Rest Med time at 12:00 until Thursday 17:00, then at 12:00 of its own.
    const REST_PASS: Pass = { id: REST, name: "Rest", time: "12:00", timing: null };
    const own = slots({ time: "12:00" });
    const w = world({
      medications: [med("A", own)],
      passes: [comfort(), REST_PASS],
      changes: [changed("A", t("17:00"), slots({ passId: REST }), own)],
      now: new Date(t("09:00", "2026-11-20")),
    });
    const marks = [marked("A", "12:00")];
    // The dose a sheet once added at the slot's time, which the history names Rest's.
    const once = { ...w, doses: [dose("A", t("12:00"), "given", { scheduledFor: "12:00" })] };
    expect(told(planned(once, marks))).toEqual(["cantPlace"]);
    expect(told(planned(w, marks))).toEqual(["cantPlace"]);
  });

  it.each(["due", "given"] as const)(
    "switched from a missed clock slot to its own interval from %s",
    (from) => {
      const clock = slots({ time: "22:50" });
      const own = every(4, from, t("00:45", "2026-11-20"));
      const w = world({
        medications: [med("A", own)],
        changes: [changed("A", t("00:30", "2026-11-20"), clock, own)],
        from: DAY_19,
        days: 2,
        now: new Date(t("01:30", "2026-11-20")),
      });
      const marks = [marked("A", "00:45", "2026-11-20")];
      expect(told(planned(w, marks))).toEqual(["cantPlace"]);
    },
  );

  it.each(["due", "given"] as const)("switched from its own interval from %s to clock times", (from) => {
    const clock = slots({ time: "00:30" }, { time: "12:00" });
    const w = world({
      medications: [med("A", clock)],
      changes: [changed("A", t("23:30"), every(4, from, t("22:50")), clock)],
      from: DAY_19,
      days: 1,
      now: new Date(t("01:00", "2026-11-20")),
    });
    const marks = [marked("A", "22:50")];
    expect(told(planned(w, marks))).toEqual(["cantPlace"]);
    const next = readAll(written(w, marks)).find((s) => s.at === t("00:30", "2026-11-20"));
    expect(next).toMatchObject({ dose: null, state: "due" });
  });

  it.each([[["B", "C"]], [["C", "B"]]])(
    "leaves no answered slot's name to a round a dose opens, marked %s",
    (order) => {
      // C's own 13:00, then into the Med time whose 09:00 is open: B's 09:00 opens C's 13:00 there too.
      const own = every(4, "due", t("13:00"));
      const w = world({
        medications: [med("B", IN), med("C", IN)],
        passes: [comfort(every(4, "given", t("09:00")))],
        changes: [changed("C", t("13:30"), own, IN)],
      });
      const marks = order.map((id) => marked(id, id === "B" ? "09:00" : "13:00"));
      const plan = planned(w, marks);
      expect(plan.map((o) => o.outcome)).toEqual(["add", "cantPlace"]);
      expect(planned(written(w, marks, plan), marks).map((o) => o.outcome)).toEqual([
        "alreadyLogged",
        "cantPlace",
      ]);
    },
  );

  it("places no past clock dose that today's reading would take for the interval's", () => {
    // The interval reaches back to 22:00; today's reading no longer knows the 22:15 clock slot.
    const own = every(4, "given", t("00:00"));
    const w = world({
      medications: [med("A", own)],
      changes: [changed("A", t("00:35"), slots({ time: "22:15" }), own)],
      doses: [dose("A", t("04:15"), "given", { scheduledFor: "00:00" })],
      from: "2026-11-18",
      now: new Date(t("01:35", "2026-11-20")),
    });
    expect(told(planned(w, [marked("A", "22:15", "2026-11-18")]))).toEqual(["cantPlace"]);
  });

  it("decides the same whichever way a dose at the same moment sorts", () => {
    const w = world({ doses: [inRound("B", "10:00")] });
    expect(told(planned(w, [marked("A")]))).toEqual(["add 10:00"]);
    for (const id of ["0", "zz"])
      expect(roundsOf(written(w, [marked("A")], undefined, () => id))).toEqual(roundsOf(w));
  });

  // Random days: three medications joining, leaving, stopping and rejoining two
  // Med times (from due, from given, at a clock time, retimed), on intervals of
  // their own and on clock times, with doses that name their slot or don't.
  const random = (seed: number) => {
    let state = seed;
    const next = () => {
      state = (state + 0x6d2b79f5) | 0;
      let v = Math.imul(state ^ (state >>> 15), 1 | state);
      v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
    return { next, pick: <T>(all: readonly T[]) => all[Math.floor(next() * all.length)]! };
  };
  const NEW_YORK = "America/New_York";
  const MIN = 60_000;

  const randomWorld = (seed: number): { w: World; marks: Mark[] } => {
    const { next, pick } = random(seed);
    const iso = (ms: number) => new Date(ms).toISOString();
    const start = Date.parse(pick(["2026-10-31T16:00:00Z", "2026-11-18T15:00:00Z"]));
    const end = start + Math.floor((14 + next() * 26) * 60) * MIN;
    const timing = (ms: number) =>
      every(
        pick([1, 2, 4, 4, 6]),
        pick(["given", "given", "given", "due"] as const),
        iso(Math.round((ms + (next() * 8 - 4) * HOUR) / (15 * MIN)) * 15 * MIN),
      );
    const clock = () =>
      `${String(Math.floor(next() * 24)).padStart(2, "0")}:${pick(["00", "15", "30", "50"])}`;
    const schedule = (ms: number): DueMedication["schedule"] => {
      const kind = next();
      if (kind < 0.45) return IN;
      if (kind < 0.55) return slots({ passId: REST });
      if (kind < 0.8) return timing(ms);
      if (kind < 0.85) return slots({ passId: COMFORT }, { time: clock() });
      return slots(...[...new Set([clock(), clock(), clock()])].map((time) => ({ time })));
    };
    const medications = ["A", "B", "C"].map((id) => med(id, schedule(start)));
    const passes: Pass[] = [COMFORT, REST].map((id) => ({
      id,
      name: id,
      time: "12:00",
      timing: next() < 0.8 ? timing(start) : null,
    }));
    const changes: Change[] = [];
    const doses: DueDose[] = [];
    const day = dayInZone(new Date(start), NEW_YORK);
    const asOf = (ms: number): World => ({
      medications: medications.map((m) => ({ ...m })),
      passes: passes.map((p) => ({ ...p })),
      changes: [...changes],
      doses: [...doses],
      from: day,
      days: 3,
      now: new Date(ms),
      timeZone: NEW_YORK,
    });

    const moments = Array.from(
      { length: 5 + Math.floor(next() * 13) },
      () => Math.floor((start + next() * (end - start)) / (5 * MIN)) * 5 * MIN,
    ).sort((a, b) => a - b);
    for (const [n, ms] of moments.entries()) {
      const kind = next();
      const m = pick(medications);
      if (kind < 0.25) {
        const after = schedule(ms);
        changes.push({ ...changed(m.id, iso(ms), m.schedule, after), id: `c${n}` });
        m.schedule = after;
      } else if (kind < 0.37) {
        const stop = m.status === "current";
        const change = stop ? "stopped" : "resumed";
        changes.push({ id: `c${n}`, occurredAt: iso(ms), details: { medicationId: m.id, change } });
        m.status = stop ? "completed" : "current";
        m.stoppedOn = stop ? dayInZone(new Date(ms), NEW_YORK) : null;
      } else if (kind < 0.52) {
        const p = pick(passes);
        const { time: beforeTime, timing: beforeTiming } = p;
        const details = { change: "passMoved", passId: p.id, beforeTime, beforeTiming, medicationIds: [] };
        changes.push({ id: `c${n}`, occurredAt: iso(ms), details });
        p.timing = next() < 0.75 ? timing(ms) : null;
        p.time = p.timing ? timeInZone(new Date(p.timing.startsAt), NEW_YORK) : clock();
      } else {
        const open = readAll(asOf(ms)).filter(
          (s) => s.medication.id === m.id && !s.dose && Date.parse(s.at) < ms + 3 * HOUR,
        );
        const slot = next() < 0.75 ? open.at(-1) : undefined;
        const back = next() < 0.15 ? Math.floor(next() * 180) * MIN : 0;
        const seconds = next() < 0.2 ? Math.floor(next() * 60) * 1000 : 0;
        const onTime = slot && next() < 0.2 && Date.parse(slot.at) <= end;
        doses.push({
          id: `${pick(["a", "f"])}${n}`,
          occurredAt: iso(onTime ? Date.parse(slot.at) : ms - back + seconds),
          details: {
            medicationId: m.id,
            status: pick(["given", "given", "skipped"] as const),
            scheduledFor: slot?.time ?? null,
            passId: slot?.passId ?? null,
          },
        });
      }
    }

    const w = { ...asOf(end), days: pick([1, 2]) };
    if (next() < 0.2) w.from = addDays(day, 1);
    const marks = doseRecord(w)
      .days.flatMap((d) => d.rounds.flatMap((r) => r.slots))
      .map((slot) => ({ slot, order: next() }))
      .sort((a, b) => a.order - b.order)
      .slice(0, 8)
      .map(({ slot }): Mark => ({
        medicationId: slot.medication.id,
        day: slot.day,
        time: slot.time,
        status: pick(["given", "skipped"] as const),
        ...(next() < 0.6 && { at: slot.at }),
      }));
    return { w, marks };
  };

  // In ranges, so each is quick on a slow machine; the counts are over them all. About 0.6 s each
  // alone, so each has its own timeout: a check under load slows them past the 5 s default (B-1396).
  const tally = { add: 0, cantPlace: 0 };
  it.each([1, 26, 51, 76])(
    "never moves an answered round nor adds a mark's dose twice, over 25 random days from %i",
    (first) => {
      const wrong: string[] = [];
      for (let seed = first; seed < first + 25; seed += 1) {
        const { w, marks } = randomWorld(seed);
        const plan = planned(w, marks);
        const onInterval = (medication: DueMedication) =>
          scheduleHistory({ ...w, medication }).intervalsBetween(-Infinity, Infinity).length > 0;
        // Ids that sort either side of the recorded doses'.
        const after = written(w, marks, plan, (i) => `${(seed + i) % 2 ? "0" : "zz"}-${i}`);
        for (const m of moved(readAll(w), readAll(after))) wrong.push(`${seed}: ${m} moved in the record`);
        for (const m of moved(readDue(w), readDue(after))) wrong.push(`${seed}: ${m} moved in dueDoses`);
        const again = planned(after, marks);
        for (const [i, o] of plan.entries()) {
          // Never on an interval: placed unchecked.
          if (!("slot" in o) || !onInterval(w.medications.find((m) => m.id === o.slot.medication.id)!))
            continue;
          if (o.outcome !== "add" && o.outcome !== "cantPlace") continue;
          tally[o.outcome] += 1;
          if (o.outcome === "add" && again[i]!.outcome !== "alreadyLogged")
            wrong.push(`${seed}: mark ${i} again is ${again[i]!.outcome}`);
        }
      }
      expect(wrong).toEqual([]);
    },
    20_000,
  );

  it("had a few hundred doses placed over those days, and some refused", () => {
    expect(tally.add).toBeGreaterThan(250);
    expect(tally.cantPlace).toBeGreaterThan(3);
  });
});
