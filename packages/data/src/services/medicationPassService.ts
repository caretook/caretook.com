import type {
  MedicationPass,
  MedicationPassCreateInput,
  MedicationPassUpdateInput,
  MedicationPassUpsertInput,
  Tx,
} from "../db";
import type { KeptSchedule } from "../domain";
import type { IncludeDeleted } from "../models/medicationPass";
import type { ChangeTimes } from "../db/schema";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import {
  canAddPass,
  DEFAULT_PASSES,
  intervalPassMixIssue,
  medicationContentOf,
  medicationContentZSchema,
  medicationPassContentZSchema,
  medicationPassCreateZSchema,
  medicationPassUpdateZSchema,
  medicationPassUpsertZSchema,
  medicationsInPass,
  nextSortOrder,
  normalizeSchedule,
  PASS_NAME_TAKEN_ISSUE,
  passMoved,
  scheduleHasPass,
  schedulePassIds,
  passMovedId,
  passNameTaken,
  passOtherSlotsIssue,
  isIntervalTiming,
  sameSchedule,
  timelineEntryContentZSchema,
  withoutPass,
  changeTimes,
} from "../db/schema";
import { isError, newError } from "../errors";
import {
  careRecipientModel,
  connectorImportUseModel,
  medicationModel,
  medicationPassModel,
  timelineEntryModel,
} from "../models";
import { timeInZone } from "../domain/core/zonedDay";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";
import { createIfAbsent } from "./upserted";
import { resolveRecipient } from "./medicationService";

// A care group's medication passes (Morning, Evening…). Write through here,
// not the model: this is where names are kept unique (live ones, case
// ignored) and the count capped, where a retime or a timing change writes its
// `passMoved` change entry, and where deleting a pass turns it into a time (or
// an interval) of its own in every medication's schedule, each in one
// transaction.

export const schemaName = medicationPassModel.schemaName;

const notFound = () => newError({ code: "medicationPassService:notFound" });
const nameTaken = () =>
  newError({ code: "medicationPassService:nameTaken", meta: { issues: [{ ...PASS_NAME_TAKEN_ISSUE }] } });
const tooMany = () => newError({ code: "medicationPassService:tooMany" });

/** When a save happened, as with medications: a device passes its row's `updated_at`. */
export type PassWriteOptions = { changedAt?: string | null };

