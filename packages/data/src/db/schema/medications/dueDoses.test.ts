import type { DueDose, DueDosesInput, DueMedication } from "./dueDoses";
import type { PassTiming } from "./medication";

import { normalizeSchedule } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  doseSlotsBetween,
  doseWarnings,
  dueDoses,
  dueNow,
  lastNightSlotFor,
  missedDoseCounts,
} from "./dueDoses";
import { doseRecord } from "./doseRecord";
import { duePasses, givenAllWrites, passLogIdFor, passRoundId, slotIdReach } from "./duePasses";
import { passMoved, scheduleWithPasses } from "./medicationPass";
import { doseWarningText, nextAllowedText } from "./medicationDisplay";
import { clockText } from "../../../domain/core/clockText";
import { serverText } from "../../../i18n/server";
import { wordsOf } from "../../../i18n/words";

const LA = "America/Los_Angeles";
const NY = "America/New_York";
const MIN = 60_000;

const med = (over: Partial<DueMedication> & { id: string }): DueMedication => ({
  name: over.id,
  strength: null,
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
  status: "current",
  deletedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

let doseId = 0;
const dose = (
  medicationId: string,
  occurredAt: string,
  status: DueDose["details"]["status"] = "given",
  scheduledFor: string | null = null,
): DueDose => ({ id: `d${++doseId}`, occurredAt, details: { medicationId, status, scheduledFor } });

const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * MIN);

// 8:00 and 20:00 in Los Angeles on 2026-11-19 (PST, UTC-8).
const AM = "2026-11-19T16:00:00.000Z";
const PM = "2026-11-20T04:00:00.000Z";

const run = (medications: DueMedication[], doses: DueDose[], now: Date, timeZone = LA) =>
  dueDoses({ lastAnswers: [], medications, doses, now, timeZone });

const states = (result: ReturnType<typeof dueDoses>) => result.slots.map((s) => `${s.time} ${s.state}`);

describe("dueDoses", () => {
  it("places slots in the recipient's zone, whatever the device's", () => {
    // 11:00 in New York is 8:00 in Los Angeles.
    const now = new Date("2026-11-19T16:00:00Z");
    const la = run([med({ id: "a" })], [], now, LA);
    expect(la.day).toBe("2026-11-19");
    expect(la.slots.map((s) => s.at)).toEqual([AM, PM]);
    expect(states(la)).toEqual(["08:00 due", "20:00 upcoming"]);
    // A New York recipient's 8:00 was 3 hours ago.
    expect(states(run([med({ id: "a" })], [], now, NY))).toEqual(["08:00 overdue", "20:00 upcoming"]);
  });

  it("holds on the spring-forward day", () => {
    const m = med({
      id: "a",
      schedule: { type: "scheduled", slots: [{ time: "02:30" }, { time: "08:00" }] },
    });
    const result = run([m], [], new Date("2026-03-08T15:30:00Z")); // 8:30 PDT
    expect(result.day).toBe("2026-03-08");
    expect(result.slots.map((s) => [s.time, s.at, s.state])).toEqual([
      ["02:30", "2026-03-08T10:30:00.000Z", "overdue"],
      ["08:00", "2026-03-08T15:00:00.000Z", "due"],
    ]);
    // Yesterday was still PST.
    expect(result.yesterday.map((s) => s.at)).toEqual([
      "2026-03-07T10:30:00.000Z",
      "2026-03-07T16:00:00.000Z",
    ]);
  });

  it("holds on the fall-back day", () => {
    const m = med({
      id: "a",
      schedule: { type: "scheduled", slots: [{ time: "01:30" }, { time: "08:00" }] },
    });
    const result = run([m], [], new Date("2026-11-01T15:59:00Z")); // 7:59 PST
    expect(result.slots.map((s) => [s.time, s.at, s.state])).toEqual([
      ["01:30", "2026-11-01T08:30:00.000Z", "overdue"],
      ["08:00", "2026-11-01T16:00:00.000Z", "upcoming"],
    ]);
  });

  it("moves upcoming → due → overdue at the boundaries", () => {
    const m = [med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }] } })];
    expect(states(run(m, [], plus(AM, -1)))).toEqual(["08:00 upcoming"]);
    expect(states(run(m, [], new Date(AM)))).toEqual(["08:00 due"]);
    expect(states(run(m, [], plus(AM, 59)))).toEqual(["08:00 due"]);
    expect(states(run(m, [], plus(AM, 60)))).toEqual(["08:00 overdue"]);
    // Still today's, so never missed before midnight.
    expect(states(run(m, [], new Date("2026-11-20T07:59:00Z")))).toEqual(["08:00 overdue"]);
    expect(dueNow(run(m, [], plus(AM, 60))).map((s) => s.time)).toEqual(["08:00"]);
    expect(dueNow(run(m, [], plus(AM, -1)))).toEqual([]);
  });

  it("calls yesterday's unanswered slots missed once the day is over", () => {
    const m = [med({ id: "a" })];
    const now = new Date("2026-11-19T08:05:00Z"); // 0:05 on the 19th
    const result = run(m, [dose("a", "2026-11-18T16:10:00Z")], now);
    expect(result.yesterday.map((s) => `${s.time} ${s.state}`)).toEqual(["08:00 given", "20:00 missed"]);
    expect(result.missed.map((s) => s.time)).toEqual(["20:00"]);
    expect(states(result)).toEqual(["08:00 upcoming", "20:00 upcoming"]);
  });

  it("matches a late log within the window, and not past it", () => {
    const m = [med({ id: "a" })];
    expect(states(run(m, [dose("a", plus(AM, 105).toISOString())], plus(AM, 110)))).toEqual([
      "08:00 given",
      "20:00 upcoming",
    ]);
    expect(states(run(m, [dose("a", plus(AM, 150).toISOString())], plus(AM, 160)))).toEqual([
      "08:00 overdue",
      "20:00 upcoming",
    ]);
  });

  it("lets scheduledFor name the slot, ahead of the nearest", () => {
    const m = [med({ id: "a" })];
    // At 19:30, named for 8:00: the 8:00 slot, though 20:00 is nearer.
    const named = run(m, [dose("a", plus(PM, -30).toISOString(), "given", "08:00")], plus(PM, -20));
    expect(states(named)).toEqual(["08:00 given", "20:00 upcoming"]);
    // Unnamed, the same dose answers 20:00.
    const unnamed = run(m, [dose("a", plus(PM, -30).toISOString())], plus(PM, -20));
    expect(states(unnamed)).toEqual(["08:00 overdue", "20:00 given"]);
    // A named dose takes its slot before an unnamed one, logged earlier, can.
    const both = run(
      m,
      [dose("a", plus(AM, 5).toISOString()), dose("a", plus(AM, 10).toISOString(), "skipped", "08:00")],
      plus(AM, 20),
    );
    expect(states(both)).toEqual(["08:00 skipped", "20:00 upcoming"]);
  });

  it("never moves a second dose named for an answered slot onto another one", () => {
    const m = [
      med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "09:00" }] } }),
    ];
    const result = run(
      m,
      [
        dose("a", plus(AM, 5).toISOString(), "given", "08:00"),
        dose("a", plus(AM, 30).toISOString(), "given", "08:00"),
      ],
      plus(AM, 61),
    );
    expect(states(result)).toEqual(["08:00 given", "09:00 due"]);
  });

  it("keeps a second given dose for an answered slot as its extra dose", () => {
    const first = dose("a", plus(AM, 5).toISOString(), "given", "08:00");
    const second = dose("a", plus(AM, 20).toISOString(), "given", "08:00");
    const result = run([med({ id: "a" })], [second, first], plus(AM, 30));
    const [am, pm] = result.slots;
    expect(am?.dose).toBe(first);
    expect(am?.extra).toEqual([second]);
    expect(pm?.extra).toEqual([]);
  });

  it("an unnamed extra dose lands on the nearest given slot; a refused one isn't extra", () => {
    const first = dose("a", plus(AM, 5).toISOString());
    const second = dose("a", plus(AM, 25).toISOString());
    const refused = dose("a", plus(AM, 40).toISOString(), "refused");
    const result = run([med({ id: "a" })], [first, second, refused], plus(AM, 50));
    expect(result.slots[0]?.dose).toBe(first);
    expect(result.slots[0]?.extra).toEqual([second]);
    // One dose: nothing extra.
    expect(run([med({ id: "a" })], [first], plus(AM, 50)).slots[0]?.extra).toEqual([]);
  });

  it("matches a dose named for a time the schedule no longer has like an unnamed one", () => {
    const result = run(
      [med({ id: "a" })],
      [dose("a", plus(AM, 20).toISOString(), "given", "07:30")],
      plus(AM, 30),
    );
    expect(states(result)).toEqual(["08:00 given", "20:00 upcoming"]);
  });

  it("matches a late-night slot answered after midnight to yesterday", () => {
    const m = [med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "23:30" }] } })];
    const now = new Date("2026-11-19T08:30:00Z"); // 0:30 on the 19th
    const result = run(m, [dose("a", "2026-11-19T08:15:00Z", "refused", "23:30")], now);
    expect(result.yesterday.map((s) => s.state)).toEqual(["refused"]);
    expect(result.missed).toEqual([]);
    expect(states(result)).toEqual(["23:30 upcoming"]);
  });

  it("only matches doses of the same medication", () => {
    const result = run(
      [med({ id: "a" }), med({ id: "b" })],
      [dose("b", plus(AM, 5).toISOString())],
      plus(AM, 10),
    );
    expect(result.slots.map((s) => `${s.medication.id} ${s.time} ${s.state}`)).toEqual([
      "a 08:00 due",
      "b 08:00 given",
      "a 20:00 upcoming",
      "b 20:00 upcoming",
    ]);
  });

  it("ignores completed, discontinued and deleted medications", () => {
    const result = run(
      [
        med({ id: "done", status: "completed" }),
        med({ id: "stopped", status: "discontinued" }),
        med({ id: "gone", deletedAt: "2026-11-18T00:00:00.000Z" }),
        med({ id: "prn-gone", schedule: { type: "asNeeded", maxPerDay: 2 }, status: "discontinued" }),
      ],
      [],
      new Date(AM),
    );
    expect(result.slots).toEqual([]);
    expect(result.yesterday).toEqual([]);
    expect(result.asNeeded).toEqual([]);
  });

  it("has no slots before a medication was added or started", () => {
    const addedToday = med({ id: "a", createdAt: "2026-11-19T15:00:00.000Z" });
    const startsTomorrow = med({ id: "b", startedOn: "2026-11-20" });
    const result = run([addedToday, startsTomorrow], [], plus(AM, 10));
    expect(result.yesterday).toEqual([]);
    expect(result.slots.map((s) => `${s.medication.id} ${s.time}`)).toEqual(["a 08:00", "a 20:00"]);
  });

  it("has no doses before a start day after the add, whenever its started entry is dated, and has them from it", () => {
    // Added at 07:00 on the 19th, starting the 21st; its "started" entry at the
    // add (a device's copy the server dated on arrival) or not read at all.
    const createdAt = "2026-11-19T15:00:00.000Z";
    const clock = med({ id: "c", createdAt, startedOn: "2026-11-21" });
    const every6h = med({
      id: "i",
      createdAt,
      startedOn: "2026-11-21",
      schedule: { type: "interval", everyMinutes: 360, from: "due", startsAt: createdAt },
    });
    const started = (medicationId: string) => ({
      id: `started-${medicationId}`,
      occurredAt: createdAt,
      details: { medicationId, change: "started" },
    });
    const at = (medications: DueMedication[], now: string, changes = [started("c"), started("i")]) => {
      const result = dueDoses({
        lastAnswers: [],
        medications,
        doses: [],
        changes,
        now: new Date(now),
        timeZone: LA,
      });
      return [...result.yesterday, ...result.slots].map((s) => `${s.medication.id} ${s.day} ${s.time}`);
    };
    for (const changes of [undefined, []]) {
      expect(at([clock, every6h], "2026-11-19T20:00:00Z", changes)).toEqual([]);
      expect(at([clock, every6h], "2026-11-20T20:00:00Z", changes)).toEqual([]);
      // Noon on the start day: the interval's 07:00 and its next, the clock's two.
      expect(at([clock, every6h], "2026-11-21T20:00:00Z", changes)).toEqual([
        "i 2026-11-21 07:00",
        "c 2026-11-21 08:00",
        "i 2026-11-21 13:00",
        "c 2026-11-21 20:00",
      ]);
    }
    // Moved back to the 20th: due from then, still not before the add.
    const earlier = [clock, every6h].map((m) => ({ ...m, startedOn: "2026-11-20" }));
    expect(at(earlier, "2026-11-20T20:00:00Z")).toEqual([
      "i 2026-11-20 07:00",
      "c 2026-11-20 08:00",
      "i 2026-11-20 13:00",
      "c 2026-11-20 20:00",
    ]);
    const before = [clock, every6h].map((m) => ({ ...m, startedOn: "2026-11-15" }));
    // Started before the add: nothing yesterday, today's from 07:00.
    expect(at(before, "2026-11-19T20:00:00Z")).toEqual([
      "i 2026-11-19 07:00",
      "c 2026-11-19 08:00",
      "i 2026-11-19 13:00",
      "c 2026-11-19 20:00",
    ]);
  });

  it("counts the given as-needed doses of the last 24 hours against the maximum", () => {
    const prn = med({ id: "p", schedule: { type: "asNeeded", maxPerDay: 3 } });
    const open = med({ id: "q", schedule: { type: "asNeeded" } });
    const result = run(
      [prn, open],
      [
        dose("p", "2026-11-18T18:00:00Z"), // exactly 24 hours before
        dose("p", "2026-11-18T20:00:00Z"), // yesterday, 22 hours before
        dose("p", plus(AM, -60).toISOString()),
        dose("p", plus(AM, 60).toISOString()),
        dose("p", plus(AM, 90).toISOString(), "refused"),
      ],
      plus(AM, 120),
    );
    expect(result.slots).toEqual([]);
    expect(result.asNeeded.map((a) => [a.medication.id, a.count, a.max, a.left])).toEqual([
      ["p", 3, 3, 0],
      ["q", 0, null, null],
    ]);
  });

  it("past an as-needed maximum, the doses over it are extra; without one, none are", () => {
    const prn = med({ id: "p", schedule: { type: "asNeeded", maxPerDay: 1 } });
    const open = med({ id: "q", schedule: { type: "asNeeded" } });
    const doses = [dose("p", plus(AM, 60).toISOString()), dose("p", plus(AM, -60).toISOString())];
    const result = run(
      [prn, open],
      [...doses, dose("q", AM), dose("q", plus(AM, 5).toISOString())],
      plus(AM, 90),
    );
    const [p, q] = result.asNeeded;
    expect(p?.extra).toEqual([doses[0]]);
    expect(p?.givenAt).toEqual([plus(AM, -60).toISOString(), plus(AM, 60).toISOString()]);
    expect(q?.extra).toEqual([]);
  });

  it("an unknown schedule adds nothing due, missed or as needed, and has no slots", () => {
    const others = [med({ id: "a" }), med({ id: "p", schedule: { type: "asNeeded" } })];
    const unknown = med({ id: "u", schedule: { type: "unknown" } });
    const doses = [dose("a", AM), dose("u", AM)];
    const now = plus(AM, 120);
    expect(run([...others, unknown], doses, now)).toEqual({
      ...run(others, doses, now),
      slotless: new Set(["p", "u"]),
    });
    const range = { passes: [], doses, from: "2026-11-16T08:00:00Z", to: PM, timeZone: LA };
    expect(doseSlotsBetween({ ...range, medications: [unknown] })).toEqual([]);
  });
});

