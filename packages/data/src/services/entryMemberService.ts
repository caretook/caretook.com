import type { EntryMemberLinkInput, TimelineEntry, TimelineEntryMember, Tx } from "../db";
import type { CustomRole } from "../domain";
import type { LinkWithContact } from "./entryContacts";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { SYSTEM_USER, isWriterRole } from "../constants";
import { withTransaction } from "../db";
import { ENTRY_MEMBER_LIMITS, entryMemberId, entryMemberLinkZSchema, entryPersonId } from "../db/schema";
import { accountOf, isDefaultRole, isHolding, openRoles, peopleOf, readRole } from "../domain";
import { isError, newError } from "../errors";
import { careGroupMemberModel, timelineEntryMemberModel, timelineEntryModel, userModel } from "../models";
import { rejectError } from "../permissions";
import { holdContact, withContacts } from "./entryContacts";
import * as entryNeedService from "./entryNeedService";
import { fitsEntry, storedRole } from "./entryRole";
import { invalid } from "./invalid";

// The people on an entry: a member, a saved person without an account or a
// typed name, in a role. Write through here: this is where the entry (live, in
// the link's group), the role (it fits the entry) and the person (a current
// member, or a live saved person of the group, never a place) are checked.
//
// A member's or saved person's row id is derived (`entryPersonId`), so naming
// them is idempotent everywhere. A row stays as it is when its member leaves
// or its saved person is deleted.

export const schemaName = timelineEntryMemberModel.schemaName;

const entryNotFound = () => newError({ code: "entryMemberService:entryNotFound" });
const immutable = () => newError({ code: "entryMemberService:immutable" });
const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/**
 * A live entry the actor can see, or the right refusal: `unauthorized` when
 * it's in a group they can't see, `entryNotFound` when it doesn't exist or is
 * deleted.
 */
const visibleEntry = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const entry = await timelineEntryModel.getById(id, { ...ctx, tx });
  if (isError(entry) || entry) return entry;
  const any = await timelineEntryModel.getById(id, system(tx));
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : entryNotFound();
};

/** An entry's people as rows, oldest first (`peopleOf` reads them). */
export const listForEntry = (ctx: ServiceContext, entryId: string) =>
  timelineEntryMemberModel.list({
    ...ctx,
    filter: { entryId: { type: "eq", value: entryId } },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
  });

/**
 * A writer's fill of a member or saved person already in the role (two devices filled them
 * offline; this upload came second): the row, now naming the actor as having
 * filled it too (`updatedBy`), so an Undo of the first fill leaves it
 * (`undoFill`). A replay of the first, or anyone else's, changes nothing.
 *
 * The row names one other filler at most. A third makes `updatedBy` the system
 * user, "several others filled them too", and the row stays so from then on: no
 * Undo takes it off, even when every filler undoes theirs. One kept too many is
 * seen and taken off in a tap; one lost isn't seen.
 */
const fillAgain = async (ctx: ServiceContext, tx: Tx, row: TimelineEntryMember) => {
  const actor = ctx.authUser?.id.toLowerCase();
  if (!actor || [actor, SYSTEM_USER.id].includes(row.updatedBy) || row.createdBy === actor) return row;
  const role = await careGroupMemberModel.getRole(row.groupId, actor, { tx });
  if (isError(role)) return role;
  if (!isWriterRole(role)) return row;
  const set = await timelineEntryMemberModel.setFillers(
    row.id,
    { createdBy: row.createdBy, updatedBy: row.updatedBy === row.createdBy ? actor : SYSTEM_USER.id },
    tx,
  );
  return isError(set) ? set : (set ?? row);
};

/** A link that writes nothing (null): no create checks the actor is a writer, so it's checked here. */
const writeNothing = async (ctx: ServiceContext, tx: Tx, groupId: string) => {
  const actor = ctx.authUser ? await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx }) : null;
  if (isError(actor)) return actor;
  return isWriterRole(actor) ? null : rejectError(ctx.authUser);
};

