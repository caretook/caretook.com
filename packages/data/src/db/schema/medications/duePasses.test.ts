import type { DueDose, DueMedication } from "./dueDoses";
import type { PassTiming } from "./medication";
import type { PassLike } from "./medicationPass";
import type { BatchDose } from "./duePasses";
import type { ScheduleChange } from "./scheduleHistory";

import { describe, expect, it } from "vitest";
import { addDays } from "../../../domain/core/entryTiming";
import { dayInZone, startOfDay, timeInZone } from "../../../domain/core/zonedDay";
import { doseSlotDay } from "../../../domain/medications/slotDay";
import { doseWarnings, dueDoses } from "./dueDoses";
import {
  asNeededRounds,
  canGiveRound,
  currentRound,
  doseSlotId,
  doseSlotIdFor,
  duePasses,
  givenAllByName,
  givenAllWrites,
  givenByName,
  givenInBatch,
  isNamedPass,
  isPassDueNow,
  passKeyOf,
  passLogIdFor,
  passRoundId,
  slotDose,
  slotIdReach,
} from "./duePasses";
import { intervalAnswerGapMinutes } from "./intervalRule";
import { REMOVED_PASS, scheduleWithPasses } from "./medicationPass";
import { scheduleHistory } from "./scheduleHistory";

const LA = "America/Los_Angeles";
const MORNING = "11111111-1111-4111-8111-111111111111";
const EVENING = "22222222-2222-4222-8222-222222222222";
const LOG = "33333333-3333-4333-8333-333333333333";
const PASSES = [
  { id: MORNING, name: "Morning", time: "08:00", sortOrder: 0 },
  { id: EVENING, name: "Evening", time: "20:00", sortOrder: 1 },
];

const med = (
  id: string,
  slots: DueMedication["schedule"],
  over: Partial<DueMedication> = {},
): DueMedication => ({
  id,
  name: id,
  strength: null,
  dose: "1 tablet",
  schedule: slots,
  status: "current",
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});
const inPasses = (...slots: ({ passId: string; amount?: string } | { time: string; amount?: string })[]) =>
  ({ type: "scheduled", slots }) as DueMedication["schedule"];

let n = 0;
const dose = (
  medicationId: string,
  occurredAt: string,
  over: Partial<DueDose["details"]> = {},
  createdBy = "ann",
): DueDose => ({
  id: `d${++n}`,
  occurredAt,
  details: { medicationId, status: "given", scheduledFor: null, ...over },
  createdBy,
});

// 8:00 in Los Angeles on 2026-11-19 is 16:00Z.
const at = (hhmm: string, day = "2026-11-19") => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(
    Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), h! + 8, m),
  );
};

const MEDS = [
  med("a", inPasses({ passId: MORNING, amount: "1000 mg" }, { passId: EVENING })),
  med("b", inPasses({ passId: MORNING })),
  med("c", inPasses({ passId: MORNING }, { time: "14:00" })),
];

const passesAt = (now: Date, doses: DueDose[] = [], medications = MEDS) =>
  duePasses(dueDoses({ lastAnswers: [], medications, passes: PASSES, doses, now, timeZone: LA }), PASSES);

const summary = (list: ReturnType<typeof duePasses>) =>
  list.map(
    (p) =>
      `${p.name ?? p.key} ${p.time} ${p.state}${p.partly ? " partly" : ""} ${p.open.length}/${p.slots.length}`,
  );

describe("duePasses", () => {
  it("rolls slots up into passes, a time of its own being a pass of one, in time order", () => {
    expect(summary(passesAt(at("07:00")))).toEqual([
      "Morning 08:00 upcoming 3/3",
      "c@14:00 14:00 upcoming 1/1",
      "Evening 20:00 upcoming 1/1",
    ]);
    const [morning, own] = passesAt(at("07:00"));
    expect(isNamedPass(morning!)).toBe(true);
    expect(isNamedPass(own!)).toBe(false);
    expect(own!.passId).toBeNull();
    expect(morning!.slots.map((s) => [s.medication.id, s.amount])).toEqual([
      ["a", "1000 mg"],
      ["b", "1 tablet"],
      ["c", "1 tablet"],
    ]);
  });

  it("names a deleted pass, its name cleared by the delete, Removed med time (data-rights)", () => {
    const scrubbed = [{ ...PASSES[0]!, name: "", deletedAt: "2026-11-19T15:00:00.000Z" }, PASSES[1]!];
    const due = dueDoses({
      lastAnswers: [],
      medications: MEDS,
      passes: scrubbed,
      doses: [],
      now: at("07:00"),
      timeZone: LA,
    });
    expect(summary(duePasses(due, scrubbed))).toEqual([
      `${REMOVED_PASS} 08:00 upcoming 3/3`,
      "c@14:00 14:00 upcoming 1/1",
      "Evening 20:00 upcoming 1/1",
    ]);
  });

  it("is due, then overdue, by its open slots", () => {
    expect(summary(passesAt(at("08:10"))).at(0)).toBe("Morning 08:00 due 3/3");
    expect(summary(passesAt(at("09:30"))).at(0)).toBe("Morning 08:00 overdue 3/3");
    expect(isPassDueNow(passesAt(at("09:30"))[0]!)).toBe(true);
    expect(isPassDueNow(passesAt(at("07:30"))[0]!)).toBe(false);
  });

  it("is partly done while some are answered, with who logged them, and done once all are", () => {
    const doses = [
      dose("b", at("08:05").toISOString(), { passId: MORNING, scheduledFor: "08:00" }, "ann"),
      dose("c", at("08:06").toISOString(), { passId: MORNING, status: "refused", passLogId: LOG }, "bo"),
    ];
    const [morning] = passesAt(at("09:30"), doses);
    expect(summary([morning!])).toEqual(["Morning 08:00 overdue partly 1/3"]);
    expect(morning!.open.map((s) => s.medication.id)).toEqual(["a"]);
    expect(morning!.loggedBy).toEqual([
      { userId: "ann", count: 1 },
      { userId: "bo", count: 1 },
    ]);
    expect(morning!.passLogId).toBe(LOG);

    const all = [...doses, dose("a", at("09:31").toISOString(), { passId: MORNING }, "ann")];
    const [done] = passesAt(at("09:35"), all);
    expect(summary([done!])).toEqual(["Morning 08:00 done 0/3"]);
    expect(isPassDueNow(done!)).toBe(false);
    expect(done!.loggedBy).toEqual([
      { userId: "ann", count: 2 },
      { userId: "bo", count: 1 },
    ]);
  });

  it("keeps a retimed pass's answered doses", () => {
    const doses = [dose("a", at("08:02").toISOString(), { passId: MORNING, scheduledFor: "08:00" })];
    const moved = [{ ...PASSES[0]!, time: "08:30" }, PASSES[1]!];
    const due = dueDoses({
      lastAnswers: [],
      medications: MEDS,
      passes: moved,
      doses,
      now: at("08:40"),
      timeZone: LA,
    });
    const [morning] = duePasses(due, moved);
    expect(morning!.time).toBe("08:30");
    expect(morning!.open.map((s) => s.medication.id)).toEqual(["b", "c"]);
    expect(morning!.partly).toBe(true);
  });

  it("leaves yesterday's missed slots out of today's passes", () => {
    // Nothing logged yesterday: today's Morning is still only today's three.
    const list = passesAt(at("08:10"));
    expect(list.every((p) => p.slots.every((s) => s.day === "2026-11-19"))).toBe(true);
    const due = dueDoses({
      lastAnswers: [],
      medications: MEDS,
      passes: PASSES,
      doses: [],
      now: at("08:10"),
      timeZone: LA,
    });
    expect(due.missed.length).toBe(5);
  });

  it("puts a named pass before a time of its own at the same moment, and passes at one time by name", () => {
    const noon = { id: "44444444-4444-4444-8444-444444444444", name: "Early", time: "08:00", sortOrder: 2 };
    const passes = [...PASSES, noon];
    const medications = [
      med("x", inPasses({ time: "08:00" })),
      med("y", inPasses({ passId: noon.id })),
      med("z", inPasses({ passId: MORNING })),
    ];
    const due = dueDoses({ lastAnswers: [], medications, passes, doses: [], now: at("07:00"), timeZone: LA });
    expect(duePasses(due, passes).map((p) => p.name ?? p.key)).toEqual(["Early", "Morning", "x@08:00"]);
  });
});