describe("dueDoses with passes", () => {
  const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
  const EVENING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1002";
  const passes = (morning = "08:00", evening = "20:00") => [
    { id: MORNING, time: morning },
    { id: EVENING, time: evening },
  ];
  const inPasses = (over: Partial<DueMedication> & { id: string }) =>
    med({
      schedule: {
        type: "scheduled",
        slots: [{ passId: MORNING, amount: "1000 mg" }, { passId: EVENING }, { time: "14:00" }],
      },
      ...over,
    });
  const passDose = (medicationId: string, occurredAt: string, passId: string, scheduledFor: string) => ({
    id: `d${++doseId}`,
    occurredAt,
    details: { medicationId, status: "given" as const, scheduledFor, passId },
  });
  const runWith = (medications: DueMedication[], doses: DueDose[], now: Date, p = passes(), timeZone = LA) =>
    dueDoses({ lastAnswers: [], medications, passes: p, doses, now, timeZone });

  it("places pass slots at their pass's time, with the slot's amount, else the dose", () => {
    const result = runWith([inPasses({ id: "a" })], [], plus(AM, 10));
    expect(result.slots.map((s) => [s.time, s.passId, s.amount, s.state])).toEqual([
      ["08:00", MORNING, "1000 mg", "due"],
      ["14:00", null, "1 tablet", "upcoming"],
      ["20:00", EVENING, "1 tablet", "upcoming"],
    ]);
    // A pass this device doesn't know has no slot.
    expect(runWith([inPasses({ id: "a" })], [], plus(AM, 10), []).slots.map((s) => s.time)).toEqual([
      "14:00",
    ]);
  });

  it("keeps a retimed pass's answered dose, and makes the new time due", () => {
    // Given at 8:05 for the Morning pass; then Morning moved to 9:30, Evening to 10:00.
    const given = passDose("a", plus(AM, 5).toISOString(), MORNING, "08:00");
    const result = runWith([inPasses({ id: "a" })], [given], plus(AM, 125), passes("09:30", "10:00"));
    expect(result.slots.map((s) => `${s.time} ${s.state}`)).toEqual([
      "09:30 given",
      "10:00 due",
      "14:00 upcoming",
    ]);
    expect(result.slots[0]?.dose).toBe(given);
  });

  it("answers a pass slot by its time when the dose names no pass (an older build's)", () => {
    const old = dose("a", plus(PM, -30).toISOString(), "given", "08:00");
    const result = runWith([inPasses({ id: "a" })], [old], plus(PM, -20));
    expect(states(result)).toEqual(["08:00 given", "14:00 overdue", "20:00 upcoming"]);
  });

  it("ignores a pass the medication isn't in, matching the dose like an unnamed one", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: EVENING }] } });
    // Logged in the Morning pass at 19:45 (a mistake): it answers the nearby Evening slot.
    const result = runWith(
      [m],
      [passDose("a", plus(PM, -15).toISOString(), MORNING, "08:00")],
      plus(PM, -10),
    );
    expect(states(result)).toEqual(["20:00 given"]);
  });

  it("keeps one slot when a pass and a time of its own fall together", () => {
    const m = med({
      id: "a",
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { passId: MORNING }] },
    });
    expect(runWith([m], [], plus(AM, 10)).slots.map((s) => [s.time, s.passId])).toEqual([["08:00", MORNING]]);
  });

  it("shows and writes both amounts when a pass and a time of its own fall together", () => {
    const slots = (own?: string, inPass?: string, usual: string | null = "1 tablet") =>
      runWith(
        [
          med({
            id: "a",
            dose: usual,
            schedule: {
              type: "scheduled",
              slots: [
                { time: "08:00", ...(own && { amount: own }) },
                { passId: MORNING, ...(inPass && { amount: inPass }) },
              ],
            },
          }),
        ],
        [],
        plus(AM, 10),
      ).slots;
    const both = slots("2 tablets", "1 tablet");
    expect(both.map((s) => [s.time, s.passId, s.amount])).toEqual([
      ["08:00", MORNING, "1 tablet + 2 tablets"],
    ]);
    const [round] = duePasses({ slots: both }, [{ id: MORNING, name: "Morning" }]);
    expect(givenAllWrites(round!, plus(AM, 10)).map((w) => [w.passId, w.amount])).toEqual([
      [MORNING, "1 tablet + 2 tablets"],
    ]);
    // The usual dose stands in for an amount left out; the same one twice stays one.
    expect(slots("2 tablets")[0]?.amount).toBe("1 tablet + 2 tablets");
    expect(slots("1 tablet")[0]?.amount).toBe("1 tablet");
    expect(slots("2 tablets", undefined, null)[0]?.amount).toBe("2 tablets");
    expect(slots("1 Tablet")[0]?.amount).toBe("1 tablet");
    // Too long together for a dose to hold: none, never a part.
    expect(slots("a".repeat(70), "b".repeat(70))[0]?.amount).toBeNull();
  });

  it("one amount alone passes whole, too long for a dose too, so logging it is refused, not saved without it", () => {
    const long = "1 tablet ".repeat(20).trim();
    const amountOf = (slots: { time: string; amount?: string }[], usual: string) =>
      run(
        [med({ id: "a", dose: usual, schedule: { type: "scheduled", slots } })],
        [],
        new Date(AM),
      ).slots.map((s) => s.amount);
    expect(amountOf([{ time: "08:00" }], long)).toEqual([long]);
    expect(amountOf([{ time: "08:00", amount: long }], "1 tablet")).toEqual([long]);
  });

  it("once given, a slot of two amounts reads as the amount its dose recorded", () => {
    const m = med({
      id: "a",
      schedule: { type: "scheduled", slots: [{ time: "08:00", amount: "2 tablets" }, { passId: MORNING }] },
    });
    const amountOf = (amount?: string | null, status: "given" | "refused" = "given") => {
      const base = passDose("a", plus(AM, 5).toISOString(), MORNING, "08:00");
      const answered = { ...base, details: { ...base.details, status, amount } };
      return runWith([m], [answered], plus(AM, 10)).slots[0]?.amount;
    };
    expect(amountOf("1 tablet")).toBe("1 tablet");
    expect(amountOf("1 tablet + 2 tablets")).toBe("1 tablet + 2 tablets");
    expect(amountOf(null)).toBe("1 tablet + 2 tablets");
    expect(amountOf(null, "refused")).toBe("1 tablet + 2 tablets");
  });

  it("holds pass slots on the spring-forward day", () => {
    const early = [
      { id: MORNING, time: "02:30" },
      { id: EVENING, time: "20:00" },
    ];
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } });
    const result = runWith([m], [], new Date("2026-03-08T15:30:00Z"), early);
    expect(result.slots.map((s) => [s.time, s.at])).toEqual([["02:30", "2026-03-08T10:30:00.000Z"]]);
  });

  it("reads an old-shape schedule (times) as time slots", () => {
    const m = med({
      id: "a",
      schedule: normalizeSchedule({ type: "scheduled", times: ["20:00", "08:00"] }) ?? { type: "asNeeded" },
    });
    expect(states(runWith([m], [], plus(AM, 10)))).toEqual(["08:00 due", "20:00 upcoming"]);
  });

  it("warns before a second dose in a pass already given, even after the pass moved", () => {
    const due = runWith(
      [inPasses({ id: "a" })],
      [passDose("a", plus(AM, 5).toISOString(), MORNING, "08:00")],
      plus(AM, 125),
      passes("09:30", "20:00"),
    );
    expect(
      doseWarnings(
        due,
        { medicationId: "a", status: "given", passId: MORNING, scheduledFor: "09:30" },
        plus(AM, 125),
      ),
    ).toEqual([{ type: "alreadyGiven", time: "09:30", givenAt: plus(AM, 5).toISOString() }]);
  });
});

describe("doseWarnings", () => {
  const m = [med({ id: "a" })];

  it("warns before a second dose for a slot already given", () => {
    const due = run(m, [dose("a", plus(AM, 5).toISOString(), "given", "08:00")], plus(AM, 30));
    const now = plus(AM, 30);
    expect(doseWarnings(due, { medicationId: "a", status: "given", scheduledFor: "08:00" }, now)).toEqual([
      { type: "alreadyGiven", time: "08:00", givenAt: plus(AM, 5).toISOString() },
    ]);
    // With no slot named, the 8:00 slot is the only one near: the same warning.
    expect(doseWarnings(due, { medicationId: "a", status: "given" }, now)).toEqual([
      { type: "alreadyGiven", time: "08:00", givenAt: plus(AM, 5).toISOString() },
    ]);
    // Skipping or refusing can't double a dose; the 20:00 slot is still open.
    expect(doseWarnings(due, { medicationId: "a", status: "skipped", scheduledFor: "08:00" }, now)).toEqual(
      [],
    );
    expect(doseWarnings(due, { medicationId: "a", status: "given", scheduledFor: "20:00" }, now)).toEqual([]);
  });

  it("a dose naming no time after midnight is last night's: it warns once that is given", () => {
    const evening = [med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "20:00" }] } })];
    // 00:50 the next day; last night's 20:00 given at 20:05, or late at 23:30.
    const now = plus(PM, 290);
    const planned = { medicationId: "a", status: "given" } as const;
    for (const late of [5, 210]) {
      const givenAt = plus(PM, late).toISOString();
      const due = run(evening, [dose("a", givenAt, "given", "20:00")], now);
      expect(doseWarnings(due, planned, now)).toEqual([{ type: "alreadyGiven", time: "20:00", givenAt }]);
    }
    expect(doseWarnings(run(evening, [], now), planned, now)).toEqual([]);
    // Left open last night: that dose answers it, so another warns.
    const unnamed = [dose("a", plus(PM, 285).toISOString())];
    const answered = run(evening, unnamed, now);
    expect(answered.yesterday.map((s) => s.state)).toEqual(["given"]);
    expect(answered.slots.map((s) => s.state)).toEqual(["upcoming"]);
    expect(doseWarnings(answered, planned, now)).toMatchObject([{ type: "alreadyGiven", time: "20:00" }]);
    // Refused last night: a dose now is the first.
    const refused = run(evening, [dose("a", plus(PM, 5).toISOString(), "refused", "20:00")], now);
    expect(doseWarnings(refused, planned, now)).toEqual([]);
    // In the morning it's no longer last night's.
    const morning = plus(PM, 11 * 60);
    const before = run(evening, [dose("a", plus(PM, 5).toISOString(), "given", "20:00")], morning);
    expect(doseWarnings(before, planned, morning)).toEqual([]);
  });

  it("doesn't warn while an open slot is near, or for a skipped slot", () => {
    const open = run(m, [], plus(AM, 30));
    expect(doseWarnings(open, { medicationId: "a", status: "given" }, plus(AM, 30))).toEqual([]);
    const skipped = run(m, [dose("a", plus(AM, 5).toISOString(), "skipped", "08:00")], plus(AM, 30));
    expect(
      doseWarnings(skipped, { medicationId: "a", status: "given", scheduledFor: "08:00" }, plus(AM, 30)),
    ).toEqual([]);
  });

  it("warns past an as-needed maximum, in the last 24 hours only", () => {
    const prn = [med({ id: "p", schedule: { type: "asNeeded", maxPerDay: 2 } })];
    const doses = [dose("p", plus(AM, -60).toISOString()), dose("p", plus(AM, 0).toISOString())];
    const due = run(prn, doses, plus(AM, 30));
    expect(doseWarnings(due, { medicationId: "p", status: "given" }, plus(AM, 30))).toEqual([
      { type: "overMax", count: 2, max: 2 },
    ]);
    // More than 24 hours before them all: they don't count.
    expect(
      doseWarnings(
        due,
        { medicationId: "p", status: "given", occurredAt: "2026-11-17T20:00:00Z" },
        plus(AM, 30),
      ),
    ).toEqual([]);
    // One below the maximum: no warning.
    const under = run(prn, doses.slice(0, 1), plus(AM, 30));
    expect(doseWarnings(under, { medicationId: "p", status: "given" }, plus(AM, 30))).toEqual([]);
    // No maximum: never.
    const open = run([med({ id: "q", schedule: { type: "asNeeded" } })], [dose("q", AM)], plus(AM, 30));
    expect(doseWarnings(open, { medicationId: "q", status: "given" }, plus(AM, 30))).toEqual([]);
  });
});

describe("an as-needed least gap between doses", () => {
  // Times on 2026-11-19 in Los Angeles: `at(10)` is 10:00.
  const at = (hour: number, minutes = 0) => plus(AM, (hour - 8) * 60 + minutes);
  const iso = (hour: number, minutes = 0) => at(hour, minutes).toISOString();
  const gapped = (minMinutes: number, maxPerDay?: number) =>
    med({ id: "p", schedule: { type: "asNeeded", minMinutes, ...(maxPerDay ? { maxPerDay } : {}) } });
  const item = (due: ReturnType<typeof dueDoses>) => due.asNeeded[0]!;
  const warn = (due: ReturnType<typeof dueDoses>, now: Date, occurredAt?: string) =>
    doseWarnings(due, { medicationId: "p", status: "given", occurredAt: occurredAt ?? null }, now);
  const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
  /** A stored time as the Spanish words write it. */
  const es = (time: string) => clockText(time, SPANISH);

  it("allows the next dose the gap after the latest given one, then shows nothing", () => {
    const doses = [dose("p", iso(10))];
    const noon = item(run([gapped(240)], doses, at(12)));
    expect(noon.minMinutes).toBe(240);
    expect(noon.nextAt).toBe(iso(14));
    expect(noon.recentGivenAt).toEqual([iso(10)]);
    expect(item(run([gapped(240)], doses, at(14))).nextAt).toBeNull();
    // A day's gap: tomorrow at the same time.
    expect(item(run([gapped(1440)], doses, at(12))).nextAt).toBe(plus(AM, 26 * 60).toISOString());
  });

  it("counts a dose from yesterday", () => {
    // 23:00 on the 19th, read at 0:30 on the 20th: 3:00.
    const due = run([gapped(240)], [dose("p", iso(23))], at(24, 30));
    expect(item(due).nextAt).toBe(iso(27));
    expect(item(due).count).toBe(1);
  });

  it("counts a dose dated a little ahead (a clock that lags or runs fast), not one not given", () => {
    const now = at(12);
    expect(
      item(run([gapped(240)], [dose("p", plus(now.toISOString(), 1 / 3).toISOString())], now)).nextAt,
    ).toBe(plus(now.toISOString(), 240 + 1 / 3).toISOString());
    const doses = [
      dose("p", iso(12, 5)),
      dose("p", iso(11), "skipped"),
      dose("p", iso(11, 30), "refused"),
      dose("p", iso(10)),
    ];
    const due = run([gapped(240)], doses, now);
    expect(item(due).nextAt).toBe(iso(16, 5));
    // Every given one fed, in time order, compared as moments.
    expect(item(due).recentGivenAt).toEqual([iso(10), iso(12, 5)]);
  });

  it("without a gap: no next dose and no warning", () => {
    const due = run([med({ id: "p", schedule: { type: "asNeeded" } })], [dose("p", iso(10))], at(11));
    expect(item(due)).toMatchObject({ minMinutes: null, nextAt: null, recentGivenAt: [iso(10)] });
    expect(warn(due, at(11))).toEqual([]);
  });

  it("warns of a dose too soon, until exactly the gap has passed", () => {
    const doses = [dose("p", iso(10))];
    const soon = run([gapped(240)], doses, at(13, 59));
    expect(warn(soon, at(13, 59))).toEqual([{ type: "tooSoon", givenAt: iso(10), minMinutes: 240 }]);
    expect(warn(run([gapped(240)], doses, at(14)), at(14))).toEqual([]);
    // Skipping or refusing early is never a warning.
    expect(
      doseWarnings(soon, { medicationId: "p", status: "skipped" }, at(13, 59)).concat(
        doseWarnings(soon, { medicationId: "p", status: "refused" }, at(13, 59)),
      ),
    ).toEqual([]);
  });

  it("warns of a backdated dose too close to a later one", () => {
    const due = run([gapped(240)], [dose("p", iso(10))], at(15));
    expect(warn(due, at(15), iso(8))).toEqual([{ type: "tooSoon", givenAt: iso(10), minMinutes: 240 }]);
    expect(warn(due, at(15), iso(6))).toEqual([]);
  });

  it("names the nearest dose, the earlier on a tie", () => {
    const due = run([gapped(240)], [dose("p", iso(14)), dose("p", iso(10)), dose("p", iso(13))], at(15));
    expect(warn(due, at(15), iso(12, 45))).toEqual([{ type: "tooSoon", givenAt: iso(13), minMinutes: 240 }]);
    const tie = run([gapped(240)], [dose("p", iso(14)), dose("p", iso(10))], at(15));
    expect(warn(tie, at(15), iso(12))).toEqual([{ type: "tooSoon", givenAt: iso(10), minMinutes: 240 }]);
  });

  it("past the maximum and too soon: both, in that order", () => {
    const due = run([gapped(240, 1)], [dose("p", iso(10))], at(11));
    expect(warn(due, at(11))).toEqual([
      { type: "overMax", count: 1, max: 1 },
      { type: "tooSoon", givenAt: iso(10), minMinutes: 240 },
    ]);
  });

  it("at the maximum, the next dose is the later of the gap's end and the oldest dose turning 24 hours old", () => {
    const four = [6, 10, 14, 18].map((h) => dose("p", iso(h)));
    const due = run([gapped(240, 4)], four, at(18, 30));
    expect(item(due)).toMatchObject({ count: 4, left: 0, nextAt: iso(30) });
    expect(nextAllowedText(item(due), due)).toBe("Next dose from 6:00 tomorrow");
    // Below the maximum: the gap alone.
    expect(item(run([gapped(240, 5)], four, at(18, 30))).nextAt).toBe(iso(22));
    // The gap ends after the oldest is 24 hours old: the gap's end.
    const late = [2, 10, 14, 25].map((h) => dose("p", iso(h)));
    expect(item(run([gapped(240, 4)], late, at(25, 30)))).toMatchObject({ left: 0, nextAt: iso(29) });
    // Until the very moment the oldest is 24 hours old.
    expect(item(run([gapped(240, 4)], four, at(29, 59)))).toMatchObject({
      count: 4,
      left: 0,
      nextAt: iso(30),
    });
    expect(item(run([gapped(240, 4)], four, at(30)))).toMatchObject({ count: 3, left: 1, nextAt: null });
  });

  const maxed = (maxPerDay: number) => med({ id: "p", schedule: { type: "asNeeded", maxPerDay } });

  it("an evening's four hold back a fifth after midnight, until the first is 24 hours old", () => {
    const evening = [at(18), at(20), at(22), at(23, 30)].map((d) => dose("p", d.toISOString()));
    const now = at(24, 10);
    const due = run([maxed(4)], evening, now);
    expect(item(due)).toMatchObject({ count: 4, left: 0, nextAt: iso(42) });
    expect(nextAllowedText(item(due), due)).toBe("Next dose from 18:00");
    expect(warn(due, now)).toEqual([{ type: "overMax", count: 4, max: 4 }]);
    const free = run([maxed(4)], evening, at(42));
    expect(item(free)).toMatchObject({ count: 3, left: 1, nextAt: null });
    expect(warn(free, at(42))).toEqual([]);
  });

  it("past the maximum, the next dose waits until enough are 24 hours old, not only the oldest", () => {
    const five = [6, 10, 14, 18, 20].map((h) => dose("p", iso(h)));
    const due = run([maxed(4)], five, at(21));
    expect(item(due)).toMatchObject({ count: 5, left: 0, nextAt: iso(34) });
    expect(item(due).extra).toEqual([five[4]]);
    // The oldest gone, four are left: still no room.
    expect(item(run([maxed(4)], five, at(31)))).toMatchObject({ count: 4, left: 0, nextAt: iso(34) });
    expect(warn(run([maxed(4)], five, at(34)), at(34))).toEqual([]);
  });

  it("counts 24 hours, not a day, over the clock changes", () => {
    const only = (given: string, now: string) => {
      const due = run([maxed(1)], [dose("p", given)], new Date(now), NY);
      return [item(due).nextAt, nextAllowedText(item(due), due)];
    };
    // The clocks go back on 1 November: 0:30 EDT to 23:30 EST the same day.
    expect(only("2026-11-01T04:30:00Z", "2026-11-01T15:00:00Z")).toEqual([
      "2026-11-02T04:30:00.000Z",
      "Next dose from 23:30",
    ]);
    // They go forward on 8 March: 23:30 on Saturday to 0:30 on Monday, never "tomorrow".
    expect(only("2026-03-08T04:30:00Z", "2026-03-08T04:50:00Z")).toEqual([
      "2026-03-09T04:30:00.000Z",
      "Next dose from 0:30 on Monday",
    ]);
    expect(only("2026-03-08T04:30:00Z", "2026-03-08T15:00:00Z")[1]).toBe("Next dose from 0:30 tomorrow");
    const due = run([maxed(1)], [dose("p", "2026-03-08T04:30:00Z")], new Date("2026-03-08T04:50:00Z"), NY);
    expect(nextAllowedText(item(due), due, SPANISH)).toBe(`Próxima dosis desde: lunes, ${es("00:30")}`);
  });

  it("counts a dose from before yesterday began, on the day after the clocks go forward", () => {
    // 0:15 on Monday 9 March is under 24 hours after 23:30 on Saturday; Sunday had 23 hours.
    const now = new Date("2026-03-09T04:15:00Z");
    const early = dose("p", "2026-03-08T04:30:00.000Z");
    const read = (doses: DueDose[]) =>
      dueDoses({ medications: [maxed(1)], doses, lastAnswers: [early], now, timeZone: NY });
    expect(item(read([]))).toMatchObject({ count: 1, left: 0, nextAt: "2026-03-09T04:30:00.000Z" });
    expect(warn(read([]), now)).toEqual([{ type: "overMax", count: 1, max: 1 }]);
    // In both feeds, as while a screen's reads turn over: counted once.
    expect(item(read([early])).count).toBe(1);
  });

  it("checks a backdated dose against every 24 hours it falls in", () => {
    const max = [maxed(4)];
    const around = { type: "overMax", count: 4, max: 4, around: true } as const;
    // Four through yesterday: a fifth at 21:00 warns; at 8:00 today two are over 24 hours old.
    const yesterday = [-18, -14, -10, -6].map((h) => dose("p", iso(h)));
    const full = run(max, yesterday, at(8));
    expect(warn(full, at(8), iso(-3))).toEqual([around]);
    expect(warn(full, at(8))).toEqual([]);
    // Four after it, all within 24 hours of it.
    const morning = run(
      max,
      [1, 2, 3, 4].map((h) => dose("p", iso(h))),
      at(8),
    );
    expect(warn(morning, at(8), iso(-3))).toEqual([{ type: "overMax", count: 4, max: 4 }]);
    expect(warn(morning, at(30), iso(-20, -1))).toEqual([]);
    // Two before and two after.
    const both = run(
      max,
      [-20, -16, -4, -1].map((h) => dose("p", iso(h))),
      at(8),
    );
    expect(warn(both, at(8), iso(-10))).toEqual([around]);
    // No 24 hours holds more than three of these with it.
    const spread = run(
      max,
      [-20, -16, 6, 7].map((h) => dose("p", iso(h))),
      at(8),
    );
    expect(warn(spread, at(8), iso(-10))).toEqual([]);
  });

  it("matches a plain count of every 24 hours, over made-up histories", () => {
    // A small fixed generator, so a failure repeats.
    let seed = 7;
    const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    let held = 0;
    for (let round = 0; round < 400; round++) {
      const maxPerDay = 1 + next(4);
      const minutes = Array.from({ length: next(9) }, () => -next(60 * 60)).sort((a, b) => a - b);
      const doses = minutes.map((m) => dose("p", plus(AM, m).toISOString()));
      const breaks = (planned: number) => {
        const all = [...minutes, planned].sort((a, b) => a - b);
        return all.some((start) => {
          const inDay = all.filter((m) => m >= start && m < start + 1440);
          return start <= planned && planned < start + 1440 && inDay.length > maxPerDay;
        });
      };
      const due = run([maxed(maxPerDay)], doses, new Date(AM));
      const planned = -next(24 * 60);
      expect(warn(due, new Date(AM), plus(AM, planned).toISOString()).length > 0).toBe(breaks(planned));
      const { nextAt, left } = item(due);
      expect(left === 0).toBe(breaks(0));
      expect(nextAt !== null).toBe(left === 0);
      if (nextAt === null) continue;
      held++;
      const wait = (Date.parse(nextAt) - Date.parse(AM)) / MIN;
      expect([breaks(wait), breaks(wait - 1)]).toEqual([false, true]);
    }
    expect(held).toBeGreaterThan(100);
  });

  it("counts elapsed hours over a New York fall-back night", () => {
    // 0:30 EDT; the clocks go back at 2:00, so 4 hours on is 3:30 EST.
    const given = "2026-11-01T04:30:00.000Z";
    const now = new Date("2026-11-01T07:00:00Z"); // 2:00 EST
    const due = run([gapped(240)], [dose("p", given)], now, NY);
    expect(item(due).nextAt).toBe("2026-11-01T08:30:00.000Z");
    expect(nextAllowedText(item(due), due)).toBe("Next dose from 3:30");
    // 1:15 EST is 3¾ hours after: still too soon, though the clock says 45 minutes.
    expect(warn(due, now, "2026-11-01T06:15:00.000Z")).toEqual([
      { type: "tooSoon", givenAt: given, minMinutes: 240 },
    ]);
  });

  it("words the next dose, today and tomorrow, in English and Spanish", () => {
    const today = run([gapped(240)], [dose("p", iso(10))], at(12));
    expect(nextAllowedText(item(today), today)).toBe("Next dose from 14:00");
    expect(nextAllowedText(item(today), today, SPANISH)).toBe(`Próxima dosis desde: ${es("14:00")}`);
    const late = run([gapped(240)], [dose("p", iso(22))], at(23));
    expect(nextAllowedText(item(late), late)).toBe("Next dose from 2:00 tomorrow");
    expect(nextAllowedText(item(late), late, SPANISH)).toBe(`Próxima dosis desde: mañana, ${es("02:00")}`);
    const passed = run([gapped(240)], [dose("p", iso(10))], at(14));
    expect(nextAllowedText(item(passed), passed)).toBeNull();
  });

  it("words a dose too soon, one hour and several, in English and Spanish", () => {
    const hours = { type: "tooSoon", givenAt: iso(23), minMinutes: 240 } as const;
    const hour = { ...hours, minMinutes: 60 };
    expect(doseWarningText(hours, LA)).toBe("Given at 23:00. At least 4 hours between doses.");
    expect(doseWarningText(hour, LA)).toBe("Given at 23:00. At least 1 hour between doses.");
    expect(doseWarningText(hours, LA, SPANISH)).toBe(
      `Se dio (${es("23:00")}). Deben pasar al menos 4 horas entre dosis.`,
    );
    expect(doseWarningText(hour, LA, SPANISH)).toBe(
      `Se dio (${es("23:00")}). Debe pasar al menos 1 hora entre dosis.`,
    );
  });
});

