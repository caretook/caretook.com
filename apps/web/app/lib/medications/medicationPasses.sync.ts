import type {
  MedicationPassContentInput,
  MedicationSchedule,
  PassLike,
  PassTiming,
} from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { LocalMedication, MedicationRow, PendingPass, RecipientRow, SyncTx } from "./medications.sync";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  canAddPass,
  intervalPassMixIssue,
  isIntervalTiming,
  isPassSlot,
  medicationPassContentZSchema,
  medicationsInPass,
  medicationUpdateZSchema,
  nextSortOrder,
  normalizeSchedule,
  PASS_NAME_TAKEN_ISSUE,
  passMoved,
  passMovedId,
  passNameTaken,
  passOtherSlotsIssue,
  PASS_REWRITE_METADATA,
  passTimingZSchema,
  sameSchedule,
  scheduleHasPass,
  sortPasses,
  TOO_MANY_PASSES_MESSAGE,
  withoutPass,
} from "@caretook/data/schema";
import { keptSchedulesMetadata, timeInZone } from "@caretook/data/domain";
import { eq, sql } from "drizzle-orm";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { planMedicationUpdate, recipientQuery, toMedications } from "./medications.sync";
import { toPassTiming } from "./passTiming";
import { medicationPasses, medications, timelineEntries } from "../sync/schema";
import { refuse, invalid } from "../core/api";
import { changedColumns } from "../core/changedColumns";
import { canWrite, forbidden, fromLocalTimestamp, nowTimestamp, readRows } from "../timeline/timeline.sync";

// The group's medication passes (Morning, Evening…) on this device: local
// queries for `useLiveQuery` and loaders, and local writes that check the
// role and the pass rules (medicationPass.ts), like medications.ts. Each
// write is one local transaction, uploaded in order, where
// medicationPassService repeats it idempotently:
// - a retime or a timing change writes its `passMoved` timeline entry (same id as the server's);
// - an edit with medications taken out and put in (`editPass`) checks them
//   all first and writes them with the pass in one transaction;
// - a delete turns the pass into a time of its own in every schedule naming
//   it (no change entries), each rewrite flagged (`PASS_REWRITE_METADATA`) so
//   the server keeps its own rewrite over this device's possibly stale copy;
// - its Undo (`restorePass`) brings the pass back with the schedules the
//   delete replaced in its upload's metadata, and puts them back here where
//   nothing changed them since, flagged the same way.

export type PassRow = DeviceRow<typeof medicationPasses>;

export type LocalPass = PassLike & {
  timing: PassTiming;
  groupId: string;
  recipientId: string;
  /** ISO 8601, or null. A deleted pass still gives schedules naming it their time. */
  deletedAt: string | null;
};

/**
 * A local row as a pass, or null for a half-synced one. A deleted pass's
 * name is empty (a delete scrubs it) but it stays: schedules
 * and missed doses still read its time. Screens name it with `passLabel`.
 */
export const toPass = (row: PassRow): LocalPass | null => {
  if (!row.group_id || !row.time || (!row.name && !row.deleted_at)) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    name: row.name ?? "",
    time: row.time,
    timing: toPassTiming(row.timing),
    sortOrder: row.sort_order ?? 0,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
  };
};

/** Rows as passes in the day's order (`sortPasses`). */
export const toPasses = (rows: PassRow[]) =>
  sortPasses(rows.map(toPass).filter((p): p is LocalPass => p !== null));

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** A group's passes, live ones unless `includeDeleted` (schedules naming a deleted pass need its time). */
export const passesQuery = (groupId: string, { includeDeleted = false } = {}): LocalQuery => ({
  sql: `SELECT * FROM medication_pass
        WHERE group_id = ? ${includeDeleted ? "" : "AND deleted_at IS NULL"}
        ORDER BY time, name COLLATE NOCASE, id`,
  params: [groupId],
});

/** One pass, deleted or not. */
export const passQuery = (id: string): LocalQuery => ({
  sql: "SELECT * FROM medication_pass WHERE id = ?",
  params: [id],
});

