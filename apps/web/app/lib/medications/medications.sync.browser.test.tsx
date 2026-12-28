import type { MedicationRow, RecipientRow } from "./medications.sync";

import {
  doseSlotId,
  FILL_UNDO_METADATA,
  medicationChangeId,
  PASS_REWRITE_METADATA,
  toChangeTime,
} from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { queuedWrites } from "../../../test/database";
import { openDevice } from "../../../test/device";
import { medicationPass, newId } from "../../../test/fixtures";
import {
  ACETAMINOPHEN,
  AMOXICILLIN,
  GROUP,
  LISINOPRIL,
  METFORMIN,
  MORNING,
  RECIPIENT,
  world,
} from "../../routes/app/groups/medications/medicationWorld";
import { readRows } from "../timeline/timeline.sync";
import { removePass } from "./medicationPasses.sync";
import { addToPassLog } from "./passLogs.sync";
import {
  changeMedicationStatus,
  createMedication,
  groupDosesQuery,
  logDose,
  logDoses,
  medicationEntriesQuery,
  medicationQuery,
  medicationsQuery,
  recipientQuery,
  removeDoses,
  removeMedication,
  removeMedicationEntry,
  restoreMedication,
  toMedicationEntries,
  toMedications,
  updateDose,
  updateMedication,
} from "./medications.sync";
import { dayBounds, zonedInstant } from "@caretook/data/domain";

// The medications device module on the test device (medications.mjs's
// device steps, which drove it through `window.caretookModules()`): the list
// query's order, search and parsed schedules, a medication's history newest
// first, the recipient's zone and date of birth; a writer's add, refill edit,
// dose change, discontinue and restart, each writing exactly the change
// entries it should in the same local write; doses logged, edited, found in
// the recipient's day and deleted; and a viewer's writes refused. What the
// server does with these uploads (the same entry ids, one entry each) is
// syncMedications.int.test.ts's; the rows reaching another device are
// roundtrip.mjs's sync matrix (6b).

const ZONE = "America/Los_Angeles";
const device = (role: "caretaker" | "viewer" = "caretaker") =>
  openDevice({
    fixtures: world(),
    role,
  });

type Db = Awaited<ReturnType<typeof device>>["db"];
const changes = async (db: Db, id: string) =>
  (
    await db.powersync.getAll<{ id: string; change: string; time_zone: string; details: string }>(
      "SELECT id, json_extract(details, '$.change') AS change, time_zone, details FROM timeline_entry WHERE kind = 'medicationChange' AND deleted_at IS NULL AND json_extract(details, '$.medicationId') = ? ORDER BY occurred_at, created_at",
      [id],
    )
  ).map((r) => ({ ...r, details: JSON.parse(r.details) as Record<string, unknown> }));
const row = async (db: Db, id: string) => (await readRows<MedicationRow>(db, medicationQuery(id)))[0]!;
/** The queued uploads, each with its local transaction and flag. */
const queued = (db: Db) =>
  db.powersync
    .getAll<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")
    .then((rows) =>
      rows.map((r) => {
        const op = JSON.parse(r.data) as {
          op: string;
          type: string;
          id: string;
          data?: Record<string, unknown>;
          metadata?: string;
        };
        return {
          tx: r.tx_id,
          table: op.type,
          op: op.op,
          id: op.id,
          data: op.data ?? {},
          metadata: op.metadata ?? null,
        };
      }),
    );
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