describe("doseSlotsBetween (a range of days: visit prep's missed doses)", () => {
  const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d2001";
  const between = (
    medications: DueMedication[],
    doses: DueDose[],
    from: string,
    to: string,
    passes: { id: string; time: string }[] = [],
  ) => doseSlotsBetween({ medications, passes, doses, from, to, timeZone: LA });
  const tally = (slots: ReturnType<typeof doseSlotsBetween>) =>
    slots.reduce<Record<string, number>>((t, s) => ({ ...t, [s.state]: (t[s.state] ?? 0) + 1 }), {});

  it("expands every day's slots across the fall-back change, in the recipient's zone", () => {
    // Oct 31 to Nov 2: 8:00 is 15:00 UTC on PDT days and 16:00 on PST days.
    // To Nov 3, 0:30: Nov 2 is over, so its slots are missed.
    const slots = between([med({ id: "a" })], [], "2026-10-31T07:00:00Z", "2026-11-03T08:30:00Z");
    expect(slots.filter((s) => s.time === "08:00").map((s) => s.at)).toEqual([
      "2026-10-31T15:00:00.000Z",
      "2026-11-01T16:00:00.000Z",
      "2026-11-02T16:00:00.000Z",
    ]);
    expect(tally(slots)).toEqual({ missed: 6 });
  });

  it("holds on the spring-forward day: a skipped 2:30 moves on by the gap", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "02:30" }] } });
    const slots = between([m], [], "2026-03-07T08:00:00Z", "2026-03-09T07:00:00Z");
    expect(slots.map((s) => [s.day, s.at])).toEqual([
      ["2026-03-07", "2026-03-07T10:30:00.000Z"],
      ["2026-03-08", "2026-03-08T10:30:00.000Z"],
    ]);
  });

  it("answers slots as dueDoses does, missed only once the day is over, and leaves out slots outside the range", () => {
    const doses = [
      dose("a", "2026-11-17T16:05:00Z"), // Nov 17 8:00 given
      dose("a", "2026-11-17T04:10:00Z", "refused", "20:00"), // Nov 16 20:00 refused
      dose("a", "2026-11-18T16:00:00Z", "skipped", "08:00"), // Nov 18 8:00 skipped
    ];
    // From Nov 16 noon to Nov 19 9:00: Nov 16 20:00 … Nov 19 8:00.
    const slots = between([med({ id: "a" })], doses, "2026-11-16T20:00:00Z", "2026-11-19T17:00:00Z");
    expect(slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
      "2026-11-16 20:00 refused",
      "2026-11-17 08:00 given",
      "2026-11-17 20:00 missed",
      "2026-11-18 08:00 skipped",
      "2026-11-18 20:00 missed",
      "2026-11-19 08:00 overdue",
    ]);
    expect(missedDoseCounts(slots)).toMatchObject([{ missed: 2, skipped: 1, refused: 1, slots: 5 }]);
  });

  it("keeps a retimed pass's answered doses: they answer the pass's slot by its id", () => {
    // Given at 8:00 every day in the Morning pass, then Morning was moved to 9:30.
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } });
    const doses = ["2026-11-16", "2026-11-17", "2026-11-18"].map((day) => ({
      id: `d${++doseId}`,
      occurredAt: `${day}T16:00:00.000Z`,
      details: { medicationId: "a", status: "given" as const, scheduledFor: "08:00", passId: MORNING },
    }));
    const slots = between([m], doses, "2026-11-16T08:00:00Z", "2026-11-19T08:00:00Z", [
      { id: MORNING, time: "09:30" },
    ]);
    expect(slots.map((s) => `${s.time} ${s.state}`)).toEqual(["09:30 given", "09:30 given", "09:30 given"]);
    expect(missedDoseCounts(slots)).toEqual([]);
  });

  it("counts a stopped medication up to the day it stopped, and none before it was added or started", () => {
    const stopped = med({ id: "s", status: "discontinued", stoppedOn: "2026-11-18" });
    const added = med({ id: "n", createdAt: "2026-11-18T20:00:00.000Z" });
    const late = med({ id: "l", startedOn: "2026-11-18" });
    const gone = med({ id: "g", deletedAt: "2026-11-18T00:00:00.000Z" });
    const slots = between([stopped, added, late, gone], [], "2026-11-16T08:00:00Z", "2026-11-20T08:00:00Z");
    const days = (id: string) => [...new Set(slots.filter((s) => s.medication.id === id).map((s) => s.day))];
    expect(days("s")).toEqual(["2026-11-16", "2026-11-17"]);
    expect(days("n")).toEqual(["2026-11-18", "2026-11-19"]);
    expect(days("l")).toEqual(["2026-11-18", "2026-11-19"]);
    expect(days("g")).toEqual([]);
  });

  it("places a stop with no date by its entry: slots up to it, none after", () => {
    const m = med({ id: "a", status: "discontinued", stoppedOn: null });
    const entry = (change: string, occurredAt: string, before?: DueMedication["schedule"]) => ({
      id: `${change}-${occurredAt}`,
      occurredAt,
      details: { medicationId: "a", change, ...(before ? { before: { schedule: before } } : {}) },
    });
    // Nov 16 to 19, each entry at 10:00 in Los Angeles.
    const slotsWith = (...changes: ReturnType<typeof entry>[]) =>
      doseSlotsBetween({
        medications: [m],
        doses: [],
        changes,
        from: "2026-11-16T08:00:00Z",
        to: "2026-11-20T07:59:59Z",
        timeZone: LA,
      }).map((s) => `${s.day.slice(8)} ${s.time}`);
    const both = (day: number) => [`${day} 08:00`, `${day} 20:00`];

    const stopped = entry("stopped", "2026-11-18T18:00:00.000Z");
    expect(slotsWith(stopped)).toEqual([...both(16), ...both(17)]);
    // Stopped after the range: every day of it.
    expect(slotsWith(entry("stopped", "2026-11-25T18:00:00.000Z"))).toEqual([16, 17, 18, 19].flatMap(both));
    // Stopped, resumed, then stopped again.
    expect(
      slotsWith(
        entry("stopped", "2026-11-16T18:00:00.000Z"),
        entry("resumed", "2026-11-17T18:00:00.000Z"),
        entry("stopped", "2026-11-19T18:00:00.000Z"),
      ),
    ).toEqual(["17 20:00", ...both(18)]);
    // The evening slot added before the stop.
    const morning: DueMedication["schedule"] = { type: "scheduled", slots: [{ time: "08:00" }] };
    expect(slotsWith(entry("changed", "2026-11-17T18:00:00.000Z", morning), stopped)).toEqual([
      "16 08:00",
      ...both(17),
    ]);
  });

  it("reads each day through its own schedule: no misses before an added slot", () => {
    const m = med({
      id: "a",
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
    });
    const changes = [
      {
        id: "c1",
        occurredAt: "2026-11-18T18:00:00.000Z", // Nov 18, 10:00: the evening slot added
        details: {
          medicationId: "a",
          change: "changed",
          fields: ["schedule"],
          before: { schedule: { type: "scheduled", slots: [{ time: "08:00" }] } },
          after: { schedule: m.schedule },
        },
      },
    ];
    const doses = ["2026-11-16", "2026-11-17", "2026-11-18"].map((day) =>
      dose("a", `${day}T16:00:00.000Z`, "given", "08:00"),
    );
    const slots = doseSlotsBetween({
      medications: [m],
      doses,
      changes,
      from: "2026-11-16T08:00:00Z",
      to: "2026-11-19T08:00:00Z",
      timeZone: LA,
    });
    expect(slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
      "2026-11-16 08:00 given",
      "2026-11-17 08:00 given",
      "2026-11-18 08:00 given",
      "2026-11-18 20:00 missed",
    ]);
    expect(missedDoseCounts(slots)).toMatchObject([{ missed: 1, slots: 4 }]);
  });

  it("doses logged without a pass before a three-hour move still answer their slots, on the day it moved too", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } });
    const changes = [
      {
        id: "c1",
        occurredAt: "2026-11-18T18:00:00.000Z", // Nov 18, 10:00: Morning moved 08:00 to 11:00
        details: {
          change: "passMoved",
          passId: MORNING,
          passName: "Morning",
          beforeTime: "08:00",
          afterTime: "11:00",
          medicationIds: ["a"],
        },
      },
    ];
    const doses = ["2026-11-16", "2026-11-17", "2026-11-18"].map((day) =>
      dose("a", `${day}T16:00:00.000Z`, "given", "08:00"),
    );
    const slots = doseSlotsBetween({
      medications: [m],
      passes: [{ id: MORNING, time: "11:00" }],
      doses,
      changes,
      from: "2026-11-16T08:00:00Z",
      to: "2026-11-19T08:00:00Z",
      timeZone: LA,
    });
    expect(slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
      "2026-11-16 08:00 given",
      "2026-11-17 08:00 given",
      "2026-11-18 11:00 given",
    ]);
  });

  it("with no entries reads exactly as without them", () => {
    const m = med({ id: "a" });
    const input = {
      medications: [m],
      doses: [],
      from: "2026-11-16T08:00:00Z",
      to: "2026-11-19T08:00:00Z",
      timeZone: LA,
    };
    expect(doseSlotsBetween({ ...input, changes: [] })).toEqual(doseSlotsBetween(input));
  });

  it("a week with an interval change counts missed doses under each rule", () => {
    // Every 6 hours from due (02, 08, 14, 20 in Los Angeles) until 12:00 on the
    // 16th, then every 4 hours from then (00, 04, 08, 12, 16, 20).
    const HOUR = 60 * MIN;
    const six = {
      type: "interval" as const,
      everyMinutes: 360,
      from: "due" as const,
      startsAt: "2026-11-10T16:00:00.000Z",
    };
    const change = "2026-11-16T20:00:00.000Z";
    const four = { type: "interval" as const, everyMinutes: 240, from: "due" as const, startsAt: change };
    const from = "2026-11-13T08:00:00.000Z";
    const to = "2026-11-20T08:00:00.000Z";
    const label = (ms: number) => new Date(ms - 8 * HOUR).toISOString().slice(5, 16);
    const instances: number[] = [];
    for (let ms = Date.parse(from) + 2 * HOUR; ms < Date.parse(change); ms += 6 * HOUR) instances.push(ms);
    for (let ms = Date.parse(change); ms <= Date.parse(to); ms += 4 * HOUR) instances.push(ms);
    const missed = ["11-14T08:00", "11-15T20:00", "11-17T04:00", "11-18T16:00", "11-19T20:00"];
    const doses = instances
      .filter((ms) => !missed.includes(label(ms)) && ms < Date.parse(to))
      .map((ms) =>
        dose("iv", new Date(ms + 10 * MIN).toISOString(), label(ms) === "11-17T12:00" ? "skipped" : "given"),
      );
    const slots = doseSlotsBetween({
      medications: [med({ id: "iv", schedule: four })],
      doses,
      from,
      to,
      timeZone: LA,
      changes: [
        {
          id: "c1",
          occurredAt: change,
          details: {
            medicationId: "iv",
            change: "changed",
            fields: ["schedule"],
            before: { schedule: six },
            after: { schedule: four },
          },
        },
      ],
    });
    expect(slots.filter((s) => s.day === "2026-11-16").map((s) => s.time)).toEqual([
      "02:00",
      "08:00",
      "12:00",
      "16:00",
      "20:00",
    ]);
    expect(slots.filter((s) => s.state === "missed").map((s) => label(Date.parse(s.at)))).toEqual(missed);
    // 14 doses under the old rule, 21 under the new; the one due at the range's end doesn't count yet.
    expect(
      missedDoseCounts(slots).map(({ medication, ...counts }) => ({ id: medication.id, ...counts })),
    ).toEqual([{ id: "iv", missed: 5, skipped: 1, refused: 0, slots: 35 }]);
  });

  it("is empty for a range that ends before it starts", () => {
    expect(between([med({ id: "a" })], [], "2026-11-19T00:00:00Z", "2026-11-18T00:00:00Z")).toEqual([]);
  });
});

