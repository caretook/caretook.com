import type { GroupRoleAddInput, GroupRoleRenameInput, GroupRoleSetHiddenInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { sql } from "drizzle-orm";
import { isManagerRole, isWriterRole, SYSTEM_USER } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import {
  GROUP_ROLE_LIMITS,
  groupRoleAddZSchema,
  groupRoleId,
  groupRoleRenameZSchema,
  groupRoleSetHiddenZSchema,
  hereOnlyRoleId,
  roleKey,
  roleName,
} from "../db/schema";
import { takesCustomRoles } from "../domain";
import { isError, newError } from "../errors";
import { entryMembers } from "../i18n/en/entryMembers";
import {
  careGroupMemberModel,
  groupRoleModel,
  timelineEntryMemberModel,
  timelineEntryModel,
} from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { invalid } from "./invalid";

// A care group's own roles, and the built-ins' hidden state. Write through
// here: a role's id is derived from the group and its first name
// (`groupRoleId`), so adding a name the group already has, in any case or
// spacing, returns that row, renamed or not. Owners and admins rename a role
// (it keeps its id) and hide or show one; a built-in's hidden state is a row
// of its own (`builtin` set, `builtInRoleRowId`) that is never a role. Rows
// are never removed (but with their group).
//
// The catalog is the rows with neither `entry_id` nor `builtin`. A here-only
// role (`entry_id` set) is one entry's alone, under `hereOnlyRoleId`: never
// found by a name or an id of the catalog's, never renamed or hidden; its
// entry's delete blanks its name and `restoreName` puts it back.

export const schemaName = groupRoleModel.schemaName;

/**
 * The role `id` when it's one of `groupId`'s, as any of its members: one of
 * its catalog, or a here-only one of `entryId`. Null for another group's, a
 * missing one, a built-in's row (never a role), another entry's here-only
 * one (any, without `entryId`), or someone outside the group.
 */
export const getInGroup = async (
  id: string,
  groupId: string,
  ctx: ServiceContext,
  { entryId }: { entryId?: string } = {},
) => {
  const row = await groupRoleModel.getById(id, ctx);
  if (isError(row)) return row;
  if (row?.groupId !== groupId.toLowerCase() || row.builtin !== null) return null;
  return row.entryId === null || row.entryId === entryId?.toLowerCase() ? row : null;
};

/** A row of the group, a role or a built-in's, as any of its members (what an upload reads). */
export const getById = (ctx: ServiceContext, id: string) => groupRoleModel.getById(id, ctx);

/** The group's catalog role whose name folds to `name`'s (`roleKey`), but `except`. */
const holderOf = async (tx: Tx, groupId: string, name: string, except?: string) => {
  const rows = await groupRoleModel.list({
    authUser: SYSTEM_USER,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(rows)) return rows;
  const key = roleKey(name);
  return (
    rows.data.find(
      (row) => row.builtin === null && row.entryId === null && row.id !== except && roleKey(row.name) === key,
    ) ?? null
  );
};

/**
 * The group's catalog role that a device offline from its rename made again
 * under `id`: no row has `id`, and it's the id a name one of the catalog's
 * roles now has would derive (`groupRoleId`); `add` returned that role for
 * it. Null when a row has `id` (a built-in's or a here-only one too), or no
 * catalog role's name derives it (a here-only one is never renamed).
 */
export const renamedOnto = async (ctx: ServiceContext, groupId: string, id: string) => {
  const own = await groupRoleModel.getById(id, ctx);
  if (isError(own) || own) return isError(own) ? own : null;
  const rows = await groupRoleModel.list({ ...ctx, filter: { groupId: { type: "eq", value: groupId } } });
  if (isError(rows)) return rows;
  const wanted = id.toLowerCase();
  return (
    rows.data.find(
      (row) =>
        row.builtin === null &&
        row.entryId === null &&
        groupRoleId(groupId, row.name).toLowerCase() === wanted,
    ) ?? null
  );
};

/**
 * Waits for any other transaction holding `id` (a role's derived id, while
 * adding or renaming to its name; a built-in's row id, while hiding it): an
 * advisory lock, released at commit.
 */
const lockId = (tx: Tx, id: string) =>
  dbMayFail(
    () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${id.toLowerCase()}, 0))`),
    "baseModel:create",
    { schemaName },
  );

/** Refuses anyone but the group's owners and admins (and the system). */
const managerOnly = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  if (!ctx.authUser) return rejectError(null);
  if (isSystemUser(ctx.authUser)) return null;
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  return isManagerRole(role) ? null : rejectError(ctx.authUser);
};

const notFound = () => newError({ code: "groupRoleService:notFound" });
const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/**
 * Refuses an entry a here-only role can't go on: missing, deleted or unseen
 * (`entryNotFound`), or not a note or an event of `groupId` (`wrongEntry`).
 * Locks it `FOR SHARE` (`lockEntry`), so a delete that starts later waits,
 * then blanks the name added. Null when it takes one.
 */
const refuseEntry = async (ctx: ServiceContext, tx: Tx, groupId: string, entryId: string) => {
  const live = await timelineEntryMemberModel.lockEntry(entryId, tx);
  if (isError(live)) return live;
  const entry = live ? await timelineEntryModel.getById(entryId, { ...ctx, tx }) : null;
  if (isError(entry)) return entry;
  if (!entry) return newError({ code: "groupRoleService:entryNotFound" });
  if (entry.groupId !== groupId.toLowerCase() || !takesCustomRoles(entry.kind))
    return newError({ code: "groupRoleService:wrongEntry" });
  return null;
};

/**
 * A role for one entry alone (here-only): its row of the folded name, added
 * when it has none, even when the catalog has the name. A device's people
 * and needs carry the here-only id, so the catalog's row is never handed
 * back for it; two devices racing a common and a here-only add leave a
 * harmless twin.
 */
const addHereOnly = async (ctx: ServiceContext, tx: Tx, groupId: string, entryId: string, name: string) => {
  const refused = await refuseEntry(ctx, tx, groupId, entryId);
  if (refused) return refused;
  const id = hereOnlyRoleId(groupId, entryId, name);
  const lock = await lockId(tx, id);
  if (isError(lock)) return lock;
  const existing = await groupRoleModel.getById(id, { ...ctx, tx });
  if (isError(existing) || existing) return existing;
  return groupRoleModel.create({ ...ctx, tx, data: { id, groupId, entryId, name } });
};
/**
 * The group's role named `name`, added when it has none, in its first
 * spelling. A role renamed since is still found by its id (the old name's)
 * and by its new name, so a device that hasn't seen a rename makes no second
 * role. Only a writer gets an answer, even for a name the group already has.
 * With `entryId`, a role for that note or event alone (`addHereOnly`).
 * The id, when given (a device's upload), must be the derived one. Two
 * transactions adding one name at once wait for each other (an advisory lock
 * on the derived id) instead of colliding.
 */
export const add = (ctx: ServiceContext, input: GroupRoleAddInput) =>
  withTransaction(async (tx) => {
    const parsed = groupRoleAddZSchema.safeParse(input);
    if (!parsed.success) return invalid("groupRoleService:invalid", parsed.error);
    const { groupId, entryId, name } = parsed.data;
    if (!ctx.authUser) return rejectError(null);
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!isWriterRole(role)) return rejectError(ctx.authUser);
    }
    if (entryId) return addHereOnly(ctx, tx, groupId, entryId, name);

    const lock = await lockId(tx, groupRoleId(groupId, name));
    if (isError(lock)) return lock;

    const holder = await holderOf(tx, groupId, name);
    if (isError(holder) || holder) return holder;
    const id = groupRoleId(groupId, name);
    const existing = await groupRoleModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;
    return groupRoleModel.create({ ...ctx, tx, data: { id, groupId, name } });
  }, ctx);

/**
 * Rename one of the group's own roles; it keeps its id, so every entry that
 * has it shows the new name. Owners and admins (others are
 * `permissions:unauthorized`). A built-in's row isn't a role and a here-only
 * one isn't the catalog's: neither is renamed (`groupRoleService:notFound`,
 * as a role of no group); a name
 * another of the group's roles has (folded for case and spaces) is
 * `groupRoleService:invalid`. Built-in labels aren't compared here: they're
 * translated, and the device checks them in the reader's language.
 */
export const rename = (ctx: ServiceContext, input: GroupRoleRenameInput) =>
  withTransaction(async (tx) => {
    const parsed = groupRoleRenameZSchema.safeParse(input);
    if (!parsed.success) return invalid("groupRoleService:invalid", parsed.error);
    const { id, groupId, name } = parsed.data;
    const refused = await managerOnly(ctx, groupId, tx);
    if (refused) return refused;

    const lock = await lockId(tx, groupRoleId(groupId, name));
    if (isError(lock)) return lock;
    const row = await getInGroup(id, groupId, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return notFound();
    const holder = await holderOf(tx, groupId, name, row.id);
    if (isError(holder)) return holder;
    if (holder)
      return invalid("groupRoleService:invalid", [
        { path: ["name"], message: "Another role already has that name" },
      ]);

    const renamed = await groupRoleModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: row.id } },
      data: { name },
    });
    return isError(renamed) ? renamed : (renamed[0] ?? notFound());
  }, ctx);

/**
 * Hide a role in the group, or show it again: no longer offered when picking
 * one, still on every entry that has it. Owners and admins (others are
 * `permissions:unauthorized`). One of the group's own roles by its id (a
 * missing one, another group's or a here-only one is
 * `groupRoleService:notFound`); a
 * built-in by its word and its row's id (`builtInRoleRowId`), the row made
 * on its first hide, so hiding twice, or on two devices, writes one row.
 */
export const setHidden = (ctx: ServiceContext, input: GroupRoleSetHiddenInput) =>
  withTransaction(async (tx) => {
    const parsed = groupRoleSetHiddenZSchema.safeParse(input);
    if (!parsed.success) return invalid("groupRoleService:invalid", parsed.error);
    const { id, groupId, builtin, hidden } = parsed.data;
    const refused = await managerOnly(ctx, groupId, tx);
    if (refused) return refused;

    if (builtin) {
      const lock = await lockId(tx, id);
      if (isError(lock)) return lock;
      const name = entryMembers.text.roles[builtin];
      return groupRoleModel.upsertBuiltIn({ ...ctx, tx, data: { id, groupId, builtin, name, hidden } });
    }

    const row = await getInGroup(id, groupId, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return notFound();
    const updated = await groupRoleModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: row.id } },
      data: { hidden },
    });
    return isError(updated) ? updated : (updated[0] ?? notFound());
  }, ctx);

/**
 * Put back a here-only role's name its entry's delete blanked, after the
 * entry's restore (a device's PATCH of the name). Never refuses: writes only
 * when the row is here-only and blank, its entry live, the actor the one who
 * last changed it (its restorer) with the delete permission, and the name
 * the one the row's id derives from (`hereOnlyRoleId`); else null, nothing
 * written, as for the delete's own blanking.
 */
export const restoreName = (ctx: ServiceContext, id: string, input: string | null) =>
  withTransaction(async (tx) => {
    const name = roleName(input ?? "");
    if (!name || name.length > GROUP_ROLE_LIMITS.name) return null;
    const row = await groupRoleModel.getById(id, system(tx));
    if (isError(row)) return row;
    if (!row?.entryId || row.name !== "") return null;
    if (hereOnlyRoleId(row.groupId, row.entryId, name).toLowerCase() !== row.id.toLowerCase()) return null;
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
    return mayChange ? groupRoleModel.restoreName(id, name, actor, tx) : null;
  }, ctx);
