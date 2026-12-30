import type {
  Medication,
  MedicationContent,
  MedicationSchedule,
  MedicationCreateInput,
  MedicationUpdateInput,
  MedicationUpsertInput,
  Tx,
} from "../db";
import type { KeptSummary } from "../domain";
import type { IncludeDeleted } from "../models/medication";
import type { ChangeTimes, MedicationAddLinks, MedicationIngredients } from "../db/schema";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import {
  BAD_PHARMACY_ISSUE,
  BAD_PRESCRIBER_ISSUE,
  isPharmacyType,
  isPrescriberType,
  medicationChange,
  medicationChangeDetailsZSchema,
  medicationChangeId,
  takesRefillBack,
  medicationConditionId,
  medicationContentOf,
  medicationContentZSchema,
  medicationCreateZSchema,
  medicationUpdateZSchema,
  medicationUpsertZSchema,
  recordTagId,
  schedulePassIds,
  timelineEntryContentZSchema,
  withoutPass,
  changeTimes,
  ingredientsAfter,
  keepNamed,
  toChangeTime,
} from "../db/schema";
import { isError, newError } from "../errors";
import {
  careGroupModel,
  careRecipientModel,
  connectorImportUseModel,
  medicationConditionModel,
  medicationModel,
  medicationPassModel,
  providerModel,
  recordTagModel,
  timelineEntryModel,
} from "../models";
import { startedEntryTime } from "../domain";
import { rejectError } from "../permissions";
import { restoreChangeSummaries } from "./changeSummaries";
import { invalid } from "./invalid";
import { createIfAbsent } from "./upserted";
import { removeAll } from "./removeAll";

// A care group's medication list. Write through here, not the model: this is
// where content is validated, the prescriber and pharmacy are checked, and
// the timeline's `medicationChange` entry is written, in the same transaction
// as the medication.

export const schemaName = medicationModel.schemaName;

const notFound = () => newError({ code: "medicationService:notFound" });
const badPrescriber = () =>
  newError({ code: "medicationService:badPrescriber", meta: { issues: [{ ...BAD_PRESCRIBER_ISSUE }] } });
const badPharmacy = () =>
  newError({ code: "medicationService:badPharmacy", meta: { issues: [{ ...BAD_PHARMACY_ISSUE }] } });

/**
 * When a save happened, for its change entry.
 * - A device passes its row's `updated_at` (`changedAt`), so the entry it
 *   wrote locally and the one written here get the same derived id.
 * - Without one (an API caller), it's now.
 */
export type MedicationWriteOptions = {
  changedAt?: string | null;
  /** The save is an Undo putting a fill back (`FILL_UNDO_METADATA`): it records no refill. */
  fillUndo?: boolean;
};

/**
 * A create's or an edit's options: `via` (server only, never from a device)
 * is the assistant a member saved it through ("Claude"), put on the change
 * entry the save writes, as `timelineEntryService.create` puts it on an entry.
 */
export type MedicationCreateOptions = MedicationWriteOptions & {
  via?: string | null;
  /**
   * The add came in a device's upload (`upsert`): its `changedAt` is the
   * device's clock, so it dates the medication at most
   * `ADDED_AT_MAX_AGE_DAYS` back.
   */
  fromDevice?: boolean;
};

/**
 * An edit's options: `ingredientsOf` makes the ingredients from the ones there
 * (a change to a part of them), called with the row locked, so a save made
 * meanwhile is what it changes. What it gives stands over the input's own;
 * undefined leaves those, and an error refuses the edit.
 */
export type MedicationUpdateOptions = MedicationCreateOptions & {
  ingredientsOf?: (
    current: MedicationIngredients | null,
  ) => MedicationIngredients | null | undefined | AppError;
};

/** The save's change times: the device's for the entry's id, never later than now for its date. */
const changeTimeOf = (opts: MedicationWriteOptions) => changeTimes(opts.changedAt);

/**
 * The recipient a medication is for: `recipientId` when given (it must be in
 * the group), else the group's only recipient. Reads are scoped to the
 * actor, so a non-member learns nothing about the group.
 */