describe("givenAllWrites", () => {
  it("writes a given dose now for every open slot, with its amount, time, pass and one new round", () => {
    const [morning] = passesAt(at("08:10"));
    const now = at("08:10");
    expect(givenAllWrites(morning!, now)).toEqual(
      ["a", "b", "c"].map((id) => ({
        medicationId: id,
        status: "given",
        amount: id === "a" ? "1000 mg" : "1 tablet",
        scheduledFor: "08:00",
        passId: MORNING,
        passLogId: passRoundId(`pass:${MORNING}`, "2026-11-19"),
        occurredAt: now.toISOString(),
      })),
    );
  });

  it("skips what's answered and joins the round already started", () => {
    const doses = [
      dose("b", at("08:05").toISOString(), { passId: MORNING, status: "skipped", passLogId: LOG }),
      dose("c", at("08:06").toISOString(), { passId: MORNING, scheduledFor: "08:00" }),
    ];
    const [morning] = passesAt(at("09:20"), doses);
    const writes = givenAllWrites(morning!, at("09:20"));
    expect(writes.map((w) => [w.medicationId, w.passLogId])).toEqual([["a", LOG]]);
  });

  it("writes nothing for a pass that's done", () => {
    const doses = ["a", "b", "c"].map((id) => dose(id, at("08:05").toISOString(), { passId: MORNING }));
    const [morning] = passesAt(at("08:10"), doses);
    expect(givenAllWrites(morning!, at("08:10"))).toEqual([]);
  });

  it("logs a time of its own as a pass of one, with no pass", () => {
    const own = passesAt(at("14:05")).find((p) => !p.passId)!;
    expect(givenAllWrites(own, at("14:05"))).toEqual([
      {
        medicationId: "c",
        status: "given",
        amount: "1 tablet",
        scheduledFor: "14:00",
        passId: null,
        passLogId: passRoundId("c@14:00", "2026-11-19"),
        occurredAt: at("14:05").toISOString(),
      },
    ]);
  });

  it("an overdue pass is logged too", () => {
    const [morning] = passesAt(at("11:00"));
    expect(morning!.state).toBe("overdue");
    expect(givenAllWrites(morning!, at("11:00"))).toHaveLength(3);
  });

  it("reuses a started round, and otherwise gives the same round on two calls", () => {
    const [morning] = passesAt(at("08:10"));
    expect(passLogIdFor({ ...morning!, passLogId: LOG })).toBe(LOG);
    const first = givenAllWrites(morning!, at("08:10"));
    const second = givenAllWrites(morning!, at("08:40"));
    expect(new Set([...first, ...second].map((w) => w.passLogId)).size).toBe(1);
    expect(first[0]!.passLogId).toBe(passRoundId(morning!.key, "2026-11-19"));
  });
});

describe("slot and round ids", () => {
  const M = "44444444-4444-4444-8444-444444444444";
  const N = "55555555-5555-4555-8555-555555555555";

  it("doseSlotId is a stable UUID v5, distinct by medication, day, slot and answer", () => {
    const id = doseSlotId(M, "2026-11-19", MORNING, "given");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(doseSlotId(M.toUpperCase(), "2026-11-19", MORNING.toUpperCase(), "given")).toBe(id);
    const others = [
      doseSlotId(N, "2026-11-19", MORNING, "given"),
      doseSlotId(M, "2026-11-20", MORNING, "given"),
      doseSlotId(M, "2026-11-19", EVENING, "given"),
      doseSlotId(M, "2026-11-19", "08:00", "given"),
      doseSlotId(M, "2026-11-19", MORNING, "skipped"),
      doseSlotId(M, "2026-11-19", MORNING, "refused"),
    ];
    expect(new Set([id, ...others]).size).toBe(7);
  });

  it("passRoundId is stable and distinct by pass and day", () => {
    const id = passRoundId(`pass:${MORNING}`, "2026-11-19");
    expect(passRoundId(`pass:${MORNING}`, "2026-11-19")).toBe(id);
    expect(passRoundId(`pass:${EVENING}`, "2026-11-19")).not.toBe(id);
    expect(passRoundId(`pass:${MORNING}`, "2026-11-20")).not.toBe(id);
  });

  it.each([
    ["a 23:30 slot at 00:10 is last night's", "23:30", "2026-11-20T08:10:00.000Z", "2026-11-19"],
    ["a 20:00 slot at 07:00 is today's", "20:00", "2026-11-19T15:00:00.000Z", "2026-11-19"],
    ["a 20:00 slot at 00:45 is last night's", "20:00", "2026-11-19T08:45:00.000Z", "2026-11-18"],
    ["a 23:00 slot at 00:45 is last night's", "23:00", "2026-11-19T08:45:00.000Z", "2026-11-18"],
    ["a 00:00 slot at 00:45 is today's", "00:00", "2026-11-19T08:45:00.000Z", "2026-11-19"],
    // Spring forward: 20:00 PDT on Mar 8 is 18 h 15 min after 00:45 PST.
    ["a 20:00 slot at 00:45 on the spring night", "20:00", "2026-03-08T08:45:00.000Z", "2026-03-07"],
    ["a 00:30 slot at 23:45 is tomorrow's", "00:30", "2026-11-20T07:45:00.000Z", "2026-11-20"],
    // Spring forward, Mar 8 2026: 01:30 PST to 03:15 PDT is 45 minutes.
    ["a 01:30 slot across the spring gap", "01:30", "2026-03-08T10:15:00.000Z", "2026-03-08"],
    // Fall back, Nov 1 2026: 23:30 PDT Oct 31, given 00:10 PDT.
    ["a 23:30 slot on the fall-back night", "23:30", "2026-11-01T07:10:00.000Z", "2026-10-31"],
  ])("doseSlotDay: %s", (_name, time, occurredAt, day) => {
    expect(doseSlotDay({ occurredAt, time, timeZone: LA })).toBe(day);
  });

  it.each([
    ["23:30", "2026-11-20T08:10:00.000Z"], // 00:10 on the 20th
    ["20:00", "2026-11-20T08:45:00.000Z"], // 00:45
    ["20:00", "2026-11-20T11:59:00.000Z"], // 03:59
    ["20:00", "2026-11-20T12:00:00.000Z"], // 04:00
    ["20:00", "2026-11-20T15:00:00.000Z"], // 07:00
    ["00:00", "2026-11-20T08:45:00.000Z"], // 00:45
  ])("doseSlotDay agrees with the slot the matching answers: %s at %s", (time, occurredAt) => {
    const late = med("late", inPasses({ time }));
    const due = dueDoses({
      lastAnswers: [],
      medications: [late],
      doses: [dose("late", occurredAt, { scheduledFor: time })],
      now: new Date(occurredAt),
      timeZone: LA,
    });
    const answered = due.matched.find((s) => s.dose);
    expect(answered?.day).toBe(doseSlotDay({ occurredAt, time, timeZone: LA }));
  });

  it("doseSlotIdFor gives an unnamed dose none, keys by pass then time, and reads the pass's time now", () => {
    const occurredAt = "2026-11-19T16:05:00.000Z";
    const base = { medicationId: M, status: "given" as const, occurredAt };
    expect(doseSlotIdFor(base, { timeZone: LA })).toBeNull();
    expect(doseSlotIdFor({ ...base, scheduledFor: "08:00" }, { timeZone: LA })).toBe(
      doseSlotId(M, "2026-11-19", "08:00", "given"),
    );
    expect(doseSlotIdFor({ ...base, passId: MORNING, scheduledFor: "08:00" }, { timeZone: LA })).toBe(
      doseSlotId(M, "2026-11-19", MORNING, "given"),
    );
    // An evening dose at 00:45 takes last night's id, whatever says its time; tonight's stays free.
    const night = { ...base, occurredAt: "2026-11-20T08:45:00.000Z", scheduledFor: "20:00" };
    expect(doseSlotIdFor(night, { timeZone: LA })).toBe(doseSlotId(M, "2026-11-19", "20:00", "given"));
    expect(doseSlotIdFor({ ...night, passId: EVENING }, { timeZone: LA, passTime: "20:00" })).toBe(
      doseSlotId(M, "2026-11-19", EVENING, "given"),
    );
    // Logged with a stale 20:00, the pass now at 23:30: 00:10 belongs to last night.
    const late = { ...base, occurredAt: "2026-11-20T08:10:00.000Z", passId: EVENING, scheduledFor: "20:00" };
    expect(doseSlotIdFor(late, { timeZone: LA, passTime: "23:30" })).toBe(
      doseSlotId(M, "2026-11-19", EVENING, "given"),
    );
  });

  it("a retry of a dose keeps its id when its Med time moves in between", () => {
    const M = "55555555-5555-4555-8555-555555555555";
    // 20:05, 23:50 and 00:45 in Los Angeles, each naming 20:00 or 23:30 as it was logged.
    for (const [occurredAt, scheduledFor] of [
      ["2026-11-20T04:05:00.000Z", "20:00"],
      ["2026-11-20T07:50:00.000Z", "23:30"],
      ["2026-11-20T08:45:00.000Z", "20:00"],
    ] as const) {
      const night = { medicationId: M, status: "given" as const, passId: EVENING, occurredAt, scheduledFor };
      for (const passTime of ["20:00", "23:30", "16:00", "08:00", "01:00", null])
        expect(doseSlotIdFor(night, { timeZone: LA, passTime })).toBe(
          doseSlotId(M, "2026-11-19", EVENING, "given"),
        );
    }
  });
});