describe("ingredients", () => {
  const stored = async (db: Db, id: string) =>
    JSON.parse((await row(db, id)).ingredients ?? "null") as Record<string, unknown> | null;
  const LINES = [
    { name: "acetaminophen", strength: "325 mg" },
    { name: "guaifenesin", strength: "200 mg" },
  ];

  test("a strength text sets a plain medication's one line, marked for the server; named lines it leaves alone", async () => {
    const { db } = await device();
    const id = LISINOPRIL.id;
    expect((await updateMedication(db, id, { strength: "40 mg" })).ok).toBe(true);
    expect(await stored(db, id)).toEqual({ lines: [{ strength: "40 mg" }], plain: true });
    expect(toMedications([await row(db, id)])[0]).toMatchObject({
      strength: "40 mg",
      ingredients: { lines: [{ strength: "40 mg" }] },
    });

    await db.powersync.execute("DELETE FROM ps_crud");
    // The same again changes nothing, so nothing goes up.
    expect((await updateMedication(db, id, { strength: "40 mg" })).ok).toBe(true);
    expect(await queued(db)).toEqual([]);

    expect((await updateMedication(db, id, { ingredients: { lines: LINES } })).ok).toBe(true);
    const [edit] = await queued(db);
    expect(Object.keys(edit?.data ?? {}).sort()).toEqual(["ingredients", "updated_at"]);
    expect(await stored(db, id)).toEqual({ lines: LINES });
    expect((await updateMedication(db, id, { strength: "10 mg" })).ok).toBe(true);
    expect(await stored(db, id)).toEqual({ lines: LINES });
    // Taking the named lines off is meant: no mark.
    expect((await updateMedication(db, id, { ingredients: null })).ok).toBe(true);
    expect(await stored(db, id)).toBeNull();
  });

  test("a delete's Undo brings them back", async () => {
    const { db } = await device();
    await updateMedication(db, LISINOPRIL.id, { ingredients: { per: "1 tablet", lines: LINES } });
    const removed = await removeMedication(db, LISINOPRIL.id);
    expect((await row(db, LISINOPRIL.id)).ingredients).toBeNull();
    if (!removed.ok || !removed.kept) throw new Error("not removed");
    expect((await restoreMedication(db, removed.kept)).ok).toBe(true);
    expect(await stored(db, LISINOPRIL.id)).toEqual({ per: "1 tablet", lines: LINES });
  });
});

describe("reading", () => {
  test("the list: current first, then the rest, each by name, with parsed schedules; search by reason among current ones", async () => {
    const { db } = await device();
    const listed = toMedications(await readRows<MedicationRow>(db, medicationsQuery(GROUP)));
    expect(listed.map((m) => `${m.name}:${m.schedule.type}`)).toEqual([
      "Acetaminophen:asNeeded",
      "Latanoprost:scheduled",
      "Lisinopril:scheduled",
      "Metformin:scheduled",
      "Amoxicillin:scheduled",
      "Oxybutynin:scheduled",
    ]);
    const found = await readRows<MedicationRow>(
      db,
      medicationsQuery(GROUP, { q: "blood", status: "current" }),
    );
    expect(found.map((m) => m.name)).toEqual(["Lisinopril"]);
  });

  test("a medication's changes read newest first; the recipient has their zone and date of birth", async () => {
    const { db } = await device();
    const q = medicationEntriesQuery(LISINOPRIL.id, "medicationChange");
    const history = toMedicationEntries(await db.powersync.getAll(q.sql, q.params));
    expect(
      history.map((e) => {
        const details = e.details as { change: string; after?: { strength?: string } };
        return `${details.change}:${details.after?.strength ?? ""}`;
      }),
    ).toEqual(["changed:10 mg", "started:5 mg"]);
    const [recipient] = await readRows<RecipientRow>(db, recipientQuery(GROUP));
    expect(recipient).toMatchObject({ time_zone: ZONE, date_of_birth: RECIPIENT.row.date_of_birth });
  });
});

