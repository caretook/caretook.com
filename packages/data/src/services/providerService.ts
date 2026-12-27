import type {
  CareGroupMember,
  ProviderCreateInput,
  ProviderUpdateInput,
  ProviderUpsertInput,
  Tx,
} from "../db";
import type { IncludeDeleted } from "../models/provider";
import type { ServiceContext } from "./types";
import type { Provider } from "../db";

import { withTransaction } from "../db";
import {
  canBeAt,
  isAppMadeContact,
  isOnEmergencyList,
  isPlaceType,
  PRACTICE_IN_USE_ISSUE,
  providerContentZSchema,
  providerCreateZSchema,
  providerUpdateZSchema,
  providerUpsertZSchema,
} from "../db/schema";
import { contactDiffers, SHARED_FIELDS } from "../domain/profiles/profileVisibility";
import { isError, newError } from "../errors";
import { SYSTEM_USER } from "../constants";
import {
  careGroupMemberModel,
  careGroupModel,
  connectorImportUseModel,
  providerModel,
  providerPlaceModel,
} from "../models";
import { hasGroupRole, rejectError, WRITERS } from "../permissions";
import { refuseContactEdit } from "./contactAccess";
import { setContactRank } from "./emergencyContactService";
import { invalid } from "./invalid";
import { noticeSaved, noticeSavedChange, rebuildShares, savedOf } from "./memberSharingService";
import * as providerPlaceService from "./providerPlaceService";
import { withDeadlockRetry } from "./retryOnDeadlock";
import { createIfAbsent } from "./upserted";
import { removeAll } from "./removeAll";

// A care group's provider directory. Write through here, not the model:
// this is where content is validated and a place keeps the people at it
// (where someone works is providerPlaceService's).

export const schemaName = providerModel.schemaName;

const notFound = () => newError({ code: "providerService:notFound" });
const practiceInUse = () =>
  newError({ code: "providerService:practiceInUse", meta: { issues: [{ ...PRACTICE_IN_USE_ISSUE }] } });

const linkedToMember = () => newError({ code: "providerService:linkedToMember" });
const onEmergencyList = () => newError({ code: "providerService:onEmergencyList" });
const notMembersContact = () => newError({ code: "providerService:notMembersContact" });
const practiceHasProviders = () => newError({ code: "providerService:practiceHasProviders" });

/** Whether any live provider in the group is at one of these places. Deleted ones don't count. */
const hasLiveDependents = async (
  ctx: ServiceContext,
  tx: Tx,
  { ids, groupId }: { ids: readonly string[]; groupId: string },
) => {
  const people = await providerPlaceService.peopleAt({ ...ctx, tx }, groupId, ids);
  return isError(people) ? people : people.length > 0;
};

/**
 * A provider's type can't become one that a live provider at it couldn't be
 * at (`canBeAt`: a place turning into a person, or into a lab while a lab is
 * at it). Its row is locked first, so a link being made to it is seen.
 */
const checkPracticeInUse = async (
  ctx: ServiceContext,
  tx: Tx,
  { id, groupId, to }: { id: string; groupId: string; to: string },
) => {
  const locked = await providerModel.lockLive(id, tx, "update");
  if (isError(locked)) return locked;
  const people = await providerPlaceService.peopleAt({ ...ctx, tx }, groupId, [id]);
  if (isError(people)) return people;
  return people.every((p) => canBeAt(p.type, to)) ? null : practiceInUse();
};

/**
 * The member a contact is linked to: null when it names no account, or one
 * that isn't a member of its group now. The group's memberships are locked
 * first, as whatever changes what the group sees of a member does.
 */
const linkedMember = async (tx: Tx, contact: Provider | null) => {
  if (!contact?.memberUserId) return null;
  const members = await careGroupMemberModel.lockGroupMembers(contact.groupId, tx);
  if (isError(members)) return members;
  const member = members.find((m) => m.userId === contact.memberUserId);
  return member ?? null;
};

/** The refusal to delete any of these: an emergency contact is an owner's or admin's to. */
const refuseRemoval = async (ctx: ServiceContext, tx: Tx, contacts: readonly Provider[]) => {
  const ranked = contacts.find((c) => c.emergencyRank != null);
  return ranked ? refuseContactEdit(ctx, tx, ranked) : null;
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

    return providerModel.create({ ...ctx, tx, data });
  }, ctx);