describe("interval doses", () => {
  const M = "55555555-5555-4555-8555-555555555555";
  const every = (hours: number, startsAt: string, from: "due" | "given" = "due") =>
    ({ type: "interval", everyMinutes: hours * 60, from, startsAt }) as DueMedication["schedule"];
  const idOf = (
    schedule: DueMedication["schedule"],
    medicationId: string,
    scheduledFor: string,
    occurredAt: string | Date,
  ) =>
    doseSlotIdFor(
      { medicationId, status: "given", scheduledFor, occurredAt },
      { timeZone: LA, ...slotIdReach(schedule) },
    );

  it("rolls interval slots into passes of one, keyed by their moment", () => {
    const iv = med("iv", every(4, at("08:00").toISOString()));
    const list = passesAt(at("08:30"), [], [iv, MEDS[1]!]);
    expect(list.map((p) => [p.key, p.passId, p.time, p.state])).toEqual([
      [`pass:${MORNING}`, MORNING, "08:00", "due"],
      ["iv@2026-11-19T16:00:00.000Z", null, "08:00", "due"],
      ["iv@2026-11-19T20:00:00.000Z", null, "12:00", "upcoming"],
    ]);
  });

  it("Given all writes one dose for each, on distinct slot ids", () => {
    const meds = [
      med("iv1", every(4, at("08:00").toISOString())),
      med("iv2", every(6, at("08:00").toISOString())),
    ];
    const now = at("08:10");
    const writes = passesAt(now, [], meds)
      .filter(isPassDueNow)
      .flatMap((p) => givenAllWrites(p, now));
    expect(writes.map((w) => [w.medicationId, w.scheduledFor, w.passId])).toEqual([
      ["iv1", "08:00", null],
      ["iv2", "08:00", null],
    ]);
    const ids = writes.map((w) =>
      idOf(
        meds.find((m) => m.id === w.medicationId)!.schedule,
        w.medicationId,
        w.scheduledFor!,
        w.occurredAt,
      ),
    );
    expect(new Set(ids).size).toBe(2);
    expect(new Set(writes.map((w) => w.passLogId)).size).toBe(2);
  });

  it("doseSlotIdFor with the interval window gives a 23:30 instance given at 00:20 the instance's id", () => {
    const schedule = every(4, at("23:30").toISOString());
    const onTime = idOf(schedule, M, "23:30", at("23:30"));
    expect(idOf(schedule, M, "23:30", "2026-11-20T08:20:00.000Z")).toBe(onTime);
    expect(onTime).toBe(doseSlotId(M, "2026-11-19", "@2026-11-20T07:30:00.000Z", "given"));
  });

  it("every hour across fall-back, gives the two 01:30 doses distinct ids and rounds", () => {
    // 2026-11-01 in Los Angeles: 01:30 PDT is 08:30Z, 01:30 PST is 09:30Z.
    const schedule = every(1, "2026-11-01T07:30:00.000Z");
    const iv = med("iv", schedule);
    const doses = [dose("iv", "2026-11-01T08:35:00.000Z"), dose("iv", "2026-11-01T09:25:00.000Z")];
    const now = new Date("2026-11-01T10:50:00.000Z");
    const due = dueDoses({ medications: [iv], doses, lastAnswers: [], now, timeZone: LA });
    const atHalfPastOne = due.slots.filter((s) => s.time === "01:30");
    expect(atHalfPastOne.map((s) => [s.at, s.dose?.id])).toEqual([
      ["2026-11-01T08:30:00.000Z", doses[0]!.id],
      ["2026-11-01T09:30:00.000Z", doses[1]!.id],
    ]);
    const passes = duePasses(due, []).filter((p) => p.time === "01:30");
    expect(new Set(passes.map((p) => p.key)).size).toBe(2);
    expect(new Set(passes.map(passLogIdFor)).size).toBe(2);
    const first = idOf(schedule, "iv", "01:30", "2026-11-01T08:35:00.000Z");
    const second = idOf(schedule, "iv", "01:30", "2026-11-01T09:25:00.000Z");
    expect(first).not.toBe(second);
    expect(first).toBe(idOf(schedule, "iv", "01:30", "2026-11-01T08:30:00.000Z"));
    expect(second).toBe(idOf(schedule, "iv", "01:30", "2026-11-01T09:30:00.000Z"));
  });

  it("a from-given dose overdue over a day gets one slot id, logged at the window's edge or a day later", () => {
    // Due 08:00 on the 19th, never given: from given it stays open.
    const schedule = every(6, at("08:00").toISOString(), "given");
    const iv = med("iv", schedule);
    const idWhenLogged = (now: Date) => {
      const pass = passesAt(now, [], [iv]).find(isPassDueNow)!;
      expect(pass.at).toBe(at("08:00").toISOString());
      const [write] = givenAllWrites(pass, now);
      return doseSlotIdFor(write!, { timeZone: LA, ...slotIdReach(schedule) });
    };
    const atEdge = idWhenLogged(at("10:00"));
    expect(idWhenLogged(at("10:00", "2026-11-20"))).toBe(atEdge);
    expect(atEdge).toBe(doseSlotId("iv", "2026-11-19", `@${at("08:00").toISOString()}`, "given"));
  });

  it("a known instance moment keys to the minute, as one found from its time does", () => {
    const schedule = every(4, "2026-11-19T16:00:42.123Z");
    const known = doseSlotIdFor(
      {
        medicationId: M,
        status: "given",
        scheduledFor: "08:00",
        occurredAt: at("08:05"),
        slotAt: "2026-11-19T16:00:42.123Z",
      },
      { timeZone: LA, ...slotIdReach(schedule) },
    );
    expect(known).toBe(idOf(schedule, M, "08:00", at("08:05")));
  });

  it("one tap on a from-given dose overdue over a day gets the slot id Given all gives it", () => {
    const schedule = every(6, at("08:00").toISOString(), "given");
    const iv = med("iv", schedule);
    const reach = { timeZone: LA, ...slotIdReach(schedule) };
    for (const now of [at("10:00"), at("10:00", "2026-11-20"), at("09:00", "2026-11-21")]) {
      const pass = passesAt(now, [], [iv]).find(isPassDueNow)!;
      const [all] = givenAllWrites(pass, now);
      const tap = slotDose(pass.open[0]!, "given");
      expect(tap.slotAt).toBe(at("08:00").toISOString());
      expect(doseSlotIdFor({ ...tap, occurredAt: now }, reach)).toBe(doseSlotIdFor(all!, reach));
    }
  });

  it("one tap on a clock slot carries no moment, and keeps its fields", () => {
    const [slot] = dueDoses({
      medications: [med("c", inPasses({ time: "14:00" }))],
      doses: [],
      lastAnswers: [],
      now: at("14:05"),
      timeZone: LA,
    }).slots;
    expect(slotDose(slot!, "skipped", { note: " Asleep ", passLogId: LOG })).toEqual({
      medicationId: "c",
      status: "skipped",
      scheduledFor: "14:00",
      passId: null,
      passLogId: LOG,
      amount: null,
      note: "Asleep",
    });
  });

  it("leaves a clock slot's id as it was", () => {
    const clock = inPasses({ time: "08:00" });
    expect(slotIdReach(clock)).toEqual({});
    expect(idOf(clock, M, "08:00", "2026-11-19T16:05:00.000Z")).toBe(
      doseSlotId(M, "2026-11-19", "08:00", "given"),
    );
  });
});