export const resolveRecipient = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  recipientId?: string,
) => {
  const group = await careGroupModel.getById(groupId, { ...ctx, tx });
  if (isError(group)) return group;
  if (!group) return rejectError(ctx.authUser);

  if (recipientId) {
    const recipient = await careRecipientModel.getById(recipientId, { ...ctx, tx });
    if (isError(recipient)) return recipient;
    if (recipient?.groupId !== groupId) return newError({ code: "medicationService:recipientNotInGroup" });
    return recipient;
  }

  const recipient = await careRecipientModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(recipient)) return recipient;
  return recipient ?? newError({ code: "medicationService:noRecipient" });
};

/**
 * The prescriber must be a live clinician or practice in the group, and the
 * pharmacy a live pharmacy. Checked when set or changed: a provider deleted
 * later stays linked (and shows greyed).
 */
const checkProviders = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  { prescriberId, pharmacyId }: { prescriberId?: string | null; pharmacyId?: string | null },
) => {
  if (prescriberId) {
    const prescriber = await providerModel.getById(prescriberId, { ...ctx, tx });
    if (isError(prescriber)) return prescriber;
    if (!prescriber || prescriber.groupId !== groupId || !isPrescriberType(prescriber.type))
      return badPrescriber();
  }
  if (pharmacyId) {
    const pharmacy = await providerModel.getById(pharmacyId, { ...ctx, tx });
    if (isError(pharmacy)) return pharmacy;
    if (!pharmacy || pharmacy.groupId !== groupId || !isPharmacyType(pharmacy.type)) return badPharmacy();
  }
  return null;
};

/**
 * A restore's kept prescriber or pharmacy: itself while live, null once
 * deleted (the restore drops it). One not the group's, or of the wrong type,
 * is refused, as on any save.
 */
const keptProvider = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  id: string | null,
  { fits, refuse }: { fits: (type: string) => boolean; refuse: () => ReturnType<typeof badPrescriber> },
) => {
  if (!id) return null;
  const provider = await providerModel.getById(id, { ...ctx, tx, includeDeleted: true });
  if (isError(provider)) return provider;
  if (!provider || provider.groupId !== groupId || !fits(provider.type)) return refuse();
  return provider.deletedAt ? null : id;
};

const badPass = () =>
  newError({
    code: "medicationService:badPass",
    meta: { issues: [{ path: "schedule", message: "Choose med times in this care group" }] },
  });

/**
 * The schedule's passes must be the group's. One deleted since the device
 * last synced becomes a time of its own (as the pass's deletion made every
 * other medication's), so the schedule stored never names a deleted pass.
 */
const checkPasses = async (
  tx: Tx,
  groupId: string,
  { schedule, dose }: Pick<MedicationContent, "schedule" | "dose">,
) => {
  let checked: MedicationSchedule = schedule;
  for (const passId of schedulePassIds(schedule)) {
    const pass = await medicationPassModel.getById(passId, {
      authUser: SYSTEM_USER,
      tx,
      includeDeleted: true,
    });
    if (isError(pass)) return pass;
    if (!pass || pass.groupId !== groupId) return badPass();
    if (pass.deletedAt) checked = withoutPass(checked, pass, dose);
  }
  return checked;
};

/**
 * Record what a save did on the timeline, as the actor: one
 * `medicationChange` entry for a new medication, a stop or restart, or an
 * edit to a tracked field or a refill (unless the save takes the last one
 * back: `takesRefillBack`); none for anything else (reason, providers). Its id comes from the medication and `changedAt`, so a replay
 * (or the device's own copy of the entry, uploaded next) lands on the same
 * row and changes nothing.
 */
