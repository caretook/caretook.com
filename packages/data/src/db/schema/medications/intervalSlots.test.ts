import type { IntervalDose, IntervalSlotsInput } from "./intervalSlots";
import type { IntervalRule } from "./intervalRule";

import { describe, expect, it } from "vitest";
import { intervalSlots } from "./intervalSlots";

const LA = "America/Los_Angeles";
const MIN = 60_000;

const at = (iso: string, minutes = 0) => new Date(new Date(iso).getTime() + minutes * MIN);

let doseId = 0;
const dose = (
  occurredAt: Date | string,
  status: IntervalDose["details"]["status"] = "given",
): IntervalDose => ({
  id: `d${++doseId}`,
  occurredAt: typeof occurredAt === "string" ? occurredAt : occurredAt.toISOString(),
  details: { status },
});

// 2026-11-19 in Los Angeles (PST, UTC-8): 08:00 is 16:00Z.
const DAY_FROM = new Date("2026-11-19T08:00:00.000Z");
const DAY_TO = new Date("2026-11-20T08:00:00.000Z");
const EIGHT = "2026-11-19T16:00:00.000Z";

const every4 = (from: IntervalRule["from"], startsAt = EIGHT): IntervalRule => ({
  everyMinutes: 240,
  from,
  startsAt,
});

const run = (over: Partial<IntervalSlotsInput<IntervalDose>> & { rule: IntervalRule; now: Date }) =>
  intervalSlots({
    doses: [],
    lastAnswer: null,
    from: DAY_FROM,
    to: DAY_TO,
    timeZone: LA,
    overdueAfterMinutes: 60,
    ...over,
  });

const states = (instances: ReturnType<typeof run>) => instances.map((i) => `${i.time} ${i.state}`);

describe("intervalSlots: from due", () => {
  it("lays the grid from the first dose and keeps it after a late dose", () => {
    const late = dose(at(EIGHT, 90));
    const result = run({ rule: every4("due"), doses: [late], now: at(EIGHT, 290) });
    expect(states(result)).toEqual(["08:00 given", "12:00 due", "16:00 upcoming"]);
    expect(result[0]?.dose).toBe(late);
  });

  it("starts no earlier than the first dose", () => {
    const result = run({ rule: every4("due"), now: at(EIGHT, 30) });
    expect(states(result)).toEqual(["08:00 due", "12:00 upcoming"]);
  });

  it("shows only the next upcoming one", () => {
    const result = run({ rule: every4("due"), now: at(EIGHT, -60) });
    expect(states(result)).toEqual(["08:00 upcoming"]);
  });

  it("keeps a dose given early for a later one", () => {
    const early = dose(at(EIGHT, 210));
    const result = run({ rule: every4("due"), doses: [early], now: at(EIGHT, 220) });
    expect(states(result)).toEqual(["08:00 overdue", "12:00 given", "16:00 upcoming"]);
  });

  it("turns an open one missed once the next is due, overdue before that", () => {
    const rule = every4("due");
    expect(states(run({ rule, now: at(EIGHT, 61) }))).toEqual(["08:00 overdue", "12:00 upcoming"]);
    expect(states(run({ rule, now: at(EIGHT, 240) })).slice(0, 2)).toEqual(["08:00 missed", "12:00 due"]);
  });

  it("answers skipped and refused doses", () => {
    const result = run({
      rule: every4("due"),
      doses: [dose(at(EIGHT, 5), "skipped"), dose(at(EIGHT, 240), "refused")],
      now: at(EIGHT, 250),
    });
    expect(states(result)).toEqual(["08:00 skipped", "12:00 refused", "16:00 upcoming"]);
  });

  it("matches a dose only within the window", () => {
    // Every 4 hours reaches 120 minutes.
    const far = run({ rule: every4("due"), doses: [dose(at(EIGHT, -121))], now: at(EIGHT, 10) });
    expect(states(far)).toEqual(["08:00 due", "12:00 upcoming"]);
    // Every 2 hours reaches only 60.
    const rule = { ...every4("due"), everyMinutes: 120 };
    const outside = run({ rule, doses: [dose(at(EIGHT, -61))], now: at(EIGHT, -50) });
    expect(states(outside)).toEqual(["08:00 upcoming"]);
    expect(outside[0]?.dose).toBeNull();
  });

  it("answers each one with at most one dose, the earliest", () => {
    const first = dose(at(EIGHT, 0));
    const result = run({ rule: every4("due"), doses: [dose(at(EIGHT, 10)), first], now: at(EIGHT, 20) });
    expect(result.find((i) => i.time === "08:00")?.dose).toBe(first);
  });
});