describe("the current round", () => {
  const COMFORT = "66666666-6666-4666-8666-666666666666";
  const comfort = (hours: number, startsAt: Date, from: "due" | "given" = "due") => {
    const timing: PassTiming = {
      type: "interval",
      everyMinutes: hours * 60,
      from,
      startsAt: startsAt.toISOString(),
    };
    return { id: COMFORT, name: "Comfort", time: "08:00", timing, sortOrder: 2 };
  };
  const FOUR = comfort(4, at("10:00"));
  const IN = [
    med("a", inPasses({ passId: COMFORT, amount: "5 mg" })),
    med("b", inPasses({ passId: COMFORT })),
    med("c", inPasses({ passId: MORNING })),
  ];
  const given = (...times: string[]) =>
    times.flatMap((time) =>
      ["a", "b"].map((id) =>
        dose(id, at(time).toISOString(), { passId: COMFORT, scheduledFor: time, passLogId: LOG }),
      ),
    );
  const dueAt = (now: Date, doses: DueDose[] = [], pass = FOUR) =>
    dueDoses({ lastAnswers: [], medications: IN, passes: [...PASSES, pass], doses, now, timeZone: LA });
  const roundAt = (now: Date, doses: DueDose[] = [], passId = COMFORT, pass = FOUR) =>
    currentRound(dueAt(now, doses, pass), [...PASSES, pass], passId);
  const read = (round: ReturnType<typeof roundAt>) =>
    round && `${round.key} ${round.state} ${round.open.length}/${round.slots.length}`;
  const key = (time: string, day?: string) => `pass:${COMFORT}@${at(time, day).toISOString()}`;

  it.each([
    ["due", "14:05"],
    ["overdue", "15:30"],
  ])("is the round that's %s, over an earlier done one and a later upcoming one", (state, time) => {
    const now = at(time);
    const due = dueAt(now, given("10:00"));
    const all = duePasses(due, [...PASSES, FOUR]).filter((p) => p.passId === COMFORT);
    expect(all.find((p) => p.key === key("10:00"))?.state).toBe("done");
    expect(all.find((p) => p.key === key("18:00"))?.state).toBe("upcoming");
    expect(read(roundAt(now, given("10:00")))).toBe(`${key("14:00")} ${state} 2/2`);
  });

  it("is the earliest round still due when an interval from given stays overdue from an earlier day", () => {
    const pass = comfort(6, at("20:00", "2026-11-18"), "given");
    expect(read(roundAt(at("09:00"), [], COMFORT, pass))).toBe(`${key("20:00", "2026-11-18")} overdue 2/2`);
  });

  it("is the round a partly given one still is", () => {
    const [a] = given("14:00");
    expect(read(roundAt(at("14:05"), [...given("10:00"), a!]))).toBe(`${key("14:00")} due 1/2`);
  });

  it("is the next round when none is due", () => {
    expect(read(roundAt(at("12:30"), given("10:00")))).toBe(`${key("14:00")} upcoming 2/2`);
    expect(read(roundAt(at("09:30")))).toBe(`${key("10:00")} upcoming 2/2`);
  });

  it("is tomorrow's round when today's are all done, and today's last without tomorrow's", () => {
    const now = at("22:10");
    const doses = given("10:00", "14:00", "18:00", "22:00");
    expect(read(roundAt(now, doses))).toBe(`${key("02:00", "2026-11-20")} upcoming 2/2`);
    const passes = [...PASSES, FOUR];
    const today = currentRound({ ...dueAt(now, doses), tomorrow: [] }, passes, COMFORT);
    expect(read(today)).toBe(`${key("22:00")} done 0/2`);
  });

  it("is a clock pass's one round of the day, whatever its state", () => {
    const answer = dose("c", at("08:05").toISOString(), { passId: MORNING, scheduledFor: "08:00" });
    expect(read(roundAt(at("06:00"), [], MORNING))).toBe(`pass:${MORNING} upcoming 1/1`);
    expect(read(roundAt(at("08:10"), [], MORNING))).toBe(`pass:${MORNING} due 1/1`);
    expect(read(roundAt(at("08:10"), [answer], MORNING))).toBe(`pass:${MORNING} done 0/1`);
  });

  it("is null for a pass with no round, or an unknown one", () => {
    expect(roundAt(at("08:10"), [], EVENING)).toBeNull();
    expect(roundAt(at("08:10"), [], LOG)).toBeNull();
  });

  it("every slot's passKeyOf is its round's key", () => {
    const due = dueAt(at("14:05"));
    for (const pass of duePasses(due, [...PASSES, FOUR])) {
      expect(new Set(pass.slots.map(passKeyOf))).toEqual(new Set([pass.key]));
    }
  });

  describe("canGiveRound", () => {
    const canGive = (now: Date, doses: DueDose[] = [], passId = COMFORT, pass = FOUR) =>
      canGiveRound(roundAt(now, doses, passId, pass)!, now);

    it("is true for a round that's due, overdue or done", () => {
      expect(canGive(at("14:00"), given("10:00"))).toBe(true);
      expect(canGive(at("15:30"), given("10:00"))).toBe(true);
      const now = at("22:10");
      const doses = given("10:00", "14:00", "18:00", "22:00");
      const done = currentRound({ ...dueAt(now, doses), tomorrow: [] }, [...PASSES, FOUR], COMFORT)!;
      expect(done.state).toBe("done");
      expect(canGiveRound(done, now)).toBe(true);
    });

    it("is true for an upcoming round inside its window, false outside", () => {
      expect(canGive(at("11:59"), given("10:00"))).toBe(false);
      expect(canGive(at("12:00"), given("10:00"))).toBe(true);
      expect(canGive(at("10:01"), given("10:00"))).toBe(false);
      // Every 2 hours reaches an hour.
      const two = comfort(2, at("10:00"));
      expect(canGive(at("08:59"), [], COMFORT, two)).toBe(false);
      expect(canGive(at("09:00"), [], COMFORT, two)).toBe(true);
    });

    it("is false for tomorrow's round outside its window", () => {
      expect(canGive(at("22:10"), given("10:00", "14:00", "18:00", "22:00"))).toBe(false);
    });

    it("is always true for a clock round", () => {
      expect(canGive(at("00:05"), [], MORNING)).toBe(true);
      expect(canGive(at("08:10"), [], MORNING)).toBe(true);
      const round = roundAt(at("00:05"), [], MORNING)!;
      // Its medication's own schedule, as it is now, is an interval.
      const schedule = FOUR.timing as DueMedication["schedule"];
      const open = round.open.map((s) => ({ ...s, medication: { ...s.medication, schedule } }));
      expect(canGiveRound({ ...round, open }, at("00:05"))).toBe(true);
    });
  });
});