describe("a given dose replaces a skipped or refused answer for the same slot", () => {
  const m = [med({ id: "a" })];
  const every6 = (from: "due" | "given") => [
    med({ id: "a", schedule: { type: "interval", everyMinutes: 360, from, startsAt: AM } }),
  ];
  const at = (minutes: number, status: DueDose["details"]["status"], name: string | null = "08:00") =>
    dose("a", plus(AM, minutes).toISOString(), status, name);
  const plan = (scheduledFor: string | null) => ({
    medicationId: "a",
    status: "given" as const,
    scheduledFor,
  });

  it("reads given, and the next dose warns, named or not", () => {
    for (const status of ["refused", "skipped"] as const)
      for (const name of ["08:00", null]) {
        const given = at(35, "given", name);
        const before = run(m, [at(5, status, name)], plus(AM, 35));
        expect(doseWarnings(before, plan(name), plus(AM, 35))).toEqual([]);
        const due = run(m, [given, at(5, status, name)], plus(AM, 60));
        expect(due.slots.map((s) => [s.state, s.dose?.id, s.extra])).toEqual([
          ["given", given.id, []],
          ["upcoming", undefined, []],
        ]);
        expect(doseWarnings(due, plan(name), plus(AM, 60))).toEqual([
          { type: "alreadyGiven", time: "08:00", givenAt: given.occurredAt },
        ]);
      }
  });

  it("replaces it hours later when it names the slot", () => {
    expect(states(run(m, [at(5, "refused"), at(300, "given")], plus(AM, 310)))).toEqual([
      "08:00 given",
      "20:00 upcoming",
    ]);
  });

  it("keeps a given dose when a skip or refusal comes after it, and a second given one is extra", () => {
    expect(states(run(m, [at(5, "given"), at(10, "refused")], plus(AM, 20)))[0]).toBe("08:00 given");
    const second = at(60, "given");
    const due = run(m, [at(5, "refused"), at(35, "given"), second], plus(AM, 70));
    expect(due.slots[0]?.extra).toEqual([second]);
  });

  it("an unnamed dose answers a near open slot before it replaces a refusal, and warns by the nearest", () => {
    const close = [
      med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "09:00" }] } }),
    ];
    const one = run(close, [at(0, "refused"), at(20, "given", null)], plus(AM, 25));
    expect(states(one)).toEqual(["08:00 refused", "09:00 given"]);
    const both = run(close, [at(0, "given"), at(60, "refused", "09:00")], plus(AM, 65));
    expect(doseWarnings(both, plan(null), plus(AM, 65))).toEqual([]);
    expect(doseWarnings(both, plan(null), plus(AM, 10))).toEqual([
      { type: "alreadyGiven", time: "08:00", givenAt: AM },
    ]);
  });

  it("counts as given in a range", () => {
    const slots = doseSlotsBetween({
      medications: m,
      doses: [at(5, "refused"), at(35, "given")],
      from: AM,
      to: plus(AM, 60),
      timeZone: LA,
    });
    expect(missedDoseCounts(slots)).toEqual([]);
  });

  it("on an interval: the next is counted from the given dose, and an extra one warns", () => {
    for (const from of ["due", "given"] as const) {
      const given = at(60, "given", null);
      const due = run(every6(from), [at(0, "refused", null), given], plus(AM, 90));
      expect(states(due)).toEqual(["08:00 given", from === "due" ? "14:00 upcoming" : "15:00 upcoming"]);
      expect(due.slots[0]?.dose).toBe(given);
      expect(doseWarnings(due, plan(null), plus(AM, 90))).toEqual([
        { type: "alreadyGiven", time: "08:00", givenAt: given.occurredAt },
      ]);
    }
  });

  it("goes on from a given dose after a refusal when both are from before yesterday", () => {
    const [refused, given] = [at(-2880, "refused", null), at(-2820, "given", null)];
    const due = dueDoses({
      medications: [
        med({
          id: "a",
          schedule: { type: "interval", everyMinutes: 1440, from: "given", startsAt: refused.occurredAt },
        }),
      ],
      doses: [],
      lastAnswers: [refused, given],
      now: plus(AM, 0),
      timeZone: LA,
    });
    expect(due.slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual(["2026-11-18 09:00 overdue"]);
  });

  it("switched to an interval since, the replaced refusal doesn't answer its first dose", () => {
    const EVENING = "2026-11-19T04:00:00.000Z"; // 20:00 on the 18th
    const before = { type: "scheduled" as const, slots: [{ time: "20:00" }] };
    const schedule = {
      type: "interval" as const,
      everyMinutes: 720,
      from: "given" as const,
      startsAt: EVENING,
    };
    const due = dueDoses({
      medications: [med({ id: "a", schedule })],
      doses: [
        dose("a", plus(EVENING, 5).toISOString(), "refused", "20:00"),
        dose("a", plus(EVENING, 180).toISOString(), "given", "20:00"),
      ],
      lastAnswers: [],
      changes: [
        {
          id: "switch",
          occurredAt: plus(AM, -60).toISOString(),
          details: {
            medicationId: "a",
            change: "changed",
            before: { schedule: before },
            after: { schedule },
          },
        },
      ],
      now: plus(AM, 10),
      timeZone: LA,
    });
    const since = due.matched.filter((s) => s.day > "2026-11-17");
    expect(since.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
      "2026-11-18 20:00 given",
      "2026-11-18 20:00 overdue",
    ]);
  });

  describe("in a shared Med time's rounds", () => {
    const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d4001";
    const timing: PassTiming = { type: "interval", everyMinutes: 360, from: "given", startsAt: AM };
    const inPass = (id: string) => med({ id, schedule: { type: "scheduled", slots: [{ passId: PASS }] } });
    const read = (doses: DueDose[], minutes = 90, over: Partial<DueDosesInput> = {}) =>
      dueDoses({
        medications: [inPass("a"), inPass("b")],
        passes: [{ id: PASS, time: "08:00", timing }],
        doses,
        lastAnswers: [],
        now: plus(AM, minutes),
        timeZone: LA,
        ...over,
      });
    const rounds = (doses: DueDose[]) =>
      read(doses).slots.map((s) => `${s.medication.id} ${s.time} ${s.state}`);
    const refused = at(0, "refused", null);
    const given = at(60, "given", null);
    const b = (minutes: number, status: DueDose["details"]["status"] = "given") =>
      dose("b", plus(AM, minutes).toISOString(), status);
    const alreadyGiven = (due: ReturnType<typeof dueDoses>, minutes: number) =>
      doseWarnings(due, { medicationId: "a", status: "given" }, plus(AM, minutes)).map((w) => w.type);

    it("the next is an interval after the earliest given dose", () => {
      expect(rounds([refused, given])).toEqual([
        "a 08:00 given",
        "b 08:00 overdue",
        "a 15:00 upcoming",
        "b 15:00 upcoming",
      ]);
      expect(rounds([refused, b(10), given])).toEqual([
        "a 08:00 given",
        "b 08:00 given",
        "a 14:10 upcoming",
        "b 14:10 upcoming",
      ]);
    });

    it("another's refusal doesn't hold the next one back to it", () => {
      const due = read([refused, b(5, "refused"), at(230, "given", null)], 250);
      expect(due.slots.filter((s) => !s.dose).map((s) => `${s.medication.id} ${s.time}`)).toEqual([
        "a 17:50",
        "b 17:50",
      ]);
      expect(alreadyGiven(due, 250)).toEqual(["alreadyGiven"]);
    });

    it("a dose that reaches the next round answers that, though it names the refused one", () => {
      const late: DueDose = {
        ...at(330, "given"),
        details: { medicationId: "a", status: "given", scheduledFor: "08:00", passId: PASS },
      };
      const due = read([refused, b(10), late], 370);
      expect(due.slots.filter((s) => s.medication.id === "a").map((s) => `${s.time} ${s.state}`)).toEqual([
        "08:00 refused",
        "14:00 given",
        "19:30 upcoming",
      ]);
      expect(alreadyGiven(due, 370)).toEqual(["alreadyGiven"]);
    });

    it("a round answered before a medication joined stays closed to it", () => {
      const own = { type: "scheduled" as const, slots: [{ time: "08:00" }] };
      const due = read([refused, dose("c", plus(AM, 5).toISOString(), "given", "08:00"), given], 65, {
        medications: [inPass("a"), inPass("c")],
        changes: [
          {
            id: "joined",
            occurredAt: plus(AM, 30).toISOString(),
            details: {
              medicationId: "c",
              change: "changed",
              before: { schedule: own },
              after: { schedule: inPass("c").schedule },
            },
          },
        ],
      });
      expect(due.slots.filter((s) => s.medication.id === "c" && !s.dose).map((s) => s.time)).toEqual([
        "15:00",
      ]);
    });
  });
});

describe("a dose answers only its own slot on its own day", () => {
  const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d3001";
  const only = (time: string) => med({ id: "a", schedule: { type: "scheduled", slots: [{ time }] } });
  const inMorning = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: MORNING }] } });
  const passDose = (occurredAt: string): DueDose => ({
    id: `d${++doseId}`,
    occurredAt,
    details: { medicationId: "a", status: "given", scheduledFor: "08:00", passId: MORNING },
  });
  const given = (occurredAt: string, time: string) => dose("a", occurredAt, "given", time);
  const line = (s: { day: string; time: string; state: string }) => `${s.day} ${s.time} ${s.state}`;
  const range = (m: DueMedication, doses: DueDose[], from: string, to: string) =>
    doseSlotsBetween({ medications: [m], doses, from, to, timeZone: LA });

  it("two Given doses for one slot leave tomorrow's open; the earlier holds the slot", () => {
    const first = passDose("2026-11-18T16:05:00.000Z");
    const second = passDose("2026-11-18T16:20:00.000Z");
    const result = dueDoses({
      lastAnswers: [],
      medications: [inMorning],
      passes: [{ id: MORNING, time: "08:00" }],
      doses: [second, first],
      now: new Date("2026-11-19T16:10:00Z"), // 8:10 the next day
      timeZone: LA,
    });
    expect(result.yesterday.map((s) => [s.state, s.dose?.id])).toEqual([["given", first.id]]);
    expect(states(result)).toEqual(["08:00 due"]);
  });

  it("a 20:00 dose given at 07:00 answers today's slot, and yesterday's stays missed", () => {
    const result = run([only("20:00")], [given("2026-11-19T15:00:00Z", "20:00")], plus(AM, -50));
    expect(states(result)).toEqual(["20:00 given"]);
    expect(result.missed.map((s) => s.day)).toEqual(["2026-11-18"]);
  });

  it("a 23:30 dose at 00:10 answers last night while open, and nothing once last night is answered", () => {
    const now = new Date("2026-11-19T08:20:00Z"); // 0:20 on the 19th
    const late = "2026-11-19T08:10:00Z"; // 0:10
    const open = run([only("23:30")], [given(late, "23:30")], now);
    expect(open.yesterday.map((s) => s.state)).toEqual(["given"]);
    expect(states(open)).toEqual(["23:30 upcoming"]);

    const answered = run(
      [only("23:30")],
      [given("2026-11-19T07:40:00Z", "23:30"), given(late, "23:30")], // 23:40, then 0:10
      now,
    );
    expect(answered.yesterday.map((s) => [s.state, s.dose?.occurredAt])).toEqual([
      ["given", "2026-11-19T07:40:00Z"],
    ]);
    expect(states(answered)).toEqual(["23:30 upcoming"]);
  });

  it("a dose past midnight answers the night before, not the day shown as yesterday", () => {
    // 0:10 on the 18th answers the 17th's 23:30, which is off the screen.
    const result = run(
      [only("23:30")],
      [given("2026-11-18T08:10:00Z", "23:30")],
      new Date("2026-11-19T20:00:00Z"),
    );
    expect(result.missed.map((s) => s.day)).toEqual(["2026-11-18"]);
  });

  it("a dose just before midnight answers tomorrow's early slot, not today's", () => {
    const result = run(
      [only("00:30")],
      [given("2026-11-20T07:50:00Z", "00:30")], // 23:50 on the 19th
      new Date("2026-11-20T07:55:00Z"),
    );
    expect(states(result)).toEqual(["00:30 overdue"]);
  });

  describe("an evening dose given after midnight", () => {
    // 0:45 on the 19th, for the evening of the 18th.
    const NIGHT = "2026-11-19T08:45:00Z";
    const after = (minutes: number) => plus(NIGHT, minutes);
    const planned = { medicationId: "a", status: "given" as const, scheduledFor: "20:00" };
    const lines = (r: ReturnType<typeof dueDoses>) => [...r.yesterday, ...r.slots].map(line);
    const EVENING_GIVEN = ["2026-11-18 20:00 given", "2026-11-19 20:00 upcoming"];

    it("answers last night's slot, and tonight's stays open with no warning", () => {
      const result = run([only("20:00")], [given(NIGHT, "20:00")], after(5));
      expect(lines(result)).toEqual(EVENING_GIVEN);
      const tonight = run([only("20:00")], [given(NIGHT, "20:00")], new Date(PM));
      expect(lines(tonight)).toEqual(["2026-11-18 20:00 given", "2026-11-19 20:00 due"]);
      expect(doseWarnings(tonight, { ...planned, occurredAt: PM }, new Date(PM))).toEqual([]);
    });

    it("answers it in a Med time too", () => {
      const result = dueDoses({
        lastAnswers: [],
        medications: [inMorning],
        passes: [{ id: MORNING, time: "20:00" }],
        doses: [{ ...passDose(NIGHT), details: { ...planned, passId: MORNING } }],
        now: after(5),
        timeZone: LA,
      });
      expect(lines(result)).toEqual(EVENING_GIVEN);
    });

    it("warns when last night's was given already, and never answers tonight's", () => {
      const first = given("2026-11-19T04:05:00Z", "20:00"); // 20:05 on the 18th
      const before = run([only("20:00")], [first], new Date(NIGHT));
      const kinds = doseWarnings(before, { ...planned, occurredAt: NIGHT }, new Date(NIGHT));
      expect(kinds.map((w) => w.type)).toEqual(["alreadyGiven"]);
      const both = run([only("20:00")], [first, given(NIGHT, "20:00")], after(5));
      expect(lines(both)).toEqual(EVENING_GIVEN);
    });

    it("logged twice, either can be deleted", () => {
      const [first, second] = [given(NIGHT, "20:00"), given(after(1).toISOString(), "20:00")];
      for (const doses of [[first, second], [first], [second]])
        expect(lines(run([only("20:00")], doses, after(5)))).toEqual(EVENING_GIVEN);
    });

    it.each([
      ["23:00", ["2026-11-18 23:00 given", "2026-11-19 23:00 upcoming"]],
      ["00:00", ["2026-11-18 00:00 missed", "2026-11-19 00:00 given"]],
    ])("a %s slot is answered on its own night", (time, expected) => {
      expect(lines(run([only(time)], [given(NIGHT, time)], after(5)))).toEqual(expected);
    });

    it("naming no slot the medication has, it answers none", () => {
      const result = run([only("08:00")], [given(NIGHT, "20:00")], after(5));
      expect(lines(result)).toEqual(["2026-11-18 08:00 missed", "2026-11-19 08:00 upcoming"]);
    });

    it("of a medication added after midnight, it answers nothing tonight", () => {
      const added = { ...only("20:00"), createdAt: "2026-11-19T08:30:00.000Z" };
      const result = run([added], [given(NIGHT, "20:00")], after(5));
      expect(result.slots.map(line)).toEqual(["2026-11-19 20:00 upcoming"]);
    });

    it("is last night's until 16 hours before tonight's time, and today's from then", () => {
      const dayOf = (iso: string) =>
        run([only("20:00")], [given(iso, "20:00")], new Date("2026-11-19T18:00:00Z")).matched.find(
          (s) => s.dose,
        )?.day;
      expect(dayOf("2026-11-19T11:59:00Z")).toBe("2026-11-18"); // 3:59
      expect(dayOf("2026-11-19T12:00:00Z")).toBe("2026-11-19"); // 4:00
    });

    it("stays last night's in the past days' record", () => {
      const slots = range(
        only("20:00"),
        [given(NIGHT, "20:00")],
        "2026-11-18T08:00:00Z",
        "2026-11-20T08:00:00Z",
      );
      expect(slots.map(line)).toEqual(["2026-11-18 20:00 given", "2026-11-19 20:00 missed"]);
    });

    it.each([
      // Given at 00:05 for 00:00, moved to 22:00: still today's. Given at 00:45 for 20:00, moved to 16:00: still last night's.
      ["00:00", "2026-11-19T08:05:00Z", "22:00", "2026-11-19", "2026-11-20T06:05:00Z"],
      ["20:00", NIGHT, "16:00", "2026-11-18", "2026-11-20T00:05:00Z"],
    ])("a %s dose keeps its day when its Med time is moved later that day", (from, iso, to, day, now) => {
      const moved = passMoved(
        { time: from, timing: null },
        { id: MORNING, name: "Evening", time: to, timing: null },
        ["a"],
      );
      const result = dueDoses({
        lastAnswers: [],
        medications: [inMorning],
        passes: [{ id: MORNING, time: to }],
        doses: [{ ...passDose(iso), details: { ...planned, scheduledFor: from, passId: MORNING } }],
        changes: [{ id: "m", occurredAt: "2026-11-19T18:00:00.000Z", details: moved }],
        now: new Date(now),
        timeZone: LA,
      });
      expect(result.matched.filter((s) => s.dose).map((s) => s.day)).toEqual([day]);
      const kinds = doseWarnings(result, { ...planned, scheduledFor: to, passId: MORNING }, new Date(now));
      expect(kinds.map((w) => w.type)).toEqual(day === "2026-11-19" ? ["alreadyGiven"] : []);
    });

    it("stays last night's after the time is changed later that day", () => {
      const at = (time: string) => ({ type: "scheduled" as const, slots: [{ time }] });
      const result = dueDoses({
        lastAnswers: [],
        medications: [med({ id: "a", schedule: at("21:00") })],
        doses: [given(NIGHT, "20:00")],
        changes: [
          {
            id: "c",
            occurredAt: "2026-11-19T18:00:00.000Z",
            details: {
              medicationId: "a",
              change: "updated",
              before: { schedule: at("20:00") },
              after: { schedule: at("21:00") },
            },
          },
        ],
        now: new Date("2026-11-19T18:05:00Z"),
        timeZone: LA,
      });
      expect(lines(result)).toEqual(["2026-11-18 20:00 given", "2026-11-19 21:00 upcoming"]);
    });
  });

  it("an unnamed dose near midnight still answers the nearest open slot across the day line", () => {
    const result = run(
      [only("23:30")],
      [dose("a", "2026-11-19T08:10:00Z")],
      new Date("2026-11-19T08:20:00Z"),
    );
    expect(result.yesterday.map((s) => s.state)).toEqual(["given"]);
    expect(states(result)).toEqual(["23:30 upcoming"]);
  });

  it("keeps a dose in a pass moved by more than the window", () => {
    const result = dueDoses({
      lastAnswers: [],
      medications: [inMorning],
      passes: [{ id: MORNING, time: "12:00" }],
      doses: [passDose(plus(AM, 5).toISOString())],
      now: plus(AM, 250), // 12:10
      timeZone: LA,
    });
    expect(states(result)).toEqual(["12:00 given"]);
    expect(result.missed.map((s) => s.day)).toEqual(["2026-11-18"]);
  });

  it("holds on the spring-forward day", () => {
    // 07:00 PDT on Mar 8; yesterday's 20:00 was PST, today's is PDT.
    const result = run(
      [only("20:00")],
      [given("2026-03-08T14:00:00Z", "20:00")],
      new Date("2026-03-08T14:10:00Z"),
    );
    expect(result.slots.map((s) => [s.at, s.state])).toEqual([["2026-03-09T03:00:00.000Z", "given"]]);
    expect(result.missed.map((s) => s.at)).toEqual(["2026-03-08T04:00:00.000Z"]);
  });

  it("closes the same leaks over a range, and missedDoseCounts counts the real miss", () => {
    const doubled = range(
      only("08:00"),
      [given("2026-11-17T16:05:00Z", "08:00"), given("2026-11-17T16:20:00Z", "08:00")],
      "2026-11-17T08:00:00Z",
      "2026-11-19T08:00:00Z", // the end of the 18th
    );
    expect(doubled.map(line)).toEqual(["2026-11-17 08:00 given", "2026-11-18 08:00 missed"]);
    expect(missedDoseCounts(doubled)).toMatchObject([{ missed: 1, slots: 2 }]);

    const early = range(
      only("20:00"),
      [given("2026-11-18T15:00:00Z", "20:00")], // 07:00 on the 18th
      "2026-11-17T08:00:00Z",
      "2026-11-19T08:00:00Z",
    );
    expect(early.map(line)).toEqual(["2026-11-17 20:00 missed", "2026-11-18 20:00 given"]);

    const lateNight = range(
      only("23:30"),
      [given("2026-11-18T08:10:00Z", "23:30")], // 0:10 on the 18th
      "2026-11-17T08:00:00Z",
      "2026-11-19T08:00:00Z",
    );
    expect(lateNight.map(line)).toEqual(["2026-11-17 23:30 given", "2026-11-18 23:30 missed"]);

    const lateNightTwice = range(
      only("23:30"),
      [given("2026-11-18T07:40:00Z", "23:30"), given("2026-11-18T08:10:00Z", "23:30")], // 23:40, then 0:10
      "2026-11-17T08:00:00Z",
      "2026-11-19T08:00:00Z",
    );
    expect(lateNightTwice.map(line)).toEqual(["2026-11-17 23:30 given", "2026-11-18 23:30 missed"]);
    expect(missedDoseCounts(lateNightTwice)).toMatchObject([{ missed: 1, slots: 2 }]);
  });

  it("a dose answering a slot just before the range doesn't answer one inside it", () => {
    const slots = range(
      only("23:30"),
      [given("2026-11-18T08:10:00Z", "23:30")], // 0:10 on the 18th, for the 17th's 23:30
      "2026-11-18T08:00:00Z", // the 18th begins
      "2026-11-19T08:00:00Z",
    );
    expect(slots.map(line)).toEqual(["2026-11-18 23:30 missed"]);
  });

  describe("doseWarnings agrees with the matching", () => {
    const warned = (
      due: ReturnType<typeof dueDoses>,
      planned: Parameters<typeof doseWarnings>[1],
      now: Date,
    ) => doseWarnings(due, planned, now).some((w) => w.type === "alreadyGiven");

    it("for a time: warns only when the dose would answer nothing because its slot is given", () => {
      const now = new Date("2026-11-19T15:00:00Z"); // 07:00
      const planned = { medicationId: "a", status: "given" as const, scheduledFor: "20:00" };
      // Yesterday's 20:00 given, today's open: an early dose answers today's.
      const yesterdayGiven = run([only("20:00")], [given("2026-11-19T04:05:00Z", "20:00")], now);
      expect(warned(yesterdayGiven, planned, now)).toBe(false);
      // Today's already given early: the next would answer nothing.
      const todayGiven = run([only("20:00")], [given("2026-11-19T14:50:00Z", "20:00")], now);
      expect(warned(todayGiven, planned, now)).toBe(true);
      // A skipped slot blocks the dose but isn't a double dose.
      const skipped = run([only("20:00")], [dose("a", "2026-11-19T14:50:00Z", "skipped", "20:00")], now);
      expect(warned(skipped, planned, now)).toBe(false);
    });

    it("for a late-night slot: none while last night's is open, alreadyGiven once it's answered", () => {
      const now = new Date("2026-11-19T08:20:00Z"); // 0:20
      const planned = { medicationId: "a", status: "given" as const, scheduledFor: "23:30" };
      expect(warned(run([only("23:30")], [], now), planned, now)).toBe(false);
      const answered = run([only("23:30")], [given("2026-11-19T07:40:00Z", "23:30")], now);
      expect(doseWarnings(answered, planned, now)).toEqual([
        { type: "alreadyGiven", time: "23:30", givenAt: "2026-11-19T07:40:00Z" },
      ]);
    });

    it("for a pass: warns on the second dose, not on the next day's first", () => {
      const passes = [{ id: MORNING, time: "08:00" }];
      const planned = { medicationId: "a", status: "given" as const, passId: MORNING, scheduledFor: "08:00" };
      const at = (doses: DueDose[], now: Date) =>
        warned(
          dueDoses({ lastAnswers: [], medications: [inMorning], passes, doses, now, timeZone: LA }),
          planned,
          now,
        );
      const yesterday = passDose("2026-11-18T16:05:00.000Z");
      expect(at([yesterday], plus(AM, 10))).toBe(false);
      expect(at([yesterday, passDose(plus(AM, 5).toISOString())], plus(AM, 10))).toBe(true);
    });
  });
});

