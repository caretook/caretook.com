import type { DueDose, DueMedication } from "./dueDoses";
import type { PassTiming } from "./medication";

import { describe, expect, it } from "vitest";
import { dueDoses } from "./dueDoses";
import {
  canGiveRound,
  currentRound,
  doseSlotDay,
  doseSlotId,
  doseSlotIdFor,
  duePasses,
  givenAllWrites,
  isNamedPass,
  isPassDueNow,
  passKeyOf,
  passLogIdFor,
  passRoundId,
  slotDose,
  slotIdReach,
} from "./duePasses";
import { REMOVED_PASS } from "./medicationPass";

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
    ["a 00:30 slot at 23:45 is tomorrow's", "00:30", "2026-11-20T07:45:00.000Z", "2026-11-20"],
    // Spring forward, Mar 8 2026: 01:30 PST to 03:15 PDT is 45 minutes.
    ["a 01:30 slot across the spring gap", "01:30", "2026-03-08T10:15:00.000Z", "2026-03-08"],
    // Fall back, Nov 1 2026: 23:30 PDT Oct 31, given 00:10 PDT.
    ["a 23:30 slot on the fall-back night", "23:30", "2026-11-01T07:10:00.000Z", "2026-10-31"],
  ])("doseSlotDay: %s", (_name, time, occurredAt, day) => {
    expect(doseSlotDay({ occurredAt, time, timeZone: LA })).toBe(day);
  });

  it("doseSlotDay agrees with the slot the matching answers", () => {
    const late = med("late", inPasses({ time: "23:30" }));
    const occurredAt = "2026-11-20T08:10:00.000Z"; // 00:10 on the 20th
    const due = dueDoses({
      lastAnswers: [],
      medications: [late],
      doses: [dose("late", occurredAt, { scheduledFor: "23:30" })],
      now: new Date(occurredAt),
      timeZone: LA,
    });
    const answered = due.matched.find((s) => s.dose);
    expect(answered?.day).toBe(doseSlotDay({ occurredAt, time: "23:30", timeZone: LA }));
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
    // Logged with a stale 20:00, the pass now at 23:30: 00:10 belongs to last night.
    const late = { ...base, occurredAt: "2026-11-20T08:10:00.000Z", passId: EVENING, scheduledFor: "20:00" };
    expect(doseSlotIdFor(late, { timeZone: LA, passTime: "23:30" })).toBe(
      doseSlotId(M, "2026-11-19", EVENING, "given"),
    );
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
      const schedule = { type: "interval", ...FOUR.timing } as DueMedication["schedule"];
      const open = round.open.map((s) => ({ ...s, medication: { ...s.medication, schedule } }));
      expect(canGiveRound({ ...round, open }, at("00:05"))).toBe(true);
    });
  });
});