describe("givenByName", () => {
  const COMFORT = "66666666-6666-4666-8666-666666666666";
  const MIN = 60_000;
  type Pass = PassLike & { timing: PassTiming };
  type World = { pass: Pass; medications: DueMedication[]; doses: DueDose[]; changes: ScheduleChange[] };
  const every = (hours: number, startsAt: Date, from: "due" | "given" = "due"): PassTiming => ({
    type: "interval",
    everyMinutes: hours * 60,
    from,
    startsAt: startsAt.toISOString(),
  });
  const passOf = (timing: PassTiming, time = "10:00"): Pass => ({
    id: COMFORT,
    name: "Comfort",
    time,
    timing,
    sortOrder: 0,
  });
  const IN = inPasses({ passId: COMFORT });
  const world = (timing: PassTiming, doses: DueDose[] = [], over: Partial<World> = {}): World => ({
    pass: passOf(timing),
    medications: [med("a", IN), med("b", IN)],
    doses,
    changes: [],
    ...over,
  });
  /** A dose of `id` given at `time` for the round at `round`. */
  const gave = (id: string, time: string, round: string, day?: string) =>
    dose(id, at(time, day).toISOString(), { passId: COMFORT, scheduledFor: round });
  const both = (time: string, round = time, day?: string) =>
    ["a", "b"].map((id) => gave(id, time, round, day));
  const retime = (w: World, when: Date, timing: PassTiming, time = w.pass.time) => {
    const { time: beforeTime, timing: beforeTiming } = w.pass;
    w.changes.push({
      id: `c${w.changes.length}`,
      occurredAt: when.toISOString(),
      details: {
        change: "passMoved",
        passId: COMFORT,
        passName: "Comfort",
        beforeTime,
        afterTime: time,
        beforeTiming,
        afterTiming: timing,
        medicationIds: [],
      },
    });
    w.pass = { ...w.pass, time, timing };
    return w;
  };
  const inputAt = (w: World, now: Date, timeZone = LA) => {
    const before = startOfDay(addDays(dayInZone(now, timeZone), -1), timeZone);
    const isBefore = (d: DueDose) => Date.parse(d.occurredAt) < before.getTime();
    return {
      medications: w.medications,
      passes: [w.pass],
      doses: w.doses.filter((d) => !isBefore(d)),
      lastAnswers: w.doses.filter(isBefore),
      changes: w.changes,
      now,
      timeZone,
    };
  };
  const writesAt = (w: World, now: Date, timeZone = LA) =>
    givenByName(inputAt(w, now, timeZone), [w.pass], COMFORT).writes;
  /** Gives and records the writes, as "a@10:00". */
  const giveOnce = (w: World, now: Date) => {
    const writes = writesAt(w, now);
    w.doses.push(...writes.map((x) => dose(x.medicationId, x.occurredAt, x)));
    const { matched } = dueDoses(inputAt(w, now));
    // Each is its own slot's answer.
    for (const x of writes) {
      const own = matched.filter(
        (s) => s.medication.id === x.medicationId && s.dose?.occurredAt === x.occurredAt,
      );
      expect(own.map((s) => [s.time, s.passId])).toEqual([[x.scheduledFor, COMFORT]]);
      if (x.slotAt) expect(own[0]!.at).toBe(x.slotAt);
    }
    return writes.map((x) => `${x.medicationId}@${x.scheduledFor}`).join(" ");
  };
  /** Gives, and again at the same moment: that writes nothing. */
  const give = (w: World, time: string, day?: string) => {
    const first = giveOnce(w, at(time, day));
    expect(giveOnce(w, at(time, day))).toBe("");
    return first;
  };
  const NEXT = "2026-11-20";
  const four = every(4, at("10:00"));
  const fourGiven = every(4, at("10:00"), "given");

  describe("from due", () => {
    it.each([
      ["13:30, the nearest round ahead though one is overdue", "13:30", "a@14:00 b@14:00"],
      ["11:30, the overdue round", "11:30", "a@10:00 b@10:00"],
      ["12:00, a tie: the earlier", "12:00", "a@10:00 b@10:00"],
    ])("every 4 hours, 10:00 open: %s", (_name, time, expected) => {
      expect(give(world(four), time)).toBe(expected);
    });

    it("past 23:30 gives tomorrow's midnight round", () => {
      const w = world(every(4, at("20:00")));
      expect(writesAt(w, at("23:30")).map((x) => x.slotAt)).toEqual([
        at("00:00", NEXT).toISOString(),
        at("00:00", NEXT).toISOString(),
      ]);
      expect(give(w, "23:30")).toBe("a@00:00 b@00:00");
    });

    it("a tie past midnight with last night's round answered gives nothing, never the next", () => {
      expect(give(world(four, both("22:00")), "00:00", NEXT)).toBe("");
      expect(give(world(every(1, at("10:30")), both("23:30")), "00:00", NEXT)).toBe("");
    });

    it.each([
      ["every 8 hours", every(8, at("10:00")), "12:30", undefined],
      ["every 5 hours", every(5, at("10:00")), "12:30", undefined],
      ["every 24 hours", every(24, at("10:00")), "13:00", undefined],
      ["yesterday's 22:00, every 8 hours", every(8, at("22:00")), "00:30", NEXT],
    ])("%s, with no round in reach, gives nothing though one is overdue", (_name, timing, time, day) => {
      const w = world(timing);
      expect(givenByName(inputAt(w, at(time, day)), [w.pass], COMFORT).round).not.toBeNull();
      expect(give(w, time, day)).toBe("");
    });

    it("gives only the rest of a round partly given", () => {
      expect(give(world(four, [gave("a", "10:05", "10:00")]), "11:30")).toBe("b@10:00");
    });

    it("leaves out a medication that starts after the moment, by the round's", () => {
      const medications = [med("a", IN), med("b", IN), med("c", IN, { startedOn: NEXT })];
      expect(give(world(every(4, at("20:00")), [], { medications }), "23:45")).toBe("a@00:00 b@00:00");
    });

    it("a moment before a retime never writes one of the new rule's rounds", () => {
      for (const time of ["12:15", "11:45"]) {
        const w = retime(world(four), at("12:30"), every(4, at("13:00")));
        expect(give(w, time)).toBe("");
      }
    });

    it.each([
      ["4 hours", four, "11:59", "12:01"],
      ["1 hour", every(1, at("10:00")), "10:29", "10:31"],
    ])("every %s, a retry across the middle writes nothing", (_name, timing, first, second) => {
      const w = world(timing);
      expect(give(w, first)).toBe("a@10:00 b@10:00");
      expect(give(w, second)).toBe("");
    });

    it("out of order too", () => {
      const w = world(four);
      expect(give(w, "12:01")).toBe("a@14:00 b@14:00");
      expect(give(w, "11:59")).toBe("");
    });
  });

  describe("from given", () => {
    it("gives the rest of a round, and a repeat never starts the next early", () => {
      const w = world(fourGiven, [gave("a", "10:20", "10:00")]);
      expect(give(w, "12:30")).toBe("b@10:00");
      expect(give(w, "12:31")).toBe("");
    });

    it("gives the next round inside its window, and one wholly open however late", () => {
      const done = [gave("a", "10:20", "10:00"), gave("b", "10:25", "10:00")];
      expect(give(world(fourGiven, done), "14:00")).toBe("a@14:20 b@14:20");
      expect(give(world(fourGiven), "13:30")).toBe("a@10:00 b@10:00");
    });

    it.each([
      ["every 4 hours, A late", fourGiven, [gave("a", "14:10", "10:00")], "10:00"],
      ["every 1 hour, A late", every(1, at("10:00"), "given"), [gave("a", "11:00", "10:00")], "10:00"],
      ["a later round", fourGiven, [...both("10:20", "10:00"), gave("a", "18:30", "14:20")], "14:20"],
    ])("backdated before an answer it would move, writes nothing: %s", (_name, timing, doses, time) => {
      expect(give(world(timing, doses), time)).toBe("");
    });

    it("backdated where the answer stays, gives the other", () => {
      expect(give(world(fourGiven, [gave("a", "10:20", "10:00")]), "10:05")).toBe("b@10:00");
    });

    it("a retry across the next round's time never doubles a medication, in either order", () => {
      const after = world(fourGiven, [gave("a", "10:20", "10:00")]);
      expect(give(after, "14:19")).toBe("b@10:00");
      expect(give(after, "14:21")).toBe("a@14:20");
      const before = world(fourGiven, [gave("a", "10:20", "10:00")]);
      expect(give(before, "14:21")).toBe("a@14:20 b@14:20");
      expect(give(before, "14:19")).toBe("");
    });
  });

  describe("retimed", () => {
    it.each(["due", "given"] as const)("to a longer interval from %s: the on-time first dose", (from) => {
      const eight = retime(world(every(4, at("10:00"), from)), at("11:00"), every(8, at("14:00"), from));
      eight.doses.push(...both("10:00"));
      expect(give(eight, "14:00")).toBe("a@14:00 b@14:00");
      const day = retime(world(every(4, at("18:00"), from)), at("19:00"), every(24, at("22:00"), from));
      day.doses.push(...both("18:00"));
      expect(give(day, "22:00")).toBe("a@22:00 b@22:00");
    });

    it("to a clock time: a moment before the change gives only what's open then", () => {
      const answered = retime(world(four, both("10:00")), at("13:00"), null, "21:00");
      expect([give(answered, "12:00"), give(answered, "12:01")]).toEqual(["", ""]);
      const open = retime(world(four), at("13:00"), null, "21:00");
      expect(give(open, "11:30")).toBe("a@10:00 b@10:00");
      expect([give(open, "11:30"), give(open, "11:31")]).toEqual(["", ""]);
    });

    it("and back before any round was due: only its own slot's", () => {
      for (const time of ["09:40", "09:55", "10:05", "10:15", "11:30"]) {
        const w = world(four);
        retime(w, at("09:50"), null, "21:00");
        retime(w, at("10:10"), four);
        give(w, time);
        give(w, "11:40");
      }
    });

    it.each([
      ["a shorter interval", every(2, at("12:30"))],
      ["from given", every(4, at("12:30"), "given")],
      ["a clock time", null],
    ])("to %s before the round given early was due: that dose still counts", (_name, timing) => {
      const w = world(four, both("10:00"));
      expect(give(w, "12:10")).toBe("a@14:00 b@14:00");
      // Its round went with the change: the dose answers nothing any more.
      retime(w, at("12:20"), timing, "12:30");
      expect(give(w, "12:30")).toBe("");
    });

    it("to a clock time: its earlier interval round given, the next isn't started", () => {
      const w = world(every(1, at("10:00"), "given"), [gave("a", "10:05", "10:00")]);
      retime(w, at("12:00"), null, "21:00");
      expect(give(w, "10:50")).toBe("b@10:00");
    });
  });

  it("a clock pass never on an interval is as its current round gives", () => {
    const w = world(null);
    for (const time of ["06:00", "09:50", "10:30", "12:00", "15:00"]) {
      const input = inputAt(w, at(time));
      const round = currentRound(dueDoses(input), [w.pass], COMFORT)!;
      const writes = givenAllWrites(round, input.now);
      expect(givenByName(input, [w.pass], COMFORT)).toEqual({ round, writes });
      expect(writes).toHaveLength(2);
    }
    // Moved between clock times: still never on an interval.
    retime(w, at("08:00"), null, "11:00");
    expect(give(w, "11:05")).toBe("a@11:00 b@11:00");
  });

  describe("a clock time near midnight", () => {
    const clockAt = (time: string, doses: DueDose[] = []) => world(null, doses, { pass: passOf(null, time) });
    const asToday = (w: World, now: Date) => {
      const input = inputAt(w, now);
      const round = currentRound(dueDoses(input), [w.pass], COMFORT)!;
      return { round, writes: givenAllWrites(round, now) };
    };

    it.each(["00:10", "01:00"])("23:30 given at %s answers last night's round, and again nothing", (time) => {
      const w = clockAt("23:30");
      const writes = writesAt(w, at(time, NEXT));
      expect(writes.map((x) => x.passLogId)).toEqual(
        ["a", "b"].map(() => passRoundId(`pass:${COMFORT}`, "2026-11-19")),
      );
      expect(give(w, time, NEXT)).toBe("a@23:30 b@23:30");
      const { matched } = dueDoses(inputAt(w, at(time, NEXT)));
      const answered = matched.filter((s) => s.dose);
      expect(answered.map((s) => s.at)).toEqual([at("23:30").toISOString(), at("23:30").toISOString()]);
      // Today's 23:30 stays open.
      const today = matched.filter((s) => s.day === NEXT);
      expect(today.map((s) => s.state)).toEqual(["upcoming", "upcoming"]);
    });

    it("20:00 given at 00:45 answers last night's round, once, and tonight's stays open", () => {
      const w = clockAt("20:00");
      expect(writesAt(w, at("00:45", NEXT)).map((x) => x.passLogId)).toEqual(
        ["a", "b"].map(() => passRoundId(`pass:${COMFORT}`, "2026-11-19")),
      );
      expect(give(w, "00:45", NEXT)).toBe("a@20:00 b@20:00");
      const { matched } = dueDoses(inputAt(w, at("00:45", NEXT)));
      expect(matched.filter((s) => s.dose).map((s) => s.day)).toEqual(["2026-11-19", "2026-11-19"]);
      expect(matched.filter((s) => s.day === NEXT).map((s) => s.state)).toEqual(["upcoming", "upcoming"]);
      expect(give(w, "20:05", NEXT)).toBe("a@20:00 b@20:00");
    });

    it("20:00 given at 07:00 is today's round", () => {
      const w = clockAt("20:00");
      expect(writesAt(w, at("07:00", NEXT)).map((x) => x.passLogId)).toEqual(
        ["a", "b"].map(() => passRoundId(`pass:${COMFORT}`, NEXT)),
      );
    });

    it("23:30 given at 00:10 with last night's already given writes nothing", () => {
      expect(give(clockAt("23:30", both("23:35", "23:30")), "00:10", NEXT)).toBe("");
      expect(give(clockAt("23:30", [gave("a", "23:35", "23:30")]), "00:10", NEXT)).toBe("b@23:30");
    });

    it("00:00 given at 23:45 keeps today's round, and again nothing", () => {
      const w = clockAt("00:00");
      const now = at("23:45");
      const today = asToday(w, now);
      expect(today.writes).toHaveLength(2);
      expect(givenByName(inputAt(w, now), [w.pass], COMFORT)).toEqual(today);
      expect(give(w, "23:45")).toBe("a@00:00 b@00:00");
    });

    it.each(["22:00", "23:30", "23:40"])(
      "23:30 given at %s, in its window before midnight, is unchanged",
      (time) => {
        const w = clockAt("23:30");
        const now = at(time);
        const today = asToday(w, now);
        expect(today.writes).toHaveLength(2);
        expect(givenByName(inputAt(w, now), [w.pass], COMFORT)).toEqual(today);
      },
    );
  });

  describe("givenAllByName (Given all on a card)", () => {
    const clockAt = (time: string, doses: DueDose[] = []) => world(null, doses, { pass: passOf(null, time) });
    /** Today's cards for the pass at `now`, as the Schedule tab shows them. */
    const cardsAt = (w: World, now: Date) =>
      duePasses(dueDoses(inputAt(w, now)), [w.pass]).filter((p) => p.passId === COMFORT);
    /**
     * Given all on each of today's open cards at `time`: a card due now writes
     * its own round, any other what giving by name writes.
     */
    const sameAsByName = (w: World, time: string, day?: string) => {
      const now = at(time, day);
      const input = inputAt(w, now);
      const byName = givenByName(input, [w.pass], COMFORT).writes;
      const cards = cardsAt(w, now).filter((c) => c.open.length);
      for (const card of cards)
        expect(givenAllByName(input, [w.pass], card)).toEqual(
          isPassDueNow(card) ? givenAllWrites(card, now) : byName,
        );
      return {
        cards: cards.length,
        wrote: byName.map((x) => `${x.medicationId}@${x.scheduledFor}`).join(" "),
      };
    };

    it("23:30 at 00:10 with last night's round open: the card writes last night's round", () => {
      const w = clockAt("23:30");
      const now = at("00:10", NEXT);
      const [card] = cardsAt(w, now);
      // The card is today's 23:30, still to come.
      expect(card).toMatchObject({ state: "upcoming", time: "23:30" });
      const writes = givenAllByName(inputAt(w, now), [w.pass], card!);
      expect(writes.map((x) => x.passLogId)).toEqual(
        ["a", "b"].map(() => passRoundId(`pass:${COMFORT}`, "2026-11-19")),
      );
      expect(sameAsByName(w, "00:10", NEXT)).toEqual({ cards: 1, wrote: "a@23:30 b@23:30" });
    });

    it("23:30 at 00:10 with last night's round answered writes nothing, never today's", () => {
      const w = clockAt("23:30", both("23:35", "23:30"));
      const now = at("00:10", NEXT);
      const [card] = cardsAt(w, now);
      expect(card?.open).toHaveLength(2);
      expect(givenAllByName(inputAt(w, now), [w.pass], card!)).toEqual([]);
      const half = clockAt("23:30", [gave("a", "23:35", "23:30")]);
      expect(sameAsByName(half, "00:10", NEXT)).toEqual({ cards: 1, wrote: "b@23:30" });
    });

    it.each(["22:00", "23:30", "23:40"])("23:30 at %s, before midnight, is today's round", (time) => {
      expect(sameAsByName(clockAt("23:30"), time)).toEqual({ cards: 1, wrote: "a@23:30 b@23:30" });
    });

    it.each([
      ["from due", every(4, at("20:00"))],
      ["from given", every(4, at("20:00"), "given")],
    ])("an interval %s across midnight: its card due now, else as by name", (_name, timing) => {
      let cards = 0;
      // Last night's 20:00 round given, and left open.
      for (const doses of [both("20:05", "20:00"), []])
        for (const [time, day] of [
          ["23:50", undefined],
          ["00:10", NEXT],
          ["00:40", NEXT],
        ] as const)
          cards += sameAsByName(world(timing, doses), time, day).cards;
      expect(cards).toBeGreaterThan(2);
      // Given at 20:05: the round at midnight (from due) or 00:05 (from given) is given.
      expect(sameAsByName(world(timing, both("20:05", "20:00")), "00:10", NEXT).wrote).toMatch(
        /^a@00:0\d b@00:0\d$/,
      );
    });

    it("an interval from due at 23:50 with 20:00 open: the 20:00 card gives 20:00, never midnight's", () => {
      const w = world(every(4, at("20:00")));
      const now = at("23:50");
      const input = inputAt(w, now);
      const card = cardsAt(w, now).find((c) => c.open.length);
      expect(card).toMatchObject({ state: "overdue", time: "20:00" });
      const writes = givenAllByName(input, [w.pass], card!);
      expect(writes.map((x) => [x.medicationId, x.scheduledFor, x.slotAt])).toEqual(
        ["a", "b"].map((id) => [id, "20:00", at("20:00").toISOString()]),
      );
      // Giving it by name then is midnight's round.
      expect(givenByName(input, [w.pass], COMFORT).writes.map((x) => x.slotAt)).toEqual([
        at("00:00", NEXT).toISOString(),
        at("00:00", NEXT).toISOString(),
      ]);
    });

    it("last night's card still on screen in the morning writes nothing, never tonight's round", () => {
      const w = clockAt("20:00");
      const [card] = cardsAt(w, at("21:30"));
      expect(card).toMatchObject({ state: "overdue", time: "20:00" });
      expect(givenAllByName(inputAt(w, at("07:00", NEXT)), [w.pass], card!)).toEqual([]);
      // Pressed after midnight it is still last night's.
      const night = inputAt(w, at("00:45", NEXT));
      expect(givenAllByName(night, [w.pass], card!)).toEqual(givenAllWrites(card!, night.now));
    });

    it.each(["00:45", "04:30"])(
      "moved an hour later at 00:20, last night's round is given once at %s",
      (time) => {
        const w = clockAt("20:00");
        retime(w, at("00:20", NEXT), null, "21:00");
        const now = at(time, NEXT);
        const card = () => cardsAt(w, now).find((c) => c.time === "21:00")!;
        const writes = givenAllByName(inputAt(w, now), [w.pass], card());
        expect(writes.map((x) => x.passLogId)).toEqual(
          ["a", "b"].map(() => passRoundId(`pass:${COMFORT}`, "2026-11-19")),
        );
        const { passLogId, scheduledFor } = writes[0]!;
        for (const id of ["a", "b"])
          w.doses.push(dose(id, now.toISOString(), { passId: COMFORT, passLogId, scheduledFor }));
        const { yesterday, slots } = dueDoses(inputAt(w, now));
        expect(yesterday.map((s) => s.state)).toEqual(["given", "given"]);
        expect(slots.map((s) => `${s.time} ${s.state}`)).toEqual(["21:00 upcoming", "21:00 upcoming"]);
        expect(givenAllByName(inputAt(w, now), [w.pass], card())).toEqual([]);
      },
    );

    it("on an interval since 00:20, naming it at 00:45 gives the interval's round, not last night's", () => {
      const w = clockAt("20:00");
      retime(w, at("00:20", NEXT), every(4, at("00:30", NEXT), "given"));
      const { writes } = givenByName(inputAt(w, at("00:45", NEXT)), [w.pass], COMFORT);
      expect(writes.map((x) => [x.medicationId, x.slotAt])).toEqual(
        ["a", "b"].map((id) => [id, at("00:30", NEXT).toISOString()]),
      );
    });

    it("an upcoming time of its own after midnight writes nothing, however often it's pressed", () => {
      const own = med("c", inPasses({ time: "20:00" }));
      const input = inputAt(world(null, [], { medications: [own] }), at("00:45", NEXT));
      const [card] = duePasses(dueDoses(input), []);
      expect(card).toMatchObject({ passId: null, state: "upcoming", time: "20:00" });
      expect(givenAllByName(input, [], card!)).toEqual([]);
    });

    it("a time of its own writes its open slots", () => {
      const own = med("c", inPasses({ time: "23:30" }));
      const input = inputAt(world(null, [], { medications: [own] }), at("23:35"));
      const [card] = duePasses(dueDoses(input), []);
      expect(card?.passId).toBeNull();
      expect(givenAllByName(input, [], card!)).toEqual(givenAllWrites(card!, input.now));
      expect(givenAllByName(input, [], card!)).toHaveLength(1);
    });
  });

  it("has no round without medications", () => {
    const pass = passOf(four);
    expect(givenByName(inputAt(world(four, [], { medications: [] }), at("10:00")), [pass], COMFORT)).toEqual({
      round: null,
      writes: [],
    });
  });

  // A seeded generator (mulberry32).
  const random = (seed: number) => {
    let state = seed;
    const next = () => {
      state = (state + 0x6d2b79f5) | 0;
      let v = Math.imul(state ^ (state >>> 15), 1 | state);
      v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      pick: <T>(all: readonly T[]) => all[Math.floor(next() * all.length)]!,
      minutes: (max: number) => Math.floor(next() * max) * MIN,
    };
  };

  it("never repeats, moves an answer or gives within the gap, over random days and retimes", () => {
    const wrong: string[] = [];
    const tally = { wrote: 0, none: 0 };
    for (let seed = 1; seed <= 60; seed += 1) {
      const { next, pick, minutes } = random(seed);
      const iso = (ms: number) => new Date(ms).toISOString();
      const start = Date.parse(
        pick(["2026-10-31T16:00:00Z", "2026-11-18T15:00:00Z", "2026-03-07T20:00:00Z"]),
      );
      const near = (ms: number) =>
        new Date(Math.round((ms + (next() * 10 - 4) * 60 * MIN) / (15 * MIN)) * 15 * MIN);
      const timing = (ms: number, clock: number) =>
        next() < clock
          ? null
          : every(pick([1, 2, 3, 4, 4, 5, 6, 8, 12, 24]), near(ms), pick(["due", "given"]));
      const timeOf = (t: PassTiming, ms: number) =>
        timeInZone(t?.type === "interval" ? new Date(t.startsAt) : near(ms), LA);
      const first = timing(start, 0);
      const w = world(first, [], {
        pass: passOf(first, timeOf(first, start)),
        medications: ["a", "b", "c"].slice(0, pick([1, 2, 3])).map((id) => med(id, IN)),
      });
      // Spans: one may start, be added or join after the rest.
      for (const m of w.medications) {
        const kind = next();
        const when = start + minutes(30 * 60);
        if (kind < 0.12) m.startedOn = dayInZone(new Date(when), LA);
        else if (kind < 0.24) {
          m.createdAt = iso(when);
          const details = { medicationId: m.id, change: "started" };
          w.changes.push({ id: `s${m.id}`, occurredAt: iso(when), details });
        } else if (kind < 0.34) {
          const before = { schedule: inPasses({ time: timeOf(null, start) }) };
          const details = { medicationId: m.id, change: "edited", before };
          w.changes.push({ id: `e${m.id}`, occurredAt: iso(when), details });
        }
      }
      const given: DueDose[] = [];
      const leftOut: number[] = [];
      let n = 0;

      const giveAt = (ms: number) => {
        // The exact minute of an interval-to-clock change.
        if (leftOut.includes(Math.floor(ms / MIN))) return;
        const now = new Date(ms);
        const before = dueDoses(inputAt(w, now)).matched;
        const writes = writesAt(w, now);
        tally[writes.length ? "wrote" : "none"] += 1;
        // The interval a dose was given under, as read now (null at a clock time).
        const ruleOf = (d: DueDose) => {
          const slot = before.find((s) => s.dose?.id === d.id);
          const medication = w.medications.find((m) => m.id === d.details.medicationId)!;
          if (slot)
            return slot.medication.schedule.type === "interval"
              ? slot.medication.schedule.everyMinutes
              : null;
          const doseMs = Date.parse(d.occurredAt);
          const spans = scheduleHistory({ ...inputAt(w, now), medication }).intervalsBetween(
            doseMs,
            doseMs + 1,
          );
          return spans[0]?.rule.everyMinutes ?? null;
        };
        for (const x of writes) {
          const slot = before.find((s) => s.medication.id === x.medicationId && !s.dose && s.at === x.slotAt);
          const schedule = slot?.medication.schedule;
          const rule = schedule?.type === "interval" ? schedule.everyMinutes : null;
          for (const d of given.filter((g) => g.details.medicationId === x.medicationId)) {
            const gaps = [rule, ruleOf(d)].flatMap((r) => (r ? [intervalAnswerGapMinutes(r) * MIN] : []));
            if (gaps.length && Math.abs(Date.parse(d.occurredAt) - ms) < Math.min(...gaps))
              wrong.push(`${seed}: ${x.medicationId} at ${d.occurredAt} and ${x.occurredAt}`);
          }
        }
        for (const x of writes) {
          const d = { ...dose(x.medicationId, x.occurredAt, x), id: `${pick(["0", "z"])}${n++}` };
          given.push(d);
          w.doses.push(d);
        }
        const after = dueDoses(inputAt(w, now)).matched;
        for (const s of before) {
          const still = after.some(
            (x) => x.medication.id === s.medication.id && x.at === s.at && x.dose?.id === s.dose?.id,
          );
          if (s.dose && !still) wrong.push(`${seed}: ${s.medication.id} ${s.at} lost its dose at ${iso(ms)}`);
        }
        if (writesAt(w, now).length) wrong.push(`${seed}: again at ${iso(ms)}`);
      };

      let now = start;
      for (let step = 0; step < 9; step += 1) {
        now += Math.floor(next() * next() * 9 * 60) * MIN;
        const kind = next();
        if (step < 3 && kind < 0.5) {
          const open = dueDoses(inputAt(w, new Date(now))).matched.filter(
            (s) => !s.dose && s.state !== "missed" && Date.parse(s.at) < now + 180 * MIN,
          );
          const slot = open.length ? pick(open) : null;
          const status = pick(["given", "given", "skipped"] as const);
          const name = { status, scheduledFor: slot?.time ?? null, passId: slot?.passId ?? null };
          const id = slot?.medication.id ?? "a";
          w.doses.push({
            ...dose(id, iso(now - (next() < 0.3 ? minutes(240) : 0)), name),
            id: `${pick(["0", "z"])}${n++}`,
          });
        } else if (kind < 0.3) {
          const was = w.pass.timing;
          // Never from a clock time to another: those rounds are never checked against one before.
          const to = timing(now, was ? 0.2 : 0);
          retime(w, new Date(now), to, timeOf(to, now));
          if (was && !to) leftOut.push(Math.floor(now / MIN));
        } else if (kind < 0.4) {
          giveAt(now - minutes(12 * 60));
        } else {
          const base = now;
          now += 14 * MIN;
          const offsets = [1, 7, 14, -1, -7, -14].filter(() => next() < 0.35);
          if (next() < 0.5) offsets.reverse();
          for (const off of [0, ...offsets]) giveAt(base + off * MIN);
        }
      }
    }
    expect(wrong).toEqual([]);
    // The days hold both.
    expect(tally.wrote).toBeGreaterThan(60);
    expect(tally.none).toBeGreaterThan(300);
  }, 60_000);
});

