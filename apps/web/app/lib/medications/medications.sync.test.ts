import type { DueDosesInput, MedicationSchedule } from "@caretook/data/schema";
import type { MedicationRow } from "./medications.sync";
import type { EntryRow } from "../timeline/timeline.sync";

import { doseSlotId, medicationChangeId, passMoved } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  groupDosesQuery,
  medicationEntriesQuery,
  medicationNamesQuery,
  medicationsQuery,
  plannedSlotId,
  quickAddRows,
  toMedication,
  toMedicationEntries,
  toMedicationEntry,
  toMedications,
} from "./medications.sync";
import { dayBounds, dayInZone } from "@caretook/data/domain";
import { entriesQuery } from "../timeline/timeline.sync";
import { doseSlotWritten } from "../assistant/doseSlotWritten";

const MEDICATION_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a1001";

const row = (overrides: Partial<MedicationRow> = {}): MedicationRow => ({
  id: MEDICATION_ID,
  group_id: "g1",
  recipient_id: "r1",
  name: "Lisinopril",
  ingredients: '{"lines":[{"strength":"10 mg"}]}',
  form: "tablet",
  dose: "1 tablet",
  directions: null,
  reason: "Blood pressure",
  schedule: JSON.stringify({ type: "scheduled", times: ["08:00", "20:00"] }),
  status: "current",
  started_on: "2026-10-01",
  stopped_on: null,
  stop_reason: null,
  stop_note: null,
  prescriber_id: null,
  pharmacy_id: null,
  last_filled_on: null,
  quantity: null,
  refills_left: 2,
  rx_number: null,
  type: "prescription",
  deleted_at: null,
  created_at: "2026-11-17T21:45:25.229000Z",
  updated_at: "2026-11-17T21:45:25.229000Z",
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});

it("makes a medication's strength from its ingredients, and shows it without one it can't read", () => {
  const read = (ingredients: string | null) => toMedications([row({ ingredients })])[0];
  expect(read('{"lines": [{"strength": "10 mg"}]}')).toMatchObject({
    strength: "10 mg",
    ingredients: { lines: [{ strength: "10 mg" }] },
  });
  expect(read('{"lines": [{"name": "zinc", "strength": "11 mg"}]}')?.strength).toBe("zinc 11 mg");
  for (const bad of [null, "{", '{"lines": 3}'])
    expect(read(bad)).toMatchObject({ name: "Lisinopril", strength: null, ingredients: null });
});

const entryRow = (overrides: Partial<EntryRow> = {}): EntryRow => ({
  id: "e1",
  group_id: "g1",
  recipient_id: "r1",
  kind: "dose",
  occurred_at: "2026-11-17T16:05:00.000000Z",
  time_zone: "America/Los_Angeles",
  title: null,
  body: null,
  details: JSON.stringify({ medicationId: MEDICATION_ID, status: "given", amount: "1 tablet" }),
  deleted_at: null,
  created_at: "2026-11-17T16:05:10.000000Z",
  updated_at: "2026-11-17T16:05:10.000000Z",
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});

describe("toMedication", () => {
  it("maps a synced row: the schedule from JSON, dates as they are, ISO timestamps", () => {
    expect(toMedication(row())).toMatchObject({
      id: MEDICATION_ID,
      groupId: "g1",
      recipientId: "r1",
      name: "Lisinopril",
      form: "tablet",
      // Stored in the old shape (an older build's), read as time slots.
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
      status: "current",
      startedOn: "2026-10-01",
      refillsLeft: 2,
      deletedAt: null,
      updatedAt: "2026-11-17T21:45:25.229Z",
    });
  });

  it("skips a row it can't show: no name, no group, or a schedule from a newer app", () => {
    expect(toMedication(row({ name: null }))).toBeNull();
    expect(toMedication(row({ group_id: null }))).toBeNull();
    expect(toMedication(row({ schedule: JSON.stringify({ type: "everyOtherDay" }) }))).toBeNull();
    expect(toMedication(row({ schedule: "{" }))).toBeNull();
    expect(toMedications([row(), row({ id: "m2", schedule: null })]).map((m) => m.id)).toEqual([
      MEDICATION_ID,
    ]);
  });

  it("reads an unknown form or stop reason as none, and an unknown status as current", () => {
    expect(toMedication(row({ form: "lozenge", stop_reason: "recalled", status: "paused" }))).toMatchObject({
      form: null,
      stopReason: null,
      status: "current",
    });
  });

  it("reads its type, and an unknown or missing one as not set", () => {
    expect(toMedication(row())?.type).toBe("prescription");
    expect(toMedication(row({ type: "supplement" }))?.type).toBe("supplement");
    expect(toMedication(row({ type: "vitamin" }))?.type).toBeNull();
    expect(toMedication(row({ type: null }))?.type).toBeNull();
  });
});

