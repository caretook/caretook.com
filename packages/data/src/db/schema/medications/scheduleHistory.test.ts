import type { MedicationSchedule } from "./medication";
import type { ScheduleChange, ScheduleHistoryMedication } from "./scheduleHistory";

import { describe, expect, it } from "vitest";
import { scheduleHistory } from "./scheduleHistory";

// Los Angeles, November 2026 (PST, UTC-8): 10:00 local is 18:00 UTC.
const LA = "America/Los_Angeles";
const MED = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d4001";
const MORNING = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9d4002";

const timed = (...times: string[]): MedicationSchedule => ({
  type: "scheduled",
  slots: times.map((time) => ({ time })),
});
const inPass: MedicationSchedule = { type: "scheduled", slots: [{ passId: MORNING }] };

const med = (over: Partial<ScheduleHistoryMedication> = {}): ScheduleHistoryMedication => ({
  id: MED,
  schedule: timed("08:00", "20:00"),
  status: "current",
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

let n = 0;
const entry = (occurredAt: string, details: object): ScheduleChange => ({
  id: `c${++n}`,
  occurredAt,
  details,
});
const edited = (occurredAt: string, before: unknown, after: unknown) =>
  entry(occurredAt, {
    medicationId: MED,
    change: "changed",
    fields: ["schedule"],
    before: { schedule: before },
    after: { schedule: after },
  });
const moved = (occurredAt: string, beforeTime: string, afterTime: string) =>
  entry(occurredAt, {
    change: "passMoved",
    passId: MORNING,
    passName: "Morning",
    beforeTime,
    afterTime,
    medicationIds: [MED],
  });
const status = (occurredAt: string, change: "started" | "stopped" | "resumed") =>
  entry(occurredAt, { medicationId: MED, change });

const times = (h: ReturnType<typeof scheduleHistory>, day: string) => h.slotsOn(day).map((s) => s.time);

describe("scheduleHistory", () => {
  it("a slot added mid-range exists from its day, and not that day once its time had passed", () => {
    const change = edited("2026-11-18T18:00:00.000Z", timed("08:00"), timed("08:00", "09:00", "20:00"));
    const h = scheduleHistory({
      medication: med({ schedule: timed("08:00", "09:00", "20:00") }),
      changes: [change],
      timeZone: LA,
    });
    expect(times(h, "2026-11-17")).toEqual(["08:00"]);
    // Added at 10:00: 09:00 had passed, 20:00 hadn't.
    expect(times(h, "2026-11-18")).toEqual(["08:00", "20:00"]);
    expect(times(h, "2026-11-19")).toEqual(["08:00", "09:00", "20:00"]);
  });

  it("a removed slot exists until the day before the edit took it away", () => {
    const change = edited("2026-11-18T18:00:00.000Z", timed("08:00", "20:00"), timed("08:00"));
    const h = scheduleHistory({
      medication: med({ schedule: timed("08:00") }),
      changes: [change],
      timeZone: LA,
    });
    expect(times(h, "2026-11-17")).toEqual(["08:00", "20:00"]);
    expect(times(h, "2026-11-18")).toEqual(["08:00"]);
  });

  it("a pass moved by more than two hours has its old time before, and one slot on the day it moved", () => {
    const h = scheduleHistory({
      medication: med({ schedule: inPass }),
      passes: [{ id: MORNING, time: "11:00" }],
      changes: [moved("2026-11-18T18:00:00.000Z", "08:00", "11:00")],
      timeZone: LA,
    });
    expect(times(h, "2026-11-17")).toEqual(["08:00"]);
    expect(h.slotsOn("2026-11-18").map((s) => [s.time, s.passId])).toEqual([["11:00", MORNING]]);
    expect(times(h, "2026-11-19")).toEqual(["11:00"]);
  });

  it("a stop then a resume leaves no slots between", () => {
    const h = scheduleHistory({
      medication: med({ schedule: timed("09:00") }),
      changes: [status("2026-11-15T20:00:00.000Z", "stopped"), status("2026-11-18T18:00:00.000Z", "resumed")],
      timeZone: LA,
    });
    expect(times(h, "2026-11-14")).toEqual(["09:00"]);
    for (const day of ["2026-11-15", "2026-11-16", "2026-11-17"]) {
      expect(h.takenOn(day)).toBe(false);
      expect(times(h, day)).toEqual([]);
    }
    // Resumed at 10:00: that day's 09:00 had passed; the next day's counts.
    expect(h.takenOn("2026-11-18")).toBe(true);
    expect(times(h, "2026-11-18")).toEqual([]);
    expect(times(h, "2026-11-19")).toEqual(["09:00"]);
  });

  it("a stop set back to an earlier day covers that day up to the stop, never before a restart", () => {
    const stop = entry("2026-11-19T18:00:00.000Z", {
      medicationId: MED,
      change: "stopped",
      stoppedOn: "2026-11-15",
    });
    const again = status("2026-11-25T18:00:00.000Z", "resumed");
    const covers = (changes: ScheduleChange[], iso: string) =>
      scheduleHistory({ medication: med(), changes, timeZone: LA }).isStoppedAsOf(Date.parse(iso));
    expect(covers([stop, again], "2026-11-15T07:59:00Z")).toBe(false);
    expect(covers([stop, again], "2026-11-15T08:00:00Z")).toBe(true);
    expect(covers([stop, again], "2026-11-19T18:00:00Z")).toBe(false);
    const earlier = status("2026-11-17T18:00:00.000Z", "resumed");
    expect(covers([earlier, stop, again], "2026-11-16T18:00:00Z")).toBe(false);
    expect(covers([earlier, stop, again], "2026-11-18T18:00:00Z")).toBe(true);
  });

  it("a medication added at 15:00 has no 08:00 slot that day", () => {
    const h = scheduleHistory({
      medication: med({ createdAt: "2026-11-18T23:00:00.000Z" }),
      changes: [status("2026-11-18T23:00:00.000Z", "started")],
      timeZone: LA,
    });
    expect(times(h, "2026-11-18")).toEqual(["20:00"]);
    expect(times(h, "2026-11-19")).toEqual(["08:00", "20:00"]);
  });

  it("one added at 15:00 with its started entry dated a past start day has no 08:00 slot that day", () => {
    const createdAt = "2026-11-18T23:00:00.000Z";
    const started: ScheduleChange = {
      id: "started",
      occurredAt: "2026-11-10T08:00:00.000Z",
      details: { medicationId: MED, change: "started" },
    };
    // Read with its started entry, or with it older than the changes read.
    for (const changes of [[started], []]) {
      const h = scheduleHistory({ medication: med({ createdAt }), changes, timeZone: LA });
      expect(times(h, "2026-11-17")).toEqual([]);
      expect(times(h, "2026-11-18")).toEqual(["20:00"]);
      expect(times(h, "2026-11-19")).toEqual(["08:00", "20:00"]);
    }
    // A row whose own time isn't its started entry's (stored at its upload): the entry starts it.
    const uploaded = scheduleHistory({
      medication: med({ createdAt: "2026-11-19T05:00:00.000Z" }),
      changes: [{ ...started, occurredAt: createdAt }],
      timeZone: LA,
    });
    expect(times(uploaded, "2026-11-18")).toEqual(["20:00"]);
  });

  it("a started entry dated a past start day stays backdated after the recipient's zone changes", () => {
    const createdAt = "2026-11-18T23:00:00.000Z";
    const started: ScheduleChange = {
      id: "started",
      occurredAt: "2026-11-10T08:00:00.000Z",
      timeZone: LA,
      details: { medicationId: MED, change: "started" },
    };
    const h = scheduleHistory({
      medication: med({ createdAt }),
      changes: [started],
      timeZone: "America/New_York",
    });
    // Added at 18:00 New York: that day's 08:00 slot was before it.
    expect(times(h, "2026-11-18")).toEqual(["20:00"]);
    expect(times(h, "2026-11-19")).toEqual(["08:00", "20:00"]);
  });

  it("gives the usual dose a moment had: before a dose edit the old one, after it the new", () => {
    const change = entry("2026-11-18T15:00:00.000Z", {
      medicationId: MED,
      change: "changed",
      fields: ["dose"],
      before: { dose: "1 tablet" },
      after: { dose: "2 tablets" },
    });
    const h = scheduleHistory({ medication: med({ dose: "2 tablets" }), changes: [change], timeZone: LA });
    expect(h.doseAt(Date.parse("2026-11-17T16:00:00.000Z"))).toBe("1 tablet");
    expect(h.doseAt(Date.parse("2026-11-18T16:00:00.000Z"))).toBe("2 tablets");
    // A schedule edit leaves the dose as it was.
    const other = scheduleHistory({
      medication: med({ dose: "2 tablets" }),
      changes: [edited("2026-11-18T15:00:00.000Z", timed("08:00"), timed("08:00", "20:00"))],
      timeZone: LA,
    });
    expect(other.doseAt(Date.parse("2026-11-17T16:00:00.000Z"))).toBe("2 tablets");
  });

  it("a refill changes no slot of any day, before or after it", () => {
    const fill = { lastFilledOn: "2026-10-20", quantity: "30 tablets", refillsLeft: 3, rxNumber: "RX 1" };
    const refill = entry("2026-11-15T18:00:00.000Z", {
      medicationId: MED,
      change: "refilled",
      before: fill,
      after: { ...fill, lastFilledOn: "2026-11-15", refillsLeft: 2 },
    });
    const edit = edited("2026-11-18T18:00:00.000Z", timed("08:00"), timed("08:00", "20:00"));
    const [plain, withRefill] = [[edit], [refill, edit]].map((changes) =>
      scheduleHistory({ medication: med(), changes, timeZone: LA }),
    );
    for (const day of ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-19"])
      expect(times(withRefill!, day)).toEqual(times(plain!, day));
    expect(times(withRefill!, "2026-11-14")).toEqual(["08:00"]);
  });

  it("reads a change entry deleted from the timeline like any other", () => {
    const change = {
      ...edited("2026-11-18T18:00:00.000Z", timed("08:00"), timed("08:00", "20:00")),
      deletedAt: "2026-11-19T00:00:00.000Z",
    };
    const h = scheduleHistory({ medication: med(), changes: [change], timeZone: LA });
    expect(times(h, "2026-11-17")).toEqual(["08:00"]);
  });

  it("with no entries, or across a gap, reads the present schedule", () => {
    const none = scheduleHistory({ medication: med(), changes: [], timeZone: LA });
    expect(times(none, "2026-11-10")).toEqual(["08:00", "20:00"]);

    // Present 08:00 + 21:00; the entry's `after` says 08:00 + 20:00, so something unrecorded came between.
    const h = scheduleHistory({
      medication: med({ schedule: timed("08:00", "21:00") }),
      changes: [edited("2026-11-10T18:00:00.000Z", timed("08:00"), timed("08:00", "20:00"))],
      timeZone: LA,
    });
    expect(times(h, "2026-11-15")).toEqual(["08:00", "21:00"]);
    expect(times(h, "2026-11-09")).toEqual(["08:00"]);
  });

  it("reads an old-shape schedule in an entry", () => {
    const h = scheduleHistory({
      medication: med({ schedule: timed("08:00", "20:00") }),
      changes: [
        edited("2026-11-18T18:00:00.000Z", { type: "scheduled", times: ["07:30"] }, timed("08:00", "20:00")),
      ],
      timeZone: LA,
    });
    expect(times(h, "2026-11-17")).toEqual(["07:30"]);
  });

  it("falls back to stoppedOn when no entry records the stop", () => {
    const h = scheduleHistory({
      medication: med({ status: "discontinued", stoppedOn: "2026-11-18" }),
      timeZone: LA,
    });
    expect(h.takenOn("2026-11-17")).toBe(true);
    expect(h.takenOn("2026-11-18")).toBe(false);
  });

  describe("interval rules", () => {
    const every = (hours: number, startsAt: string, from: "due" | "given" = "due"): MedicationSchedule => ({
      type: "interval",
      everyMinutes: hours * 60,
      from,
      startsAt,
    });
    const asNeeded: MedicationSchedule = { type: "asNeeded" };
    const spans = (h: ReturnType<typeof scheduleHistory>, from: string, to: string) =>
      h.intervalsBetween(Date.parse(from), Date.parse(to)).map((s) => ({
        every: s.rule.everyMinutes / 60,
        from: Number.isFinite(s.from) ? new Date(s.from).toISOString() : s.from,
        to: Number.isFinite(s.to) ? new Date(s.to).toISOString() : s.to,
      }));
    // With history, a rule holds from when the medication was added.
    const ADDED = "2026-01-01T00:00:00.000Z";
    const SIX = every(6, "2026-11-10T16:00:00.000Z");
    const FOUR = every(4, "2026-11-18T20:00:00.000Z");

    it("a 6 h to 4 h change on a day reads both rules, split at the change", () => {
      const change = "2026-11-18T20:00:00.000Z";
      const h = scheduleHistory({
        medication: med({ schedule: FOUR }),
        changes: [edited(change, SIX, FOUR)],
        timeZone: LA,
      });
      // The 18th, midnight to midnight in Los Angeles.
      expect(spans(h, "2026-11-18T08:00:00.000Z", "2026-11-19T08:00:00.000Z")).toEqual([
        { every: 6, from: ADDED, to: change },
        { every: 4, from: change, to: Number.POSITIVE_INFINITY },
      ]);
      expect(spans(h, "2026-11-16T08:00:00.000Z", "2026-11-17T08:00:00.000Z")).toEqual([
        { every: 6, from: ADDED, to: change },
      ]);
      // An interval has no clock slots.
      expect(times(h, "2026-11-18")).toEqual([]);
    });

    it("a dose edit under one rule doesn't split it", () => {
      const doseEdit = entry("2026-11-15T18:00:00.000Z", {
        medicationId: MED,
        change: "changed",
        fields: ["dose"],
        before: { dose: "1 tablet" },
        after: { dose: "2 tablets" },
      });
      const h = scheduleHistory({ medication: med({ schedule: SIX }), changes: [doseEdit], timeZone: LA });
      expect(spans(h, "2026-11-14T08:00:00.000Z", "2026-11-17T08:00:00.000Z")).toEqual([
        { every: 6, from: ADDED, to: Number.POSITIVE_INFINITY },
      ]);
    });

    it("as needed to an interval and back: the rule only between", () => {
      const on = "2026-11-15T18:00:00.000Z";
      const off = "2026-11-17T18:00:00.000Z";
      const h = scheduleHistory({
        medication: med({ schedule: asNeeded }),
        changes: [edited(on, asNeeded, SIX), edited(off, SIX, asNeeded)],
        timeZone: LA,
      });
      expect(spans(h, "2026-11-14T08:00:00.000Z", "2026-11-20T08:00:00.000Z")).toEqual([
        { every: 6, from: on, to: off },
      ]);
      expect(spans(h, "2026-11-18T08:00:00.000Z", "2026-11-20T08:00:00.000Z")).toEqual([]);
      expect(times(h, "2026-11-16")).toEqual([]);
    });

    it("clock slots to an interval: the days before keep their slots", () => {
      const h = scheduleHistory({
        medication: med({ schedule: SIX }),
        changes: [edited("2026-11-18T18:00:00.000Z", timed("08:00", "20:00"), SIX)],
        timeZone: LA,
      });
      expect(times(h, "2026-11-17")).toEqual(["08:00", "20:00"]);
      expect(times(h, "2026-11-18")).toEqual([]);
      expect(spans(h, "2026-11-17T08:00:00.000Z", "2026-11-19T08:00:00.000Z")).toEqual([
        { every: 6, from: "2026-11-18T18:00:00.000Z", to: Number.POSITIVE_INFINITY },
      ]);
    });

    it("none while stopped", () => {
      const h = scheduleHistory({
        medication: med({ schedule: SIX, status: "discontinued", stoppedOn: "2026-11-18" }),
        changes: [status("2026-11-18T18:00:00.000Z", "stopped")],
        timeZone: LA,
      });
      expect(spans(h, "2026-11-17T08:00:00.000Z", "2026-11-20T08:00:00.000Z")).toEqual([
        { every: 6, from: ADDED, to: "2026-11-18T08:00:00.000Z" },
      ]);
    });
  });

  it("a time that was a pass's when given names that pass; one its day no longer has names nothing", () => {
    const h = scheduleHistory({
      medication: med({ schedule: inPass }),
      passes: [{ id: MORNING, time: "11:00" }],
      changes: [moved("2026-11-18T18:00:00.000Z", "08:00", "11:00")],
      timeZone: LA,
    });
    const at = { occurredAt: "2026-11-18T16:00:00.000Z", details: { scheduledFor: "08:00" } };
    expect(h.doseName(at)).toEqual({ passId: MORNING, scheduledFor: "08:00" });

    const edit = scheduleHistory({
      medication: med({ schedule: timed("09:00") }),
      changes: [edited("2026-11-18T17:00:00.000Z", timed("08:00"), timed("09:00"))],
      timeZone: LA,
    });
    expect(edit.doseName(at)).toEqual({});
  });
});
