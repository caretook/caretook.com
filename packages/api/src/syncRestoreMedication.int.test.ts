import type { KeptSummary } from "@caretook/data/domain";

import {
  FILL_UNDO_METADATA,
  getDb,
  medicationPassService,
  medicationService,
  PASS_REWRITE_METADATA,
  providerService,
} from "@caretook/data";
import { keptSummariesMetadata } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own medication delete: the PATCH clearing
// `deleted_at` brings the medication back with the content the device kept
// (a prescriber or pharmacy deleted since dropped), and its metadata (the
// change entries the device kept) puts the wording of its history back, only
// on the entries the delete stripped.

const ADDED_AT = "2026-11-17T10:00:00.000Z";
const CHANGED_AT = "2026-11-17T11:00:00.000Z";
const RESCHEDULED_AT = "2026-11-17T12:00:00.000Z";

const query = async (text: string, params: unknown[] = []) => getDb().$client.query(text, params);

type Ctx = Parameters<typeof medicationService.create>[0];
type World = { u: { owner: { ctx: Ctx }; admin: { ctx: Ctx } }; group: { id: string } };

const morningOf = async (w: World) => {
  const passes = ok(await medicationPassService.list(w.u.owner.ctx, { groupId: w.group.id })).data;
  const morning = passes.find((p) => p.name === "Morning");
  if (!morning) throw new Error("no Morning pass");
  return morning;
};

/** A medication with three change entries (started, dose changed, rescheduled), written by the admin. */
const medicationWithHistory = async (w: World, name: string) => {
  const ctx = w.u.admin.ctx;
  const medication = ok(
    await medicationService.create(
      ctx,
      {
        groupId: w.group.id,
        name,
        dose: "1 tablet",
        type: "prescription",
        schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
      },
      { changedAt: ADDED_AT },
    ),
  )!;
  ok(await medicationService.update(ctx, medication.id, { dose: "2 tablets" }, { changedAt: CHANGED_AT }));
  ok(
    await medicationService.update(
      ctx,
      medication.id,
      { schedule: { type: "scheduled", slots: [{ time: "09:00" }] } },
      { changedAt: RESCHEDULED_AT },
    ),
  );
  return medication;
};

/** A medication's change entries, live or deleted, oldest first, as stored. */
const entriesOf = async (medicationId: string) =>
  (
    await query(
      `SELECT id, details, created_by, updated_by, occurred_at, deleted_at FROM timeline_entry
        WHERE kind = 'medicationChange' AND details->>'medicationId' = $1 ORDER BY occurred_at`,
      [medicationId],
    )
  ).rows as {
    id: string;
    details: Record<string, unknown>;
    created_by: string;
    updated_by: string;
    occurred_at: Date;
    deleted_at: Date | null;
  }[];

/** What the device keeps before its delete: the live entries, newest first. */
const keptOf = async (medicationId: string): Promise<KeptSummary[]> =>
  (await entriesOf(medicationId)).reverse().map(({ id, details }) => ({ id, details }));

const deleteOp = (id: string) =>
  patchOp("medication", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() });

const undoOp = (id: string, name: string, metadata: string | null) => ({
  ...patchOp("medication", id, {
    deleted_at: null,
    name,
    dose: "2 tablets",
    type: "prescription",
    schedule: JSON.stringify({ type: "scheduled", slots: [{ time: "09:00" }] }),
    updated_at: sqliteTime(),
  }),
  metadata,
});