/**
 * Edit a provider. The group is fixed, and the merged provider must be valid.
 * A new type drops the links to places it rules out (a person who turns out
 * to be a practice). Someone on the emergency list can't become a place: they
 * come off the list first. One linked to a member is edited by who may edit that member's details, and
 * what the group sees of them follows, the member told where it now differs
 * from their account's; it can't become a place. An emergency contact is
 * edited by owners and admins.
 */
export const update = (ctx: ServiceContext, id: string, input: ProviderUpdateInput) =>
  withDeadlockRetry(ctx, async (tx) => {
    const parsed = providerUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));

    const found = await providerModel.getById(id, { ...ctx, tx });
    if (isError(found)) return found;
    if (!found) return notFound();
    let existing = found;
    let linked: CareGroupMember | null = null;
    if (found.memberUserId) {
      // It names an account: held (the memberships first) and read again, as
      // it may have been unlinked, or the account deleted, while this waited.
      const ahead = await linkedMember(tx, found);
      if (isError(ahead)) return ahead;
      const held = await providerModel.lockLive(id, tx, "update");
      if (isError(held)) return held;
      if (!held) return notFound();
      const now = await linkedMember(tx, held);
      if (isError(now)) return now;
      existing = held;
      linked = now;
    }
    const refused = await refuseContactEdit(ctx, tx, existing);
    if (refused) return refused;
    const savedBefore = linked && (await savedOf(tx, linked));
    if (isError(savedBefore)) return savedBefore;

    const merged = providerContentZSchema.safeParse({
      type: existing.type,
      name: existing.name,
      specialty: existing.specialty,
      phones: existing.phones,
      email: existing.email,
      address: existing.address,
      website: existing.website,
      // A place that turns out to be a person leaves its hours behind.
      hours: isPlaceType(parsed.data.type ?? existing.type) ? existing.hours : null,
      status: existing.status,
      isPrimary: existing.isPrimary,
      ...patch,
    });
    if (!merged.success) return invalid("providerService:invalid", merged.error);

    const { groupId } = existing;
    const { type } = merged.data;
    if (type !== existing.type) {
      if (linked && isPlaceType(type)) return linkedToMember();
      if (isOnEmergencyList(existing) && isPlaceType(type)) return onEmergencyList();
      const inUse = await checkPracticeInUse(ctx, tx, { id, groupId, to: type });
      if (inUse) return inUse;
    }

    // Only what the edit changes: the rest of the row may be newer than what was read.
    const written = (key: string) => key in patch || (key === "hours" && type !== existing.type);
    const updated = await providerModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
      data: Object.fromEntries(Object.entries(merged.data).filter(([key]) => written(key))),
    });
    // Visible but not writable: a viewer.
    if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
      return rejectError(ctx.authUser);
    if (isError(updated)) return updated;
    if (type !== existing.type) {
      const dropped = await providerPlaceService.dropUnfit({ ...ctx, tx }, { id, groupId, type });
      if (isError(dropped)) return dropped;
    }
    let row = updated[0] ?? null;
    if (row?.emergencyRank != null && isPlaceType(row.type)) {
      // Put on the emergency list while this waited for the row.
      if (existing.emergencyRank == null && isOnEmergencyList(row)) return onEmergencyList();
      // One without a phone wasn't shown on it.
      const cleared = await setContactRank(tx, row, null);
      if (cleared) return cleared;
      row = { ...row, emergencyRank: null };
    }
    // Turned into a person while an edit of its hours waited.
    if (row?.hours != null && !isPlaceType(row.type)) {
      const cleared = await providerModel.update({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "eq", value: id } },
        data: { hours: null },
      });
      if (isError(cleared)) return cleared;
      row = { ...row, hours: null };
    }
    // Linked while this waited for the row (not locked ahead: every edit would
    // pay for it). The link itself told the member of what differed then.
    if (!linked && row?.memberUserId) {
      const since = await linkedMember(tx, row);
      if (isError(since)) return since;
      linked = since;
      if (linked && isPlaceType(row.type)) return linkedToMember();
      if (linked && linked.userId !== ctx.authUser?.id) {
        const now = row;
        const changed = SHARED_FIELDS.filter((f) => f in patch && contactDiffers(f, now, found));
        const noticed = await noticeSaved(tx, linked, changed);
        if (noticed) return noticed;
      }
    }
    // Or put on the emergency list.
    const refusedSince = updated[0] && (await refuseContactEdit(ctx, tx, updated[0]));
    if (refusedSince) return refusedSince;
    if (linked && savedBefore && linked.userId !== ctx.authUser?.id) {
      const noticed = await noticeSavedChange(tx, linked, savedBefore);
      if (noticed) return noticed;
    }
    if (linked) {
      const shown = await rebuildShares(tx, linked.userId, groupId);
      if (isError(shown)) return shown;
    }
    return row;
  });