describe("dueDoses reads each day through the schedule history", () => {
  const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d5001";
  const timed = (...times: string[]) => ({
    type: "scheduled" as const,
    slots: times.map((time) => ({ time })),
  });
  const started = (medicationId: string, occurredAt: string) => ({
    id: `started-${medicationId}`,
    occurredAt,
    details: { medicationId, change: "started" },
  });
  const edited = (medicationId: string, occurredAt: string, before: string[], after: string[]) => ({
    id: `edited-${occurredAt}`,
    occurredAt,
    details: {
      medicationId,
      change: "changed",
      fields: ["schedule"],
      before: { schedule: timed(...before) },
      after: { schedule: timed(...after) },
    },
  });

  it("a medication added at 15:00 has no 08:00 slot today, and its 20:00 is upcoming", () => {
    const m = med({ id: "a", createdAt: "2026-11-19T23:00:00.000Z" });
    const result = dueDoses({
      lastAnswers: [],
      medications: [m],
      doses: [],
      changes: [started("a", "2026-11-19T23:00:00.000Z")],
      now: new Date("2026-11-19T23:30:00.000Z"),
      timeZone: LA,
    });
    expect(states(result)).toEqual(["20:00 upcoming"]);
  });

  it("a slot added today for a time already past isn't shown, and is tomorrow", () => {
    const m = med({ id: "a" });
    const changes = [edited("a", "2026-11-19T23:00:00.000Z", ["20:00"], ["08:00", "20:00"])];
    const today = dueDoses({
      lastAnswers: [],
      medications: [m],
      doses: [],
      changes,
      now: new Date("2026-11-19T23:30:00.000Z"),
      timeZone: LA,
    });
    expect(states(today)).toEqual(["20:00 upcoming"]);
    const tomorrow = dueDoses({
      lastAnswers: [],
      medications: [m],
      doses: [],
      changes,
      now: new Date("2026-11-20T16:10:00.000Z"),
      timeZone: LA,
    });
    expect(states(tomorrow)).toEqual(["08:00 due", "20:00 upcoming"]);
  });

  it("yesterday's missed list ignores a slot added today", () => {
    const result = dueDoses({
      lastAnswers: [],
      medications: [med({ id: "a" })],
      doses: [],
      changes: [edited("a", "2026-11-20T18:00:00.000Z", ["20:00"], ["08:00", "20:00"])],
      now: new Date("2026-11-20T19:00:00.000Z"),
      timeZone: LA,
    });
    expect(result.missed.map((s) => s.time)).toEqual(["20:00"]);
  });

  it("a pass moved today shows one slot, at the new time, still answered by the dose before the move", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: PASS }] } });
    const given: DueDose = {
      id: "before-move",
      occurredAt: "2026-11-19T16:05:00.000Z",
      details: { medicationId: "a", status: "given", scheduledFor: "08:00", passId: PASS },
    };
    const result = dueDoses({
      lastAnswers: [],
      medications: [m],
      passes: [{ id: PASS, time: "11:00" }],
      doses: [given],
      changes: [
        {
          id: "moved",
          occurredAt: "2026-11-19T18:00:00.000Z",
          details: {
            change: "passMoved",
            passId: PASS,
            passName: "Morning",
            beforeTime: "08:00",
            afterTime: "11:00",
            medicationIds: ["a"],
          },
        },
      ],
      now: new Date("2026-11-19T19:30:00.000Z"),
      timeZone: LA,
    });
    expect(states(result)).toEqual(["11:00 given"]);
    expect(result.slots[0]?.dose?.id).toBe("before-move");
  });

  it("without entries about a medication, the result is the old one", () => {
    const input = {
      medications: [med({ id: "a" })],
      doses: [dose("a", AM, "given", "08:00")],
      lastAnswers: [],
      now: plus(AM, 90),
      timeZone: LA,
    };
    const other = [started("someone-else", "2026-11-19T15:00:00.000Z")];
    expect(dueDoses({ ...input, changes: other })).toEqual(dueDoses(input));
  });

  describe("doseWarnings for a day before the schedule changed", () => {
    const YESTERDAY = "2026-11-18T16:00:00.000Z"; // 8:00
    const givenAt = plus(YESTERDAY, 5).toISOString();
    const now = new Date("2026-11-19T18:00:00.000Z");
    type Schedule = DueMedication["schedule"];
    const changedTo = (schedule: Schedule, before: Schedule = timed("08:00")) => ({
      medications: [med({ id: "a", schedule })],
      changes: [
        {
          id: "changed",
          occurredAt: "2026-11-19T17:00:00.000Z",
          details: {
            medicationId: "a",
            change: "changed",
            before: { schedule: before },
            after: { schedule },
          },
        },
      ],
    });
    const warningsAt = (
      over: Pick<DueDosesInput, "medications" | "changes" | "passes">,
      minutes = 30,
      doses = [dose("a", givenAt, "given", "08:00")],
    ) => {
      const due = dueDoses({ lastAnswers: [], doses, now, timeZone: LA, ...over });
      const occurredAt = plus(YESTERDAY, minutes).toISOString();
      const names = [{}, { scheduledFor: "08:00" }, { scheduledFor: "08:00", passId: PASS }];
      const [first, ...rest] = names.map((name) =>
        doseWarnings(due, { medicationId: "a", status: "given", occurredAt, ...name }, now),
      );
      for (const other of rest) expect(other).toEqual(first);
      return first;
    };
    const alreadyGiven = { type: "alreadyGiven", time: "08:00", givenAt };

    it("says nothing of a slot once it's unknown or as needed, and does while it has one", () => {
      expect(warningsAt(changedTo({ type: "unknown" }))).toEqual([]);
      expect(warningsAt(changedTo({ type: "asNeeded" }))).toEqual([]);
      expect(warningsAt(changedTo(timed("08:00", "20:00")))).toEqual([alreadyGiven]);
    });

    it("still warns an as-needed one over the maximum and too soon", () => {
      const prn = changedTo({ type: "asNeeded", maxPerDay: 1, minMinutes: 240 });
      const tooSoon = { type: "tooSoon", givenAt, minMinutes: 240 };
      expect(warningsAt(prn)).toEqual([{ type: "overMax", count: 1, max: 1, around: true }, tooSoon]);
      const today = dose("a", "2026-11-19T17:30:00.000Z");
      const due = dueDoses({ lastAnswers: [], doses: [today], now, timeZone: LA, ...prn });
      expect(doseWarnings(due, { medicationId: "a", status: "given" }, now)).toEqual([
        { type: "overMax", count: 1, max: 1 },
        { type: "tooSoon", givenAt: today.occurredAt, minMinutes: 240 },
      ]);
    });

    it("from an interval med time's round, says nothing once it's unknown or the med time is as needed", () => {
      const every4: PassTiming = { type: "interval", everyMinutes: 240, from: "due", startsAt: YESTERDAY };
      const pass = { id: PASS, time: "08:00", timing: every4 };
      const inPass: Schedule = { type: "scheduled", slots: [{ passId: PASS }] };
      const round = dose("a", givenAt, "given", "08:00");
      const doses = [{ ...round, details: { ...round.details, passId: PASS } }];
      const stays = { medications: [med({ id: "a", schedule: inPass })], passes: [pass] };
      expect(warningsAt(stays, 30, doses)).toEqual([alreadyGiven]);
      expect(warningsAt({ ...changedTo({ type: "unknown" }, inPass), passes: [pass] }, 30, doses)).toEqual(
        [],
      );
      const retimed = {
        medications: stays.medications,
        passes: [{ ...pass, timing: { type: "asNeeded" } as const }],
        changes: [passTimed(every4)],
      };
      expect(warningsAt(retimed, 30, doses)).toEqual([]);
    });

    it("still warns of a clock slot from before its med time became as needed: the dose names that slot", () => {
      const round = dose("a", givenAt, "given", "08:00");
      const retimed = {
        medications: [med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: PASS }] } })],
        passes: [{ id: PASS, time: "08:00", timing: { type: "asNeeded" } as const }],
        changes: [passTimed(null)],
      };
      expect(warningsAt(retimed, 30, [{ ...round, details: { ...round.details, passId: PASS } }])).toEqual([
        alreadyGiven,
      ]);
    });

    /** The med time made as needed today, from `beforeTiming`. */
    function passTimed(beforeTiming: PassTiming) {
      return {
        id: "retimed",
        occurredAt: "2026-11-19T17:00:00.000Z",
        details: {
          change: "passMoved",
          passId: PASS,
          beforeTime: "08:00",
          afterTime: "08:00",
          beforeTiming,
          afterTiming: { type: "asNeeded" },
          medicationIds: ["a"],
        },
      };
    }
  });

  describe("a schedule change across midnight (B-611)", () => {
    const change = edited("a", "2026-11-20T08:05:00.000Z", ["23:30"], ["00:30"]);
    const range = {
      from: "2026-11-19T20:00:00.000Z",
      to: "2026-11-20T14:00:00.000Z",
      timeZone: LA,
    };

    it("a 23:30 dose given at 00:10 answers last night, and today's 00:30 stays open", () => {
      const slots = doseSlotsBetween({
        ...range,
        medications: [med({ id: "a", schedule: timed("00:30") })],
        doses: [dose("a", "2026-11-20T08:10:00.000Z", "given", "23:30")],
        changes: [change],
      });
      expect(slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
        "2026-11-19 23:30 given",
        "2026-11-20 00:30 overdue",
      ]);
    });

    it("the same through a moved pass, from a device that hadn't seen the move", () => {
      const slots = doseSlotsBetween({
        ...range,
        medications: [med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: PASS }] } })],
        passes: [{ id: PASS, time: "00:30" }],
        doses: [
          {
            id: "stale",
            occurredAt: "2026-11-20T08:10:00.000Z",
            details: { medicationId: "a", status: "given", scheduledFor: "23:30", passId: PASS },
          },
        ],
        changes: [
          {
            id: "moved",
            occurredAt: "2026-11-20T08:05:00.000Z",
            details: {
              change: "passMoved",
              passId: PASS,
              passName: "Night",
              beforeTime: "23:30",
              afterTime: "00:30",
              medicationIds: ["a"],
            },
          },
        ],
      });
      expect(slots.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
        "2026-11-19 23:30 given",
        "2026-11-20 00:30 overdue",
      ]);
    });

    it("on Today too: last night isn't missed", () => {
      const result = dueDoses({
        lastAnswers: [],
        medications: [med({ id: "a", schedule: timed("00:30") })],
        doses: [dose("a", "2026-11-20T08:10:00.000Z", "given", "23:30")],
        changes: [change],
        now: new Date("2026-11-20T14:00:00.000Z"),
        timeZone: LA,
      });
      expect(result.missed).toEqual([]);
      expect(states(result)).toEqual(["00:30 overdue"]);
    });
  });
});

