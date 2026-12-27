import type { DueDose, DueDosesInput, DueMedication } from "@caretook/data/schema";

import { doseSlotId, dueDoses, passMoved } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { doseSlotFor, doseSlotWritten, repeatsDose, slotNameFor } from "./doseSlotWritten";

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

describe("a dose at night with no slot near", () => {
  const nightInput = (doses: DueDose[], at: string): DueDosesInput => ({
    medications: [medication(MED, { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] })],
    doses,
    lastAnswers: [],
    now: new Date(at),
    timeZone: "UTC",
  });
  const givenAt = (occurredAt: string): DueDose => ({
    id: "n1",
    occurredAt,
    details: { medicationId: MED, status: "given", scheduledFor: "20:00" },
  });
  const written = (doses: DueDose[], occurredAt: string) =>
    doseSlotWritten(nightInput(doses, occurredAt), { medicationId: MED, status: "given", occurredAt });

  test.each(["2026-11-19T00:50:00.000Z", "2026-11-19T02:05:00.000Z"])("at %s names last night's", (at) => {
    expect(written([], at)).toMatchObject({
      named: { passId: null, scheduledFor: "20:00" },
      id: doseSlotId(MED, "2026-11-18", "20:00", "given"),
    });
  });

  test("a retry names it again; one hours after it was given is a dose of its own", () => {
    const at = "2026-11-19T02:05:00.000Z";
    expect(written([givenAt("2026-11-19T02:04:00.000Z")], at)?.named.scheduledFor).toBe("20:00");
    expect(written([givenAt("2026-11-18T20:05:00.000Z")], at)).toBeNull();
  });
});

