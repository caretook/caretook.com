import type { ProviderCreateInput, ProviderUpdateInput, ProviderUpsertInput, Tx } from "../db";
import type { IncludeDeleted } from "../models/provider";
import type { ServiceContext } from "./types";

import { withTransaction } from "../db";
import {
  isPracticeType,
  leavesPracticeTypes,
  PRACTICE_IN_USE_ISSUE,
  providerContentZSchema,
  providerCreateZSchema,
  providerUpdateZSchema,
  providerUpsertZSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupModel, connectorImportUseModel, providerModel } from "../models";
import { rejectError } from "../permissions";
import { invalid } from "./invalid";
import { createIfAbsent } from "./upserted";
import { removeAll } from "./removeAll";

// A care group's provider directory. Write through here, not the model:
// this is where content is validated and the practice is checked (a
// practice or pharmacy in the same group, not deleted).

export const schemaName = providerModel.schemaName;

const notFound = () => newError({ code: "providerService:notFound" });
const badPractice = () =>
  newError({
    code: "providerService:badPractice",
    meta: {
      issues: [{ path: "practiceId", message: "Choose a practice or pharmacy in this care group" }],
    },
  });

const practiceInUse = () =>
  newError({ code: "providerService:practiceInUse", meta: { issues: [{ ...PRACTICE_IN_USE_ISSUE }] } });

const practiceHasProviders = () => newError({ code: "providerService:practiceHasProviders" });

/**
 * Whether any live provider in the group names one of these as its practice.
 * Deleted ones don't count. Unpaged, so no COUNT: a practice's providers are few.
 */
const hasLiveDependents = async (
  ctx: ServiceContext,
  tx: Tx,
  { ids, groupId }: { ids: readonly string[]; groupId: string },
) => {
  const dependents = await providerModel.list({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId }, practiceId: { type: "inArray", value: [...ids] } },
  });
  if (isError(dependents)) return dependents;
  return dependents.data.length > 0;
};

/**
 * A practice or pharmacy can't stop being one while live providers in its
 * group name it as their practice.
 */
const checkPracticeInUse = async (
  ctx: ServiceContext,
  tx: Tx,
  { id, groupId, from, to }: { id: string; groupId: string; from: string; to: string },
) => {
  if (!leavesPracticeTypes(from, to)) return null;
  const inUse = await hasLiveDependents(ctx, tx, { ids: [id], groupId });
  if (isError(inUse)) return inUse;
  return inUse ? practiceInUse() : null;
};

/** The practice must be a live practice or pharmacy in the group, and not the provider itself. */
const checkPractice = async (
  ctx: ServiceContext,
  tx: Tx,
  { id, groupId, practiceId }: { id?: string; groupId: string; practiceId: string | null },
) => {
  if (!practiceId) return null;
  if (practiceId === id) return badPractice();
  // Locked until the save commits, so a concurrent delete of the practice
  // either waits for it (and then sees this provider) or goes first (and
  // this reads it as deleted). The group check below scopes it.
  const practice = await providerModel.lockLive(practiceId, tx, "share");
  if (isError(practice)) return practice;
  if (!practice || practice.groupId !== groupId || !isPracticeType(practice.type)) return badPractice();
  return null;
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** One provider, if the actor can see it. Deleted ones only with `includeDeleted`. */
export const getById = (ctx: ServiceContext, id: string, opts: IncludeDeleted = {}) =>
  providerModel.getById(id, { ...ctx, ...opts });

/** A group's providers in display order: primary, then current, then past, by name. */
export const list = (ctx: ServiceContext, { groupId, ...opts }: IncludeDeleted & { groupId: string }) =>
  providerModel.list({ ...ctx, ...opts, filter: { groupId: { type: "eq", value: groupId } } });

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** Add a provider. `id` may come from an offline device. Writers only. */
export const create = (ctx: ServiceContext, input: ProviderCreateInput) =>
  withTransaction(async (tx) => {
    const parsed = providerCreateZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const data = parsed.data;

    // A non-member learns nothing about the group.
    const group = await careGroupModel.getById(data.groupId, { ...ctx, tx });
    if (isError(group)) return group;
    if (!group) return rejectError(ctx.authUser);

    const practice = await checkPractice(ctx, tx, data);
    if (practice) return practice;

    return providerModel.create({ ...ctx, tx, data });
  }, ctx);

/**
 * Edit a provider. The group is fixed. The merged provider must be valid
 * (a practice can't gain a practice), and a changed practice is checked.
 */
export const update = (ctx: ServiceContext, id: string, input: ProviderUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = providerUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));

    const existing = await providerModel.getById(id, { ...ctx, tx });
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    const merged = providerContentZSchema.safeParse({
      type: existing.type,
      name: existing.name,
      specialty: existing.specialty,
      practiceId: existing.practiceId,
      phones: existing.phones,
      email: existing.email,
      address: existing.address,
      website: existing.website,
      status: existing.status,
      isPrimary: existing.isPrimary,
      ...patch,
    });
    if (!merged.success) return invalid("providerService:invalid", merged.error);

    const inUse = await checkPracticeInUse(ctx, tx, {
      id,
      groupId: existing.groupId,
      from: existing.type,
      to: merged.data.type,
    });
    if (inUse) return inUse;

    if (merged.data.practiceId !== existing.practiceId) {
      const practice = await checkPractice(ctx, tx, { id, groupId: existing.groupId, ...merged.data });
      if (practice) return practice;
    }

    const updated = await providerModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
      data: merged.data,
    });
    // Visible but not writable: a viewer.
    if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
      return rejectError(ctx.authUser);
    if (isError(updated)) return updated;
    return updated[0] ?? null;
  }, ctx);