describe("dueDoses: interval medications", () => {
  const every = (hours: number, from: "due" | "given", startsAt: string): DueMedication["schedule"] => ({
    type: "interval",
    everyMinutes: hours * 60,
    from,
    startsAt,
  });
  const interval = (id: string, schedule: DueMedication["schedule"]) => med({ id, schedule });
  const runWith = (medications: DueMedication[], doses: DueDose[], now: Date, lastAnswers: DueDose[] = []) =>
    dueDoses({ medications, doses, lastAnswers, now, timeZone: LA });
  const rows = (slots: ReturnType<typeof dueDoses>["slots"]) =>
    slots.map((s) => `${s.medication.id} ${s.day} ${s.time} ${s.state}`);

  it("keeps an interval medication beside clock ones right, and out of as needed", () => {
    const result = runWith(
      [med({ id: "clock" }), interval("every4", every(4, "due", AM))],
      [dose("every4", plus(AM, 10).toISOString())],
      plus(AM, 30),
    );
    expect(rows(result.slots)).toEqual([
      "clock 2026-11-19 08:00 due",
      "every4 2026-11-19 08:00 given",
      "every4 2026-11-19 12:00 upcoming",
      "clock 2026-11-19 20:00 upcoming",
    ]);
    expect(result.slots.filter((s) => s.medication.id === "every4").every((s) => s.passId === null)).toBe(
      true,
    );
    expect(result.asNeeded).toEqual([]);
  });

  it("keeps a from-given dose overdue through midnight on Today, never missed", () => {
    // 20:00 on the 19th given; 22:00 due and never given; now 01:00 on the 20th.
    const result = runWith(
      [interval("every2", every(2, "given", PM))],
      [dose("every2", PM)],
      new Date("2026-11-20T09:00:00.000Z"),
    );
    expect(result.day).toBe("2026-11-20");
    expect(rows(result.slots)).toEqual(["every2 2026-11-19 22:00 overdue"]);
    expect(rows(result.yesterday)).toEqual(["every2 2026-11-19 20:00 given"]);
    expect(result.missed).toEqual([]);
  });

  it("lets a dose answer its instance within the window, and no further", () => {
    const within = runWith(
      [interval("every4", every(4, "due", AM))],
      [dose("every4", plus(AM, 100).toISOString())],
      plus(AM, 110),
    );
    expect(rows(within.slots)).toEqual(["every4 2026-11-19 08:00 given", "every4 2026-11-19 12:00 upcoming"]);
    // Every 6 hours reaches 2 hours: a dose 2.5 hours after 08:00 answers nothing.
    const beyond = runWith(
      [interval("every6", every(6, "due", AM))],
      [dose("every6", plus(AM, 150).toISOString())],
      plus(AM, 160),
    );
    expect(rows(beyond.slots)).toEqual([
      "every6 2026-11-19 08:00 overdue",
      "every6 2026-11-19 14:00 upcoming",
    ]);
  });

  it("warns of an extra dose, from due and from given, and not of the next one", () => {
    for (const from of ["due", "given"] as const) {
      const first = dose("iv", AM);
      const second = dose("iv", plus(AM, 20).toISOString());
      const now = plus(AM, 30);
      const result = runWith([interval("iv", every(4, from, AM))], [first, second], now);
      const given = result.slots.find((s) => s.dose?.id === first.id);
      expect(given?.extra).toEqual([second]);
      expect(doseWarnings(result, { medicationId: "iv", status: "given" }, now)).toEqual([
        { type: "alreadyGiven", time: "08:00", givenAt: AM },
      ]);
      // A window short of the next one, it's that one's dose.
      const later = plus(AM, 180);
      expect(
        doseWarnings(
          runWith([interval("iv", every(4, from, AM))], [first], later),
          { medicationId: "iv", status: "given" },
          later,
        ),
      ).toEqual([]);
    }
  });

  it("an extra dose before yesterday doesn't move an overdue from-given dose as the days move on", () => {
    // Every 6 hours from given, from 08:00 on the 17th: given then, an extra at 08:30, then nothing.
    const rule = every(6, "given", "2026-11-17T16:00:00.000Z");
    const answer = dose("iv", "2026-11-17T16:00:00.000Z");
    const extra = dose("iv", "2026-11-17T16:30:00.000Z");
    const overdue = (result: ReturnType<typeof dueDoses>) => result.slots.map((s) => `${s.at} ${s.state}`);
    // On the 18th the doses since yesterday hold both.
    const before = runWith([interval("iv", rule)], [answer, extra], new Date("2026-11-18T17:00:00.000Z"));
    expect(overdue(before)).toEqual(["2026-11-17T22:00:00.000Z overdue"]);
    // On the 19th both are older than yesterday: the last answers hold the run from the sure answer.
    const after = runWith([interval("iv", rule)], [], new Date("2026-11-19T17:00:00.000Z"), [answer, extra]);
    expect(overdue(after)).toEqual(["2026-11-17T22:00:00.000Z overdue"]);
  });

  it("a medication added with its first dose due 30 minutes before is due, and a dose answers it", () => {
    const added = "2026-11-19T16:30:12.345Z";
    const rule = every(4, "due", "2026-11-19T16:00:12.345Z");
    const m = { ...interval("m", rule), createdAt: added };
    const started = { id: "started", occurredAt: added, details: { medicationId: "m", change: "started" } };
    const now = new Date("2026-11-19T16:31:00.000Z");
    const run = (doses: DueDose[]) =>
      dueDoses({ medications: [m], doses, lastAnswers: [], changes: [started], now, timeZone: LA });
    expect(rows(run([]).slots)).toEqual(["m 2026-11-19 08:00 due", "m 2026-11-19 12:00 upcoming"]);
    expect(rows(run([dose("m", "2026-11-19T16:30:30.000Z")]).slots)).toEqual([
      "m 2026-11-19 08:00 given",
      "m 2026-11-19 12:00 upcoming",
    ]);
  });

  it("after a switch from clock slots to an interval today, yesterday's clock doses stay", () => {
    const rule = every(6, "due", "2026-11-19T20:00:00.000Z");
    const switched = {
      id: "switch",
      occurredAt: "2026-11-19T18:00:00.000Z",
      details: {
        medicationId: "m",
        change: "changed",
        fields: ["schedule"],
        before: { schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] } },
        after: { schedule: rule },
      },
    };
    const given = dose("m", "2026-11-18T16:05:00.000Z");
    const result = dueDoses({
      medications: [interval("m", rule)],
      doses: [given],
      lastAnswers: [],
      changes: [switched],
      now: new Date("2026-11-19T21:00:00.000Z"),
      timeZone: LA,
    });
    expect(rows(result.yesterday)).toEqual(["m 2026-11-18 08:00 given", "m 2026-11-18 20:00 missed"]);
    expect(result.yesterday[0]!.dose).toBe(given);
    expect(rows(result.missed)).toEqual(["m 2026-11-18 20:00 missed"]);
    expect(rows(result.slots)).toEqual(["m 2026-11-19 12:00 overdue", "m 2026-11-19 18:00 upcoming"]);
  });

  it("returns the next instance past midnight once today's are done, from due and from given", () => {
    // Every 6 hours from 04:00 on the 19th: 04:00, 10:00, 16:00 and 22:00 given, now 22:30.
    const start = plus(AM, -240).toISOString();
    for (const from of ["due", "given"] as const) {
      const given = [0, 360, 720, 1080].map((m) => dose("iv", plus(start, m).toISOString()));
      const result = runWith([interval("iv", every(6, from, start))], given, plus(start, 1110));
      expect(rows(result.tomorrow)).toEqual(["iv 2026-11-20 04:00 upcoming"]);
      expect(result.slots.every((s) => s.day === "2026-11-19" && s.state === "given")).toBe(true);
    }
  });

  it("returns no next dose ahead while one is still to come today, nor for clock slots", () => {
    const start = plus(AM, -240).toISOString();
    const result = runWith(
      [interval("iv", every(6, "due", start)), med({ id: "clock" })],
      [dose("iv", start)],
      plus(AM, 30),
    );
    expect(rows(result.slots).filter((r) => r.startsWith("iv"))).toContain("iv 2026-11-19 10:00 upcoming");
    expect(result.tomorrow).toEqual([]);
    expect(run([med({ id: "clock" })], [], plus(PM, 120)).tomorrow).toEqual([]);
  });

  it("counts an instance due inside a range and answered just before it", () => {
    // Every 4 hours from due, from 00:30 on the 19th; the 00:30 dose given at 23:50 the night before.
    const start = "2026-11-19T08:30:00.000Z";
    const early = dose("iv", "2026-11-19T07:50:00.000Z");
    const between = doseSlotsBetween({
      medications: [interval("iv", every(4, "due", start))],
      doses: [early],
      from: "2026-11-19T08:00:00.000Z",
      to: "2026-11-19T17:00:00.000Z",
      timeZone: LA,
    });
    expect(between.map((s) => `${s.day} ${s.time} ${s.state}`)).toEqual([
      "2026-11-19 00:30 given",
      "2026-11-19 04:30 missed",
      "2026-11-19 08:30 due",
    ]);
    expect(between[0]!.dose).toBe(early);
    expect(missedDoseCounts(between)).toMatchObject([{ missed: 1, slots: 2 }]);
    // Yesterday keeps it too: due at 00:30 yesterday, given late the night before (a last answer).
    const result = runWith(
      [interval("iv", every(4, "due", start))],
      [],
      new Date("2026-11-20T18:00:00.000Z"),
      [early],
    );
    expect(rows(result.yesterday)[0]).toBe("iv 2026-11-19 00:30 given");
  });

  it("goes on from the latest answer older than yesterday, from given", () => {
    const rule = every(24, "given", "2026-11-10T16:00:00.000Z");
    const now = plus(AM, 60);
    // Given at 09:00 on the 17th: the next was due 09:00 on the 18th, and is overdue still.
    const last = dose("daily", "2026-11-17T17:00:00.000Z");
    expect(rows(runWith([interval("daily", rule)], [], now, [last]).slots)).toEqual([
      "daily 2026-11-18 09:00 overdue",
    ]);
    // Without it, the first dose is still to give.
    expect(rows(runWith([interval("daily", rule)], [], now).slots)).toEqual([
      "daily 2026-11-10 08:00 overdue",
    ]);
    // One from since yesterday began isn't a last answer: the doses say that.
    const recent = dose("daily", "2026-11-18T17:00:00.000Z");
    expect(rows(runWith([interval("daily", rule)], [], now, [recent]).slots)).toEqual([
      "daily 2026-11-10 08:00 overdue",
    ]);
  });
});

describe("dueDoses: an interval medication stopped and restarted", () => {
  const PASS = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d5001";
  const at = (minutes: number) => plus(AM, minutes);
  const iso = (minutes: number) => at(minutes).toISOString();
  const everyEight = {
    type: "interval" as const,
    everyMinutes: 480,
    from: "given" as const,
    startsAt: "2026-11-10T16:00:00.000Z",
  };
  const given = (id: string, minutes: number, status: DueDose["details"]["status"] = "given") =>
    dose(id, iso(minutes), status);
  /** Every 8 hours from given since the 10th, stopped and restarted at these minutes after 08:00. */
  const restarted = (
    doses: DueDose[],
    {
      stop,
      restart,
      now,
      ids = ["a"],
      shared = false,
    }: {
      stop: number;
      /** Per id, or one for all. */
      restart: number | number[];
      now: number;
      ids?: string[];
      shared?: boolean;
    },
  ) => {
    const from = Date.parse("2026-11-18T08:00:00Z");
    const isRecent = (d: DueDose) => Date.parse(d.occurredAt) >= from;
    return dueDoses({
      medications: ids.map((id) =>
        med({ id, schedule: shared ? { type: "scheduled", slots: [{ passId: PASS }] } : everyEight }),
      ),
      passes: shared ? [{ id: PASS, time: "08:00", timing: everyEight }] : [],
      doses: doses.filter(isRecent),
      lastAnswers: doses.filter((d) => !isRecent(d)),
      changes: ids.flatMap((medicationId, i) => [
        { id: `s${i}`, occurredAt: iso(stop), details: { medicationId, change: "stopped" } },
        {
          id: `r${i}`,
          occurredAt: iso(Array.isArray(restart) ? restart[i]! : restart),
          details: { medicationId, change: "resumed" },
        },
      ]),
      now: at(now),
      timeZone: LA,
    });
  };
  const open = (due: ReturnType<typeof dueDoses>, id = "a") =>
    [...due.slots, ...due.tomorrow]
      .filter((s) => s.medication.id === id && !s.dose)
      .map((s) => `${s.time} ${s.state}`);
  const warnings = (due: ReturnType<typeof dueDoses>, minutes: number, id = "a") =>
    doseWarnings(due, { medicationId: id, status: "given" }, at(minutes)).map((w) => w.type);
  const mistake = { stop: 60, restart: 61, now: 65 };

  it("after a mistaken stop the next is still an interval after the last dose, and an early one warns", () => {
    const due = restarted([given("a", 0)], { ...mistake });
    expect(open(due)).toEqual(["16:00 upcoming"]);
    expect(warnings(due, 65)).toEqual(["alreadyGiven"]);
    // A window short of it, it's the next one's dose.
    expect(warnings(due, 360)).toEqual([]);
  });

  it("goes on from a refused answer, a late dose and one given while stopped, not from an extra one", () => {
    expect(open(restarted([given("a", 0, "refused")], mistake))).toEqual(["16:00 upcoming"]);
    expect(open(restarted([given("a", -480), given("a", 50)], mistake))).toEqual(["16:50 upcoming"]);
    expect(open(restarted([given("a", 0), given("a", 30)], mistake))).toEqual(["16:00 upcoming"]);
    expect(open(restarted([given("a", -420), given("a", 70)], { stop: 60, restart: 80, now: 85 }))).toEqual([
      "17:10 upcoming",
    ]);
  });

  it("is still due when the next came while it was stopped, and due at once after a pause of days", () => {
    const passed = { stop: 60, restart: 180, now: 185 };
    expect(open(restarted([given("a", -360)], passed))).toEqual(["10:00 overdue"]);
    const paused = { stop: -5 * 1440, restart: 60, now: 65 };
    expect(open(restarted([given("a", -5 * 1440 - 30)], paused))).toEqual(["09:00 due"]);
    expect(open(restarted([], paused))).toEqual(["09:00 due"]);
  });

  it("a stop of the whole interval starts it again; one a minute shorter doesn't", () => {
    const overnight = [given("a", 0)];
    expect(open(restarted(overnight, { stop: 60, restart: 540, now: 545 }))).toEqual(["17:00 due"]);
    expect(open(restarted(overnight, { stop: 60, restart: 539, now: 545 }))).toEqual(["16:00 overdue"]);
  });

  it("back on its own interval after clock times and a short stop, it starts again at once", () => {
    const clock: DueMedication["schedule"] = { type: "scheduled", slots: [{ time: "20:00" }] };
    const change = (minutes: number, kind: string, before?: unknown, after?: unknown) => ({
      id: `k${minutes}`,
      occurredAt: iso(minutes),
      details: {
        medicationId: "a",
        change: kind,
        ...(before ? { before: { schedule: before }, after: { schedule: after } } : {}),
      },
    });
    const due = dueDoses({
      medications: [med({ id: "a", schedule: everyEight })],
      doses: [given("a", 0)],
      lastAnswers: [],
      changes: [
        change(30, "updated", everyEight, clock),
        change(60, "stopped"),
        change(120, "resumed", clock, everyEight),
      ] as DueDosesInput["changes"],
      now: at(125),
      timeZone: LA,
    });
    expect(open(due)).toEqual(["10:00 due"]);
  });

  it("a stop after another schedule in between isn't a short stop of the first", () => {
    // In the Med time, given 08:00; its own interval from 09:00, given 09:30; stopped 10:00, back in it 11:00.
    const inPass: DueMedication["schedule"] = { type: "scheduled", slots: [{ passId: PASS }] };
    const own = { ...everyEight, everyMinutes: 360, startsAt: iso(60) };
    const change = (
      minutes: number,
      kind: string,
      before?: DueMedication["schedule"],
      after?: DueMedication["schedule"],
    ) => ({
      id: `c${minutes}`,
      occurredAt: iso(minutes),
      details: {
        medicationId: "a",
        change: kind,
        ...(before && { before: { schedule: before }, after: { schedule: after } }),
      },
    });
    const due = dueDoses({
      medications: [med({ id: "a", schedule: inPass })],
      passes: [{ id: PASS, time: "08:00", timing: everyEight }],
      doses: [given("a", 0), given("a", 90)],
      lastAnswers: [],
      changes: [
        change(60, "updated", inPass, own),
        change(120, "stopped"),
        change(180, "resumed", own, inPass),
      ],
      now: at(185),
      timeZone: LA,
    });
    expect(due.matched.flatMap((s) => [s.dose, ...s.extra].map((d) => d?.id)).filter(Boolean)).toHaveLength(
      2,
    );
    // Back in a shared Med time, its rounds start again at the restart.
    expect(open(due)).toContain("11:00 due");
  });

  it("one overdue at a mistaken stop is still overdue after it, not due anew", () => {
    expect(open(restarted([given("a", -540)], { ...mistake }))).toEqual(["07:00 overdue"]);
  });

  it("a dose given after the restart answers, moves the next and warns, after a refusal too", () => {
    for (const status of ["given", "refused", "skipped"] as const) {
      const due = restarted([given("a", -480), given("a", 0, status), given("a", 65)], {
        ...mistake,
        now: 90,
      });
      expect(open(due)).toEqual([status === "given" ? "16:00 upcoming" : "17:05 upcoming"]);
      expect(due.slots.flatMap((s) => (s.time === "08:00" ? [s.state] : []))).toEqual(["given"]);
      expect(warnings(due, 90)).toEqual(["alreadyGiven"]);
    }
  });

  it("started today: its given dose is there once after a mistaken stop", () => {
    const due = dueDoses({
      medications: [med({ id: "a", schedule: { ...everyEight, startsAt: AM } })],
      doses: [given("a", 0)],
      lastAnswers: [],
      changes: [
        { id: "s", occurredAt: iso(60), details: { medicationId: "a", change: "stopped" } },
        { id: "r", occurredAt: iso(61), details: { medicationId: "a", change: "resumed" } },
      ],
      now: at(65),
      timeZone: LA,
    });
    expect(states(due)).toEqual(["08:00 given", "16:00 upcoming"]);
  });

  it("counted from due and started today: its given dose is there once after a mistaken stop", () => {
    const due = dueDoses({
      medications: [med({ id: "a", schedule: { ...everyEight, from: "due", startsAt: AM } })],
      doses: [given("a", 0)],
      lastAnswers: [],
      changes: [
        { id: "s", occurredAt: iso(60), details: { medicationId: "a", change: "stopped" } },
        { id: "r", occurredAt: iso(61), details: { medicationId: "a", change: "resumed" } },
      ],
      now: at(65),
      timeZone: LA,
    });
    expect(states(due)).toEqual(["08:00 given", "16:00 upcoming"]);
  });

  it("restarted on its own after a shared Med time, it starts again at once, its last dose there once", () => {
    const inPass: DueMedication["schedule"] = { type: "scheduled", slots: [{ passId: PASS }] };
    const own = { ...everyEight, everyMinutes: 360 };
    const due = dueDoses({
      medications: [med({ id: "a", schedule: own })],
      passes: [{ id: PASS, time: "08:00", timing: everyEight }],
      doses: [given("a", -480), given("a", 0)],
      lastAnswers: [],
      changes: [
        { id: "s", occurredAt: iso(60), details: { medicationId: "a", change: "stopped" } },
        {
          id: "r",
          occurredAt: iso(120),
          details: {
            medicationId: "a",
            change: "resumed",
            before: { schedule: inPass },
            after: { schedule: own },
          },
        },
      ],
      now: at(125),
      timeZone: LA,
    });
    expect(due.slots.filter((s) => s.time === "08:00").map((s) => s.state)).toEqual(["given"]);
    expect(open(due)).toEqual(["10:00 due"]);
  });

  describe("in a shared Med time, a restart still starts again at once", () => {
    it("after a mistaken stop and after a pause of days", () => {
      expect(open(restarted([given("a", 0)], { ...mistake, shared: true }))).toEqual(["09:01 due"]);
      const paused = { stop: -2 * 1440, restart: 60, now: 65, shared: true };
      expect(open(restarted([given("a", 0)], paused))).toEqual(["09:00 due"]);
    });

    it("and never moves the rounds or drops the warning of one that never stopped", () => {
      // b, never stopped: 02:00, then late at 17:00. a, stopped for days: 12:00 while stopped, back at 18:00.
      const doses = [given("b", -360), given("a", 240), given("b", 540)];
      const back = { id: "r", occurredAt: iso(600), details: { medicationId: "a", change: "resumed" } };
      const read = (changes: DueDosesInput["changes"]) =>
        dueDoses({
          medications: ["a", "b"].map((id) =>
            med({
              id,
              schedule: { type: "scheduled", slots: [{ passId: PASS }] },
              status: id === "a" && !changes?.includes(back) ? "discontinued" : "current",
            }),
          ),
          passes: [{ id: PASS, time: "08:00", timing: everyEight }],
          doses,
          lastAnswers: [],
          changes,
          now: at(606),
          timeZone: LA,
        });
      const stopped = {
        id: "s",
        occurredAt: iso(-4 * 1440),
        details: { medicationId: "a", change: "stopped" },
      };
      for (const changes of [[stopped], [stopped, back]]) {
        const due = read(changes);
        const next = due.tomorrow.filter((s) => s.medication.id === "b").map((s) => `${s.day} ${s.time}`);
        expect(next).toEqual(["2026-11-20 01:00"]);
        expect(warnings(due, 606, "b")).toEqual(["alreadyGiven"]);
      }
    });
  });
});