describe("doseSlotFor on an interval", () => {
  // Every 4 hours from 06:00 UTC on the 19th.
  const rule = { everyMinutes: 240, startsAt: "2026-11-19T06:00:00.000Z" } as const;
  const PASS = "88888888-8888-4888-8888-888888888888";
  const input = (
    schedule: DueMedication["schedule"],
    doses: DueDose[] = [],
    passes: DueDosesInput["passes"] = [],
  ): DueDosesInput => ({
    medications: [medication(MED, schedule)],
    passes,
    doses,
    lastAnswers: [],
    now: new Date("2026-11-19T18:00:00.000Z"),
    timeZone: "UTC",
  });
  const givenAt = (occurredAt: string, passId: string | null = null): DueDose => ({
    id: `d-${occurredAt}`,
    occurredAt,
    details: { medicationId: MED, status: "given", scheduledFor: null, passId },
  });
  // What the device writes: the slot's name, and the id the server's quick entry gives it.
  const written = (data: DueDosesInput, iso: string, batch: Parameters<typeof doseSlotWritten>[2] = []) => {
    const slot = doseSlotWritten(data, { medicationId: MED, status: "given", occurredAt: iso }, batch);
    return slot && { ...slot.named, id: slot.id };
  };
  const instanceId = (at: string) => doseSlotId(MED, at.slice(0, 10), `@${at}`, "given");

  test("from due, names the nearest instance and takes its moment's id", () => {
    const schedule = { type: "interval", from: "due", ...rule } as const;
    expect(written(input(schedule), "2026-11-19T10:20:00.000Z")).toEqual({
      passId: null,
      scheduledFor: "10:00",
      id: instanceId("2026-11-19T10:00:00.000Z"),
    });
  });

  test("from given, names the instance the last dose makes due, early or not", () => {
    const schedule = { type: "interval", from: "given", ...rule } as const;
    const data = input(schedule, [givenAt("2026-11-19T06:30:00.000Z")]);
    expect(written(data, "2026-11-19T10:00:00.000Z")).toEqual({
      passId: null,
      scheduledFor: "10:30",
      id: instanceId("2026-11-19T10:30:00.000Z"),
    });
  });

  test("in an interval Med time, names the Med time and its instance", () => {
    const schedule: DueMedication["schedule"] = { type: "scheduled", slots: [{ passId: PASS }] };
    const passes = [{ id: PASS, time: "06:00", timing: { type: "interval", from: "due", ...rule } }] as const;
    const data = input(schedule, [], [...passes]);
    expect(written(data, "2026-11-19T13:50:00.000Z")).toEqual({
      passId: PASS,
      scheduledFor: "14:00",
      id: instanceId("2026-11-19T14:00:00.000Z"),
    });
  });

  test("from given, a dose earlier in the same batch moves the chain on", () => {
    const schedule = { type: "interval", from: "given", ...rule } as const;
    const first = written(input(schedule), "2026-11-19T06:30:00.000Z");
    expect(first?.scheduledFor).toBe("06:00");
    const batch = [
      {
        occurredAt: "2026-11-19T06:30:00.000Z",
        details: { medicationId: MED, status: "given" as const, passId: null, scheduledFor: "06:00" },
      },
    ];
    expect(written(input(schedule), "2026-11-19T10:00:00.000Z", batch)).toEqual({
      passId: null,
      scheduledFor: "10:30",
      id: instanceId("2026-11-19T10:30:00.000Z"),
    });
  });

  test("a backdated dose takes its slot's id as the med time was then, not as it is now", () => {
    // The Med time was 08:00 until the 18th, every 6 hours since.
    const six = {
      type: "interval",
      everyMinutes: 360,
      from: "due",
      startsAt: "2026-11-18T20:00:00.000Z",
    } as const;
    const now = { id: PASS, name: "Comfort", time: "08:00", timing: six };
    const moved = {
      id: "moved",
      occurredAt: "2026-11-18T18:00:00.000Z",
      details: passMoved({ time: "08:00", timing: null }, now, [MED]),
    };
    const schedule: DueMedication["schedule"] = { type: "scheduled", slots: [{ passId: PASS }] };
    const iso = "2026-11-17T08:10:00.000Z";
    const data = { ...input(schedule, [], [now]), changes: [moved], now: new Date(iso) };
    expect(written(data, iso)).toEqual({
      passId: PASS,
      scheduledFor: "08:00",
      id: doseSlotId(MED, "2026-11-17", PASS, "given"),
    });
  });

  test("a clock schedule names its slot as slotNameFor does", () => {
    const schedule: DueMedication["schedule"] = { type: "scheduled", slots: [{ time: "08:00" }] };
    const slot = doseSlotFor(
      input(schedule),
      { medicationId: MED, status: "given" },
      new Date("2026-11-19T08:30:00.000Z"),
    );
    expect(slot && { passId: slot.passId, time: slot.time }).toEqual({ passId: null, time: "08:00" });
  });
});

describe("repeatsDose", () => {
  const slot = { status: "given", passId: null, scheduledFor: "08:00" } as const;
  const recorded = { ...slot, amount: "2 tablets", note: "with breakfast" };

  test("a dose saying nothing different repeats the one recorded", () => {
    expect(repeatsDose(slot, recorded)).toBe(true);
    expect(repeatsDose({ ...slot, amount: "2 tablets" }, recorded)).toBe(true);
    expect(repeatsDose({ ...slot, amount: "2 tablets", note: "with breakfast" }, recorded)).toBe(true);
    expect(repeatsDose(slot, { ...slot, amount: null, note: null })).toBe(true);
  });

  test("a different amount or note is a dose of its own", () => {
    expect(repeatsDose({ ...slot, amount: "1 tablet" }, recorded)).toBe(false);
    expect(repeatsDose({ ...slot, note: "late" }, recorded)).toBe(false);
    expect(repeatsDose({ ...slot, amount: "1 tablet" }, { ...slot, amount: null, note: null })).toBe(false);
  });

  test("a dose on the id since edited to another answer or slot is a dose of its own", () => {
    expect(repeatsDose(slot, { ...recorded, status: "skipped" })).toBe(false);
    expect(repeatsDose(slot, { ...recorded, scheduledFor: "10:00" })).toBe(false);
    expect(repeatsDose(slot, { ...recorded, passId: "88888888-8888-4888-8888-888888888888" })).toBe(false);
  });
});