/** The save's change times: the device's for the entry's id, never later than now for its date. */
const changeTimeOf = (opts: PassWriteOptions) => changeTimes(opts.changedAt);

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/** Every pass in the group, deleted ones too unless `live` (read as the system: callers checked access). */
const groupPasses = async (tx: Tx, groupId: string, live = true) => {
  const res = await medicationPassModel.list({
    ...system(tx),
    includeDeleted: !live,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  return isError(res) ? res : res.data;
};

/** The group's live medications (any status) whose schedule (read in any shape) has a slot in `passId`. */
const medicationsWithPass = async (tx: Tx, groupId: string, passId: string) => {
  const res = await medicationModel.list({
    ...system(tx),
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(res)) return res;
  return res.data.flatMap((m) => {
    const schedule = normalizeSchedule(m.schedule);
    return schedule && scheduleHasPass(schedule, passId) ? [{ ...m, schedule }] : [];
  });
};

/**
 * Record a retime or a timing change on the timeline: one `medicationChange` entry (`passMoved`)
 * naming the medications in the pass, in the recipient's zone. Its id comes
 * from the pass and `changedAt`, so a replay (or the device's own copy,
 * uploaded next) lands on the same row.
 */
const writeMoved = async (
  ctx: ServiceContext,
  tx: Tx,
  { before, after, changedAt }: { before: MedicationPass; after: MedicationPass; changedAt: ChangeTimes },
) => {
  const medications = await medicationsWithPass(tx, after.groupId, after.id);
  if (isError(medications)) return medications;
  const details = passMoved(
    before,
    after,
    medicationsInPass(medications, after.id).map((m) => m.id),
  );
  if (!details) return null;

  const id = passMovedId(after.id, changedAt.key);
  const existing = await timelineEntryModel.getById(id, { ...system(tx), includeDeleted: true });
  if (isError(existing)) return existing;
  if (existing) return existing;

  const recipient = await careRecipientModel.getById(after.recipientId, system(tx));
  if (isError(recipient)) return recipient;
  const timeZone = recipient?.timeZone ?? "UTC";
  const content = timelineEntryContentZSchema.safeParse({
    kind: "medicationChange",
    occurredAt: changedAt.date,
    timeZone,
    details,
  });
  if (!content.success) return invalid("medicationPassService:invalid", content.error);

  return timelineEntryModel.create({
    ...ctx,
    tx,
    data: {
      id,
      groupId: after.groupId,
      recipientId: after.recipientId,
      kind: "medicationChange",
      occurredAt: changedAt.date,
      timeZone,
      title: null,
      body: null,
      details: content.data.details ?? null,
    },
  });
};

/**
 * Refuse a timed pass (every few hours or as needed) while a live medication
 * in it has another slot, worded for the timing's kind. Only a change of
 * timing is refused: a save that leaves it alone never is, whatever schedules
 * were saved since.
 */
const refuseOtherSlots = async (tx: Tx, before: MedicationPass, after: MedicationPass) => {
  if (!after.timing) return null;
  if (before.timing && sameSchedule(before.timing, after.timing)) return null;
  const medications = await medicationsWithPass(tx, after.groupId, after.id);
  if (isError(medications)) return medications;
  const issue = passOtherSlotsIssue(medications, after.id, after.timing);
  return issue && newError({ code: "medicationPassService:otherSlots", meta: { issues: [issue] } });
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** One pass, if the actor can see it. Deleted ones only with `includeDeleted`. */
export const getById = (ctx: ServiceContext, id: string, opts: IncludeDeleted = {}) =>
  medicationPassModel.getById(id, { ...ctx, ...opts });

/** A group's passes in the day's order (by sort order, then time). */
export const list = (ctx: ServiceContext, { groupId, ...opts }: IncludeDeleted & { groupId: string }) =>
  medicationPassModel.list({ ...ctx, ...opts, filter: { groupId: { type: "eq", value: groupId } } });

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * Add a pass. `id` may come from an offline device; without a sort order it
 * goes last. Writers only; the name must be free and the group under its cap.
 * An interval pass's `time` is its first dose's, in the recipient's zone; a
 * clock or as-needed one keeps the `time` given.
 */
export const create = (ctx: ServiceContext, input: MedicationPassCreateInput) =>
  withTransaction(async (tx) => {
    const parsed = medicationPassCreateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationPassService:invalid", parsed.error);
    const { recipientId, ...data } = parsed.data;

    const recipient = await resolveRecipient(ctx, tx, data.groupId, recipientId);
    if (isError(recipient)) return recipient;

    const locked = await medicationPassModel.lockGroup(data.groupId, tx);
    if (isError(locked)) return locked;
    const passes = await groupPasses(tx, data.groupId);
    if (isError(passes)) return passes;
    if (passNameTaken(passes, data.name)) return nameTaken();
    if (!canAddPass(passes)) return tooMany();

    const sortOrder = input.sortOrder === undefined ? nextSortOrder(passes) : data.sortOrder;
    const time = isIntervalTiming(data.timing)
      ? timeInZone(new Date(data.timing.startsAt), recipient.timeZone)
      : data.time;
    return medicationPassModel.create({
      ...ctx,
      tx,
      data: { ...data, time, sortOrder, recipientId: recipient.id },
    });
  }, ctx);

/**
 * Rename, retime or reorder a pass. A new time or timing moves every
 * medication in it (they name the pass, not its time) and writes one
 * `passMoved` entry on the timeline (a change of kind or of as-needed limits
 * too); a rename or reorder writes none. A change to an interval or to as
 * needed is refused while a medication in the pass has another slot.
 */
export const update = (
  ctx: ServiceContext,
  id: string,
  input: MedicationPassUpdateInput,
  opts: PassWriteOptions = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationPassUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationPassService:invalid", parsed.error);
    const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));

    const visible = await medicationPassModel.getById(id, { ...ctx, tx });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    const before = await medicationPassModel.lockLive(id, tx);
    if (isError(before)) return before;
    if (!before) return notFound();

    const merged = medicationPassContentZSchema.safeParse({ ...before, ...patch });
    if (!merged.success) return invalid("medicationPassService:invalid", merged.error);

    if (merged.data.name !== before.name) {
      const locked = await medicationPassModel.lockGroup(before.groupId, tx);
      if (isError(locked)) return locked;
      const passes = await groupPasses(tx, before.groupId);
      if (isError(passes)) return passes;
      if (passNameTaken(passes, merged.data.name, id)) return nameTaken();
    }

    const updated = await medicationPassModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
      data: merged.data,
    });
    // Visible but not writable: a viewer.
    if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
      return rejectError(ctx.authUser);
    if (isError(updated)) return updated;
    const after = updated[0];
    if (!after) return null;

    // After the update, so a viewer is refused as one; an error rolls it back.
    const mixed = await refuseOtherSlots(tx, before, after);
    if (isError(mixed)) return mixed;

    const moved = await writeMoved(ctx, tx, { before, after, changedAt: changeTimeOf(opts) });
    if (isError(moved)) return moved;
    return after;
  }, ctx);