describe("a writer's medication", () => {
  test("adding writes its Started entry with it, in the recipient's zone; an old-style schedule is stored as sorted slots", async () => {
    const { db } = await device();
    const made = await createMedication(db, GROUP, {
      name: "Sertraline",
      strength: "25 mg",
      form: "tablet",
      dose: "1 tablet",
      reason: "Mood",
      schedule: { type: "scheduled", times: ["20:00", "08:00"] } as never,
    });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const entries = await changes(db, made.id);
    expect(entries.map((e) => [e.change, e.time_zone])).toEqual([["started", ZONE]]);
    expect(JSON.parse((await row(db, made.id)).schedule ?? "null")).toEqual({
      type: "scheduled",
      slots: [{ time: "08:00" }, { time: "20:00" }],
    });
  });

  test("one started on a past day has its Started entry on that day, its id from when it was added", async () => {
    const { db } = await device();
    const made = await createMedication(db, GROUP, {
      name: "Sertraline",
      startedOn: "2025-06-01",
      schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
    });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const entries = await db.powersync.getAll<{ id: string; occurred_at: string }>(
      "SELECT id, occurred_at FROM timeline_entry WHERE kind = 'medicationChange' AND json_extract(details, '$.medicationId') = ?",
      [made.id],
    );
    const addedAt = (await row(db, made.id)).created_at ?? "";
    expect(entries.map((e) => [e.id, toChangeTime(e.occurred_at)])).toEqual([
      [medicationChangeId(made.id, addedAt), zonedInstant("2025-06-01", "00:00", ZONE).toISOString()],
    ]);
  });

  test("a quantity and a first count of refills write no entry; a dose change, a discontinue (with a reason, dated today in the recipient's zone) and a restart write one each", async () => {
    const { db } = await device();
    const id = LISINOPRIL.id;
    expect((await updateMedication(db, id, { refillsLeft: 2, quantity: "30 tablets" })).ok).toBe(true);
    expect((await changes(db, id)).map((e) => e.change)).toEqual(["started", "changed"]);
    expect(await row(db, id)).toMatchObject({ refills_left: 2, quantity: "30 tablets" });

    expect((await updateMedication(db, id, { dose: "2 tablets" })).ok).toBe(true);
    const dose = (await changes(db, id)).at(-1)!;
    expect(dose.details).toMatchObject({
      change: "changed",
      before: { dose: "1 tablet" },
      after: { dose: "2 tablets" },
    });

    const noReason = await changeMedicationStatus(db, id, { status: "discontinued" } as never);
    expect(noReason.ok).toBe(false);
    expect(!noReason.ok && noReason.issues.some((i) => i.path === "stopReason")).toBe(true);
    expect((await row(db, id)).status).toBe("current");

    const stopped = await changeMedicationStatus(db, id, {
      status: "discontinued",
      stopReason: "sideEffects",
      stopNote: "Nausea",
    });
    expect(stopped.ok).toBe(true);
    expect(await row(db, id)).toMatchObject({
      status: "discontinued",
      stop_reason: "sideEffects",
      stopped_on: today(),
    });
    expect((await changeMedicationStatus(db, id, { status: "current" })).ok).toBe(true);
    expect(await row(db, id)).toMatchObject({ status: "current", stopped_on: null });
    expect((await changes(db, id)).map((e) => e.change)).toEqual([
      "started",
      "changed",
      "changed",
      "stopped",
      "resumed",
    ]);
  });

  test("an Undo's write of a fill writes no refill line, whatever its values say, and goes up flagged", async () => {
    const { db } = await device();
    const id = LISINOPRIL.id;
    const kinds = async () => (await changes(db, id)).map((e) => e.change);
    expect((await updateMedication(db, id, { lastFilledOn: "2026-11-20", refillsLeft: 0 })).ok).toBe(true);
    // An older bottle's day, and more refills than before: no refill, so no line.
    const base = await kinds();
    expect((await updateMedication(db, id, { lastFilledOn: "2026-10-20", refillsLeft: 5 })).ok).toBe(true);
    expect(await kinds()).toEqual(base);
    // Its Undo sets a later day and fewer refills: a refill by its values, but nothing happened.
    const undone = await updateMedication(
      db,
      id,
      { lastFilledOn: "2026-11-20", refillsLeft: 0, directions: "Once a day, in the evening." },
      {},
      true,
    );
    expect(undone.ok).toBe(true);
    expect(await row(db, id)).toMatchObject({ last_filled_on: "2026-11-20", refills_left: 0 });
    // The directions it also put back are a change like any other, with no fill in it.
    const after = await changes(db, id);
    expect(after.map((e) => e.change)).toEqual([...base, "changed"]);
    expect(after.at(-1)?.details.after).toEqual({ directions: "Once a day, in the evening." });
    // The fill's own write says it is an Undo's, for the server; the rest goes as any edit.
    const sent = (await queuedWrites(db)).filter((op) => op.type === "medication" && op.id === id);
    const flagged = sent.filter((op) => op.metadata === FILL_UNDO_METADATA);
    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.data).toMatchObject({ last_filled_on: "2026-11-20", refills_left: 0 });
    expect(flagged[0]?.data).not.toHaveProperty("directions");
    expect(sent.at(-2)?.data).toMatchObject({ directions: "Once a day, in the evening." });
    expect(sent.at(-2)?.metadata ?? null).toBeNull();
  });

  test("a refill writes its line, and a save that puts the fill back exactly takes the line with it; any other keeps it", async () => {
    const { db } = await device();
    const id = LISINOPRIL.id;
    const FILL = {
      lastFilledOn: "2026-11-20",
      quantity: "30 tablets",
      refillsLeft: 3,
      rxNumber: "RX 1234567",
    };
    const NEXT = { ...FILL, lastFilledOn: "2026-12-20", refillsLeft: 2 };
    const kinds = async () => (await changes(db, id)).map((e) => e.change);
    const save = async (patch: Parameters<typeof updateMedication>[2]) =>
      expect((await updateMedication(db, id, patch)).ok).toBe(true);
    await save(FILL);
    const base = await kinds();
    expect(base.at(-1)).toBe("refilled");

    // A refill and its Undo: no line left of it, and none for the Undo.
    await save(NEXT);
    expect((await changes(db, id)).at(-1)?.details).toMatchObject({
      change: "refilled",
      before: FILL,
      after: NEXT,
    });
    await save(FILL);
    expect(await kinds()).toEqual(base);
    expect(await row(db, id)).toMatchObject({ last_filled_on: "2026-11-20", refills_left: 3 });

    // Someone changed the quantity since: the fill isn't as the refill left it, so its line stays.
    await save(NEXT);
    await save({ quantity: "90 tablets" });
    await save(FILL);
    expect(await kinds()).toEqual([...base, "refilled"]);

    // A day corrected backwards is no Undo.
    await save(NEXT);
    await save({ lastFilledOn: "2026-12-19" });
    expect(await kinds()).toEqual([...base, "refilled", "refilled"]);

    // Saved with new directions, the line holds both: the Undo keeps it and adds its own, with no fill.
    await save(FILL);
    const before = await kinds();
    await save({ ...NEXT, directions: "Twice a day." });
    await save({ ...FILL, directions: "Once a day." });
    const after = await changes(db, id);
    expect(after.map((e) => e.change)).toEqual([...before, "changed", "changed"]);
    expect(after.at(-1)?.details.after).toEqual({ directions: "Once a day." });

    // No day read, a new Rx number: taken back, no line (it would else read as one more refill).
    const rx = await kinds();
    await save({ rxNumber: "RX 7654321" });
    expect(await kinds()).toEqual([...rx, "refilled"]);
    await save({ rxNumber: FILL.rxNumber });
    expect(await kinds()).toEqual(rx);
  });

  test("the Undo of an edit that took a refill back gives the refill its line again", async () => {
    const { db } = await device();
    const id = LISINOPRIL.id;
    const fill = { lastFilledOn: "2026-11-20", refillsLeft: 3 };
    const next = { lastFilledOn: "2026-12-20", refillsLeft: 2 };
    const kinds = async () => (await changes(db, id)).map((e) => e.change);
    expect((await updateMedication(db, id, fill)).ok).toBe(true);
    const base = await kinds();
    expect((await updateMedication(db, id, next)).ok).toBe(true);
    // The edit puts the fill back, so the refill's line goes; then that edit is undone.
    const edit = await updateMedication(db, id, fill);
    expect(edit).toMatchObject({ ok: true, tookRefillBack: true });
    expect(await kinds()).toEqual(base);
    expect((await updateMedication(db, id, next, {}, !(edit.ok && edit.tookRefillBack))).ok).toBe(true);
    expect(await kinds()).toEqual([...base, "refilled"]);
    expect((await changes(db, id)).at(-1)?.details.after).toMatchObject(next);
  });

  test("deleting is soft: it leaves the list and keeps its change entries", async () => {
    const { db } = await device();
    expect((await removeMedication(db, LISINOPRIL.id)).ok).toBe(true);
    expect((await row(db, LISINOPRIL.id)).deleted_at).toBeTruthy();
    const listed = await readRows<MedicationRow>(db, medicationsQuery(GROUP));
    expect(listed.some((m) => m.id === LISINOPRIL.id)).toBe(false);
    expect(await changes(db, LISINOPRIL.id)).toHaveLength(2);
  });
});