/**
 * Whether `role` is needed on the entry and nobody has it, with what decides
 * that. Read under the entry's lock (`lockEntryForClaim`).
 */
const roleState = async (
  ctx: ServiceContext,
  tx: Tx,
  entry: TimelineEntry,
  role: EntryMemberLinkInput["role"],
) => {
  const members = await careGroupMemberModel.list({
    ...system(tx),
    filter: { groupId: { type: "eq", value: entry.groupId } },
  });
  if (isError(members)) return members;
  const memberIds = new Set(members.data.map((member) => member.userId));
  const needs = await entryNeedService.listForEntry({ ...ctx, tx }, entry.id);
  if (isError(needs)) return needs;
  const rows = await listForEntry({ ...ctx, tx }, entry.id);
  if (isError(rows)) return rows;
  const links = await withContacts(tx, rows.data);
  if (isError(links)) return links;
  return {
    isNeeded: needs.data.some((need) => need.role === role),
    isOpen: openRoles(entry, needs.data, links, memberIds).some((one) => one === role),
    links,
    memberIds,
  };
};

/**
 * Put someone on an entry. Writers only. The entry must be live and in
 * `groupId`, the role one that fits it (a group's own, one of its group's), and a member currently in the group
 * or a live saved person of it.
 * A group's own role made offline under a name it was renamed onto is stored
 * as that role (`storedRole`), a derived row id under that role's.
 * A row already there (a replay) is returned as it is, before the role and
 * the membership are checked: either may have changed since it was written.
 *
 * `copied` (the upload's `ENTRY_MEMBER_COPY_METADATA`) is a reschedule's copy:
 * one naming a member who left, or a saved person deleted, since passes every other check, then writes
 * nothing (null). The input's `claimed` keeps a claim a claim on the copy.
 *
 * `fill` (the upload's `ENTRY_MEMBER_FILL_METADATA`) puts them in a role the
 * writer's device saw open: when someone has it since, or nobody is needed in
 * it, every other check passes, then nothing is written (null). It locks the
 * entry as a claim does, so of two fills, or a fill and a claim, one decides.
 *
 * `restored` (the upload's `ENTRY_MEMBER_RESTORE_METADATA`) is an Undo's, with the id
 * of the first row it puts back in the role: when someone else was given a Gave
 * or Measured since (it's held, and not by that row), every other check passes,
 * then nothing is written (null).
 * The entry is locked as for a fill.
 */