describe("dueDoses: interval med times", () => {
  const P = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1004";
  const CLOCK = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d1001";
  const every = (hours: number, from: "due" | "given", startsAt: string): NonNullable<PassTiming> => ({
    type: "interval",
    everyMinutes: hours * 60,
    from,
    startsAt,
  });
  const pass = (timing: PassTiming, time = "08:00") => ({
    id: P,
    name: "Comfort",
    time,
    timing,
    sortOrder: 0,
  });
  const inPass = (id: string, over: Partial<DueMedication> = {}) =>
    med({ id, schedule: { type: "scheduled", slots: [{ passId: P }] }, ...over });
  // 10:00 on the 19th in Los Angeles.
  const TEN = "2026-11-19T18:00:00.000Z";
  const at = (minutes: number) => plus(TEN, minutes).toISOString();
  const named = (
    id: string,
    occurredAt: string,
    time: string,
    status: DueDose["details"]["status"] = "given",
  ): DueDose => {
    const d = dose(id, occurredAt, status, time);
    return { ...d, details: { ...d.details, passId: P } };
  };
  const today = (over: Partial<DueDosesInput> & { now: Date }) =>
    dueDoses({
      medications: [inPass("a"), inPass("b")],
      passes: [pass(every(4, "given", TEN))],
      doses: [],
      lastAnswers: [],
      timeZone: LA,
      ...over,
    });
  const rows = (slots: ReturnType<typeof dueDoses>["slots"]) =>
    slots.map((s) => `${s.medication.id} ${s.day.slice(8)} ${s.time} ${s.state}`);

  it("from given: two doses answer one round, the next an interval after the earliest", () => {
    const doses = [named("a", at(5), "10:00"), named("b", at(20), "10:00")];
    const result = today({ doses, now: plus(TEN, 30) });
    expect(rows(result.slots)).toEqual([
      "a 19 10:00 given",
      "b 19 10:00 given",
      "a 19 14:05 upcoming",
      "b 19 14:05 upcoming",
    ]);
    // The same without names, and one refused: the earliest answer counts, whatever it was.
    const bare = [dose("a", at(5), "refused"), dose("b", at(20))];
    expect(rows(today({ doses: bare, now: plus(TEN, 30) }).slots)).toEqual([
      "a 19 10:00 refused",
      "b 19 10:00 given",
      "a 19 14:05 upcoming",
      "b 19 14:05 upcoming",
    ]);
  });

  it("from given: the one not given stays open until the next round is due, then is missed", () => {
    const doses = [named("a", at(5), "10:00")];
    expect(rows(today({ doses, now: plus(TEN, 70) }).slots)).toContain("b 19 10:00 overdue");
    const later = today({ doses, now: plus(TEN, 250) });
    expect(rows(later.slots)).toEqual(["a 19 10:00 given", "a 19 14:05 due", "b 19 14:05 due"]);
    expect(rows(later.matched)).toContain("b 19 10:00 missed");
    // A late tap on the 10:00 row, in reach of 14:05, is still the 10:00's and moves nothing.
    const late = today({ doses: [...doses, named("b", at(150), "10:00")], now: plus(TEN, 160) });
    expect(rows(late.slots)).toEqual([
      "a 19 10:00 given",
      "b 19 10:00 given",
      "a 19 14:05 upcoming",
      "b 19 14:05 upcoming",
    ]);
  });

  it("from given: goes on from the last answers, a stopped medication's too", () => {
    const now = plus(TEN, 24 * 60 * 2);
    const b = named("b", at(20), "10:00");
    const a = named("a", at(5), "10:00");
    const overdue = ["a 19 14:05 overdue", "b 19 14:05 overdue"];
    expect(rows(today({ lastAnswers: [b, a], now }).slots)).toEqual(overdue);
    const stopped = [inPass("a", { status: "discontinued", stoppedOn: "2026-11-21" }), inPass("b")];
    expect(rows(today({ medications: stopped, lastAnswers: [b, a], now }).slots)).toEqual([
      "b 19 14:05 overdue",
    ]);
  });

  it("a stopped medication with no stop date or entry changes nothing due, and has no slots", () => {
    const now = plus(TEN, 70);
    const doses = [named("a", at(5), "10:00"), dose("old", at(-60)), dose("old", at(30))];
    const others = [inPass("a"), inPass("b"), med({ id: "c" })];
    const without = today({ medications: others, doses, now });
    const schedules: DueMedication["schedule"][] = [
      { type: "scheduled", slots: [{ time: "08:00" }] },
      { type: "interval", everyMinutes: 240, from: "due", startsAt: TEN },
      { type: "scheduled", slots: [{ passId: P }] },
    ];
    for (const schedule of schedules) {
      const old = med({ id: "old", status: "completed", createdAt: "2025-01-01T00:00:00.000Z", schedule });
      expect(today({ medications: [...others, old], doses, now })).toEqual(without);
      const range = { passes: [pass(every(4, "given", TEN))], doses, from: at(-2880), to: now, timeZone: LA };
      const between = doseSlotsBetween({ ...range, medications: [...others, old] });
      expect(between).toEqual(doseSlotsBetween({ ...range, medications: others }));
    }
  });

  it("from given: a medication stopped with no date still anchors the rounds it was in, over a range too", () => {
    const now = plus(TEN, 70);
    const medications = [inPass("a", { status: "completed", stoppedOn: null }), inPass("b")];
    const doses = [named("a", at(5), "10:00"), named("b", at(20), "10:00")];
    const changes = [{ id: "stop", occurredAt: at(60), details: { medicationId: "a", change: "stopped" } }];
    const passes = [pass(every(4, "given", TEN))];
    const range = { medications, passes, doses, from: at(-60), to: at(300), now, timeZone: LA };
    expect(rows(today({ medications, doses, changes, now }).slots)).toEqual([
      "b 19 10:00 given",
      "b 19 14:05 upcoming",
    ]);
    expect(rows(doseSlotsBetween({ ...range, changes }))).toEqual([
      "a 19 10:00 given",
      "b 19 10:00 given",
      "b 19 14:05 upcoming",
    ]);
    // With no stop entry it was never taken: no slot, and b's own dose anchors.
    expect(rows(doseSlotsBetween(range))).toEqual(["b 19 10:00 given", "b 19 14:20 upcoming"]);
  });

  it("from given: one joining later takes part from the next round, and its earlier doses move nothing", () => {
    const joined = {
      id: "join",
      occurredAt: at(60),
      details: {
        medicationId: "b",
        change: "changed",
        before: { schedule: { type: "asNeeded" } },
        after: { schedule: { type: "scheduled", slots: [{ passId: P }] } },
      },
    };
    const doses = [named("a", at(5), "10:00"), dose("b", at(-30))];
    const result = today({ doses, changes: [joined], now: plus(TEN, 70) });
    expect(rows(result.slots)).toEqual(["a 19 10:00 given", "a 19 14:05 upcoming", "b 19 14:05 upcoming"]);
  });

  it("from due: both on the grid; a late dose keeps it", () => {
    const result = today({
      passes: [pass(every(4, "due", TEN))],
      doses: [named("a", at(90), "10:00")],
      now: plus(TEN, 95),
    });
    expect(rows(result.slots)).toEqual([
      "a 19 10:00 given",
      "b 19 10:00 overdue",
      "a 19 14:00 upcoming",
      "b 19 14:00 upcoming",
    ]);
    expect(result.slots.every((s) => s.passId === P)).toBe(true);
  });

  it("starts on the day the medication did", () => {
    const medications = [inPass("a"), inPass("b", { startedOn: "2026-11-20" })];
    for (const from of ["due", "given"] as const)
      expect(
        rows(today({ medications, passes: [pass(every(4, from, TEN))], now: plus(TEN, 5) }).slots),
      ).not.toContain("b 19 10:00 due");
  });

  it("warns of a second dose in a round, and not of the next round's", () => {
    const doses = [named("a", at(5), "10:00"), named("b", at(20), "10:00")];
    const result = today({ doses, now: plus(TEN, 30) });
    const planned = (id: string) => ({ medicationId: id, status: "given" as const, passId: P });
    expect(doseWarnings(result, planned("b"), plus(TEN, 30))).toEqual([
      { type: "alreadyGiven", time: "10:00", givenAt: at(20) },
    ]);
    expect(doseWarnings(result, planned("b"), plus(TEN, 200))).toEqual([]);
    const extra = named("b", at(40), "10:00");
    const twice = today({ doses: [...doses, extra], now: plus(TEN, 50) });
    expect(twice.slots.find((s) => s.dose === doses[1])!.extra).toEqual([extra]);
    // From due, the same.
    const due = today({ passes: [pass(every(4, "due", TEN))], doses, now: plus(TEN, 30) });
    expect(doseWarnings(due, planned("a"), plus(TEN, 30))).toMatchObject([{ givenAt: at(5) }]);
  });

  it("rolls slots into one round per instance, each with its own id", () => {
    const doses = [named("a", at(5), "10:00")];
    const result = today({ doses, now: plus(TEN, 30) });
    const rounds = duePasses(result, [pass(every(4, "given", TEN))]);
    expect(rounds.map((r) => [r.key, r.name, r.state, r.slots.length])).toEqual([
      [`pass:${P}@${TEN}`, "Comfort", "due", 2],
      [`pass:${P}@${at(245)}`, "Comfort", "upcoming", 2],
    ]);
    const ids = rounds.map(passLogIdFor);
    expect(ids[0]).toBe(passRoundId(`pass:${P}@${TEN}`, "2026-11-19"));
    expect(new Set(ids).size).toBe(2);
    expect(givenAllWrites(rounds[0]!, plus(TEN, 30))).toMatchObject([
      { medicationId: "b", passId: P, scheduledFor: "10:00", slotAt: TEN, passLogId: ids[0] },
    ]);
    expect(slotIdReach(result.slots[0]!.medication.schedule)).toEqual({ windowMinutes: 120, byMoment: true });
  });

  it("keeps the two rounds of the fall-back hour apart", () => {
    const start = "2026-11-01T08:00:00.000Z"; // 01:00 PDT
    const passes = [pass(every(1, "given", start))];
    const result = today({ passes, doses: [named("a", start, "01:00")], now: plus(start, 5) });
    const rounds = duePasses(result, passes);
    expect(rounds.map((r) => [r.time, r.key])).toEqual([
      ["01:00", `pass:${P}@${start}`],
      ["01:00", `pass:${P}@2026-11-01T09:00:00.000Z`],
    ]);
    expect(new Set(rounds.map((r) => passRoundId(r.key, "2026-11-01"))).size).toBe(2);
  });

  it("leaves a clock med time beside it as it was, byte for byte", () => {
    const clock = med({ id: "c", schedule: { type: "scheduled", slots: [{ passId: CLOCK }] } });
    const clockPass = { id: CLOCK, name: "Morning", time: "08:00", sortOrder: 1 };
    const now = plus(AM, 5);
    const alone = today({ medications: [clock], passes: [clockPass], now });
    const beside = today({
      medications: [inPass("a"), clock],
      passes: [clockPass, pass(every(4, "given", TEN))],
      now,
    });
    const ofClock = beside.slots.filter((s) => s.medication.id === "c");
    expect(ofClock).toEqual(alone.slots);
    expect(ofClock[0]!.medication).toBe(clock);
    const [round] = duePasses({ slots: ofClock }, [clockPass]);
    expect(round!.key).toBe(`pass:${CLOCK}`);
    // The ids already written for this pass and day.
    expect(passLogIdFor(round!)).toBe("6a4687e7-54b6-50af-bcc9-1d7a9df5f8f1");
  });

  it("reads a medication already read through its med time the same, and a mix as the interval alone", () => {
    const passes = [pass(every(4, "given", TEN))];
    const doses = [named("a", at(5), "10:00")];
    const now = plus(TEN, 30);
    const read = [inPass("a"), inPass("b")].map((m) => ({
      ...m,
      schedule: scheduleWithPasses(m.schedule, passes),
    }));
    expect(today({ medications: read, doses, now })).toEqual(today({ doses, now }));
    const mixed = inPass("a", { schedule: { type: "scheduled", slots: [{ time: "09:00" }, { passId: P }] } });
    expect(rows(today({ medications: [mixed], doses, now }).slots)).toEqual([
      "a 19 10:00 given",
      "a 19 14:05 upcoming",
    ]);
  });

  describe("history", () => {
    const change = (
      id: string,
      occurredAt: string,
      before: ReturnType<typeof pass>,
      after: ReturnType<typeof pass>,
    ) => ({ id, occurredAt, details: passMoved(before, after, ["a"])! });
    /** The 17th to the 20th, in Los Angeles. */
    const week = (over: Partial<Parameters<typeof doseSlotsBetween>[0]>) =>
      doseSlotsBetween({
        medications: [inPass("a")],
        doses: [],
        from: "2026-11-17T08:00:00.000Z",
        to: "2026-11-20T07:59:59.000Z",
        timeZone: LA,
        ...over,
      });
    const times = (slots: ReturnType<typeof week>) => slots.map((s) => `${s.day.slice(8)} ${s.time}`);
    // 10:00 on the 18th.
    const MOVED = "2026-11-18T18:00:00.000Z";
    const six = pass(every(6, "due", "2026-11-18T20:00:00.000Z"));

    it("a clock time before a move to every 6 hours, the interval after", () => {
      const moved = change("m1", MOVED, pass(null), six);
      const given = named("a", "2026-11-17T16:10:00.000Z", "08:00");
      const slots = week({ passes: [six], changes: [moved], doses: [given] });
      expect(times(slots)).toEqual([
        "17 08:00",
        "18 12:00",
        "18 18:00",
        "19 00:00",
        "19 06:00",
        "19 12:00",
        "19 18:00",
      ]);
      expect(slots[0]!.dose).toBe(given);
      expect(slots.every((s) => s.passId === P)).toBe(true);
      // The clock day keeps its round's key, whatever the med time is now.
      const keys = duePasses({ slots }, [six]).map((r) => r.key);
      expect(keys.slice(0, 2)).toEqual([`pass:${P}`, `pass:${P}@2026-11-18T20:00:00.000Z`]);
    });

    it("every 6 to every 4 hours splits at the change", () => {
      const before = pass(every(6, "due", "2026-11-17T08:00:00.000Z"));
      const after = pass(every(4, "due", "2026-11-18T22:00:00.000Z"));
      const slots = week({
        passes: [after],
        changes: [change("m1", MOVED, before, after)],
        to: "2026-11-19T07:59:59.000Z",
      });
      expect(times(slots)).toEqual([
        "17 00:00",
        "17 06:00",
        "17 12:00",
        "17 18:00",
        "18 00:00",
        "18 06:00",
        "18 14:00",
        "18 18:00",
        "18 22:00",
      ]);
    });

    it("back to a clock time, and an earlier round's dose never answers the new time", () => {
      const before = pass(every(6, "given", "2026-11-18T10:00:00.000Z"));
      const after = pass(null, "20:00");
      const given = named("a", "2026-11-18T10:05:00.000Z", "02:00");
      const changes = [change("m1", MOVED, before, after)];
      const slots = week({ passes: [after], changes, doses: [given] });
      expect(slots.map((s) => `${s.day.slice(8)} ${s.time} ${s.state}`)).toEqual([
        "18 02:00 given",
        "18 08:05 missed",
        "18 20:00 missed",
        "19 20:00 overdue",
      ]);
      const now = new Date("2026-11-19T04:30:00.000Z");
      const result = today({ medications: [inPass("a")], passes: [after], changes, doses: [given], now });
      expect(rows(result.slots)).toContain("a 18 20:00 due");
    });

    it("a move of the first dose's clock time alone keeps the timing it had", () => {
      const moved = change("m1", MOVED, pass(six.timing, "07:00"), six);
      expect(times(week({ passes: [six], changes: [moved] }))[0]).toBe("18 12:00");
    });

    it("a deleted interval med time keeps its rule for the days it held", () => {
      const rule = every(6, "given", "2026-11-17T08:00:00.000Z");
      const gone = { ...pass(rule), deletedAt: MOVED };
      const doses = [
        "2026-11-17T08:05:00.000Z",
        "2026-11-17T14:05:00.000Z",
        "2026-11-17T20:05:00.000Z",
        "2026-11-18T02:05:00.000Z",
        "2026-11-18T08:05:00.000Z",
        "2026-11-18T14:05:00.000Z",
      ].map((d) => dose("a", d));
      const expected = ["17 00:00", "17 06:05", "17 12:05", "17 18:05", "18 00:05", "18 06:05", "18 12:05"];
      expect(times(week({ passes: [gone], doses }))).toEqual(expected);
      // Its medication now has the rule as its own: the next dose stays when it was.
      const own = inPass("a", { schedule: rule });
      const rewritten = {
        id: "r1",
        occurredAt: MOVED,
        details: {
          medicationId: "a",
          change: "changed",
          before: { schedule: { type: "scheduled", slots: [{ passId: P }] } },
          after: { schedule: rule },
        },
      };
      expect(times(week({ medications: [own], passes: [gone], changes: [rewritten], doses }))).toEqual(
        expected,
      );
    });

    it("the dose record has a round per instance", () => {
      const record = doseRecord({
        medications: [inPass("a"), inPass("b")],
        passes: [six],
        doses: [],
        from: "2026-11-19",
        days: 1,
        now: new Date("2026-11-20T08:00:00.000Z"),
        timeZone: LA,
      });
      expect(record.days[0]!.rounds.map((r) => [r.name, r.time, r.slots.length])).toEqual([
        ["Comfort", "00:00", 2],
        ["Comfort", "06:00", 2],
        ["Comfort", "12:00", 2],
        ["Comfort", "18:00", 2],
      ]);
    });
  });
});