const writeChange = async (
  ctx: ServiceContext,
  tx: Tx,
  {
    before,
    after,
    changedAt,
    timeZone,
    via,
    fillUndo,
  }: {
    before: MedicationContent | null;
    after: Medication;
    /** The save's times: `key` for the id, `date` for `occurredAt`. */
    changedAt: ChangeTimes;
    timeZone: string;
    via?: string | null;
    fillUndo?: boolean;
  },
) => {
  // A save that takes the last refill back records no fill, as on the device that made it.
  const last = before ? await timelineEntryModel.lastMedicationRefill(after.id, tx) : null;
  if (isError(last)) return last;
  const lastChange = medicationChangeDetailsZSchema.safeParse(last);
  // Nor does an Undo's own write of a fill: values put back are no refill.
  const takesBack =
    !!fillUndo || (!!before && lastChange.success && takesRefillBack(lastChange.data, before, after));
  const change = medicationChange(before, after, takesBack);
  if (!change) return null;

  const id = medicationChangeId(after.id, changedAt.key);
  const existing = await timelineEntryModel.getById(id, { authUser: SYSTEM_USER, tx, includeDeleted: true });
  if (isError(existing)) return existing;
  if (existing) return existing;

  const content = timelineEntryContentZSchema.safeParse({
    kind: "medicationChange",
    occurredAt: changedAt.date,
    timeZone,
    details: { medicationId: after.id, ...change },
  });
  if (!content.success) return invalid("medicationService:invalid", content.error);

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
      ...(via ? { via } : {}),
    },
  });
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** One medication, if the actor can see it. Deleted ones only with `includeDeleted`. */
export const getById = (ctx: ServiceContext, id: string, opts: IncludeDeleted = {}) =>
  medicationModel.getById(id, { ...ctx, ...opts });