/** The group's live medications, any status: whose schedules a pass's change touches. */
export const groupMedicationsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT * FROM medication WHERE group_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE, id`,
  params: [groupId],
});

/** Each pass with the current medications in it (by name), for the Passes screen. */
export const passesWithMedications = (passes: readonly LocalPass[], meds: readonly LocalMedication[]) =>
  passes.map((pass) => ({ pass, medications: medicationsInPass(meds, pass.id) }));

const NO_PASS_ROWS: PassRow[] = [];

/** A loader's read of the group's passes (deleted ones too), for `useSchedulePasses`. */
export const loadSchedulePasses = (db: SyncDb, groupId: string) =>
  readRows<PassRow>(db, passesQuery(groupId, { includeDeleted: true }));

/**
 * The group's passes as schedules need them, live: deleted ones too (a
 * schedule naming one still reads its name and time), in the day's order.
 * `initial` is a loader's `loadSchedulePasses`.
 */
export function useSchedulePasses(groupId: string, initial: PassRow[] = NO_PASS_ROWS) {
  const query = passesQuery(groupId, { includeDeleted: true });
  const rows = useLiveQuery<PassRow>(query.sql, query.params, initial);
  return useMemo(() => toPasses(rows), [rows]);
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export type PassWriteResult = { ok: true; id: string } | Refusal;

const nameTaken = refuse(PASS_NAME_TAKEN_ISSUE.message, [{ ...PASS_NAME_TAKEN_ISSUE }]);
const passMissing = refuse("That med time is gone. It may have been deleted.");

const groupPasses = async (db: SyncDb, groupId: string) =>
  toPasses(await readRows<PassRow>(db, passesQuery(groupId)));

type LivePass = { row: PassRow; pass: LocalPass };

const livePass = async (db: SyncDb, id: string): Promise<LivePass | null> => {
  const [row] = await readRows<PassRow>(db, passQuery(id));
  const pass = row ? toPass(row) : null;
  return row && pass && !pass.deletedAt ? { row, pass } : null;
};

/** A timing as its column holds it: JSON text, or null at a clock time. */
const timingText = (timing: PassTiming | undefined) => (timing ? JSON.stringify(timing) : null);

const sameTiming = (a: PassTiming, b: PassTiming) => (a && b ? sameSchedule(a, b) : !a && !b);

/**
 * What a new pass is made of: a name, and a time, an interval (whose `time` is
 * its first dose's) or as needed (with its typed time).
 */
export type NewPassInput = Pick<MedicationPassContentInput, "name" | "timing"> &
  Partial<Pick<MedicationPassContentInput, "time">>;

/**
 * An interval's clock time: its first dose's, in the recipient's zone. Any
 * time does for a timing that can't be read, which the save refuses anyway:
 * its own issues are then the only ones.
 */
const firstDoseTime = (timing: unknown, timeZone: string) => {
  const read = passTimingZSchema.safeParse(timing);
  return isIntervalTiming(read.data) ? timeInZone(new Date(read.data.startsAt), timeZone) : "00:00";
};

/** Add a pass (a name, and a time or an interval) at the end of the list. Writers only; the name must be free. */
export const createPass = async (
  db: SyncDb,
  groupId: string,
  input: NewPassInput,
): Promise<PassWriteResult> => {
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;
  const [recipient] = await readRows<RecipientRow>(db, recipientQuery(groupId));
  if (!recipient) return refuse("This care group has no care recipient yet");
  const passes = await groupPasses(db, groupId);
  const time =
    input.timing?.type === "interval"
      ? firstDoseTime(input.timing, recipient.time_zone ?? "UTC")
      : input.time;
  const parsed = medicationPassContentZSchema.safeParse({
    ...input,
    time,
    sortOrder: nextSortOrder(passes),
  });
  if (!parsed.success) return invalid("The med time is invalid", parsed.error);
  if (passNameTaken(passes, parsed.data.name)) return nameTaken;
  if (!canAddPass(passes)) return refuse(TOO_MANY_PASSES_MESSAGE);

  const id = crypto.randomUUID();
  const now = nowTimestamp();
  await db.drizzle.insert(medicationPasses).values({
    id,
    groupId,
    recipientId: recipient.id,
    ...parsed.data,
    timing: timingText(parsed.data.timing),
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  });
  return { ok: true, id };
};

/**
 * Rename or retime a pass: its time, or its timing (null: at a clock time). A
 * new time or timing moves every medication in it (they name the pass) and
 * writes one `passMoved` entry on the timeline, in the same transaction, with
 * the id the server derives for the same save. A change to an interval or as
 * needed is refused while a medication in the pass, of any status, has
 * another slot, worded for the timing's kind as the service words it.
 * Only what changed is written; a save that changes nothing writes nothing.
 */
export const updatePass = async (db: SyncDb, id: string, patch: PassPatch): Promise<PassWriteResult> => {
  const live = await livePass(db, id);
  if (!live) return passMissing;
  if (!(await canWrite(db, live.pass.groupId))) return forbidden as Refusal;
  const meds = toMedications(await readRows<MedicationRow>(db, groupMedicationsQuery(live.pass.groupId)));
  const planned = await planPassUpdate(db, live, patch, meds);
  if (!planned.ok) return planned;
  const { write } = planned;
  if (write) await db.drizzle.transaction(async (tx) => write(tx));
  return { ok: true, id };
};

/** What a Med time's edit may change. */
export type PassPatch = Partial<Pick<MedicationPassContentInput, "name" | "time" | "timing">>;

/**
 * `updatePass`'s checks on a live pass, without writing: its write (null when
 * nothing changes), and the pass as it leaves it. `meds` are the group's
 * medications as the write finds them (in the same transaction, after
 * medications taken out before it).
 */
const planPassUpdate = async (
  db: SyncDb,
  { row, pass: existing }: LivePass,
  patch: PassPatch,
  meds: readonly LocalMedication[],
): Promise<{ ok: true; write: ((tx: SyncTx) => Promise<void>) | null; pass: PendingPass } | Refusal> => {
  const id = existing.id;
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  const merged = medicationPassContentZSchema.safeParse({ ...existing, ...defined });
  if (!merged.success) return invalid("The med time is invalid", merged.error);
  const passes = await groupPasses(db, existing.groupId);
  if (passNameTaken(passes, merged.data.name, id)) return nameTaken;

  const timing = merged.data.timing ?? null;
  const pass = { id, name: merged.data.name, time: merged.data.time, timing };
  const retimed = !sameTiming(existing.timing, timing);
  const mixed = retimed && timing ? passOtherSlotsIssue(meds, id, timing) : null;
  if (mixed) return refuse(mixed.message, [mixed]);

  // An unchanged timing keeps its stored text, one this build can't read too.
  const changed = changedColumns(
    row,
    { name: merged.data.name, time: merged.data.time, timing: retimed ? timingText(timing) : row.timing },
    ["timing"],
  );
  if (!Object.keys(changed).length) return { ok: true, write: null, pass };

  const now = nowTimestamp();
  const moved = passMoved(
    existing,
    { ...merged.data, id },
    medicationsInPass(meds, id).map((m) => m.id),
  );
  const [recipient] = moved ? await readRows<RecipientRow>(db, recipientQuery(existing.groupId)) : [];
  const write = async (tx: SyncTx) => {
    await tx
      .update(medicationPasses)
      .set({ ...changed, updatedAt: now, updatedBy: db.userId })
      .where(eq(medicationPasses.id, id));
    if (moved)
      await tx.insert(timelineEntries).values({
        id: passMovedId(id, now),
        groupId: existing.groupId,
        recipientId: existing.recipientId,
        kind: "medicationChange",
        occurredAt: now,
        timeZone: recipient?.time_zone ?? "UTC",
        title: null,
        body: null,
        details: JSON.stringify(moved),
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: db.userId,
        updatedBy: db.userId,
      });
  };
  return { ok: true, write, pass };
};

/**
 * A schedule with a slot in the pass added (last, with no amount of its own):
 * a scheduled one only; anything else, or one already in it, unchanged.
 */
export const withPassSlot = (schedule: MedicationSchedule, passId: string): MedicationSchedule =>
  schedule.type === "scheduled" && !scheduleHasPass(schedule, passId)
    ? { ...schedule, slots: [...schedule.slots, { passId }] }
    : schedule;

/**
 * A schedule with its slot in the pass taken out (unlike a pass's delete, its
 * time goes with it); as needed when that was its only time. Unchanged when
 * it isn't in the pass.
 */
export const withoutPassSlot = (schedule: MedicationSchedule, passId: string): MedicationSchedule => {
  if (schedule.type !== "scheduled" || !scheduleHasPass(schedule, passId)) return schedule;
  const slots = schedule.slots.filter((slot) => !(isPassSlot(slot) && slot.passId === passId));
  return slots.length ? { ...schedule, slots } : { type: "asNeeded" };
};

/** Medications to take out of a pass and to put in it, by id. */
export type PassMedicationsChange = { add: readonly string[]; remove: readonly string[] };

/** A medication's schedule as a Med time's edit sets it (its Undo's). */
export type PassScheduleChange = { medicationId: string; schedule: MedicationSchedule };

/**
 * A Med time's edit: its own fields (`pass`), medications to take out of it
 * and put in it (`medications`), and schedules to set (`schedules`: an Undo
 * putting back what an edit rewrote).
 */
export type PassEdit = {
  pass?: PassPatch;
  medications?: PassMedicationsChange;
  schedules?: readonly PassScheduleChange[];
};

/** A schedule an edit rewrote: before (`prior`) and after. */
export type PassScheduleRewrite = PassScheduleChange & { prior: MedicationSchedule };

/** What an edit changed, for its Undo: the pass as it was, and each schedule it rewrote. */
export type PassEditResult =
  { ok: true; id: string; prior: LocalPass; rewrites: PassScheduleRewrite[] } | Refusal;

/**
 * Edit a Med time and the medications in it, all or nothing: the pass's
 * change (`updatePass`'s) and each medication's new schedule (saved as
 * `updateMedication` saves it, its own change entry and upload each) are
 * all checked before any is written, then written in one local transaction,
 * uploaded as one write. Those leaving the pass (or changed otherwise) go
 * first, so a timing change passes with a medication taken out; then the
 * pass; those joining it last, checked against its new timing. A medication
 * gone, or already as asked, is skipped. Writers only.
 */
export const editPass = async (
  db: SyncDb,
  passId: string,
  { pass: patch = {}, medications = { add: [], remove: [] }, schedules = [] }: PassEdit,
): Promise<PassEditResult> => {
  const live = await livePass(db, passId);
  if (!live) return passMissing;
  if (!(await canWrite(db, live.pass.groupId))) return forbidden as Refusal;
  const meds = toMedications(await readRows<MedicationRow>(db, groupMedicationsQuery(live.pass.groupId)));
  const byId = new Map(meds.map((m) => [m.id, m]));
  const asked = [
    ...medications.remove.map((medicationId) => ({
      medicationId,
      rewrite: (s: MedicationSchedule) => withoutPassSlot(s, passId),
    })),
    ...medications.add.map((medicationId) => ({
      medicationId,
      rewrite: (s: MedicationSchedule) => withPassSlot(s, passId),
    })),
    ...schedules.map(({ medicationId, schedule }) => ({ medicationId, rewrite: () => schedule })),
  ];
  const rewrites = asked.flatMap(({ medicationId, rewrite }) => {
    const medication = byId.get(medicationId);
    if (!medication) return [];
    const schedule = rewrite(medication.schedule);
    return sameSchedule(schedule, medication.schedule) ? [] : [{ medication, schedule }];
  });
  const joins = ({ medication, schedule }: (typeof rewrites)[number]) =>
    scheduleHasPass(schedule, passId) && !scheduleHasPass(medication.schedule, passId);
  const first = rewrites.filter((r) => !joins(r));
  const last = rewrites.filter(joins);

  const leftBefore = new Map(first.map((r) => [r.medication.id, r.schedule]));
  const passPlan = await planPassUpdate(
    db,
    live,
    patch,
    meds.map((m) => ({ ...m, schedule: leftBefore.get(m.id) ?? m.schedule })),
  );
  if (!passPlan.ok) return passPlan;
  const planned: { rewrite: PassScheduleRewrite; write: (tx: SyncTx) => Promise<void> }[] = [];
  const plan = async (rewrites: typeof first, pass?: PendingPass) => {
    for (const { medication, schedule } of rewrites) {
      const result = await planMedicationUpdate(db, medication.id, { schedule }, {}, {}, pass);
      if (!result.ok) return result;
      if (result.write)
        planned.push({
          rewrite: { medicationId: medication.id, prior: medication.schedule, schedule },
          write: result.write,
        });
    }
    return null;
  };
  const refusedFirst = await plan(first);
  if (refusedFirst) return refusedFirst;
  const before = planned.length;
  const refusedLast = await plan(last, passPlan.pass);
  if (refusedLast) return refusedLast;

  const writes = [
    ...planned.slice(0, before).map((p) => p.write),
    ...(passPlan.write ? [passPlan.write] : []),
    ...planned.slice(before).map((p) => p.write),
  ];
  if (writes.length)
    await db.drizzle.transaction(async (tx) => {
      for (const write of writes) await write(tx);
    });
  return { ok: true, id: passId, prior: live.pass, rewrites: planned.map((p) => p.rewrite) };
};

/** A medication's schedule as a pass's delete rewrote it (`rewrite`), and as it was before (`prior`). */
export type PassRewrite = { medicationId: string; prior: MedicationSchedule; rewrite: MedicationSchedule };

/** What a pass's delete took away, for its Undo (`restorePass`); null when it was already gone. */
export type PassRemoval =
  { ok: true; removed: { pass: LocalPass; rewrites: PassRewrite[] } | null } | Refusal;

/**
 * Soft delete a pass, its name scrubbed here as the server's trigger scrubs
 * it. Every live medication in it keeps the pass's time as a time of its own
 * (its amount kept), in the same transaction, with no change entries: the
 * pass's deletion is the change. The rewrites keep screens right until sync;
 * their uploads are flagged, and the server drops their schedule (its delete
 * rewrites the schedules it holds, B-1006). The pass as it was and each
 * schedule's before and after are returned (`removed`) for `restorePass`.
 */
export const removePass = async (db: SyncDb, id: string): Promise<PassRemoval> => {
  const existing = (await livePass(db, id))?.pass;
  if (!existing) return { ok: true, removed: null };
  if (!(await canWrite(db, existing.groupId))) return forbidden as Refusal;
  const meds = toMedications(await readRows<MedicationRow>(db, groupMedicationsQuery(existing.groupId)));
  const rewrites: PassRewrite[] = meds
    .filter((m) => scheduleHasPass(m.schedule, id))
    .map((m) => ({ medicationId: m.id, prior: m.schedule, rewrite: withoutPass(m.schedule, existing) }))
    // The same check the medication's own save runs.
    .filter((m) => medicationUpdateZSchema.safeParse({ schedule: m.rewrite }).success);
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    await tx
      .update(medicationPasses)
      .set({ name: "", deletedAt: now, updatedAt: now, updatedBy: db.userId })
      .where(eq(medicationPasses.id, id));
    // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
    for (const m of rewrites)
      await tx.run(
        sql`UPDATE ${medications} SET schedule = ${JSON.stringify(m.rewrite)}, updated_at = ${now},
              updated_by = ${db.userId}, _metadata = ${PASS_REWRITE_METADATA} WHERE id = ${m.medicationId}`,
      );
  });
  return { ok: true, removed: { pass: existing, rewrites } };
};

/**
 * Undo a pass's delete (`removePass`'s `removed`; writers), in one local
 * transaction: the pass comes back with its name, its upload carrying each
 * schedule the delete replaced (`keptSchedulesMetadata`), which the server
 * puts back where it still fits, with no change entries. Here each one goes
 * back where the medication's schedule is still the delete's rewrite
 * (compared as schedules: the server's rewrite, synced, may order its keys
 * otherwise), so a medication edited since keeps its edit; those writes are
 * flagged (`PASS_REWRITE_METADATA`), and the server keeps its own. Nothing
 * happens unless it is still deleted, by this member; a name taken since or
 * a full group refuses it, as the server's `restoreOwn` does.
 */
export const restorePass = async (
  db: SyncDb,
  pass: LocalPass,
  rewrites: readonly PassRewrite[],
): Promise<ActionResult> => {
  const [row] = await readRows<PassRow>(db, passQuery(pass.id));
  if (!row?.deleted_at || row.updated_by !== db.userId) return { ok: true };
  if (!(await canWrite(db, pass.groupId))) return forbidden;
  const passes = await groupPasses(db, pass.groupId);
  if (passNameTaken(passes, pass.name, pass.id)) return nameTaken;
  if (!canAddPass(passes)) return refuse(TOO_MANY_PASSES_MESSAGE);

  const current = new Map(
    (await readRows<MedicationRow>(db, groupMedicationsQuery(pass.groupId))).map((m) => [
      m.id,
      normalizeSchedule(m.schedule),
    ]),
  );
  const backs = rewrites.filter((r) => {
    const schedule = current.get(r.medicationId);
    return schedule && sameSchedule(schedule, r.rewrite);
  });
  const metadata = keptSchedulesMetadata(
    rewrites.map((r) => ({ medicationId: r.medicationId, schedule: r.prior })),
  );
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    // `_metadata` is PowerSync's, outside the Drizzle table (as a medication's Undo).
    await tx.run(
      sql`UPDATE ${medicationPasses} SET name = ${pass.name}, deleted_at = NULL, updated_at = ${now},
            updated_by = ${db.userId}, _metadata = ${metadata}
          WHERE id = ${pass.id} AND deleted_at IS NOT NULL`,
    );
    for (const r of backs)
      await tx.run(
        sql`UPDATE ${medications} SET schedule = ${JSON.stringify(r.prior)}, updated_at = ${now},
              updated_by = ${db.userId}, _metadata = ${PASS_REWRITE_METADATA} WHERE id = ${r.medicationId}`,
      );
  });
  return { ok: true };
};