describe("toMedicationEntry", () => {
  it("maps a dose and a medication change", () => {
    expect(toMedicationEntry(entryRow())).toEqual({
      id: "e1",
      groupId: "g1",
      kind: "dose",
      occurredAt: "2026-11-17T16:05:00.000Z",
      timeZone: "America/Los_Angeles",
      createdAt: "2026-11-17T16:05:10.000Z",
      createdBy: "u1",
      details: { medicationId: MEDICATION_ID, status: "given", amount: "1 tablet" },
    });
    const change = { medicationId: MEDICATION_ID, change: "changed", fields: ["dose"] };
    expect(
      toMedicationEntry(entryRow({ kind: "medicationChange", details: JSON.stringify(change) })),
    ).toMatchObject({
      kind: "medicationChange",
      details: change,
    });
  });

  it("skips other kinds and malformed details", () => {
    expect(toMedicationEntry(entryRow({ kind: "note", details: null }))).toBeNull();
    expect(toMedicationEntry(entryRow({ details: JSON.stringify({ status: "given" }) }))).toBeNull();
    expect(toMedicationEntry(entryRow({ kind: "medicationChange" }))).toBeNull();
    expect(toMedicationEntries([entryRow(), entryRow({ id: "e2", details: "{" })]).map((e) => e.id)).toEqual([
      "e1",
    ]);
  });
});

describe("medication queries", () => {
  it("lists current medications first, then by name, without deleted ones", () => {
    const { sql, params } = medicationsQuery("g1");
    expect(sql).toContain("deleted_at IS NULL");
    expect(sql).toMatch(/ORDER BY status = 'current' DESC, name COLLATE NOCASE, id/);
    expect(params).toEqual(["g1"]);
    expect(medicationsQuery("g1", { includeDeleted: true }).sql).not.toContain("deleted_at IS NULL");
  });

  it("filters by status and by every search word, in the name or the reason", () => {
    const { sql, params } = medicationsQuery("g1", { status: "discontinued", q: "  blood  lis " });
    expect(sql).toContain("status = ?");
    expect(sql.match(/name LIKE \?/g)).toHaveLength(2);
    expect(params).toEqual(["g1", "discontinued", "%blood%", "%blood%", "%lis%", "%lis%"]);
    expect(medicationsQuery("g1", { status: null, q: "" }).params).toEqual(["g1"]);
  });

  it("matches typed % and _ as themselves", () => {
    expect(medicationsQuery("g1", { q: "50%_a\\b" }).params.slice(1)).toEqual([
      "%50\\%\\_a\\\\b%",
      "%50\\%\\_a\\\\b%",
    ]);
  });

  it("reads a medication's doses and changes, or one of the two", () => {
    expect(medicationEntriesQuery(MEDICATION_ID).params).toEqual([MEDICATION_ID]);
    expect(medicationEntriesQuery(MEDICATION_ID).sql).toContain("kind IN ('dose', 'medicationChange')");
    expect(medicationEntriesQuery(MEDICATION_ID, "dose").params).toEqual(["dose", MEDICATION_ID]);
  });

  it("reads a day's doses between two moments, as the device stores times", () => {
    const { sql, params } = groupDosesQuery(
      "g1",
      "2026-11-17T08:00:00.000Z",
      new Date("2026-11-18T08:00:00.000Z"),
    );
    expect(sql).toContain("kind = 'dose'");
    expect(params).toEqual(["g1", "2026-11-17T08:00:00.000000Z", "2026-11-18T08:00:00.000000Z"]);
  });

  it("reads each name once, whatever its case", () => {
    expect(medicationNamesQuery("g1").sql).toContain("GROUP BY name COLLATE NOCASE");
  });

  it("lists doses and medication changes on the timeline, with a kind or without", () => {
    const all = entriesQuery("g1", { kind: null, author: null }, 50);
    expect(all.sql).toContain(
      "kind IN ('note', 'symptom', 'event', 'vital', 'dose', 'medicationChange', 'conditionChange', 'nutrition', 'labResults', 'paperwork')",
    );
    expect(all.params).toEqual(["g1", 51]);
    expect(entriesQuery("g1", { kind: "dose", author: null }, 50).params).toEqual(["g1", "dose", 51]);
  });
});