/**
 * Create the pass with this id if there is none: what PowerSync's upload
 * queue sends for a row a device created. A replay changes nothing (only a
 * PATCH edits), whatever the actor's role now, so it never reverts a newer
 * edit. The group and recipient never change, and an id the actor can't see is refused
 * without saying whether it exists. Says whether it created (`Upserted`).
 */
export const upsert = (ctx: ServiceContext, input: MedicationPassUpsertInput, _opts: PassWriteOptions = {}) =>
  withTransaction(async (tx) => {
    const parsed = medicationPassUpsertZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationPassService:invalid", parsed.error);
    const { id, groupId, recipientId } = parsed.data;

    return createIfAbsent({
      ctx,
      tx,
      getById: medicationPassModel.getById,
      id,
      create: () => create({ ...ctx, tx }, input),
      immutable: (visible) =>
        visible.groupId !== groupId || (recipientId !== undefined && visible.recipientId !== recipientId)
          ? newError({ code: "medicationPassService:immutable" })
          : undefined,
    });
  }, ctx);

/**
 * Soft delete a pass. Every live medication with a slot in it keeps the
 * pass's time as a time of its own (an interval pass's rule as its own
 * interval; its amount kept), in the same transaction, with no change
 * entries: the pass's deletion is the change.
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const visible = await medicationPassModel.getById(id, { ...ctx, tx });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    const pass = await medicationPassModel.lockLive(id, tx);
    if (isError(pass)) return pass;
    if (!pass) return notFound();

    const res = await medicationPassModel.remove({ ...ctx, tx, filter: { id: { type: "eq", value: id } } });
    // Visible but not removable: a viewer.
    if (isError(res) && res.code === "baseModel:remove:nothingRemoved") return rejectError(ctx.authUser);
    if (isError(res)) return res;

    const medications = await medicationsWithPass(tx, pass.groupId, pass.id);
    if (isError(medications)) return medications;
    for (const medication of medications) {
      const rewritten = await medicationModel.update({
        ...ctx,
        tx,
        filter: { id: { type: "eq", value: medication.id } },
        data: { schedule: withoutPass(medication.schedule, pass, medication.dose) },
      });
      if (isError(rewritten)) return rewritten;
    }
    return res;
  }, ctx);

/**
 * Whether the live pass `id` was changed, or a live medication's schedule has
 * a slot in it, since it was made: an Undo of making it then leaves it. Its
 * row is locked until `ctx.tx` ends. One gone, or the actor can't see: false.
 */
export const isUsedSinceAdded = async (ctx: ServiceContext & { tx: Tx }, id: string) => {
  const pass = await medicationPassModel.getById(id, ctx);
  if (isError(pass)) return pass;
  if (!pass) return false;
  const uses = await connectorImportUseModel.useOf(
    pass.groupId,
    "medTime",
    [pass.id],
    [pass.createdAt],
    ctx.tx,
  );
  if (isError(uses)) return uses;
  const use = uses.get(pass.id);
  return use === "changed" || use === "neededBy";
};

/**
 * Put back one medication's schedule as a pass's delete found it (`kept`,
 * from the device): only on a live medication of the pass's group whose
 * schedule is still the delete's rewrite (`kept` with the pass taken out, read
 * normalized), so one edited since keeps its edit and a kept schedule can add
 * nothing but the pass. The schedule must pass the medication's own checks
 * (a valid schedule, live passes of the group, no interval pass beside other
 * slots). No change entry, as the delete's rewrite. Says whether it wrote.
 */