export const link = (
  ctx: ServiceContext,
  input: EntryMemberLinkInput,
  {
    copied = false,
    fill = false,
    restored = null,
  }: { copied?: boolean; fill?: boolean; restored?: string | null } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = entryMemberLinkZSchema.safeParse(input);
    if (!parsed.success) return invalid("entryMemberService:invalid", parsed.error);
    const { groupId, entryId } = parsed.data;
    const userId = parsed.data.userId?.toLowerCase() ?? null;
    const contactId = parsed.data.contactId?.toLowerCase() ?? null;
    const name = parsed.data.name ?? null;

    const seen = await visibleEntry(ctx, tx, entryId);
    if (isError(seen)) return seen;
    // The named member's membership is held ahead of the entry lock (the join
    // locks' order), so their removal waits for this commit; null when they
    // aren't a member, refused below, after the checks that come first.
    const held = userId ? await careGroupMemberModel.holdCurrentMember(groupId, userId, tx) : null;
    if (isError(held)) return held;
    const lock =
      fill || restored ? timelineEntryMemberModel.lockEntryForClaim : timelineEntryMemberModel.lockEntry;
    const live = await lock(entryId, tx);
    if (isError(live)) return live;
    if (!live) return entryNotFound();
    // Read again under the lock: its kind never changes, a dose's status may.
    const entry = await visibleEntry(ctx, tx, entryId);
    if (isError(entry)) return entry;
    if (entry.groupId !== groupId) return immutable();
    const role = await storedRole({ ...ctx, tx }, groupId, parsed.data.role);
    if (isError(role)) return role;
    const derived = entryPersonId(entryId, role, { userId, contactId });
    const id = derived ?? parsed.data.id ?? randomUUID();

    // A typed name's id is the device's own: never hand back a row it can't see, or another's.
    // Locked, so an Undo of the fill already there (`undoFill`) decides before or after this.
    const existing = await timelineEntryMemberModel.lockRow(id, tx);
    if (isError(existing)) return existing;
    if (existing) {
      const visible = await timelineEntryMemberModel.getById(id, { ...ctx, tx });
      if (isError(visible)) return visible;
      if (!visible) return rejectError(ctx.authUser);
      const same =
        visible.entryId === entry.id &&
        visible.role === role &&
        visible.userId === userId &&
        visible.contactId === contactId;
      if (!same) return immutable();
      return derived ? fillAgain(ctx, tx, visible) : visible;
    }

    const fits = await fitsEntry({ ...ctx, tx }, entry, role);
    if (isError(fits)) return fits;
    if (!fits) return newError({ code: "entryMemberService:wrongRole" });
    const contact = contactId ? await holdContact(tx, groupId, contactId, { copied }) : null;
    if (isError(contact)) return contact;
    if ((userId && !held) || (contactId && !contact))
      return copied ? writeNothing(ctx, tx, groupId) : newError({ code: "entryMemberService:notMember" });
    if (fill) {
      const state = await roleState(ctx, tx, entry, role);
      if (isError(state)) return state;
      if (!state.isOpen) return writeNothing(ctx, tx, groupId);
    }
    if (restored && isDefaultRole(role)) {
      const rows = await listForEntry({ ...ctx, tx }, entryId);
      if (isError(rows)) return rows;
      const holders = rows.data.filter((row) => row.role === role);
      if (holders.length && !holders.some((row) => row.id === restored))
        return writeNothing(ctx, tx, groupId);
    }
    return timelineEntryMemberModel.create({
      ...ctx,
      tx,
      data: {
        id,
        groupId,
        entryId,
        role,
        userId: held,
        contactId,
        name,
        claimed: parsed.data.claimed ?? false,
      },
    });
  }, ctx);

/**
 * The role, or another that reads the same, already has someone: their name,
 * in the issues' shape, for the one refused.
 */
const taken = async (
  ctx: ServiceContext,
  tx: Tx,
  entry: Parameters<typeof peopleOf>[0],
  role: EntryMemberLinkInput["role"],
  links: readonly LinkWithContact[],
  memberIds: ReadonlySet<string>,
) => {
  const read = readRole(entry.kind, role);
  const people = peopleOf(entry, links, memberIds)
    .filter((one) => readRole(entry.kind, one.role) === read)
    .flatMap((one) => one.people);
  const holder = people.find(isHolding);
  let name = holder?.type === "name" ? holder.name : null;
  if (holder?.type === "contact") name = holder.contact?.name ?? null;
  if (holder?.type === "member") {
    const user = await userModel.getById(holder.userId, { ...ctx, tx });
    if (isError(user)) return user;
    name = user?.name ?? null;
  }
  const issues = name ? [{ path: "holder", message: name }] : [];
  return newError({ code: "entryMemberService:taken", meta: { issues } });
};

/**
 * Put the actor on an event in a role it needs and nobody holds. Any member,
 * whatever their role; writers too. The event is locked first, against other
 * claims, links and deletes, then their membership held, then everything that
 * decides is read. A row
 * already naming the actor there (a replay, or a writer's), or a saved person
 * linked to them, is returned as it is.
 */
