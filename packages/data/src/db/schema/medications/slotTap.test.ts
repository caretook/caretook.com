import type { DoseSlot, DueDose, DueDosesInput, DueMedication } from "./dueDoses";
import type { DoseStatus } from "./medication";

import { describe, expect, it } from "vitest";
import { zonedInstant } from "../../../domain/core/zonedDay";
import { doseSlotDay } from "../../../domain/medications/slotDay";
import { doseWarnings, dueDoses } from "./dueDoses";
import { passRoundId } from "./duePasses";
import { passMoved } from "./medicationPass";
import { slotTap } from "./slotTap";

// Given, Skipped or Refused for one medicine on a card whose moment is another
// day's slot. All data is fictional.

const LA = "America/Los_Angeles";
const NY = "America/New_York";
const EVENING = "22222222-2222-4222-8222-222222222222";
const EVE = "2026-11-18";
const DAY = "2026-11-19";
const at = (time: string, day = DAY, zone = LA) => zonedInstant(day, time, zone);

type World = {
  time?: string;
  passTime?: string;
  over?: Partial<DueMedication>;
  changes?: DueDosesInput["changes"];
};
const inputAt = (
  now: Date,
  doses: DueDose[] = [],
  { time, passTime = "20:00", over, changes }: World = {},
) => ({
  medications: [
    {
      id: "a",
      name: "Tylenol",
      strength: null,
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [time ? { time } : { passId: EVENING }] },
      status: "current",
      deletedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      ...over,
    } as DueMedication,
  ],
  passes: [{ id: EVENING, name: "Evening", time: passTime, sortOrder: 0 }],
  doses,
  lastAnswers: [],
  now,
  timeZone: LA,
  changes,
});
let n = 0;
const dose = (when: Date, details: Partial<DueDose["details"]> = {}): DueDose => ({
  id: `d${++n}`,
  occurredAt: when.toISOString(),
  details: { medicationId: "a", status: "given", scheduledFor: null, ...details },
});
/** Today's open card of the medication. */
const card = (input: DueDosesInput) => dueDoses(input).slots.find((s) => !s.dose)!;
const tap = (input: ReturnType<typeof inputAt>, status: DoseStatus = "given", slot: DoseSlot = card(input)) =>
  slotTap(input, input.passes, slot, status);
/** The world once the tap is logged. */
const after = (input: ReturnType<typeof inputAt>, result: ReturnType<typeof slotTap>) => {
  if (result.type !== "log") throw new Error(result.type);
  const { slotAt: _, ...details } = result.dose;
  return { ...input, doses: [...input.doses, dose(input.now, details)] };
};
const states = (input: DueDosesInput) => {
  const { yesterday, slots } = dueDoses(input);
  return [...yesterday, ...slots].map((s) => `${s.day} ${s.time} ${s.state}`);
};

describe("slotTap at 00:45 on tonight's 20:00 card", () => {
  const now = at("00:45");

  it.each(["given", "skipped", "refused"] as const)("%s logs last night's, once", (status) => {
    for (const world of [{}, { time: "20:00" }]) {
      const input = inputAt(now, [], world);
      const first = tap(input, status);
      expect(first).toMatchObject({ type: "log", other: { day: EVE, time: "20:00" } });
      const logged = after(input, first);
      expect(states(logged)).toEqual([`${EVE} 20:00 ${status}`, `${DAY} 20:00 upcoming`]);
      // The card is still open: the same tap again writes nothing.
      expect(tap(logged, status)).toMatchObject({ type: "answered", slot: { day: EVE }, status });
    }
  });

  it("joins last night's round, not the one the card names", () => {
    const input = inputAt(now);
    const ids = { passLogId: passRoundId(`pass:${EVENING}`, DAY) };
    const result = slotTap(input, input.passes, card(input), "given", ids);
    expect(result).toMatchObject({ dose: { passLogId: passRoundId(`pass:${EVENING}`, EVE) } });
    const own = inputAt(now, [], { time: "20:00" });
    expect(tap(own)).toMatchObject({ dose: { passLogId: null } });
  });

  it("last night's under a stop set back over it is still logged, in its round", () => {
    const changes = [
      {
        id: "stop",
        occurredAt: at("00:30").toISOString(),
        details: { medicationId: "a", change: "stopped", stoppedOn: EVE },
      },
      {
        id: "restart",
        occurredAt: at("00:31").toISOString(),
        details: { medicationId: "a", change: "resumed" },
      },
    ];
    const input = inputAt(now, [], { changes });
    expect(tap(input)).toMatchObject({
      type: "log",
      dose: { passLogId: passRoundId(`pass:${EVENING}`, EVE) },
      other: { day: EVE },
    });
  });

  it("Given after a skip replaces it; Skipped after Given writes nothing", () => {
    const skipped = inputAt(now, [dose(at("20:10", EVE), { status: "skipped", scheduledFor: "20:00" })]);
    const given = after(skipped, tap(skipped));
    expect(states(given)[0]).toBe(`${EVE} 20:00 given`);
    expect(tap(given, "skipped")).toMatchObject({ type: "answered", status: "given" });
  });

  it("last night's given naming no slot counts: it isn't given again", () => {
    const input = inputAt(now, [dose(at("20:20", EVE))]);
    expect(tap(input)).toMatchObject({ type: "answered", status: "given" });
  });

  it("with no slot last night it writes nothing, never tonight's", () => {
    const input = inputAt(now, [], { over: { createdAt: at("00:30").toISOString() } });
    expect(tap(input)).toEqual({ type: "tooEarly" });
  });

  it("tonight's is still tonight's to give, without a warning", () => {
    const logged = after(inputAt(now), tap(inputAt(now)));
    const evening = { ...logged, now: at("20:05") };
    const result = tap(evening);
    expect(result).toMatchObject({ type: "log", other: null });
    if (result.type !== "log") return;
    expect(
      doseWarnings(dueDoses(evening), { ...result.dose, occurredAt: evening.now.toISOString() }, evening.now),
    ).toEqual([]);
    expect(states(after(evening, result))).toEqual([`${EVE} 20:00 given`, `${DAY} 20:00 given`]);
  });
});