describe("days in the recipient's zone", () => {
  it("knows the recipient's day when the device is elsewhere", () => {
    // 05:30 UTC on the 18th is still the 17th in Los Angeles.
    const now = new Date("2026-11-18T05:30:00.000Z");
    expect(dayInZone(now, "America/Los_Angeles")).toBe("2026-11-17");
    expect(dayInZone(now, "America/New_York")).toBe("2026-11-18");
    expect(dayBounds(now, "America/Los_Angeles")).toEqual({
      day: "2026-11-17",
      from: new Date("2026-11-17T08:00:00.000Z"),
      to: new Date("2026-11-18T08:00:00.000Z"),
    });
  });

  it("gives a 23-hour day when the clocks go forward and a 25-hour one when they go back", () => {
    const hours = (at: string) => {
      const { from, to } = dayBounds(new Date(at), "America/Los_Angeles");
      return (to.getTime() - from.getTime()) / 3_600_000;
    };
    expect(hours("2026-03-08T20:00:00.000Z")).toBe(23);
    expect(hours("2026-11-01T20:00:00.000Z")).toBe(25);
    expect(dayBounds(new Date("2026-11-01T20:00:00.000Z"), "America/Los_Angeles").from).toEqual(
      new Date("2026-11-01T07:00:00.000Z"),
    );
  });
});

describe("quickAddRows (the Dose sheet's + New medication)", () => {
  const NEW_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a2001";
  const DOSE_ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b9a2002";
  const NOW = "2026-11-18T18:00:00.000000Z";
  const ctx = {
    id: NEW_ID,
    doseId: DOSE_ID,
    now: NOW,
    groupId: "g1",
    recipient: { id: "r1", timeZone: "America/Los_Angeles" },
    userId: "u1",
  };
  const dose = {
    status: "given" as const,
    amount: "2 tablets",
    note: "For a headache",
    occurredAt: "2026-11-18T17:55:00.000Z",
    timeZone: "America/New_York",
  };
  const plan = (medication: Partial<Parameters<typeof quickAddRows>[0]["medication"]> = {}, d = {}) =>
    quickAddRows(
      {
        medication: { name: " Ibuprofen ", dose: "2 tablets", type: "otc", ...medication },
        dose: { ...dose, ...d },
      },
      ctx,
    );

  it("plans the medication (as needed, no maximum, current, the group's recipient), its Started entry and the dose", () => {
    const planned = plan();
    if (!planned.ok) throw new Error(planned.error);
    expect(planned.medication).toMatchObject({
      id: NEW_ID,
      groupId: "g1",
      recipientId: "r1",
      name: "Ibuprofen",
      dose: "2 tablets",
      type: "otc",
      status: "current",
      ingredients: null,
      prescriberId: null,
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: "u1",
    });
    expect(JSON.parse(planned.medication.schedule)).toEqual({ type: "asNeeded" });
    expect(planned.entry).toMatchObject({
      // The id the server derives for the same create, so its upload is one row.
      id: medicationChangeId(NEW_ID, NOW),
      kind: "medicationChange",
      occurredAt: NOW,
      timeZone: "America/Los_Angeles",
      recipientId: "r1",
    });
    expect(JSON.parse(planned.entry!.details)).toMatchObject({
      medicationId: NEW_ID,
      change: "started",
    });
    expect(planned.dose).toMatchObject({
      id: DOSE_ID,
      kind: "dose",
      groupId: "g1",
      recipientId: "r1",
      occurredAt: "2026-11-18T17:55:00.000000Z",
      timeZone: "America/New_York",
      createdAt: NOW,
    });
    expect(JSON.parse(planned.dose.details as string)).toEqual({
      medicationId: NEW_ID,
      status: "given",
      amount: "2 tablets",
      note: "For a headache",
    });
  });

  it("leaves a dose out when none is typed", () => {
    const planned = plan({ dose: null }, { amount: null });
    expect(planned.ok && planned.medication.dose).toBeNull();
  });

  it("needs a name, refused on its field with the dose's own faults; a type is optional, an unknown one refused", () => {
    const refused = plan({ name: "  ", type: null }, { occurredAt: "" });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.error).toBe("The medication is invalid");
    expect(refused.issues.map((i) => i.path)).toEqual(["name", "occurredAt"]);
    expect(refused.issues.find((i) => i.path === "name")?.message).toBe("Enter a name");
    expect(plan({ type: null }).ok).toBe(true);
    const unknown = plan({ type: "vitamin" });
    expect(!unknown.ok && unknown.issues.map((i) => i.path)).toEqual(["type"]);
    const badDose = plan({}, { occurredAt: "" });
    expect(!badDose.ok && badDose.error).toBe("The dose is invalid");
  });
});