export const claim = (
  ctx: ServiceContext,
  input: Pick<EntryMemberLinkInput, "groupId" | "entryId" | "role"> & { id: string },
) =>
  withTransaction(async (tx) => {
    const actor = ctx.authUser?.id.toLowerCase();
    if (!actor) return rejectError(ctx.authUser);
    const { id: given, groupId: inGroup, entryId: onEntry, role: as } = input;
    const parsed = entryMemberLinkZSchema.safeParse({
      id: given,
      groupId: inGroup,
      entryId: onEntry,
      role: as,
      userId: actor,
    });
    if (!parsed.success) return invalid("entryMemberService:invalid", parsed.error);
    const { groupId, entryId } = parsed.data;

    const entry = await visibleEntry(ctx, tx, entryId);
    if (isError(entry)) return entry;
    const live = await timelineEntryMemberModel.lockEntryForClaim(entryId, tx);
    if (isError(live)) return live;
    if (!live) return entryNotFound();
    // The actor's membership is held after the event lock, not before: a claim
    // waiting on the event then holds nothing of theirs, so a removal by the
    // event lock's holder goes through, and the claim sees it here. Their
    // removal under way first makes this wait for it. Refused below if gone.
    const held = await careGroupMemberModel.holdCurrentMember(groupId, actor, tx);
    if (isError(held)) return held;
    if (entry.groupId !== groupId.toLowerCase()) return immutable();
    const role = await storedRole({ ...ctx, tx }, entry.groupId, parsed.data.role);
    if (isError(role)) return role;
    const id = entryMemberId(entryId, role, actor);

    if (!held) return rejectError(ctx.authUser);

    const existing = await timelineEntryMemberModel.getById(id, system(tx));
    if (isError(existing)) return existing;
    // A typed name's id is its device's own, so another row may have this one.
    if (existing) return existing.userId === actor ? existing : immutable();

    const state = await roleState(ctx, tx, entry, role);
    if (isError(state)) return state;
    const read = readRole(entry.kind, role);
    const theirs = state.links.find(
      (one) => one.contactId && accountOf(one) === actor && readRole(entry.kind, one.role) === read,
    );
    if (theirs) {
      const { contact: _contact, ...row } = theirs;
      return row;
    }
    if (!state.isNeeded) return newError({ code: "entryMemberService:notNeeded" });
    if (!state.isOpen) return taken(ctx, tx, entry, role, state.links, state.memberIds);
    return timelineEntryMemberModel.claimRow({ id, groupId, entryId, role }, held, tx);
  }, ctx);

/**
 * The member or saved person a device put on an entry offline from its role's rename, stored
 * under the role's own id (`link`, `claim`), found by the id the device gave
 * it: a row the actor can see, on the entry, in the renamed role and naming
 * the person that id derives from. Null when there's none. A typed name's id
 * is the device's own, so it's never looked for here.
 */
const storedUnder = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const renamed = await entryNeedService.renamedRoles(ctx, tx);
  if (isError(renamed) || !renamed.size) return isError(renamed) ? renamed : null;
  const rows = await timelineEntryMemberModel.list({
    ...ctx,
    tx,
    filter: { role: { type: "inArray", value: [...renamed.keys()] } },
  });
  if (isError(rows)) return rows;
  const wanted = id.toLowerCase();
  const offline = (row: TimelineEntryMember) => renamed.get(row.role as CustomRole) ?? row.role;
  const found = rows.data.find((row) => entryPersonId(row.entryId, offline(row), row) === wanted);
  return found?.id ?? null;
};

/** Remove row `id`: its ids, a refusal, or null when no row has `id`. */
const remove = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const res = await timelineEntryMemberModel.remove({
    ...ctx,
    tx,
    filter: { id: { type: "eq", value: id } },
  });
  if (!isError(res)) return res;
  if (res.code !== "baseModel:remove:nothingRemoved") return res;
  if (ctx.authUser) {
    const released = await timelineEntryMemberModel.removeOwnClaim(id, ctx.authUser.id, tx);
    if (isError(released) || released.ids.length) return released;
  }
  const any = await timelineEntryMemberModel.getById(id, system(tx));
  if (isError(any)) return any;
  return any ? rejectError(ctx.authUser) : null;
};

/**
 * Take someone off an entry (a hard delete). Writers anyone; any other member
 * only themselves, off a role they claimed. Removing a row that's already gone
 * is fine (a replay); one the actor can see but not remove is refused. An id
 * no row has may be a device's for someone it put on offline from their
 * role's rename: the row stored for it (`storedUnder`) is the one removed.
 */