describe("slotTap elsewhere", () => {
  it.each([
    ["07:00", "20:00"],
    ["04:00", "20:00"],
    ["23:35", "23:30"],
  ])("at %s the %s card is its own", (time, slot) => {
    expect(tap(inputAt(at(time), [], { time: slot }))).toMatchObject({ type: "log", other: null });
  });

  it("23:30 at 00:10 is last night's, and once", () => {
    const input = inputAt(at("00:10"), [], { time: "23:30" });
    expect(tap(input)).toMatchObject({ other: { day: EVE } });
    expect(tap(after(input, tap(input)))).toMatchObject({ type: "answered" });
  });

  it("an open 00:00 card at 23:45 logs tomorrow's, and once", () => {
    const input = inputAt(at("23:45"), [], { time: "00:00" });
    expect(tap(input)).toMatchObject({ other: { day: "2026-11-20" } });
    expect(tap(after(input, tap(input)))).toMatchObject({ type: "answered" });
  });

  it("yesterday's 08:00 card left on screen past midnight never logs this morning's", () => {
    const stale = card(inputAt(at("22:00", EVE), [], { time: "08:00" }));
    const input = inputAt(at("00:45"), [], { time: "08:00" });
    expect(tap(input, "given", stale)).toEqual({ type: "tooEarly" });
  });

  it("an interval's card is logged as it is", () => {
    const schedule = {
      type: "interval",
      everyMinutes: 1440,
      from: "given",
      startsAt: at("20:00", EVE).toISOString(),
    } as const;
    const input = inputAt(at("00:45"), [], { over: { schedule } });
    const [open] = dueDoses(input).slots;
    expect(tap(input, "given", open)).toMatchObject({
      type: "log",
      other: null,
      dose: { slotAt: at("20:00", EVE).toISOString() },
    });
  });

  it.each([
    ["its own schedule", false],
    ["its Med time", true],
  ])(
    "%s switched to every 24 hours from given at 00:30: last night's 20:00 card closes once given",
    (_n, isPass) => {
      const rule = {
        type: "interval",
        everyMinutes: 1440,
        from: "given",
        startsAt: at("20:00", EVE).toISOString(),
      } as const;
      const details = isPass
        ? passMoved(
            { time: "20:00", timing: null },
            { id: EVENING, name: "Evening", time: "20:00", timing: rule },
            ["a"],
          )
        : {
            medicationId: "a",
            change: "updated",
            before: { schedule: { type: "scheduled", slots: [{ time: "20:00" }] } },
            after: { schedule: rule },
          };
      const changes = [{ id: "s", occurredAt: at("00:30").toISOString(), details }];
      const world = inputAt(at("00:45"), [], { changes, ...(!isPass && { over: { schedule: rule } }) });
      const input = {
        ...world,
        passes: world.passes.map((p) => (isPass ? { ...p, timing: rule } : p)),
      };
      const open = card(input);
      expect(open).toMatchObject({ day: EVE, time: "20:00", state: "overdue" });
      const result = tap(input, "given", open);
      if (result.type !== "log") throw new Error(result.type);
      const { slotAt: _, ...logged } = result.dose;
      const later = { ...input, doses: [dose(input.now, logged)], now: at("00:50") };
      const slots = dueDoses(later).matched.filter((s) => s.medication.schedule.type === "interval");
      expect(slots.filter((s) => s.dose).map((s) => s.at)).toContain(at("20:00", EVE).toISOString());
      expect(dueDoses(later).slots.some((s) => s.state === "overdue")).toBe(false);
    },
  );

  it("travel east: given at 22:05 in Los Angeles, New York's 01:05 card is answered for last night", () => {
    const given = dose(at("22:05", EVE), { passId: EVENING, scheduledFor: "20:00" });
    const input = { ...inputAt(at("22:10", EVE), [given]), timeZone: NY };
    expect(doseSlotDay({ occurredAt: given.occurredAt, time: "20:00", timeZone: NY })).toBe(EVE);
    expect(states(input)).toEqual([`${EVE} 20:00 given`, `${DAY} 20:00 upcoming`]);
    expect(tap(input)).toMatchObject({ type: "answered", slot: { day: EVE } });
    expect(tap({ ...input, now: at("20:05", DAY, NY) })).toMatchObject({ type: "log", other: null });
  });

  it.each(["00:45", "04:30"])("a Med time moved later at 00:20: a tap at %s is logged once", (time) => {
    const details = passMoved(
      { time: "20:00", timing: null },
      { id: EVENING, name: "Evening", time: "21:00", timing: null },
      ["a"],
    );
    const changes = [{ id: "m", occurredAt: at("00:20").toISOString(), details }];
    const input = inputAt(at(time), [], { passTime: "21:00", changes });
    expect(states(input)).toEqual([`${EVE} 20:00 missed`, `${DAY} 21:00 upcoming`]);
    const first = tap(input);
    expect(first).toMatchObject({ type: "log", other: { day: EVE, time: "20:00" } });
    const logged = after(input, first);
    expect(states(logged)).toEqual([`${EVE} 20:00 given`, `${DAY} 21:00 upcoming`]);
    expect(tap(logged)).toMatchObject({ type: "answered", slot: { day: EVE } });
  });
});