describe("as-needed Med times", () => {
  const KIT = "77777777-7777-4777-8777-777777777777";
  type Pass = PassLike & { timing: PassTiming };
  const kit = (timing: PassTiming = { type: "asNeeded", maxPerDay: 4, minMinutes: 240 }): Pass => ({
    id: KIT,
    name: "Comfort kit",
    time: "10:00",
    timing,
    sortOrder: 0,
  });
  const PASS_LIST: Pass[] = [kit(), { ...PASSES[0]!, timing: null }];
  const MEDS_IN = [
    med("a", inPasses({ passId: KIT, amount: "5 ml" })),
    med("b", inPasses({ passId: KIT })),
    med("c", inPasses({ passId: MORNING })),
  ];
  const inputAt = (now: Date, doses: DueDose[] = [], medications = MEDS_IN, passes = PASS_LIST) => ({
    medications,
    passes,
    doses,
    lastAnswers: [],
    now,
    timeZone: LA,
  });
  const roundsAt = (now: Date, doses: DueDose[] = [], medications = MEDS_IN, passes = PASS_LIST) =>
    asNeededRounds(dueDoses(inputAt(now, doses, medications, passes)), passes);
  const gave = (time: string, ids = ["a", "b"]) =>
    ids.map((id) => dose(id, at(time).toISOString(), { passId: KIT }));

  it("lists a medication whose only slot is an as-needed Med time as needed, with its pass and limits", () => {
    const due = dueDoses(inputAt(at("09:00"), gave("08:00")));
    expect(due.asNeeded.map((a) => [a.medication.id, a.passId, a.max, a.minMinutes, a.count])).toEqual([
      ["a", KIT, 4, 240, 1],
      ["b", KIT, 4, 240, 1],
    ]);
    expect(due.slots.some((s) => s.passId === KIT)).toBe(false);
    expect(due.asNeeded[0]!.nextAt).toBe(at("12:00").toISOString());
    const warnings = doseWarnings(due, { medicationId: "a", status: "given", passId: KIT }, at("09:00"));
    expect(warnings.map((w) => w.type)).toEqual(["tooSoon"]);
  });

  it("is a round of its current, live medications, next allowed at the latest of theirs", () => {
    const medications = [
      ...MEDS_IN,
      med("d", inPasses({ passId: KIT }), { status: "discontinued" }),
      med("e", inPasses({ passId: KIT }), { deletedAt: "2026-11-18T00:00:00.000Z" }),
    ];
    const doses = [...gave("07:00", ["a"]), ...gave("08:30", ["b"])];
    const [round, ...rest] = roundsAt(at("09:00"), doses, medications);
    expect(rest).toEqual([]);
    expect(round!.name).toBe("Comfort kit");
    expect(round!.medications.map((a) => a.medication.id)).toEqual(["a", "b"]);
    expect(round!.nextAt).toBe(at("12:30").toISOString());
    expect(round!.count).toBe(1);
  });

  it("waits for the medication at its maximum: the round's time is the latest of theirs", () => {
    // "a" had all 4, the first at 0:30; "b"'s gap ends at 21:00: the round can't go then.
    const four = ["00:30", "04:40", "08:50", "13:00"].flatMap((t) => gave(t, ["a"]));
    const held = roundsAt(at("18:00"), [...four, ...gave("17:00", ["b"])])[0]!;
    expect(held.medications.map((a) => [a.left, a.nextAt])).toEqual([
      [0, new Date(at("00:30").getTime() + 24 * 60 * 60_000).toISOString()],
      [3, at("21:00").toISOString()],
    ]);
    expect(held.nextAt).toBe(held.medications[0]!.nextAt);
    // "b"'s gap ending later holds for both.
    const late = roundsAt(at("22:30"), [...four, ...gave("22:00", ["b"])])[0]!;
    expect(late.nextAt).toBe(new Date(at("22:00").getTime() + 240 * 60_000).toISOString());
  });

  it("leaves out a deleted Med time, one with no medications and clock ones", () => {
    expect(roundsAt(at("09:00"), [], [MEDS_IN[2]!])).toEqual([]);
    const gone = [{ ...kit(), deletedAt: "2026-11-19T15:00:00.000Z" }];
    expect(roundsAt(at("09:00"), [], MEDS_IN, gone)).toEqual([]);
  });

  it("warns tooSoon 2 hours after a round with a 4-hour gap, and overMax on the fifth of 4 a day", () => {
    const soon = roundsAt(at("10:00"), gave("08:00"))[0]!;
    expect(soon.warnings(at("10:00")).map((w) => [w.type, w.medicationId])).toEqual([
      ["tooSoon", "a"],
      ["tooSoon", "b"],
    ]);
    expect(soon.warnings(at("12:00"))).toEqual([]);
    const four = ["00:30", "04:40", "08:50", "13:00"].flatMap((t) => gave(t));
    const full = roundsAt(at("18:00"), four)[0]!;
    expect(full.count).toBe(4);
    expect(full.warnings(at("18:00")).map((w) => [w.type, w.medicationId])).toEqual([
      ["overMax", "a"],
      ["overMax", "b"],
    ]);
  });

  it("gives two writes sharing one round, the same at the same minute and a new one a minute later", () => {
    const round = roundsAt(at("09:00"))[0]!;
    const first = givenAllWrites(round, at("09:00"));
    expect(first.map((w) => [w.medicationId, w.amount, w.passId, w.scheduledFor, w.slotAt])).toEqual([
      ["a", "5 ml", KIT, null, undefined],
      ["b", "1 tablet", KIT, null, undefined],
    ]);
    expect(new Set(first.map((w) => w.passLogId)).size).toBe(1);
    expect(first[0]!.passLogId).toBe(passRoundId(`pass:${KIT}@${at("09:00").toISOString()}`, "2026-11-19"));
    const replay = givenAllWrites(round, new Date(at("09:00").getTime() + 30_000));
    expect(replay[0]!.passLogId).toBe(first[0]!.passLogId);
    expect(givenAllWrites(round, at("09:01"))[0]!.passLogId).not.toBe(first[0]!.passLogId);
    expect(givenAllByName(inputAt(at("09:00")), PASS_LIST, round)).toEqual(first);
    // No slot: as needed, read through its Med time, each dose's id is random.
    const read = scheduleWithPasses(MEDS_IN[0]!.schedule, PASS_LIST);
    expect(doseSlotIdFor(first[0]!, { timeZone: LA, ...slotIdReach(read) })).toBeNull();
  });

  it("givenByName gives the Comfort kit at the typed time, even too soon, with no round", () => {
    const typed = at("10:00");
    const passId = PASS_LIST.find((p) => p.name.toLowerCase() === "comfort kit")!.id;
    const { round, writes } = givenByName(inputAt(typed, gave("09:00")), PASS_LIST, passId);
    expect(round).toBeNull();
    expect(writes.map((w) => [w.medicationId, w.occurredAt])).toEqual([
      ["a", typed.toISOString()],
      ["b", typed.toISOString()],
    ]);
    const none = givenByName(inputAt(typed, [], [MEDS_IN[2]!]), PASS_LIST, passId);
    expect(none.writes).toEqual([]);
  });

  it("gives a round named twice at one minute in a batch once, and none already given", () => {
    const typed = at("15:00");
    const planned: BatchDose[] = [];
    const first = givenInBatch(inputAt(typed), PASS_LIST, KIT, planned);
    expect(first.writes.map((w) => w.medicationId)).toEqual(["a", "b"]);
    expect(givenInBatch(inputAt(typed), PASS_LIST, KIT, planned).writes).toEqual([]);
    // Stored: the round's doses, one of them only.
    const stored = first.writes
      .slice(0, 1)
      .map((w, i): DueDose => ({ id: `stored:${i}`, occurredAt: w.occurredAt, details: w }));
    const again = givenByName(inputAt(typed, stored), PASS_LIST, KIT);
    expect(again.writes.map((w) => [w.medicationId, w.passLogId])).toEqual([
      ["b", first.writes[1]!.passLogId],
    ]);
    // A minute later is a new round.
    expect(givenByName(inputAt(at("15:01"), stored), PASS_LIST, KIT).writes).toHaveLength(2);
  });

  it("leaves a clock Med time given by name as it was", () => {
    const passId = PASS_LIST.find((p) => p.name === "Morning")!.id;
    const { round, writes } = givenByName(inputAt(at("08:10")), PASS_LIST, passId);
    expect(round!.key).toBe(`pass:${MORNING}`);
    expect(writes.map((w) => [w.medicationId, w.scheduledFor, w.passId])).toEqual([["c", "08:00", MORNING]]);
  });
});