describe("sync.upload: an Undo of one's own medication delete", () => {
  it("brings the medication back with its content and schedule; another member's and a viewer's are applied, unwritten", async () => {
    const w = await createWorld();
    const { u, group } = w;
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const viewer = clientFor(u.viewer.ctx.authUser);
    const morning = await morningOf(w);
    const doctor = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Iva Lune",
      }),
    )!;
    const pharmacy = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "pharmacy",
        name: "Elm Pharmacy",
      }),
    )!;
    const schedule = {
      type: "scheduled",
      slots: [{ passId: morning.id, amount: "1 tablet" }, { time: "20:00" }],
    };
    const medication = ok(
      await medicationService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Lisinopril",
        strength: "10 mg",
        dose: "1 tablet",
        directions: "With water",
        reason: "Blood pressure",
        type: "prescription",
        schedule: schedule as never,
        prescriberId: doctor.id,
        pharmacyId: pharmacy.id,
        refillsLeft: 3,
        rxNumber: "RX-0001",
      }),
    )!;
    const stored = async () =>
      ok(await medicationService.getById(u.owner.ctx, medication.id, { includeDeleted: true }))!;

    expect(await outcomes(caretaker, [deleteOp(medication.id)])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({
      name: "",
      dose: null,
      prescriberId: null,
      pharmacyId: null,
      schedule: { type: "asNeeded" },
    });
    // The pharmacy is deleted meanwhile: the restore drops it, and isn't blocked.
    ok(await providerService.remove(u.caretaker.ctx, pharmacy.id));

    const undo = patchOp("medication", medication.id, {
      deleted_at: null,
      name: "Lisinopril",
      ingredients: JSON.stringify({ lines: [{ strength: "10 mg" }] }),
      dose: "1 tablet",
      directions: "With water",
      reason: "Blood pressure",
      type: "prescription",
      schedule: JSON.stringify(schedule),
      prescriber_id: doctor.id,
      pharmacy_id: pharmacy.id,
      refills_left: "3",
      rx_number: "RX-0001",
      updated_at: sqliteTime(),
    });
    expect(await outcomes(admin, [undo])).toEqual(["applied"]);
    expect(await outcomes(viewer, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({ name: "" });
    expect((await stored()).deletedAt).not.toBeNull();

    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({
      deletedAt: null,
      name: "Lisinopril",
      ingredients: { lines: [{ strength: "10 mg" }] },
      dose: "1 tablet",
      directions: "With water",
      reason: "Blood pressure",
      type: "prescription",
      status: "current",
      schedule,
      prescriberId: doctor.id,
      pharmacyId: null,
      refillsLeft: 3,
      rxNumber: "RX-0001",
      createdBy: u.caretaker.user.id,
      updatedBy: u.caretaker.user.id,
    });
    // A replay of the Undo, now live: not a delete of theirs to bring back.
    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
  });

  it("refuses the deleter's Undo once they may no longer delete it", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const medication = await medicationWithHistory(w, "Metformin");
    expect(await outcomes(caretaker, [deleteOp(medication.id)])).toEqual(["applied"]);
    await query("UPDATE care_group_member SET role = 'viewer' WHERE group_id = $1 AND user_id = $2", [
      w.group.id,
      w.u.caretaker.user.id,
    ]);
    expect(await outcomes(caretaker, [undoOp(medication.id, "Metformin", null)])).toEqual(["applied"]);
    const stored = ok(
      await medicationService.getById(w.u.owner.ctx, medication.id, { includeDeleted: true }),
    )!;
    expect(stored.name).toBe("");
    expect(stored.deletedAt).not.toBeNull();
  });

  it("puts the kept history back only on the medication's stripped entries", async () => {
    const w = await createWorld();
    const other = await createWorld();
    const { u } = w;
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);

    const metformin = await medicationWithHistory(w, "Metformin");
    const aspirin = await medicationWithHistory(w, "Aspirin");
    const elsewhere = await medicationWithHistory(other, "Metformin");
    const kept = await keptOf(metformin.id);
    const [rescheduledKept, changedKept, startedKept] = kept;
    const [startedId, changedId, rescheduledId] = [startedKept!.id, changedKept!.id, rescheduledKept!.id];
    const aspirinKept = await keptOf(aspirin.id);
    const elsewhereKept = await keptOf(elsewhere.id);

    expect(await outcomes(caretaker, [deleteOp(metformin.id), deleteOp(aspirin.id)])).toEqual([
      "applied",
      "applied",
    ]);
    ok(await medicationService.remove(other.u.admin.ctx, elsewhere.id));
    const before = await entriesOf(metformin.id);
    expect(before.map((e) => e.details)).toEqual([
      { medicationId: metformin.id, change: startedKept!.details.change },
      { medicationId: metformin.id, change: changedKept!.details.change },
      { medicationId: metformin.id, change: rescheduledKept!.details.change },
    ]);

    // The rescheduled entry deleted since (stripped, but not live).
    await query(`UPDATE timeline_entry SET deleted_at = now() WHERE id = $1`, [rescheduledId]);
    // An entry of Metformin's changed since: not as the delete left it.
    const changedSinceId = randomUUID();
    await query(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, time_zone, details, created_by, updated_by)
       SELECT $1, group_id, recipient_id, kind, occurred_at, time_zone, $2::jsonb, created_by, updated_by
         FROM timeline_entry WHERE id = $3`,
      [changedSinceId, JSON.stringify(changedKept!.details), changedId],
    );
    const changedSince = await entriesOf(metformin.id).then((es) => es.find((e) => e.id === changedSinceId)!);

    const payload: KeptSummary[] = [
      rescheduledKept!,
      // Names another medication: the entry still names Metformin.
      { id: changedId, details: { ...changedKept!.details, medicationId: aspirin.id } },
      // Its change differs from the stored one.
      { id: startedId, details: { ...startedKept!.details, change: "stopped" } },
      { id: changedSinceId, details: { ...changedKept!.details, dose: "9 tablets" } },
      // Another medication's, and another group's, entries.
      ...aspirinKept,
      ...elsewhereKept,
    ];
    const metadata = keptSummariesMetadata(payload);

    // Another member's Undo writes no history.
    expect(await outcomes(admin, [undoOp(metformin.id, "Metformin", metadata)])).toEqual(["applied"]);
    const detailsById = async () =>
      Object.fromEntries((await entriesOf(metformin.id)).map((e) => [e.id, e.details]));
    expect(await detailsById()).toEqual({
      ...Object.fromEntries(before.map((e) => [e.id, e.details])),
      [changedSinceId]: changedSince.details,
    });

    expect(await outcomes(caretaker, [undoOp(metformin.id, "Metformin", metadata)])).toEqual(["applied"]);
    expect(ok(await medicationService.getById(u.owner.ctx, metformin.id))).toMatchObject({
      name: "Metformin",
      dose: "2 tablets",
    });

    const after = Object.fromEntries((await entriesOf(metformin.id)).map((e) => [e.id, e]));
    const beforeById = Object.fromEntries(before.map((e) => [e.id, e]));
    // The changed entry: its wording back, still Metformin's, author and time unchanged, updated by the actor.
    expect(after[changedId]!.details).toEqual(changedKept!.details);
    expect(after[changedId]).toMatchObject({
      created_by: u.admin.user.id,
      updated_by: u.caretaker.user.id,
      occurred_at: beforeById[changedId]!.occurred_at,
    });
    // The others stay as they were.
    expect(after[startedId]!.details).toEqual(beforeById[startedId]!.details);
    expect(after[startedId]!.updated_by).toBe(beforeById[startedId]!.updated_by);
    expect(after[rescheduledId]!.details).toEqual(beforeById[rescheduledId]!.details);
    expect(after[rescheduledId]!.deleted_at).not.toBeNull();
    expect(after[changedSinceId]!.details).toEqual(changedSince.details);
    const stripped = (e: { details: Record<string, unknown> }) => Object.keys(e.details).length === 2;
    expect((await entriesOf(aspirin.id)).every(stripped)).toBe(true);
    expect((await entriesOf(elsewhere.id)).every(stripped)).toBe(true);
    expect(Object.values(after).every((e) => e.details.medicationId === metformin.id)).toBe(true);
  });

  it("still brings the medication back when its metadata is malformed, and writes no history", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const medication = await medicationWithHistory(w, "Metformin");
    expect(await outcomes(caretaker, [deleteOp(medication.id)])).toEqual(["applied"]);
    expect(await outcomes(caretaker, [undoOp(medication.id, "Metformin", "{not json")])).toEqual(["applied"]);
    expect(ok(await medicationService.getById(w.u.owner.ctx, medication.id))).toMatchObject({
      name: "Metformin",
    });
    expect((await entriesOf(medication.id)).every((e) => Object.keys(e.details).length === 2)).toBe(true);
  });

  it("records no refill for an Undo's flagged write of a fill, and one for the same write unflagged", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const medication = await medicationWithHistory(w, "Metformin");
    const kinds = async () =>
      (await entriesOf(medication.id)).map((entry) => (entry.details as { change: string }).change);
    const base = await kinds();
    const fill = (day: string, at: string, metadata?: string) => ({
      ...patchOp("medication", medication.id, { last_filled_on: day, updated_at: at }),
      ...(metadata && { metadata }),
    });
    // The first day a fill has is a refill by its values: flagged as an Undo's, it is none.
    expect(await outcomes(caretaker, [fill("2026-11-20", sqliteTime(), FILL_UNDO_METADATA)])).toEqual([
      "applied",
    ]);
    expect(await kinds()).toEqual(base);
    expect(await outcomes(caretaker, [fill("2026-12-20", sqliteTime(60_000))])).toEqual(["applied"]);
    expect(await kinds()).toEqual([...base, "refilled"]);
  });

  it("still drops a pass rewrite's schedule", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const medication = await medicationWithHistory(w, "Metformin");
    const stored = async () =>
      ok(await medicationService.getById(w.u.owner.ctx, medication.id, { includeDeleted: true }))!;
    const rewrite = {
      ...patchOp("medication", medication.id, {
        schedule: JSON.stringify({ type: "scheduled", slots: [{ time: "21:00" }] }),
        updated_at: sqliteTime(),
      }),
      metadata: PASS_REWRITE_METADATA,
    };
    expect(await outcomes(caretaker, [rewrite])).toEqual(["applied"]);
    expect((await stored()).schedule).toEqual({ type: "scheduled", slots: [{ time: "09:00" }] });
  });
});