const unlinkIn = async (ctx: ServiceContext, tx: Tx, id: string) => {
  const removed = await remove(ctx, tx, id);
  if (removed) return removed;
  const stored = await storedUnder(ctx, tx, id);
  if (isError(stored)) return stored;
  return (stored ? await remove(ctx, tx, stored) : null) ?? { ids: [] as string[] };
};

export const unlink = (ctx: ServiceContext, id: string) =>
  withTransaction((tx) => unlinkIn(ctx, tx, id), ctx);

/**
 * Undo of filling a role with a member or saved person (the upload's
 * `ENTRY_MEMBER_UNDO_FILL_METADATA`): takes back only the actor's own fill.
 * A row another writer filled too (`fillAgain`) stays, as theirs; one another
 * filled first stays as it is, the actor no longer named as filling it too.
 * One several others filled too (`updatedBy` the system user) is never taken
 * off here, though all of them undo: the creator's Undo makes `createdBy` the
 * system user as well, anyone else's changes nothing.
 * Any other row (theirs alone, a typed name's, none) is `unlink`'s. An id no
 * row has may be a device's from its role's rename: the row stored for it
 * (`storedUnder`) is held to the same rule.
 */
export const undoFill = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const actor = ctx.authUser?.id.toLowerCase();
    let row = await timelineEntryMemberModel.lockRow(id, tx);
    if (isError(row)) return row;
    if (!row) {
      const stored = await storedUnder(ctx, tx, id);
      if (isError(stored)) return stored;
      row = stored ? await timelineEntryMemberModel.lockRow(stored, tx) : null;
      if (isError(row)) return row;
    }
    if (
      !actor ||
      !(row?.userId ?? row?.contactId) ||
      !row ||
      (row.createdBy === actor && row.updatedBy === actor)
    )
      return unlinkIn(ctx, tx, id);
    const role = await careGroupMemberModel.getRole(row.groupId, actor, { tx });
    if (isError(role)) return role;
    if (!isWriterRole(role)) return unlinkIn(ctx, tx, id);
    const other = row.createdBy === actor ? row.updatedBy : row.createdBy;
    if (row.createdBy === actor || row.updatedBy === actor) {
      const set = await timelineEntryMemberModel.setFillers(
        row.id,
        { createdBy: other, updatedBy: other },
        tx,
      );
      if (isError(set)) return set;
    }
    return { ids: [] as string[] };
  }, ctx);

/**
 * Put a typed name back on an entry (an Undo's, after the entry's restore).
 * Only when the entry is live, its last change was the actor's (restoring it)
 * and they may change it (an Easy helper their own), and the name is blank,
 * as only a delete leaves one. Otherwise null, with nothing written: a
 * delete's own blanking, a replay, another member's, a row since removed. It
 * never refuses, so an Undo isn't refused whole.
 */
export const restoreName = (ctx: ServiceContext, id: string, input: string | null) =>
  withTransaction(async (tx) => {
    const name = input?.trim();
    if (!name || name.length > ENTRY_MEMBER_LIMITS.name) return null;
    const row = await timelineEntryMemberModel.getById(id, system(tx));
    if (isError(row)) return row;
    if (!row || row.name !== "") return null;
    const live = await timelineEntryMemberModel.lockEntry(row.entryId, tx);
    if (isError(live)) return live;
    if (!live) return null;
    const entry = await timelineEntryModel.getById(row.entryId, { ...ctx, tx });
    if (isError(entry)) return entry;
    const actor = ctx.authUser?.id;
    if (!entry || !actor || entry.updatedBy !== actor) return null;
    // The delete permission, as the entry's own restore asks (`restoreOwn`).
    const mayChange = await timelineEntryModel.mayChange(row.entryId, "delete", { ...ctx, tx });
    if (isError(mayChange)) return mayChange;
    return mayChange ? timelineEntryMemberModel.restoreName(id, name, actor, tx) : null;
  }, ctx);