/** A group's medications: current ones first, then the rest, each by name. */
export const list = async (
  ctx: ServiceContext,
  { groupId, ...opts }: IncludeDeleted & { groupId: string },
) => {
  const res = await medicationModel.list({
    ...ctx,
    ...opts,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(res)) return res;
  const rank = (m: Medication) => (m.status === "current" ? 0 : 1);
  return { ...res, data: [...res.data].sort((a, b) => rank(a) - rank(b)) };
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * Add a medication, and its "started" entry on the timeline (with `via`
 * when an assistant added it), dated as `startedEntryTime` says. `id` may
 * come from an offline device, its `created_at` the device's add
 * (`changedAt`; from a device's upload, at most `ADDED_AT_MAX_AGE_DAYS`
 * back). Writers only.
 */
export const create = (
  ctx: ServiceContext,
  input: MedicationCreateInput,
  opts: MedicationCreateOptions = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationCreateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationService:invalid", parsed.error);
    const { recipientId, ...data } = parsed.data;

    const recipient = await resolveRecipient(ctx, tx, data.groupId, recipientId);
    if (isError(recipient)) return recipient;

    const providers = await checkProviders(ctx, tx, data.groupId, data);
    if (providers) return providers;
    const schedule = await checkPasses(tx, data.groupId, data);
    if (isError(schedule)) return schedule;

    // Made when the device added it (an offline add uploads later), and its
    // "started" entry dated the day it started when that was before then.
    const saved = changeTimeOf(opts);
    const created = await medicationModel.create({
      ...ctx,
      tx,
      data: { ...data, schedule, recipientId: recipient.id },
    });
    if (isError(created) || !created) return created;
    const createdAt = await medicationModel.stampAddedAt(
      created.id,
      saved.date,
      tx,
      opts.fromDevice ? medicationModel.ADDED_AT_MAX_AGE_DAYS : null,
    );
    if (isError(createdAt)) return createdAt;
    if (createdAt) created.createdAt = createdAt;
    // The add as stored: a device's time too far back moved up to its bound.
    const stamped = createdAt ? toChangeTime(createdAt) : null;
    const addedAt = stamped && stamped > saved.date ? stamped : saved.date;

    const startedAt = startedEntryTime(created, addedAt, recipient.timeZone);
    const change = await writeChange(ctx, tx, {
      before: null,
      after: created,
      changedAt: { ...saved, date: startedAt },
      timeZone: recipient.timeZone,
      via: opts.via,
    });
    if (isError(change)) return change;
    // The device's copy can reach the server first, dated no later than then
    // (B-295): it moves to the day the medication started.
    if (change && new Date(change.occurredAt).getTime() !== new Date(startedAt).getTime()) {
      const moved = await timelineEntryModel.moveMedicationStarted(created.id, startedAt, tx);
      if (isError(moved)) return moved;
    }
    return created;
  }, ctx);

/**
 * Edit a medication, including stopping and restarting it (`status`). The
 * group and recipient are fixed. The merged medication must be valid (a
 * discontinued one needs a reason), a changed prescriber or pharmacy is
 * checked, and what changed is recorded on the timeline (see `writeChange`),
 * with `via` when an assistant saved it. A strength text, and the value of a
 * device that hasn't synced someone's named ingredients, leave those alone.
 */
export const update = (
  ctx: ServiceContext,
  id: string,
  input: MedicationUpdateInput,
  opts: MedicationUpdateOptions = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationService:invalid", parsed.error);
    const { strength, ingredients: given, ...fields } = parsed.data;
    const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

    if (opts.ingredientsOf) {
      const locked = await medicationModel.lockForRestore(id, tx);
      if (isError(locked)) return locked;
    }
    const existing = await medicationModel.getById(id, { ...ctx, tx });
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    // Read through the schema, so an old-shape stored schedule compares as slots.
    const stored = medicationContentZSchema.safeParse(medicationContentOf(existing));
    const before = stored.success ? stored.data : medicationContentOf(existing);
    const made = opts.ingredientsOf?.(before.ingredients);
    if (isError(made)) return made;
    const ingredients = made === undefined ? given : made;
    const merged = medicationContentZSchema.safeParse({
      ...before,
      ...patch,
      ingredients: keepNamed(
        before.ingredients,
        ingredientsAfter(before.ingredients, { strength, ingredients }),
      ),
    });
    if (!merged.success) return invalid("medicationService:invalid", merged.error);

    const providers = await checkProviders(ctx, tx, existing.groupId, {
      prescriberId: merged.data.prescriberId !== existing.prescriberId ? merged.data.prescriberId : null,
      pharmacyId: merged.data.pharmacyId !== existing.pharmacyId ? merged.data.pharmacyId : null,
    });
    if (providers) return providers;
    const schedule = await checkPasses(tx, existing.groupId, merged.data);
    if (isError(schedule)) return schedule;

    const updated = await medicationModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
      data: { ...merged.data, schedule },
    });
    // Visible but not writable: a viewer.
    if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
      return rejectError(ctx.authUser);
    if (isError(updated)) return updated;
    const after = updated[0];
    if (!after) return null;

    // The entry is in the recipient's zone. Read as the system: the actor
    // could already write the medication.
    const recipient = await careRecipientModel.getById(after.recipientId, { authUser: SYSTEM_USER, tx });
    if (isError(recipient)) return recipient;

    const change = await writeChange(ctx, tx, {
      before,
      after,
      changedAt: changeTimeOf(opts),
      timeZone: recipient?.timeZone ?? "UTC",
      via: opts.via,
      fillUndo: opts.fillUndo,
    });
    if (isError(change)) return change;

    // A new start day moves the "started" entry, from the add as stored.
    const addedAt = toChangeTime(after.createdAt);
    if ((before.startedOn ?? null) !== (after.startedOn ?? null) && addedAt) {
      const at = startedEntryTime(after, addedAt, recipient?.timeZone ?? "UTC");
      const moved = await timelineEntryModel.moveMedicationStarted(after.id, at, tx);
      if (isError(moved)) return moved;
    }
    return after;
  }, ctx);

/**
 * Create the medication with this id if there is none: what PowerSync's
 * upload queue sends for a row a device created. A replay changes nothing
 * (only a PATCH edits), whatever the actor's role now, so it never reverts a
 * newer edit. A replay writes no change entry. The group and recipient never
 * change, and an id the actor can't see is refused without saying whether it
 * exists. Says whether it created (`Upserted`).
 */
export const upsert = (
  ctx: ServiceContext,
  input: MedicationUpsertInput,
  opts: MedicationWriteOptions = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationUpsertZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationService:invalid", parsed.error);
    const { id, groupId, recipientId } = parsed.data;

    return createIfAbsent({
      ctx,
      tx,
      getById: medicationModel.getById,
      id,
      // The device's own input, not the parsed one: `create` parses it again.
      // A device's create: never a `via`.
      create: () => create({ ...ctx, tx }, input, { changedAt: opts.changedAt, fromDevice: true }),
      immutable: (visible) =>
        visible.groupId !== groupId || (recipientId !== undefined && visible.recipientId !== recipientId)
          ? newError({ code: "medicationService:immutable" })
          : undefined,
    });
  }, ctx);