describe("plannedSlotId (the device's dose ids)", () => {
  const ZONE = "America/Los_Angeles";
  // Every 4 hours from 23:30 on the 16th (07:30Z on the 17th).
  const interval = {
    type: "interval",
    everyMinutes: 240,
    from: "given",
    startsAt: "2026-11-17T07:30:00.000Z",
  } as const;
  const idAt = (
    occurredAt: string,
    schedule: Parameters<typeof plannedSlotId>[1]["schedule"],
    passes: Parameters<typeof plannedSlotId>[1]["passes"] = [],
  ) =>
    plannedSlotId(
      { occurredAt, details: { medicationId: MEDICATION_ID, status: "given", scheduledFor: "23:30" } },
      { timeZone: ZONE, passes, schedule },
    );

  it("gives an interval dose near midnight its instance's id, keyed by the moment", () => {
    const late = idAt("2026-11-17T08:20:00.000Z", interval);
    expect(late).toBe(idAt("2026-11-17T07:30:00.000Z", interval));
    expect(late).toBe(doseSlotId(MEDICATION_ID, "2026-11-16", "@2026-11-17T07:30:00.000Z", "given"));
    // A clock slot at the same time keeps its day-and-time id.
    const clock: Parameters<typeof plannedSlotId>[1]["schedule"] = {
      type: "scheduled",
      slots: [{ time: "23:30" }],
    };
    expect(idAt("2026-11-17T08:20:00.000Z", clock)).toBe(
      doseSlotId(MEDICATION_ID, "2026-11-16", "23:30", "given"),
    );
  });

  describe("for a medication in a Med time", () => {
    const PASS = "5f0c2d1e-7a3b-4c8d-9e6f-1a2b3c4d5e6f";
    const schedule: MedicationSchedule = { type: "scheduled", slots: [{ passId: PASS }] };
    const clock = { id: PASS, time: "23:30", timing: null, deletedAt: null };
    const everyFour = { ...clock, time: "08:00", timing: interval };
    type Passes = Parameters<typeof plannedSlotId>[1]["passes"];
    const inPass = (pass: Passes[number], dose: { slotAt?: string; scheduledFor?: string }) =>
      plannedSlotId(
        {
          occurredAt: "2026-11-17T08:20:00.000Z",
          details: {
            medicationId: MEDICATION_ID,
            status: "given",
            passId: PASS,
            scheduledFor: dose.scheduledFor ?? "23:30",
          },
          slotAt: dose.slotAt,
        },
        { timeZone: ZONE, passes: [pass], schedule },
      );

    it("takes an interval Med time's instance's id, by the moment it names or the one its time gives", () => {
      const id = doseSlotId(MEDICATION_ID, "2026-11-16", "@2026-11-17T07:30:00.000Z", "given");
      expect(inPass(everyFour, { slotAt: "2026-11-17T07:30:00.000Z" })).toBe(id);
      expect(inPass(everyFour, {})).toBe(id);
      // A deleted one keeps its last timing for schedules still naming it.
      expect(inPass({ ...everyFour, deletedAt: "2026-11-17T08:00:00.000000Z" }, {})).toBe(id);
    });

    it("gives a backdated dose the id the server's quick entry gives it, by the Med time's timing then", () => {
      // At 23:30 until the 18th, every 4 hours since.
      const now = { ...clock, timing: interval };
      const moved = {
        id: "moved",
        occurredAt: "2026-11-18T18:00:00.000Z",
        details: passMoved(clock, { ...now, name: "Night" }, [MEDICATION_ID]),
      };
      const occurredAt = "2026-11-17T08:20:00.000Z";
      const then: DueDosesInput = {
        medications: [
          {
            id: MEDICATION_ID,
            name: "Lisinopril",
            strength: null,
            dose: null,
            schedule,
            status: "current",
            deletedAt: null,
          },
        ],
        passes: [now],
        doses: [],
        lastAnswers: [],
        changes: [moved],
        now: new Date(occurredAt),
        timeZone: ZONE,
      };
      const server = doseSlotWritten(then, { medicationId: MEDICATION_ID, status: "given", occurredAt });
      expect(server?.id).toBe(doseSlotId(MEDICATION_ID, "2026-11-16", PASS, "given"));
      const details = {
        medicationId: MEDICATION_ID,
        status: "given",
        passId: PASS,
        scheduledFor: "23:30",
      } as const;
      expect(plannedSlotId({ occurredAt, details }, { timeZone: ZONE, passes: [now], schedule }, then)).toBe(
        server?.id,
      );
    });

    it("names no slot for a backdated dose of a past interval round once the Med time is on a clock time, as the server's quick entry", () => {
      // Every 4 hours until the 18th, at 08:00 since.
      const before = { ...clock, timing: interval };
      const now = { ...clock, time: "08:00" };
      const moved = {
        id: "moved",
        occurredAt: "2026-11-18T18:00:00.000Z",
        details: passMoved(before, { ...now, name: "Night" }, [MEDICATION_ID]),
      };
      const occurredAt = "2026-11-17T08:20:00.000Z";
      const then: DueDosesInput = {
        medications: [
          {
            id: MEDICATION_ID,
            name: "Lisinopril",
            strength: null,
            dose: null,
            schedule,
            status: "current",
            deletedAt: null,
          },
        ],
        passes: [now],
        doses: [],
        lastAnswers: [],
        changes: [moved],
        now: new Date(occurredAt),
        timeZone: ZONE,
      };
      // The server's quick entry skips the round: the dose takes a random id.
      expect(doseSlotWritten(then, { medicationId: MEDICATION_ID, status: "given", occurredAt })).toBeNull();
      const details = {
        medicationId: MEDICATION_ID,
        status: "given",
        passId: PASS,
        scheduledFor: "23:30",
      } as const;
      const slotAt = "2026-11-17T07:30:00.000Z";
      const sheet = { timeZone: ZONE, passes: [now], schedule };
      expect(plannedSlotId({ occurredAt, details, slotAt }, sheet, then)).toBeNull();
      expect(plannedSlotId({ occurredAt, details }, sheet, then)).toBeNull();
    });

    it("keeps a clock Med time's id, by its pass and day", () => {
      const id = doseSlotId(MEDICATION_ID, "2026-11-16", PASS, "given");
      expect(inPass(clock, {})).toBe(id);
      expect(inPass(clock, { slotAt: "2026-11-17T07:30:00.000Z" })).toBe(id);
      // A time that places it nowhere: the Med time's own does.
      expect(inPass(clock, { scheduledFor: "08:00" })).toBe(id);
    });
  });
});