describe("a Med time given after midnight or late in the evening", () => {
  const inputAt = (
    now: string,
    {
      was,
      time,
      doses = [],
      movedAt = "2026-11-19T00:20:00Z",
    }: { was?: string; time: string; doses?: DueDose[]; movedAt?: string },
  ) => ({
    medications: [med("a", inPasses({ passId: EVENING }))],
    passes: [{ ...PASSES[1]!, time }],
    doses,
    lastAnswers: [],
    changes: was
      ? [
          {
            id: "moved",
            occurredAt: movedAt,
            details: {
              change: "passMoved",
              passId: EVENING,
              passName: "Evening",
              beforeTime: was,
              afterTime: time,
              medicationIds: ["a"],
            },
          },
        ]
      : [],
    now: new Date(now),
    timeZone: "UTC",
  });
  const passAt = (time: string) => ({ ...PASSES[1]!, time, timing: null });
  /** Given all pressed on the card shown then: the days its doses answer. */
  const pressed = (now: string, world: Parameters<typeof inputAt>[1]) => {
    const input = inputAt(now, world);
    const card = currentRound(dueDoses(input), input.passes, EVENING)!;
    const doses = givenAllByName(input, [passAt(world.time)], card).map(
      ({ occurredAt, medicationId, ...details }, i): DueDose => ({
        id: `w${i}`,
        occurredAt,
        details: { medicationId, ...details },
      }),
    );
    const after = dueDoses({ ...input, doses: [...input.doses, ...doses] });
    const wrote = new Set(doses.map((d) => d.id));
    return { doses, days: after.matched.filter((s) => s.dose && wrote.has(s.dose.id)).map((s) => s.day) };
  };

  it.each([
    ["20:00", "16:00", "00:45"],
    ["20:00", "16:00", "02:30"],
    ["20:00", "12:00", "00:45"],
    ["22:00", "18:00", "02:30"],
  ])("%s moved earlier to %s, given at %s: last night's, once, never today's", (was, time, at) => {
    const now = `2026-11-19T${at}:00Z`;
    const first = pressed(now, { was, time });
    expect(first.days).toEqual(["2026-11-18"]);
    expect(pressed(now, { was, time, doses: first.doses }).doses).toEqual([]);
    const given = dose("a", `2026-11-18T${was}:00Z`, { passId: EVENING, scheduledFor: was });
    expect(pressed(now, { was, time, doses: [given] }).doses).toEqual([]);
  });

  it.each(["2026-11-18T23:50:00Z", "2026-11-18T10:00:00Z"])(
    "20:00 moved to 16:00 yesterday (%s), given at 00:45: last night's, once, never today's",
    (movedAt) => {
      const now = "2026-11-19T00:45:00Z";
      const world = { was: "20:00", time: "16:00", movedAt };
      const first = pressed(now, world);
      expect(first.days).toEqual(["2026-11-18"]);
      expect(pressed(now, { ...world, doses: first.doses }).doses).toEqual([]);
      const given = dose("a", "2026-11-18T20:00:00Z", { passId: EVENING, scheduledFor: "20:00" });
      expect(pressed(now, { ...world, doses: [given] }).doses).toEqual([]);
      // Its id is last night's too, never the one today's 16:00 dose gets.
      const idOf = (details: DueDose["details"], occurredAt: string) =>
        doseSlotIdFor({ ...details, occurredAt }, { timeZone: "UTC", passTime: "16:00" });
      const today = { medicationId: "a", status: "given", passId: EVENING, scheduledFor: "16:00" } as const;
      expect(idOf(first.doses[0]!.details, now)).toBe(doseSlotId("a", "2026-11-18", EVENING, "given"));
      expect(idOf(today, "2026-11-19T16:05:00Z")).toBe(doseSlotId("a", "2026-11-19", EVENING, "given"));
    },
  );

  it("moved past midnight, 23:30 to 00:30: the one round is given once, never yesterday's too", () => {
    const world = { was: "23:30", time: "00:30", movedAt: "2026-11-18T23:50:00Z" };
    const byName = (now: string, doses: DueDose[]) =>
      givenByName(inputAt(now, { ...world, doses }), [passAt("00:30")], EVENING).writes;
    const given = dose("a", "2026-11-18T23:35:00Z", { passId: EVENING, scheduledFor: "23:30" });
    expect(byName("2026-11-19T04:30:00Z", [given])).toEqual([]);
    const first = pressed("2026-11-19T04:30:00Z", world);
    expect(first.days).toEqual(["2026-11-19"]);
    expect(byName("2026-11-19T04:31:00Z", first.doses)).toEqual([]);
  });

  it("moved the day before yesterday: 16:00 is today's, as without a move", () => {
    const world = { was: "20:00", time: "16:00", movedAt: "2026-11-17T10:00:00Z" };
    expect(pressed("2026-11-19T00:45:00Z", world).days).toEqual(["2026-11-19"]);
  });

  it.each(["22:30", "23:50"])("today's 00:00 still open at %s is given, once", (at) => {
    const now = `2026-11-19T${at}:00Z`;
    const first = pressed(now, { time: "00:00" });
    expect(first.doses).toHaveLength(1);
    expect(pressed(now, { time: "00:00", doses: first.doses }).doses).toEqual([]);
  });

  it("a 00:00 time of its own still open at 23:50 is given, once", () => {
    const input = {
      ...inputAt("2026-11-19T23:50:00Z", { time: "20:00" }),
      medications: [med("a", inPasses({ time: "00:00" }))],
    };
    const card = duePasses(dueDoses(input), []).find((p) => p.open.length)!;
    const writes = givenAllByName(input, [], card);
    expect(writes).toHaveLength(1);
    const doses = [dose("a", writes[0]!.occurredAt, { scheduledFor: "00:00" })];
    expect(givenAllByName({ ...input, doses }, [], card)).toEqual([]);
  });
});