/**
 * The contact the app makes for a member nobody saved (`memberContactId`),
 * for the first note or tag on them: a person with their name and nothing
 * else, whatever the device sent. A second device's lands on the same row,
 * and one deleted while they were away from the group comes back. Writers
 * only, for someone who is a member now, judged with the memberships locked.
 */
const putMemberContact = async (
  ctx: ServiceContext,
  tx: Tx,
  { id, groupId, name, memberUserId }: { id: string; groupId: string; name: string; memberUserId: string },
) => {
  const members = await careGroupMemberModel.lockGroupMembers(groupId, tx);
  if (isError(members)) return members;
  const actor = members.find((m) => m.userId === ctx.authUser?.id);
  if (!actor || !ctx.authUser) return rejectError(ctx.authUser);
  if (!isAppMadeContact({ id, groupId, memberUserId })) return notMembersContact();

  const locked = await providerModel.lockForRestore(id, tx);
  if (locked) return locked;
  const existing = await providerModel.getById(id, { authUser: SYSTEM_USER, tx, includeDeleted: true });
  if (isError(existing)) return existing;
  const content = { type: "person" as const, name };
  const refused = () => {
    if (!hasGroupRole(WRITERS, actor.role)) return rejectError(ctx.authUser);
    return members.some((m) => m.userId === memberUserId) ? null : notMembersContact();
  };
  if (existing?.deletedAt && existing.groupId === groupId) {
    const no = refused();
    if (no) return no;
    const back = await providerModel.bringBack(id, { ...content, memberUserId }, actor.userId, tx);
    if (isError(back)) return back;
    return { created: true, row: back[0] ?? existing };
  }
  return createIfAbsent({
    ctx,
    tx,
    getById: providerModel.getById,
    id,
    create: async () => {
      const no = refused();
      if (no) return no;
      const made = await providerModel.create({ ...ctx, tx, data: { id, groupId, ...content } });
      if (isError(made)) return made;
      // Who a contact names is the system's to set (`permissions/`).
      const named = await providerModel.update({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "eq", value: id } },
        data: { memberUserId },
      });
      return isError(named) ? named : (named[0] ?? made);
    },
    immutable: (visible) =>
      visible.groupId !== groupId ? newError({ code: "providerService:immutable" }) : undefined,
  });
};

/** Bring back a member's own contact, deleted while they were away (a device that has the deleted row). */
export const restoreMemberContact = (ctx: ServiceContext, id: string, input: ProviderUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = providerUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const visible = await providerModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible?.memberUserId) return notFound();
    const { groupId, memberUserId } = visible;
    return putMemberContact(ctx, tx, { id, groupId, memberUserId, name: parsed.data.name ?? visible.name });
  }, ctx);

/**
 * Create the provider with this id if there is none: what PowerSync's upload
 * queue sends for a row a device created. A replay changes nothing (only a
 * PATCH edits), whatever the actor's role now, so it never reverts a newer
 * edit. The group never changes, and an id the actor can't see is refused
 * without saying whether it exists. One that names an account is a member's
 * own contact (`putMemberContact`), and no other may.
 */
export const upsert = (ctx: ServiceContext, input: ProviderUpsertInput) =>
  withTransaction(async (tx) => {
    const parsed = providerUpsertZSchema.safeParse(input);
    if (!parsed.success) return invalid("providerService:invalid", parsed.error);
    const { memberUserId, ...data } = parsed.data;
    const { id, groupId } = data;
    if (memberUserId) return putMemberContact(ctx, tx, { id, groupId, name: data.name, memberUserId });

    return createIfAbsent({
      ctx,
      tx,
      getById: providerModel.getById,
      id,
      create: () => create({ ...ctx, tx }, data),
      immutable: (visible) =>
        visible.groupId !== groupId ? newError({ code: "providerService:immutable" }) : undefined,
    });
  }, ctx);