describe("new med times added with a medication", () => {
  const NOON = { id: newId(), name: "Noon", time: "12:00" };
  const inNoon = { type: "scheduled" as const, slots: [{ passId: NOON.id }] };
  const steps = async (db: Db) => {
    const ops = await queued(db);
    expect(new Set(ops.map((o) => o.tx)).size).toBe(1);
    return ops.map((o) => `${o.op} ${o.table}`);
  };

  test("adding one queues the med time, the medication and its Started entry, in that order, as one write", async () => {
    const { db } = await device();
    const made = await createMedication(
      db,
      GROUP,
      { name: "Sertraline", schedule: inNoon },
      { passes: [NOON] },
    );
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(await steps(db)).toEqual(["PUT medication_pass", "PUT medication", "PUT timeline_entry"]);
    expect((await queued(db))[0]).toMatchObject({
      id: NOON.id,
      data: { group_id: GROUP, recipient_id: RECIPIENT.id, name: "Noon", time: "12:00", sort_order: 2 },
    });
    expect(JSON.parse((await row(db, made.id)).schedule ?? "null")).toEqual(inNoon);
  });

  test("an edit queues the med time, the medication and its change entry, as one write", async () => {
    const { db } = await device();
    const saved = await updateMedication(db, LISINOPRIL.id, { schedule: inNoon }, { passes: [NOON] });
    expect(saved.ok).toBe(true);
    expect(await steps(db)).toEqual(["PUT medication_pass", "PATCH medication", "PUT timeline_entry"]);
    expect((await changes(db, LISINOPRIL.id)).at(-1)?.details).toMatchObject({ after: { schedule: inNoon } });
  });

  const [A, B] = [newId(), newId()];
  const six = ["One", "Two", "Three", "Four", "Five", "Six"].map((name, i) =>
    medicationPass({ name, time: "12:00", sortOrder: i + 2 }),
  );
  test.each([
    ["a name the group has", [], [{ id: A, name: " mORNING ", time: "09:00" }], [`passes.${A}.name`]],
    [
      "two new ones with one name",
      [],
      [
        { id: A, name: "Noon", time: "12:00" },
        { id: B, name: "noon ", time: "13:00" },
      ],
      [`passes.${B}.name`],
    ],
    [
      "a ninth, the eighth new too",
      six.slice(1),
      [
        { id: A, name: "Noon", time: "12:00" },
        { id: B, name: "Late", time: "23:00" },
      ],
      [`passes.${B}.name`],
    ],
    ["a time it can't read", [], [{ id: A, name: "Noon", time: "noon" }], [`passes.${A}.time`]],
  ])("refuses %s on its own field, and writes nothing", async (_what, more, passes, paths) => {
    const { db } = await openDevice({ fixtures: [...world(), ...more], role: "caretaker" });
    const schedule = { type: "scheduled" as const, slots: passes.map(({ id }) => ({ passId: id })) };
    for (const refused of [
      await createMedication(db, GROUP, { name: "Sertraline", schedule }, { passes }),
      await updateMedication(db, LISINOPRIL.id, { schedule }, { passes }),
    ])
      expect(refused.ok ? [] : refused.issues.map((i) => i.path)).toEqual(paths);
    expect(await queued(db)).toEqual([]);
  });

  test("refuses a viewer's", async () => {
    const { db } = await device("viewer");
    const results = [
      await createMedication(db, GROUP, { name: "Nope", schedule: inNoon }, { passes: [NOON] }),
      await updateMedication(db, LISINOPRIL.id, { schedule: inNoon }, { passes: [NOON] }),
    ];
    expect(results.map((r) => r.ok)).toEqual([false, false]);
    expect(await queued(db)).toEqual([]);
  });
});