/**
 * Soft delete (a medication added by mistake). It leaves the list but syncs
 * as deleted; its doses and changes stay on the timeline. No change entry.
 * A dose being written goes first (`lockForDoses`).
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    // Seen before the lock, so someone who can't see a medication never holds its group's.
    const seen = await medicationModel.getById(id, { ...ctx, tx });
    if (isError(seen)) return seen;
    if (!seen) return notFound();
    const locked = await medicationModel.lockForDoses(seen.groupId, "exclusive", tx);
    if (isError(locked)) return locked;
    const res = await medicationModel.remove({ ...ctx, tx, filter: { id: { type: "eq", value: id } } });
    if (!isError(res) || res.code !== "baseModel:remove:nothingRemoved") return res;
    // Visible but not removable: a viewer. Otherwise gone, or never theirs.
    const visible = await medicationModel.getById(id, { ...ctx, tx });
    if (isError(visible)) return visible;
    return visible ? rejectError(ctx.authUser) : notFound();
  }, ctx);

/**
 * Undo of adding several medications at once (a device's flagged delete):
 * the medication goes, and its "started" entry with it, unless either was
 * changed or anything live names one since the add; then both stay
 * (`"kept"`), for the device may not have synced that yet. The add's one
 * transaction wrote the entry at the time the medication's `updated_at`
 * still holds while nothing has changed it. `links`: the tags and conditions
 * the same save put on it, uploaded after it; they are the add's own, so they
 * keep nothing and go with the medication here (never by the device's own
 * deletes, which would take them off a medication this keeps). Any other tag
 * or condition on it is work since. Null when it is gone already or the
 * actor can't see it: `remove` says which.
 */
export const undoAdd = (ctx: ServiceContext, id: string, links: MedicationAddLinks | null = null) =>
  withTransaction(async (tx) => {
    const actor = ctx.authUser?.id;
    // Whose the links are is what's judged below: nobody's Undo is refused, never kept in silence.
    if (!actor) return rejectError(null);
    const seen = await medicationModel.getById(id, { ...ctx, tx });
    if (isError(seen)) return seen;
    if (!seen) return null;
    // Before the row's lock: a dose being written now is then seen to need it.
    const locked = await medicationModel.lockForDoses(seen.groupId, "exclusive", tx);
    if (isError(locked)) return locked;
    const started = await timelineEntryModel.medicationStarted(id, tx);
    if (isError(started)) return started;
    const times = started.map((entry) => entry.createdAt);
    const entryIds = started.map((entry) => entry.id);
    // The add's own links: those the flag names that the actor made. A link is hard-deleted and its id derived,
    // so one another member took off and put back since has this id too, and is their work. Locked, so none is
    // taken off and put back between this and its delete below.
    const own = { tags: [] as string[], conditions: [] as string[] };
    for (const [model, kind, linkIds] of [
      [recordTagModel, "tags", (links?.tagIds ?? []).map((tagId) => recordTagId(tagId, id))],
      [
        medicationConditionModel,
        "conditions",
        (links?.conditionIds ?? []).map((conditionId) => medicationConditionId(id, conditionId)),
      ],
    ] as const) {
      const mine = await model.lockMine(linkIds, actor, tx);
      if (isError(mine)) return mine;
      own[kind] = mine;
    }
    const use = await connectorImportUseModel.useOf(seen.groupId, "medication", [id], times, tx, [
      ...own.tags,
      ...own.conditions,
    ]);
    if (isError(use)) return use;
    // Work on the entry since (a tag, a note) keeps both.
    const entryUse = await connectorImportUseModel.useOf(seen.groupId, "note", entryIds, times, tx);
    if (isError(entryUse)) return entryUse;
    if (use.get(id) !== "free" || entryIds.some((entry) => entryUse.get(entry) !== "free"))
      return "kept" as const;
    const removed = await remove({ ...ctx, tx }, id);
    if (isError(removed)) return removed;
    // The actor may delete the medication, so its own links go as the system: ids derived from it, so only its.
    for (const [model, linkIds] of [
      [recordTagModel, own.tags],
      [medicationConditionModel, own.conditions],
    ] as const) {
      if (!linkIds.length) continue;
      const gone = await model.remove({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "inArray", value: linkIds } },
      });
      if (isError(gone) && gone.code !== "baseModel:remove:nothingRemoved") return gone;
    }
    const entries = await removeAll(
      timelineEntryModel,
      { authUser: SYSTEM_USER, tx },
      seen.groupId,
      entryIds,
    );
    return isError(entries) ? entries : ("removed" as const);
  }, ctx);