describe("a stop set back to an earlier day, then a restart", () => {
  const stopAndRestart = (stoppedOn: string, stop: string, restart: string) => [
    { id: "stop", occurredAt: stop, details: { medicationId: "a", change: "stopped", stoppedOn } },
    { id: "restart", occurredAt: restart, details: { medicationId: "a", change: "resumed" } },
  ];
  const everyEight = (from: "given" | "due", startsAt: string) =>
    med({ id: "a", schedule: { type: "interval", everyMinutes: 480, from, startsAt } });
  const read = (m: DueMedication, doses: DueDose[], changes: DueDosesInput["changes"], now: string) =>
    dueDoses({
      medications: [m],
      doses,
      lastAnswers: [],
      changes,
      now: new Date(now),
      timeZone: "UTC",
    });
  const shown = (due: ReturnType<typeof dueDoses>) =>
    [...due.slots, ...due.tomorrow].map((s) => `${s.at.slice(8, 16)} ${s.state}`);
  const warned = (due: ReturnType<typeof dueDoses>, now: string) =>
    doseWarnings(due, { medicationId: "a", status: "given" }, new Date(now)).map((w) => w.type);

  it.each([
    ["last evening's", "2026-11-18T22:00:00Z", "2026-11-19T00:30:00Z", "2026-11-19T00:31:00Z", "19T06:00"],
    ["this morning's", "2026-11-19T06:00:00Z", "2026-11-19T07:00:00Z", "2026-11-19T07:05:00Z", "19T14:00"],
  ])("every 8 hours from given: %s dose still sets the next one", (_, given, stop, restart, next) => {
    const m = everyEight("given", "2026-11-10T22:00:00.000Z");
    const due = read(m, [dose("a", given)], stopAndRestart("2026-11-18", stop, restart), restart);
    expect(shown(due).filter((s) => !s.endsWith("given"))).toEqual([`${next} upcoming`]);
    expect(warned(due, restart)).toEqual(["alreadyGiven"]);
  });

  it("a clock dose given before the stop was typed stays given, and a second one warns", () => {
    const now = "2026-11-19T09:10:00Z";
    const doses = ["15", "16", "17", "18", "19"].map((d) => dose("a", `2026-11-${d}T08:05:00Z`));
    const changes = stopAndRestart("2026-11-16", "2026-11-19T09:05:00Z", "2026-11-19T09:06:00Z");
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }] } });
    const due = read(m, doses, changes, now);
    expect(shown(due)).toEqual(["19T08:00 given"]);
    expect(warned(due, now)).toEqual(["alreadyGiven"]);
    // One day of it not given: left out, never missed.
    const range = doseSlotsBetween({
      medications: [m],
      doses: doses.filter((d) => !d.occurredAt.startsWith("2026-11-17")),
      changes,
      from: "2026-11-15T00:00:00Z",
      to: now,
      timeZone: "UTC",
    });
    expect(range.map((s) => `${s.day.slice(8)} ${s.state}`)).toEqual([
      "15 given",
      "16 given",
      "18 given",
      "19 given",
    ]);
  });

  it("today's dose not given yet is still owed after it", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }] } });
    const changes = stopAndRestart("2026-11-18", "2026-11-19T09:05:00Z", "2026-11-19T09:06:00Z");
    const due = read(m, [], changes, "2026-11-19T09:10:00Z");
    expect(shown(due)).toEqual(["19T08:00 overdue"]);
    // Yesterday's isn't missed: it was stopped as of then.
    expect(due.missed).toEqual([]);
  });

  it("a day before an earlier restart stays as it was taken", () => {
    const m = med({ id: "a", schedule: { type: "scheduled", slots: [{ time: "08:00" }] } });
    const range = doseSlotsBetween({
      medications: [m],
      doses: [],
      changes: [
        { id: "r0", occurredAt: "2026-11-15T07:00:00Z", details: { medicationId: "a", change: "resumed" } },
        ...stopAndRestart("2026-11-17", "2026-11-19T09:05:00Z", "2026-11-19T09:06:00Z"),
      ],
      from: "2026-11-15T00:00:00Z",
      to: "2026-11-20T23:00:00Z",
      timeZone: "UTC",
    });
    expect(range.map((s) => s.day.slice(8))).toEqual(["15", "16", "20"]);
  });

  it("a first dose given early, then a stop and restart, stays given", () => {
    const m = everyEight("due", "2026-11-19T08:00:00.000Z");
    const changes = [
      { id: "start", occurredAt: "2026-11-19T07:00:00Z", details: { medicationId: "a", change: "started" } },
      { id: "stop", occurredAt: "2026-11-19T07:55:00Z", details: { medicationId: "a", change: "stopped" } },
      { id: "again", occurredAt: "2026-11-19T08:05:00Z", details: { medicationId: "a", change: "resumed" } },
    ];
    const now = "2026-11-19T08:06:00Z";
    const due = read(
      { ...m, createdAt: "2026-11-19T07:00:00Z" },
      [dose("a", "2026-11-19T07:50:00Z")],
      changes,
      now,
    );
    expect(shown(due)).toEqual(["19T08:00 given", "19T16:00 upcoming"]);
    expect(warned(due, now)).toEqual(["alreadyGiven"]);
  });
});

describe("a dose naming no slot after midnight, its schedule changed since last night", () => {
  const PASS = "22222222-2222-4222-8222-222222222222";
  const at20 = { type: "scheduled" as const, slots: [{ time: "20:00" }] };
  const scheduleEdit = (occurredAt: string, after: DueMedication["schedule"]) => ({
    id: "edit",
    occurredAt,
    details: {
      medicationId: "a",
      change: "changed",
      fields: ["schedule"],
      before: { schedule: at20 },
      after: { schedule: after },
    },
  });
  const plain = dose("a", "2026-11-19T00:45:00Z");
  const now = new Date("2026-11-19T00:46:00Z");

  it.each(["given", "due"] as const)("its Med time on an interval from %s: this round's", (from) => {
    const timing = {
      type: "interval" as const,
      everyMinutes: 240,
      from,
      startsAt: "2026-11-19T00:30:00.000Z",
    };
    const before = { time: "20:00", timing: null };
    const after = { id: PASS, name: "Evening", time: "20:00", timing };
    const due = dueDoses({
      medications: [med({ id: "a", schedule: { type: "scheduled", slots: [{ passId: PASS }] } })],
      passes: [after],
      doses: [plain],
      lastAnswers: [],
      changes: [
        { id: "moved", occurredAt: "2026-11-19T00:20:00Z", details: passMoved(before, after, ["a"])! },
      ],
      now,
      timeZone: "UTC",
    });
    expect(due.matched.filter((s) => s.dose).map((s) => s.at.slice(0, 16))).toEqual(["2026-11-19T00:30"]);
    expect(doseWarnings(due, { medicationId: "a", status: "given" }, now)).toHaveLength(1);
  });

  it("as needed since: no slot's", () => {
    const due = dueDoses({
      medications: [med({ id: "a", schedule: { type: "asNeeded" } })],
      doses: [plain],
      lastAnswers: [],
      changes: [scheduleEdit("2026-11-19T00:20:00Z", { type: "asNeeded" })],
      now,
      timeZone: "UTC",
    });
    expect(due.matched.filter((s) => s.dose)).toEqual([]);
  });

  it("on an interval a week later: last night's still", () => {
    const interval = {
      type: "interval" as const,
      everyMinutes: 480,
      from: "given" as const,
      startsAt: "2026-11-26T08:00:00.000Z",
    };
    const range = doseSlotsBetween({
      medications: [med({ id: "a", schedule: interval })],
      doses: [plain],
      changes: [scheduleEdit("2026-11-26T07:00:00Z", interval)],
      from: "2026-11-18T12:00:00Z",
      to: "2026-11-19T12:00:00Z",
      timeZone: "UTC",
    });
    expect(range.map((s) => `${s.day} ${s.state}`)).toEqual(["2026-11-18 given"]);
  });
});

describe("a dose naming no slot at night is last night's until the same hour as one naming it", () => {
  const quarters = Array.from({ length: 32 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 19, 0, i * 15)).toISOString().slice(11, 16),
  );
  it.each([
    { times: ["20:00"], last: "03:45" },
    { times: ["08:00", "20:00"], last: "03:45" },
    { times: ["08:00", "14:00", "20:00"], last: "03:45" },
    // The morning one keeps its own early doses, from 04:00.
    { times: ["06:00", "22:00"], last: "03:45" },
  ])("$times: until $last", ({ times, last }) => {
    const night = times.at(-1)!;
    const m = med({ id: "a", schedule: { type: "scheduled", slots: times.map((time) => ({ time })) } });
    const read = (doses: DueDose[], now: Date) =>
      dueDoses({ medications: [m], doses, lastAnswers: [], now, timeZone: "UTC" });
    const nightGiven = dose("a", `2026-11-18T${night}:00Z`, "given", night);
    const reached: string[] = [];
    for (const time of quarters) {
      const now = new Date(`2026-11-19T${time}:00Z`);
      const answered = (scheduledFor: string | null) =>
        read([dose("a", now.toISOString(), "given", scheduledFor)], now).matched.find((s) => s.dose)?.at;
      const warned = (scheduledFor: string | null) =>
        doseWarnings(read([nightGiven], now), { medicationId: "a", status: "given", scheduledFor }, now)
          .length;
      if (answered(null) !== `2026-11-18T${night}:00.000Z`) continue;
      reached.push(time);
      expect(answered(night)).toBe(answered(null));
      expect([time, warned(null), warned(night)]).toEqual([time, 1, 1]);
    }
    expect(reached.at(-1)).toBe(last);
    expect(reached).toEqual(quarters.slice(quarters.indexOf(reached[0]!), quarters.indexOf(last) + 1));
  });
});

describe("a plain dose after midnight with one of today's slots due since last night's", () => {
  const times = (...slots: string[]) =>
    med({ id: "a", schedule: { type: "scheduled", slots: slots.map((time) => ({ time })) } });
  it.each([
    { slots: ["00:00", "20:00"], at: "02:30" },
    { slots: ["01:00", "22:00"], at: "03:30" },
  ])("$slots at $at: never last night's", ({ slots, at }) => {
    const now = new Date(`2026-11-19T${at}:00Z`);
    const night = (status: DueDose["details"]["status"]) =>
      dose("a", `2026-11-18T${slots[1]}:00Z`, status, slots[1]);
    for (const status of ["given", "skipped"] as const) {
      const read = (doses: DueDose[]) => run([times(...slots)], doses, now, "UTC");
      const before = read([night(status)]);
      expect(doseWarnings(before, { medicationId: "a", status: "given" }, now)).toEqual([]);
      expect(lastNightSlotFor(before, "a", now)).toBeNull();
      const last = read([night(status), dose("a", now.toISOString())]).yesterday.at(-1);
      expect(last).toMatchObject({ time: slots[1], state: status, extra: [] });
    }
  });
});

describe("a medicine moved to a later time after today's dose", () => {
  const slots = (...times: string[]) => ({
    type: "scheduled" as const,
    slots: times.map((time) => ({ time })),
  });
  const moved = (from: string[], to: string[], doses: DueDose[], now: string) =>
    dueDoses({
      medications: [med({ id: "a", schedule: slots(...to) })],
      doses,
      lastAnswers: [],
      changes: [
        {
          id: "edit",
          occurredAt: "2026-11-19T09:00:00Z",
          details: { medicationId: "a", change: "changed", before: { schedule: slots(...from) } },
        },
      ],
      now: new Date(now),
      timeZone: "UTC",
    });
  const warned = (due: ReturnType<typeof dueDoses>) =>
    doseWarnings(due, { medicationId: "a", status: "given", scheduledFor: "13:00" }, new Date(due.now));
  const morning = dose("a", "2026-11-19T08:05:00Z", "given", "08:00");
  const NOW = "2026-11-19T13:00:00Z";

  it("once a day: still due, with a warning that it was given", () => {
    const due = moved(["08:00"], ["13:00"], [morning], NOW);
    expect(states(due)).toEqual(["13:00 due"]);
    expect(warned(due)).toEqual([{ type: "alreadyGiven", time: "08:00", givenAt: morning.occurredAt }]);
  });

  it("no warning for a skipped one, yesterday's, or with more slots a day", () => {
    const skipped = dose("a", "2026-11-19T08:05:00Z", "skipped", "08:00");
    const yesterday = dose("a", "2026-11-18T08:05:00Z", "given", "08:00");
    expect(warned(moved(["08:00"], ["13:00"], [skipped, yesterday], NOW))).toEqual([]);
    expect(warned(moved(["08:00", "20:00"], ["13:00", "20:00"], [morning], NOW))).toEqual([]);
  });
});

describe("an interval restarted under another rule with the same first dose", () => {
  const every = (hours: number, from: "due" | "given") => ({
    type: "interval" as const,
    everyMinutes: hours * 60,
    from,
    startsAt: "2026-11-19T08:00:00.000Z",
  });
  const read = (doses: DueDose[], from: "due" | "given" = "due") =>
    dueDoses({
      medications: [med({ id: "a", schedule: every(6, "due"), createdAt: "2026-11-19T07:00:00Z" })],
      doses,
      lastAnswers: [],
      changes: [
        { id: "stop", occurredAt: "2026-11-19T09:00:00Z", details: { medicationId: "a", change: "stopped" } },
        {
          id: "again",
          occurredAt: "2026-11-19T09:01:00Z",
          details: { medicationId: "a", change: "resumed", before: { schedule: every(8, from) } },
        },
      ],
      now: new Date("2026-11-19T09:05:00Z"),
      timeZone: "UTC",
    });

  it.each(["due", "given"] as const)("from %s before: its first dose is there once", (from) => {
    const due = read([dose("a", "2026-11-19T08:00:00Z")], from);
    expect(states(due)).toEqual(["08:00 given", "14:00 upcoming"]);
  });

  it("one still owed is due, and not missed as well", () => {
    const due = read([]);
    expect(states(due)[0]).toBe("08:00 overdue");
    expect(due.matched.filter((s) => s.time === "08:00")).toHaveLength(1);
  });
});