/**
 * Create the provider with this id if there is none: what PowerSync's upload
 * queue sends for a row a device created. A replay changes nothing (only a
 * PATCH edits), whatever the actor's role now, so it never reverts a newer
 * edit. The group never changes, and an id the actor can't see is refused
 * without saying whether it exists.
 */
export const upsert = (ctx: ServiceContext, input: ProviderUpsertInput) =>
  withTransaction(async (tx) => {
    const parsed = providerUpsertZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const { id, groupId } = parsed.data;

    return createIfAbsent({
      ctx,
      tx,
      getById: providerModel.getById,
      id,
      create: () => create({ ...ctx, tx }, parsed.data),
      immutable: (visible) =>
        visible.groupId !== groupId ? newError({ code: "providerService:immutable" }) : undefined,
    });
  }, ctx);

/**
 * Undo of one's own delete (a device's PATCH clearing `deleted_at`): the same
 * row comes back, its id, author, creation time and links, with `input`'s
 * words, which the device kept because the delete scrubbed them here (name,
 * specialty, practice, phones, email, address, website; type, status and
 * primary stay as stored). Only the member who deleted it, while they may
 * still delete it (`restoreOwnDelete`, in SQL); the merged provider must be
 * valid. A practice that is no longer a live practice or pharmacy in the
 * group comes back as none, so the Undo never fails on it. Null, with
 * nothing written, when it isn't theirs to bring back. Its document comes
 * back after it, as an ordinary `note_update`.
 */
export const restoreOwn = (ctx: ServiceContext, id: string, input: ProviderUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = providerUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const locked = await providerModel.lockForRestore(id, tx);
    if (locked) return locked;
    const visible = await providerModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt || visible.updatedBy !== ctx.authUser?.id) return null;

    // Only the scrubbed columns come back from the device; the rest stay as stored.
    const { name, specialty, practiceId, phones, email, address, website } = parsed.data;
    const given = { name, specialty, practiceId, phones, email, address, website };
    const patch = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
    const merged = providerContentZSchema.safeParse({
      type: visible.type,
      name: visible.name,
      specialty: visible.specialty,
      practiceId: visible.practiceId,
      phones: visible.phones,
      email: visible.email,
      address: visible.address,
      website: visible.website,
      status: visible.status,
      isPrimary: visible.isPrimary,
      ...patch,
    });
    if (!merged.success) return invalid("providerService:invalid", merged.error);
    const practice = await checkPractice(ctx, tx, { id, groupId: visible.groupId, ...merged.data });
    if (isError(practice) && practice.code !== "providerService:badPractice") return practice;

    return providerModel.restoreOwnDelete(
      id,
      {
        name: merged.data.name,
        specialty: merged.data.specialty,
        practiceId: practice ? null : merged.data.practiceId,
        phones: merged.data.phones,
        email: merged.data.email,
        address: merged.data.address,
        website: merged.data.website,
      },
      { ...ctx, tx },
    );
  }, ctx);

/**
 * Soft delete. The provider leaves the directory but syncs as deleted; links
 * stay. A practice or pharmacy that live providers name as their practice is
 * refused (409): they move, or are deleted, first. Its row is locked, so a
 * concurrent save naming it can't slip in between.
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const locked = await providerModel.lockLive(id, tx, "update");
    if (isError(locked)) return locked;
    if (locked) {
      // Scoped to the actor: a non-member sees no dependents, and gets the 404 below.
      const inUse = await hasLiveDependents(ctx, tx, { ids: [id], groupId: locked.groupId });
      if (isError(inUse)) return inUse;
      if (inUse) return practiceHasProviders();
    }

    const res = await providerModel.remove({ ...ctx, tx, filter: { id: { type: "eq", value: id } } });
    if (!isError(res) || res.code !== "baseModel:remove:nothingRemoved") return res;
    // Visible but not removable: a viewer. Otherwise gone, or never theirs.
    const visible = await providerModel.getById(id, { ...ctx, tx });
    if (isError(visible)) return visible;
    return visible ? rejectError(ctx.authUser) : notFound();
  }, ctx);

/**
 * Whether the live provider `id` was changed, or anything live names it, since
 * it was made: an Undo of making it then leaves it. Its row is locked until
 * `ctx.tx` ends, so a new link to it waits. One gone, or the actor can't see: false.
 */
export const isUsedSinceAdded = (ctx: ServiceContext & { tx: Tx }, id: string) =>
  withTransaction(async (tx) => {
    const row = await providerModel.getById(id, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return false;
    const uses = await connectorImportUseModel.useOf(row.groupId, "provider", [row.id], [row.createdAt], tx);
    if (isError(uses)) return uses;
    const use = uses.get(row.id);
    return use === "changed" || use === "neededBy";
  }, ctx);

/**
 * `remove` for many of a group's providers at once, in a few statements: all
 * of them or none. Refused while a live provider names one as its practice,
 * even one in the same call: remove those first.
 */
export const removeMany = (ctx: ServiceContext, groupId: string, ids: readonly string[]) =>
  withTransaction(async (tx) => {
    const locked = await providerModel.lockLiveMany(groupId, ids, tx);
    if (isError(locked)) return locked;
    const inUse = await hasLiveDependents(ctx, tx, { ids, groupId });
    if (isError(inUse)) return inUse;
    if (inUse) return practiceHasProviders();
    return removeAll(providerModel, { ...ctx, tx }, groupId, ids);
  }, ctx);
