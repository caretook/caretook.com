import type { PassRow } from "./medicationPasses.sync";
import type { MedicationRow, RecipientRow } from "./medications.sync";
import type { EntryRow } from "../timeline/timeline.sync";
import type { SyncDb } from "../sync/index";
import type { PrepMedication, VisitPrepData, VisitWindow } from "../appointments/visitPrep";

import { DatabaseSync } from "node:sqlite";
import { passMovedId, REMOVED_PASS, resolveUnits, scheduleText } from "@caretook/data/schema";
import { wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { visitPrepSection } from "../appointments/visitPrep";
import { toDueDoses } from "./dueDoses.sync";
import { drizzleSchema } from "../sync/schema";
import { createPass, toPass, toPasses, updatePass } from "./medicationPasses.sync";

// A deleted pass's name is scrubbed: it stays a pass, so the
// schedules that named it keep its time, and the missed doses read from them
// are the same as before the delete.

const ZONE = "America/Los_Angeles";
// A uuid: schedules in change entries are parsed.
const PASS_AM = "5f0c2d1e-7a3b-4c8d-9e6f-1a2b3c4d5e6f";
const AT = "2026-11-01T16:00:00.000000Z";

const passRow = (overrides: Partial<PassRow> = {}): PassRow => ({
  id: PASS_AM,
  group_id: "g1",
  recipient_id: "r1",
  name: "Morning",
  time: "08:00",
  timing: null,
  sort_order: 0,
  deleted_at: null,
  created_at: AT,
  updated_at: AT,
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});
/** The row as the delete's trigger leaves it: no name, its time kept. */
const SCRUBBED = passRow({ name: "", deleted_at: "2026-11-19T08:15:00.000000Z" });

describe("toPass", () => {
  it("reads a live pass", () => {
    expect(toPass(passRow())).toEqual({
      id: PASS_AM,
      groupId: "g1",
      recipientId: "r1",
      name: "Morning",
      time: "08:00",
      timing: null,
      sortOrder: 0,
      deletedAt: null,
    });
  });

  it("reads its timing from JSON, and one it can't read as a clock time", () => {
    const timing = {
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: "2026-11-18T16:00:00.000Z",
    };
    expect(toPass(passRow({ timing: JSON.stringify(timing) }))?.timing).toEqual(timing);
    expect(toPass({ ...SCRUBBED, timing: JSON.stringify(timing) })?.timing).toEqual(timing);
    for (const unread of ["{", "null", JSON.stringify({ ...timing, everyMinutes: 90 })])
      expect(toPass(passRow({ timing: unread }))?.timing).toBeNull();
  });

  it("keeps a deleted pass whose name the delete cleared, with its time", () => {
    expect(toPass(SCRUBBED)).toMatchObject({ id: PASS_AM, name: "", time: "08:00" });
    expect(toPass(SCRUBBED)?.deletedAt).toBeTruthy();
    expect(toPass({ ...SCRUBBED, name: null })).toMatchObject({ name: "", time: "08:00" });
    expect(
      toPasses([
        SCRUBBED,
        passRow({ id: "0b9e6a3c-4a51-4f0e-9a7e-2c6d1f8e7b21", name: "Evening", time: "20:00" }),
      ]),
    ).toHaveLength(2);
  });

  it("drops a half-synced row: a live one with no name, or any with no group or time", () => {
    expect(toPass(passRow({ name: "" }))).toBeNull();
    expect(toPass(passRow({ name: null }))).toBeNull();
    expect(toPass(passRow({ group_id: null }))).toBeNull();
    expect(toPass({ ...SCRUBBED, time: null })).toBeNull();
  });

  it("names a deleted pass Removed med time in a schedule", () => {
    const schedule = { type: "scheduled" as const, slots: [{ passId: PASS_AM }, { time: "20:00" }] };
    expect(scheduleText(schedule, toPasses([SCRUBBED]))).toBe(`${REMOVED_PASS} and 20:00`);
  });
});

// --- Schedule history: an old schedule naming the deleted pass ----------------

// Thu Nov 19, 10:00 in Los Angeles. Lisinopril was in Morning (08:00) until
// 00:30 today, when its schedule moved to a time of its own; Morning was
// deleted after. Yesterday's Morning dose was never logged.
const NOW = new Date("2026-11-19T18:00:00Z");
const MORNING = { type: "scheduled", slots: [{ passId: PASS_AM }] };
const OWN = { type: "scheduled", slots: [{ time: "09:00" }] };

const medicationRow: MedicationRow = {
  id: "m-lis",
  group_id: "g1",
  recipient_id: "r1",
  name: "Lisinopril",
  ingredients: '{"lines":[{"strength":"10 mg"}]}',
  form: null,
  dose: "1 tablet",
  directions: null,
  reason: null,
  schedule: JSON.stringify(OWN),
  status: "current",
  started_on: null,
  stopped_on: null,
  stop_reason: null,
  stop_note: null,
  prescriber_id: null,
  pharmacy_id: null,
  last_filled_on: null,
  quantity: null,
  refills_left: null,
  rx_number: null,
  type: null,
  deleted_at: null,
  created_at: AT,
  updated_at: AT,
  created_by: "u1",
  updated_by: "u1",
};
const changeRow: EntryRow = {
  id: "c-own",
  group_id: "g1",
  recipient_id: "r1",
  kind: "medicationChange",
  occurred_at: "2026-11-19T08:30:00.000000Z",
  time_zone: ZONE,
  title: null,
  body: null,
  details: JSON.stringify({
    medicationId: "m-lis",
    change: "changed",
    fields: ["schedule"],
    before: { schedule: MORNING },
    after: { schedule: OWN },
  }),
  deleted_at: null,
  created_at: "2026-11-19T08:30:00.000000Z",
  updated_at: "2026-11-19T08:30:00.000000Z",
  created_by: "u1",
  updated_by: "u1",
};
const recipientRow: RecipientRow = {
  id: "r1",
  group_id: "g1",
  name: "Sam",
  preferred_name: null,
  time_zone: ZONE,
  date_of_birth: null,
};

describe("toDueDoses with a deleted pass", () => {
  const missedWith = (pass: PassRow) =>
    toDueDoses(
      {
        medications: [medicationRow],
        passes: [pass],
        doses: [],
        lastAnswers: [],
        changes: [changeRow],
        recipient: [recipientRow],
      },
      NOW,
    ).missed.map((s) => [s.medication.id, s.day, s.time, s.passId]);

  it("still misses yesterday's dose at its time, as while it was live", () => {
    const live = missedWith(passRow());
    expect(live).toEqual([["m-lis", "2026-11-18", "08:00", PASS_AM]]);
    expect(missedWith(SCRUBBED)).toEqual(live);
  });
});

describe("visit prep with a deleted pass", () => {
  const window: VisitWindow = { from: "2026-11-15T17:00:00Z", to: NOW.toISOString(), lastVisit: null };
  const lisinopril: PrepMedication = {
    id: "m-lis",
    name: "Lisinopril",
    strength: "10 mg",
    dose: "1 tablet",
    status: "current",
    schedule: OWN as PrepMedication["schedule"],
    deletedAt: null,
  };
  const missedLines = (pass: PassRow) => {
    const data: VisitPrepData = {
      entries: [],
      medications: [lisinopril],
      // Nov 16's Morning dose given; Nov 17's and 18's nothing.
      doses: [
        {
          id: "d16",
          occurredAt: "2026-11-16T16:02:00.000Z",
          details: { medicationId: "m-lis", status: "given", scheduledFor: "08:00", passId: PASS_AM },
        },
      ],
      changes: [
        { id: "c-own", occurredAt: "2026-11-19T08:30:00.000Z", details: JSON.parse(changeRow.details!) },
      ],
      passes: toPasses([pass]),
      periods: [],
      placeNames: new Map(),
      appointmentId: "appt",
      units: resolveUnits(null),
      timeZone: ZONE,
      now: NOW,
    };
    const lines = visitPrepSection(data, window).map((l) => l.text);
    return lines.filter((l) => l.startsWith("Lisinopril 10 mg:"));
  };

  it("counts the old schedule's missed doses as while the pass was live", () => {
    const live = missedLines(passRow());
    expect(live).toEqual(["Lisinopril 10 mg: 2 not recorded (of 3)"]);
    expect(missedLines(SCRUBBED)).toEqual(live);
  });
});

// --- Writes, on a real SQLite ------------------------------------------------

const TABLES = [
  drizzleSchema.careGroups,
  drizzleSchema.careGroupMembers,
  drizzleSchema.careRecipients,
  drizzleSchema.careRecipientHomes,
  drizzleSchema.medications,
  drizzleSchema.medicationPasses,
  drizzleSchema.timelineEntries,
];
type Value = string | number | null;

/** A device's copy: one group with its recipient, a member of `role`, and every write it ran. */
const device = ({ role = "owner", zone = ZONE } = {}) => {
  const sqlite = new DatabaseSync(":memory:");
  const writes: string[] = [];
  const put = (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    sqlite
      .prepare(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
      .run(...(Object.values(row) as Value[]));
  };
  for (const table of TABLES) {
    const { name, columns } = getTableConfig(table);
    sqlite.exec(`CREATE TABLE ${name} (${columns.map((c) => c.name).join(", ")})`);
  }
  put("care_group", { id: "g1", name: "Example family" });
  put("care_group_member", { id: "gm1", group_id: "g1", user_id: "u1", role });
  put("care_recipient", { ...recipientRow, time_zone: zone });

  const context = {
    getAll: (sql: string, params: Value[] = []) => Promise.resolve(sqlite.prepare(sql).all(...params)),
    execute: (sql: string, params: Value[] = []) => {
      writes.push(sql);
      return Promise.resolve(sqlite.prepare(sql).run(...params));
    },
  };
  const powersync = {
    ...context,
    writeLock: (run: (c: typeof context) => unknown) => run(context),
    writeTransaction: (run: (c: typeof context) => unknown) => run(context),
  } as unknown as SyncDb["powersync"];
  const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table}`).all();
  return {
    db: { userId: "u1", powersync, drizzle: wrapPowerSyncWithDrizzle(powersync, { schema: drizzleSchema }) },
    put,
    passes: () => rows("medication_pass") as unknown as PassRow[],
    moved: () => rows("timeline_entry") as unknown as EntryRow[],
    writes,
    /** The columns the one update wrote, beside its stamps. */
    updated: () => {
      const updates = writes.filter((w) => w.startsWith('update "medication_pass"'));
      expect(updates).toHaveLength(1);
      const set = updates[0]?.split(" where ")[0] ?? "";
      const columns = [...set.matchAll(/"(\w+)" = /g)].map(([, column]) => column);
      return columns.filter((c) => c !== "updated_at" && c !== "updated_by");
    },
  };
};

/** An interval timing, its keys in the order the schema stores them. */
const every = (hours: number) => ({
  everyMinutes: hours * 60,
  from: "given" as const,
  startsAt: "2026-11-18T16:30:00.000Z",
  type: "interval" as const,
});
/** A timing as Postgres sends its jsonb: other key order, and spaces. */
const postgresText = ({ type, everyMinutes, from, startsAt }: ReturnType<typeof every>) =>
  `{"from": "${from}", "type": "${type}", "startsAt": "${startsAt}", "everyMinutes": ${everyMinutes}}`;
const BOTH = JSON.stringify({ type: "scheduled", slots: [{ passId: PASS_AM }, { time: "20:00" }] });
const IN_PASS = JSON.stringify(MORNING);

describe("createPass with a timing", () => {
  it.each([
    [ZONE, "08:30"],
    ["Asia/Kathmandu", "22:15"],
  ])("stores it, and its first dose's time in the recipient's zone (%s)", async (zone, time) => {
    const d = device({ zone });
    expect(await createPass(d.db, "g1", { name: "Comfort", timing: every(4) })).toMatchObject({ ok: true });
    expect(d.passes()).toMatchObject([{ name: "Comfort", time, timing: JSON.stringify(every(4)) }]);
    expect(d.moved()).toEqual([]);
  });

  it.each(["", "soon", "2026-02-31T08:00:00Z"])(
    "refuses a first dose it can't read (%j)",
    async (startsAt) => {
      const d = device();
      const res = await createPass(d.db, "g1", { name: "Comfort", timing: { ...every(4), startsAt } });
      expect(res.ok ? [] : res.issues.map((i) => i.path)).toEqual(["timing.startsAt"]);
      expect(d.writes).toEqual([]);
    },
  );

  it("keeps the time given without one, and asks for it", async () => {
    const d = device();
    expect(await createPass(d.db, "g1", { name: "Noon", time: "12:00", timing: null })).toMatchObject({
      ok: true,
    });
    expect(d.passes()).toMatchObject([{ time: "12:00", timing: null }]);
    const res = await createPass(d.db, "g1", { name: "Later" });
    expect(res.ok ? [] : res.issues.map((i) => i.path)).toEqual(["time"]);
  });

  it("refuses a viewer", async () => {
    const d = device({ role: "viewer" });
    expect((await createPass(d.db, "g1", { name: "Comfort", timing: every(4) })).ok).toBe(false);
    expect(d.writes).toEqual([]);
  });
});

describe("updatePass with a timing", () => {
  it("writes the timing alone and one entry with both timings", async () => {
    const d = device();
    d.put("medication_pass", passRow());
    d.put("medication", { ...medicationRow, schedule: IN_PASS });
    expect(await updatePass(d.db, PASS_AM, { timing: every(4) })).toEqual({ ok: true, id: PASS_AM });
    expect(d.updated()).toEqual(["timing"]);
    const [pass] = d.passes();
    expect(pass).toMatchObject({ time: "08:00", timing: JSON.stringify(every(4)) });
    const [entry, ...more] = d.moved();
    expect(more).toEqual([]);
    expect(entry).toMatchObject({
      id: passMovedId(PASS_AM, pass!.updated_at!),
      kind: "medicationChange",
      time_zone: ZONE,
    });
    expect(JSON.parse(entry!.details!)).toEqual({
      change: "passMoved",
      passId: PASS_AM,
      passName: "Morning",
      beforeTime: "08:00",
      afterTime: "08:00",
      beforeTiming: null,
      afterTiming: every(4),
      medicationIds: ["m-lis"],
    });
  });

  it("writes a rename of an interval one alone, its timing in Postgres's text, with no entry", async () => {
    const d = device();
    d.put("medication_pass", passRow({ timing: postgresText(every(4)) }));
    expect((await updatePass(d.db, PASS_AM, { name: "Comfort", timing: every(4) })).ok).toBe(true);
    expect(d.updated()).toEqual(["name"]);
    expect(d.passes()).toMatchObject([{ name: "Comfort", timing: postgresText(every(4)) }]);
    expect(d.moved()).toEqual([]);
  });

  it("keeps a timing this build can't read on a rename", async () => {
    const timing = JSON.stringify({ ...every(4), everyMinutes: 90 });
    const d = device();
    d.put("medication_pass", passRow({ timing }));
    expect((await updatePass(d.db, PASS_AM, { name: "Comfort" })).ok).toBe(true);
    expect(d.updated()).toEqual(["name"]);
    expect(d.passes()).toMatchObject([{ timing }]);
  });

  it("writes nothing when nothing changed", async () => {
    const d = device();
    d.put("medication_pass", passRow({ timing: postgresText(every(4)) }));
    const same = { name: "Morning", time: "08:00", timing: every(4) };
    expect(await updatePass(d.db, PASS_AM, same)).toEqual({ ok: true, id: PASS_AM });
    expect(d.writes).toEqual([]);
  });

  it("goes back to a clock time: null and the time", async () => {
    const d = device();
    d.put("medication_pass", passRow({ timing: postgresText(every(4)) }));
    expect((await updatePass(d.db, PASS_AM, { time: "09:00", timing: null })).ok).toBe(true);
    expect(d.updated().sort()).toEqual(["time", "timing"]);
    expect(d.passes()).toMatchObject([{ time: "09:00", timing: null }]);
    expect(d.moved().map((e) => JSON.parse(e.details!) as unknown)).toMatchObject([
      { beforeTime: "08:00", afterTime: "09:00", beforeTiming: every(4), afterTiming: null },
    ]);
  });

  it("refuses a first dose it can't read", async () => {
    const d = device();
    d.put("medication_pass", passRow());
    const res = await updatePass(d.db, PASS_AM, { timing: { ...every(4), startsAt: "soon" } });
    expect(res.ok ? [] : res.issues.map((i) => i.path)).toEqual(["timing.startsAt"]);
    expect(d.writes).toEqual([]);
  });

  it.each([null, postgresText(every(6))])(
    "refuses a change to an interval while a stopped medication has another slot (from %s)",
    async (timing) => {
      const d = device();
      d.put("medication_pass", passRow({ timing }));
      d.put("medication", { ...medicationRow, schedule: BOTH, status: "completed" });
      const res = await updatePass(d.db, PASS_AM, { name: "Comfort", timing: every(4) });
      const issues = res.ok ? [] : res.issues;
      expect(issues.map((i) => i.path)).toEqual(["timing"]);
      expect(issues[0]?.message).toContain("Lisinopril");
      expect(d.writes).toEqual([]);
    },
  );

  it("doesn't count a deleted medication's other slot", async () => {
    const d = device();
    d.put("medication_pass", passRow());
    d.put("medication", { ...medicationRow, schedule: BOTH, deleted_at: AT });
    expect((await updatePass(d.db, PASS_AM, { timing: every(4) })).ok).toBe(true);
  });

  it("renames one already mixed", async () => {
    const d = device();
    d.put("medication_pass", passRow({ timing: postgresText(every(4)) }));
    d.put("medication", { ...medicationRow, schedule: BOTH });
    expect((await updatePass(d.db, PASS_AM, { name: "Comfort", timing: every(4) })).ok).toBe(true);
    expect(d.updated()).toEqual(["name"]);
  });

  it("refuses a viewer", async () => {
    const d = device({ role: "viewer" });
    d.put("medication_pass", passRow());
    expect((await updatePass(d.db, PASS_AM, { timing: every(4) })).ok).toBe(false);
    expect(d.writes).toEqual([]);
  });
});