describe("intervalSlots: from given", () => {
  it("chains each next one from the answer, so a late dose moves it", () => {
    const late = dose(at(EIGHT, 90));
    const result = run({ rule: every4("given"), doses: [late], now: at(EIGHT, 120) });
    expect(states(result)).toEqual(["08:00 given", "13:30 upcoming"]);
  });

  it("goes on from a skipped or refused answer", () => {
    const result = run({
      rule: every4("given"),
      doses: [dose(at(EIGHT, 10), "skipped"), dose(at(EIGHT, 260), "refused")],
      now: at(EIGHT, 300),
    });
    expect(states(result)).toEqual(["08:00 skipped", "12:10 refused", "16:20 upcoming"]);
  });

  it("goes on from a given dose after a refusal, the last answer before the range too", () => {
    const refused = dose(EIGHT, "refused");
    const given = dose(at(EIGHT, 60));
    const now = at(EIGHT, 90);
    expect(states(run({ rule: every4("given"), doses: [refused, given], now }))).toEqual([
      "08:00 given",
      "13:00 upcoming",
    ]);
    expect(states(run({ rule: every4("given"), doses: [given], lastAnswer: refused, now }))).toEqual([
      "13:00 upcoming",
    ]);
    // A window short of the next, it answers that one.
    const next = dose(at(EIGHT, 120));
    expect(states(run({ rule: every4("given"), doses: [refused, next], now }))).toEqual([
      "08:00 refused",
      "12:00 given",
      "14:00 upcoming",
    ]);
  });

  it("stays overdue until answered, with no next one", () => {
    const result = run({ rule: every4("given"), now: at(EIGHT, 600) });
    expect(states(result)).toEqual(["08:00 overdue"]);
  });

  it("is answered however late, but not by a dose before the window", () => {
    const early = dose(at(EIGHT, -121));
    const late = dose(at(EIGHT, 400));
    const result = run({ rule: every4("given"), doses: [early, late], now: at(EIGHT, 410) });
    expect(states(result)).toEqual(["08:00 given", "18:40 upcoming"]);
    expect(result[0]?.dose).toBe(late);
  });

  it("goes on from the last answer before the range, and keeps one open since then", () => {
    const yesterday = dose(at(EIGHT, -24 * 60));
    const open = run({
      rule: every4("given", at(EIGHT, -48 * 60).toISOString()),
      lastAnswer: yesterday,
      now: at(EIGHT, 30),
    });
    // Due 12:00 yesterday, before the range: still open, still shown.
    expect(open.map((i) => `${i.day} ${i.time} ${i.state}`)).toEqual(["2026-11-18 12:00 overdue"]);
  });

  it("starts at the first dose when the last answer came before it", () => {
    const old = dose(at(EIGHT, -24 * 60));
    const result = run({ rule: every4("given"), lastAnswer: old, now: at(EIGHT, -30) });
    expect(states(result)).toEqual(["08:00 upcoming"]);
  });
});

describe("intervalSlots: elapsed time and the zone", () => {
  it("counts real hours across spring-forward", () => {
    // 2026-03-08 in Los Angeles: 02:00 PST jumps to 03:00 PDT (10:00Z).
    const rule: IntervalRule = { everyMinutes: 240, from: "due", startsAt: "2026-03-08T08:00:00.000Z" };
    const result = run({
      rule,
      from: new Date("2026-03-08T08:00:00.000Z"),
      to: new Date("2026-03-09T07:00:00.000Z"),
      now: new Date("2026-03-08T21:00:00.000Z"),
    });
    expect(result.map((i) => i.time)).toEqual(["00:00", "05:00", "09:00", "13:00", "17:00"]);
  });

  it("gives every 1 hour two at one clock time across fall-back, each with its own moment", () => {
    // 2026-11-01 in Los Angeles: 01:00 happens at 08:00Z (PDT) and 09:00Z (PST).
    const rule: IntervalRule = { everyMinutes: 60, from: "due", startsAt: "2026-11-01T07:00:00.000Z" };
    const result = run({
      rule,
      from: new Date("2026-11-01T07:00:00.000Z"),
      to: new Date("2026-11-01T11:00:00.000Z"),
      now: new Date("2026-11-01T11:00:00.000Z"),
      doses: [dose("2026-11-01T08:05:00.000Z"), dose("2026-11-01T09:05:00.000Z")],
    });
    expect(result.map((i) => `${i.time} ${i.state}`)).toEqual([
      "00:00 missed",
      "01:00 given",
      "01:00 given",
      "02:00 missed",
    ]);
    expect(result.map((i) => i.at)).toEqual([
      "2026-11-01T07:00:00.000Z",
      "2026-11-01T08:00:00.000Z",
      "2026-11-01T09:00:00.000Z",
      "2026-11-01T10:00:00.000Z",
    ]);
  });

  it("gives the day and time in the recipient's zone", () => {
    const result = run({ rule: every4("due"), now: at(EIGHT, 30), timeZone: "America/New_York" });
    expect(result[0]).toMatchObject({ day: "2026-11-19", time: "11:00", at: EIGHT });
  });
});