/** `remove` for many of a group's medications at once, in one statement: all of them or none. */
export const removeMany = (ctx: ServiceContext, groupId: string, ids: readonly string[]) =>
  withTransaction(async (tx) => {
    const locked = await medicationModel.lockForDoses(groupId, "exclusive", tx);
    return isError(locked) ? locked : removeAll(medicationModel, { ...ctx, tx }, groupId, ids);
  }, ctx);

/**
 * Undo of one's own delete (a device's PATCH clearing `deleted_at`): the same
 * row comes back, its id, author and creation time, with `input`'s content,
 * which the device kept because the delete scrubbed it here (status and its
 * dates stay as stored). Only the member who deleted it, while they may still
 * delete it (`restoreOwnDelete`, in SQL); the merged medication must be
 * valid. A prescriber or pharmacy deleted since is dropped, and a Med time
 * deleted since becomes a time of its own (`checkPasses`), so a related
 * record's change never blocks the Undo. `kept` (the change entries the
 * device kept, from the op's metadata) puts its history's wording back
 * (`restoreChangeSummaries`). No change entry of its own. Null, with nothing
 * written, when it isn't theirs to bring back.
 */
export const restoreOwn = (
  ctx: ServiceContext,
  id: string,
  input: MedicationUpdateInput,
  { kept }: { kept?: readonly KeptSummary[] | null } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = medicationUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("medicationService:invalid", parsed.error);
    const locked = await medicationModel.lockForRestore(id, tx);
    if (locked) return locked;
    const visible = await medicationModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt || visible.updatedBy !== ctx.authUser?.id) return null;

    // Only the scrubbed columns come back from the device; the rest stay as stored.
    const {
      status: _status,
      startedOn: _started,
      stoppedOn: _stopped,
      lastFilledOn: _filled,
      strength,
      ingredients,
      ...given
    } = parsed.data;
    const patch = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
    const merged = medicationContentZSchema.safeParse({
      ...medicationContentOf(visible),
      ...patch,
      ingredients: ingredientsAfter(visible.ingredients, { strength, ingredients }),
    });
    if (!merged.success) return invalid("medicationService:invalid", merged.error);

    const prescriberId = await keptProvider(ctx, tx, visible.groupId, merged.data.prescriberId, {
      fits: isPrescriberType,
      refuse: badPrescriber,
    });
    if (isError(prescriberId)) return prescriberId;
    const pharmacyId = await keptProvider(ctx, tx, visible.groupId, merged.data.pharmacyId, {
      fits: isPharmacyType,
      refuse: badPharmacy,
    });
    if (isError(pharmacyId)) return pharmacyId;
    const schedule = await checkPasses(tx, visible.groupId, merged.data);
    if (isError(schedule)) return schedule;

    const m = merged.data;
    const restored = await medicationModel.restoreOwnDelete(
      id,
      {
        name: m.name,
        ingredients: m.ingredients,
        form: m.form,
        dose: m.dose,
        directions: m.directions,
        reason: m.reason,
        schedule,
        stopReason: m.stopReason,
        stopNote: m.stopNote,
        prescriberId,
        pharmacyId,
        quantity: m.quantity,
        refillsLeft: m.refillsLeft,
        rxNumber: m.rxNumber,
        type: m.type,
      },
      { ...ctx, tx },
    );
    if (isError(restored) || !restored) return restored;
    if (kept?.length) {
      const history = await restoreChangeSummaries(ctx, tx, { table: "medication", restored, kept });
      if (isError(history)) return history;
    }
    return restored;
  }, ctx);