/**
 * Undo of one's own delete (a device's PATCH clearing `deleted_at`): the same
 * row comes back, its id, author, creation time and links, with `input`'s
 * words, which the device kept because the delete scrubbed them here (name,
 * specialty, phones, email, address, website, hours; type, status and primary stay
 * as stored). Only the member who deleted it, while they may
 * still delete it (`restoreOwnDelete`, in SQL); the merged provider must be
 * valid. Null, with nothing written, when it isn't theirs to bring back. Its document comes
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
    const { name, specialty, phones, email, address, website, hours } = parsed.data;
    const given = { name, specialty, phones, email, address, website, hours };
    const patch = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
    const merged = providerContentZSchema.safeParse({
      type: visible.type,
      name: visible.name,
      specialty: visible.specialty,
      phones: visible.phones,
      email: visible.email,
      address: visible.address,
      website: visible.website,
      hours: visible.hours,
      status: visible.status,
      isPrimary: visible.isPrimary,
      ...patch,
    });
    if (!merged.success) return invalid("providerService:invalid", merged.error);

    return providerModel.restoreOwnDelete(
      id,
      {
        name: merged.data.name,
        specialty: merged.data.specialty,
        phones: merged.data.phones,
        email: merged.data.email,
        address: merged.data.address,
        website: merged.data.website,
        hours: merged.data.hours,
      },
      { ...ctx, tx },
    );
  }, ctx);

/** Whether any of these contacts is linked to a member. The actor only learns it of a group they're in. */
const anyLinked = async (
  ctx: ServiceContext,
  tx: Tx,
  contacts: readonly Pick<Provider, "groupId" | "memberUserId">[],
) => {
  for (const { groupId, memberUserId } of contacts) {
    if (!memberUserId) continue;
    const visible = await careGroupModel.getById(groupId, { ...ctx, tx });
    if (isError(visible)) return visible;
    if (!visible) continue;
    const role = await careGroupMemberModel.getRole(groupId, memberUserId, { tx });
    if (isError(role)) return role;
    if (role) return true;
  }
  return false;
};

/**
 * Soft delete. The provider leaves the directory but syncs as deleted; links
 * stay. A place that live providers are at is refused (409): they move, or are
 * deleted, first; so is one linked to a member, whose assignments would go:
 * it's separated first. An emergency contact is an owner's or admin's to delete. Its row is locked, so a concurrent link to it can't slip in
 * between.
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
      const linked = await anyLinked(ctx, tx, [locked]);
      if (isError(linked)) return linked;
      if (linked) return linkedToMember();
      const refused = await refuseRemoval(ctx, tx, [locked]);
      if (refused) return refused;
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
 * `withPlace`: the link to the place it was made with (a page of contacts added
 * at once), which is no change; any other place it is at is.
 */
export const isUsedSinceAdded = (
  ctx: ServiceContext & { tx: Tx },
  id: string,
  { withPlace = null }: { withPlace?: string | null } = {},
) =>
  withTransaction(async (tx) => {
    const row = await providerModel.getById(id, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return false;
    const times = [row.createdAt];
    if (withPlace) {
      const places = await providerPlaceModel.list({
        authUser: SYSTEM_USER,
        tx,
        filter: { groupId: { type: "eq", value: row.groupId }, providerId: { type: "eq", value: id } },
      });
      if (isError(places)) return places;
      for (const link of places.data)
        if (link.id === withPlace && link.createdBy === row.createdBy) times.push(link.updatedAt);
    }
    const uses = await connectorImportUseModel.useOf(row.groupId, "provider", [row.id], times, tx);
    if (isError(uses)) return uses;
    const use = uses.get(row.id);
    return use === "changed" || use === "neededBy";
  }, ctx);

/**
 * `remove` for many of a group's providers at once, in a few statements: all
 * of them or none. Refused while a live provider is at one, even one in the same
 * call: remove those first.
 */
export const removeMany = (ctx: ServiceContext, groupId: string, ids: readonly string[]) =>
  withTransaction(async (tx) => {
    const locked = await providerModel.lockLiveMany(groupId, ids, tx);
    if (isError(locked)) return locked;
    const inUse = await hasLiveDependents(ctx, tx, { ids, groupId });
    if (isError(inUse)) return inUse;
    if (inUse) return practiceHasProviders();
    const linked = await anyLinked(ctx, tx, locked);
    if (isError(linked)) return linked;
    if (linked) return linkedToMember();
    const refused = await refuseRemoval(ctx, tx, locked);
    if (refused) return refused;
    return removeAll(providerModel, { ...ctx, tx }, groupId, ids);
  }, ctx);