const restoreSchedule = async (
  ctx: ServiceContext,
  tx: Tx,
  { pass, passes, kept }: { pass: MedicationPass; passes: MedicationPass[]; kept: KeptSchedule },
) => {
  const schedule = normalizeSchedule(kept.schedule);
  if (!schedule || !scheduleHasPass(schedule, pass.id)) return false;
  const locked = await medicationModel.lockForRestore(kept.medicationId, tx);
  if (locked) return locked;
  const medication = await medicationModel.getById(kept.medicationId, system(tx));
  if (isError(medication)) return medication;
  if (!medication || medication.groupId !== pass.groupId) return false;
  const current = normalizeSchedule(medication.schedule);
  if (!current || !sameSchedule(withoutPass(schedule, pass, medication.dose), current)) return false;

  const live = new Set(passes.map((p) => p.id));
  if (!schedulePassIds(schedule).every((id) => live.has(id))) return false;
  if (intervalPassMixIssue(schedule, passes, current)) return false;
  const content = medicationContentZSchema.safeParse({ ...medicationContentOf(medication), schedule });
  if (!content.success) return false;

  const rewritten = await medicationModel.update({
    ...ctx,
    tx,
    filter: { id: { type: "eq", value: medication.id } },
    data: { schedule: content.data.schedule },
  });
  if (isError(rewritten) && rewritten.code === "baseModel:update:nothingUpdated") return false;
  return isError(rewritten) ? rewritten : true;
};

/**
 * Undo of one's own delete (a device's PATCH clearing `deleted_at`): the same
 * pass comes back with `input`'s name, which the device kept because the
 * delete scrubbed it here (time, timing and order stay as stored). Only the
 * member who deleted it, while they may still delete it (`restoreOwnDelete`,
 * in SQL); the name must be free and the group under its cap. Then, in the
 * same transaction, each kept schedule (`schedules`, from the op's metadata)
 * goes back on its medication where it still fits (`restoreSchedule`); the
 * others are skipped. No change entries. Null, with nothing written, when it
 * isn't theirs to bring back.
 */
export const restoreOwn = (
  ctx: ServiceContext,
  id: string,
  input: MedicationPassUpdateInput,
  { schedules }: { schedules?: readonly KeptSchedule[] | null } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationPassUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationPassService:invalid", parsed.error);
    const locked = await medicationPassModel.lockForRestore(id, tx);
    if (locked) return locked;
    const visible = await medicationPassModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt || visible.updatedBy !== ctx.authUser?.id) return null;

    // Only the scrubbed name comes back from the device; the rest stays as stored.
    const merged = medicationPassContentZSchema.safeParse({
      ...visible,
      ...(parsed.data.name === undefined ? {} : { name: parsed.data.name }),
    });
    if (!merged.success) return invalid("medicationPassService:invalid", merged.error);

    const grouped = await medicationPassModel.lockGroup(visible.groupId, tx);
    if (isError(grouped)) return grouped;
    const others = await groupPasses(tx, visible.groupId);
    if (isError(others)) return others;
    if (passNameTaken(others, merged.data.name, id)) return nameTaken();
    if (!canAddPass(others)) return tooMany();

    const restored = await medicationPassModel.restoreOwnDelete(
      id,
      { name: merged.data.name },
      { ...ctx, tx },
    );
    if (isError(restored) || !restored) return restored;

    const passes = await groupPasses(tx, restored.groupId);
    if (isError(passes)) return passes;
    for (const kept of schedules ?? []) {
      const res = await restoreSchedule(ctx, tx, { pass: restored, passes, kept });
      if (isError(res)) return res;
    }
    return restored;
  }, ctx);

/**
 * A new care group's passes (`DEFAULT_PASSES`: Morning 08:00, Evening
 * 20:00), as the system, inside the caller's transaction. Every way of
 * creating a group calls this once its recipient exists.
 */
export const addDefaults = async (
  tx: Tx,
  { groupId, recipientId }: { groupId: string; recipientId: string },
) => {
  for (const [sortOrder, pass] of DEFAULT_PASSES.entries()) {
    const created = await medicationPassModel.create({
      ...system(tx),
      data: { groupId, recipientId, name: pass.name, time: pass.time, sortOrder },
    });
    if (isError(created)) return created;
  }
  return null;
};