describe("deleting a pass", () => {
  test("a save whose form still names the deleted pass keeps both amounts at its time, as one dose", async () => {
    const { db } = await device();
    expect((await updateMedication(db, LISINOPRIL.id, { dose: "1 tablet" })).ok).toBe(true);
    expect((await removePass(db, MORNING.id)).ok).toBe(true);
    const stale = {
      type: "scheduled" as const,
      slots: [{ passId: MORNING.id }, { time: "08:00", amount: "2 tablets" }],
    };
    expect((await updateMedication(db, LISINOPRIL.id, { schedule: stale })).ok).toBe(true);
    expect(JSON.parse((await row(db, LISINOPRIL.id)).schedule ?? "null")).toEqual({
      type: "scheduled",
      slots: [{ time: "08:00", amount: "1 tablet + 2 tablets" }],
    });
  });

  test("queues the pass delete and flagged schedule rewrites (B-1006); the local medications drop the pass", async () => {
    const { db } = await device();
    expect((await removePass(db, MORNING.id)).ok).toBe(true);
    const ops = await queued(db);
    expect(new Set(ops.map((o) => o.tx)).size).toBe(1);
    expect(ops.filter((o) => o.table === "medication_pass")).toEqual([
      expect.objectContaining({ op: "PATCH", id: MORNING.id, metadata: null }),
    ]);
    const meds = ops.filter((o) => o.table === "medication");
    expect(meds.map((o) => o.id).sort()).toEqual([LISINOPRIL.id, METFORMIN.id, AMOXICILLIN.id].sort());
    // Flagged, so the server keeps its own rewrite over this device's copy.
    expect(meds.every((o) => o.op === "PATCH" && o.metadata === PASS_REWRITE_METADATA)).toBe(true);
    expect(ops).toHaveLength(4);

    for (const id of [LISINOPRIL.id, METFORMIN.id, AMOXICILLIN.id]) {
      const schedule = JSON.parse((await row(db, id)).schedule ?? "null") as { slots: object[] };
      expect(schedule.slots).not.toContainEqual(expect.objectContaining({ passId: MORNING.id }));
      expect(schedule.slots).toContainEqual({ time: "08:00" });
    }
  });

  test("a medication's own schedule edit is unflagged", async () => {
    const { db } = await device();
    expect(
      (
        await updateMedication(db, LISINOPRIL.id, {
          schedule: { type: "scheduled", slots: [{ time: "09:00" }] },
        })
      ).ok,
    ).toBe(true);
    const ops = await queued(db);
    expect(ops.filter((o) => o.table === "medication")).toEqual([
      expect.objectContaining({ id: LISINOPRIL.id, metadata: null }),
    ]);
  });
});

describe("doses", () => {
  test("a dose is logged, edited, found among the recipient's day's doses, and deleted; one for a medication not on the device is refused", async () => {
    const { db } = await device();
    const logged = await logDose(db, GROUP, {
      medicationId: ACETAMINOPHEN.id,
      status: "given",
      amount: "2 tablets",
    });
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    expect((await updateDose(db, logged.id, { status: "skipped", note: "Asleep" })).ok).toBe(true);
    const { from, to } = dayBounds(new Date(), ZONE);
    const q = groupDosesQuery(GROUP, from, to);
    const day = toMedicationEntries(await db.powersync.getAll(q.sql, q.params));
    expect(day.find((e) => e.id === logged.id)?.details).toMatchObject({ status: "skipped", note: "Asleep" });

    expect((await removeMedicationEntry(db, logged.id)).ok).toBe(true);
    const after = toMedicationEntries(await db.powersync.getAll(q.sql, q.params));
    expect(after.some((e) => e.id === logged.id)).toBe(false);

    const stray = await logDose(db, GROUP, { medicationId: newId(), status: "given" });
    expect(stray.ok).toBe(false);
  });
});

describe("slot ids", () => {
  // 08:05 on Jan 15 2026 in Los Angeles.
  const AT = "2026-01-15T16:05:00.000Z";
  const PASS = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
  const slotDose = (medicationId: string = LISINOPRIL.id) => ({
    medicationId,
    status: "given" as const,
    scheduledFor: "08:00",
    occurredAt: AT,
  });
  const slotId = (medicationId: string = LISINOPRIL.id) =>
    doseSlotId(medicationId, "2026-01-15", "08:00", "given");
  const liveDoses = async (db: Db) =>
    db.powersync.getAll<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL AND occurred_at LIKE '2026-01-15%'",
    );

  test("logDose takes the slot's id; with it live (Log anyway) or deleted (after Undo), a random one", async () => {
    const { db } = await device();
    const first = await logDose(db, GROUP, slotDose());
    expect(first).toEqual({ ok: true, id: slotId() });

    const extra = await logDose(db, GROUP, slotDose());
    expect(extra.ok && extra.id).not.toBe(slotId());
    expect(await liveDoses(db)).toHaveLength(2);

    expect((await removeDoses(db, [slotId()])).ok).toBe(true);
    const again = await logDose(db, GROUP, slotDose());
    expect(again.ok && again.id).not.toBe(slotId());
    expect(await liveDoses(db)).toHaveLength(2);
  });

  test("a dose naming no slot takes a random id; a different answer for the slot its own", async () => {
    const { db } = await device();
    const unnamed = await logDose(db, GROUP, { ...slotDose(), scheduledFor: null });
    expect(unnamed.ok && unnamed.id[14]).toBe("4");
    const skipped = await logDose(db, GROUP, { ...slotDose(), status: "skipped" });
    expect(skipped.ok && skipped.id).toBe(doseSlotId(LISINOPRIL.id, "2026-01-15", "08:00", "skipped"));
  });

  test("two taps at once both save: the second takes a random id", async () => {
    const { db } = await device();
    const [a, b] = await Promise.all([logDose(db, GROUP, slotDose()), logDose(db, GROUP, slotDose())]);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(new Set([a.id, b.id]).size).toBe(2);
    expect([a.id, b.id]).toContain(slotId());
  });

  test("logDoses: slot ids, one row per id in a batch; Given all, Undo, Given all leaves one live dose per slot", async () => {
    const { db } = await device();
    // Two scheduled medications: an as-needed dose names no slot (`slotIdReach`), so its id is random.
    const batch = [slotDose(), slotDose(METFORMIN.id)];
    const first = await logDoses(db, GROUP, batch);
    expect(first.ok && first.ids).toEqual([slotId(), slotId(METFORMIN.id)]);
    expect((await removeDoses(db, first.ok ? first.ids : [])).ok).toBe(true);
    const second = await logDoses(db, GROUP, batch);
    expect(second.ok).toBe(true);
    expect(second.ok && second.ids.some((id) => first.ok && first.ids.includes(id))).toBe(false);
    expect(await liveDoses(db)).toHaveLength(2);

    const twice = await logDoses(db, GROUP, [
      { ...slotDose(), occurredAt: "2026-01-16T16:05:00.000Z" },
      { ...slotDose(), occurredAt: "2026-01-16T16:05:00.000Z" },
    ]);
    expect(twice.ok && new Set(twice.ids).size).toBe(2);
  });

  test("the pass sheet's added dose takes the slot's id, in the log's round", async () => {
    const { db } = await device();
    const added = await addToPassLog(
      db,
      GROUP,
      { passLogId: PASS, passId: PASS, scheduledFor: "08:00", occurredAt: AT },
      { medicationId: LISINOPRIL.id, amount: "1 tablet" },
    );
    expect(added).toEqual({ ok: true, id: doseSlotId(LISINOPRIL.id, "2026-01-15", PASS, "given") });
  });
});

describe("a viewer's device", () => {
  test("refuses every write and changes nothing", async () => {
    const { db } = await device("viewer");
    const results = [
      await createMedication(db, GROUP, { name: "Nope", schedule: { type: "asNeeded" } }),
      await updateMedication(db, LISINOPRIL.id, { dose: "9 tablets" }),
      await removeMedication(db, LISINOPRIL.id),
      await logDose(db, GROUP, { medicationId: LISINOPRIL.id, status: "given" }),
    ];
    expect(results.map((r) => r.ok)).toEqual([false, false, false, false]);
    expect(await row(db, LISINOPRIL.id)).toMatchObject({ dose: "1 tablet", deleted_at: null });
    expect(await db.powersync.getAll("SELECT id FROM ps_crud")).toEqual([]);
  });
});
