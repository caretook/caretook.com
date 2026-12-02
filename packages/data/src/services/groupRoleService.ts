import type { GroupRoleAddInput, GroupRoleRenameInput, GroupRoleSetHiddenInput, Tx } from "../db";
import type { ServiceContext } from "./types";

import { sql } from "drizzle-orm";
import { isManagerRole, isWriterRole, SYSTEM_USER } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import {
  groupRoleAddZSchema,
  groupRoleId,
  groupRoleRenameZSchema,
  groupRoleSetHiddenZSchema,
  roleKey,
} from "../db/schema";
import { isError, newError } from "../errors";
import { entryMembers } from "../i18n/en/entryMembers";
import { careGroupMemberModel, groupRoleModel } from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { invalid } from "./invalid";

// A care group's own roles, and the built-ins' hidden state. Write through
// here: a role's id is derived from the group and its first name
// (`groupRoleId`), so adding a name the group already has, in any case or
// spacing, returns that row, renamed or not. Owners and admins rename a role
// (it keeps its id) and hide or show one; a built-in's hidden state is a row
// of its own (`builtin` set, `builtInRoleRowId`) that is never a role. Rows
// are never removed (but with their group).

export const schemaName = groupRoleModel.schemaName;

/**
 * The role `id` when it's one of `groupId`'s, as any of its members; null for
 * another group's, a missing one, a built-in's row (never a role), or
 * someone outside the group.
 */
export const getInGroup = async (id: string, groupId: string, ctx: ServiceContext) => {
  const row = await groupRoleModel.getById(id, ctx);
  if (isError(row)) return row;
  return row?.groupId === groupId.toLowerCase() && row.builtin === null ? row : null;
};

/** A row of the group, a role or a built-in's, as any of its members (what an upload reads). */
export const getById = (ctx: ServiceContext, id: string) => groupRoleModel.getById(id, ctx);

/** The group's role whose name folds to `name`'s (`roleKey`), but `except`. */
const holderOf = async (tx: Tx, groupId: string, name: string, except?: string) => {
  const rows = await groupRoleModel.list({
    authUser: SYSTEM_USER,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(rows)) return rows;
  const key = roleKey(name);
  return (
    rows.data.find((row) => row.builtin === null && row.id !== except && roleKey(row.name) === key) ?? null
  );
};

/**
 * The group's own role that a device offline from its rename made again under
 * `id`: no row has `id`, and it's the id a name one of the group's roles now
 * has would derive (`groupRoleId`); `add` returned that role for it. Null
 * when a row has `id` (a built-in's row too), or no role's name derives it.
 */
export const renamedOnto = async (ctx: ServiceContext, groupId: string, id: string) => {
  const own = await groupRoleModel.getById(id, ctx);
  if (isError(own) || own) return isError(own) ? own : null;
  const rows = await groupRoleModel.list({ ...ctx, filter: { groupId: { type: "eq", value: groupId } } });
  if (isError(rows)) return rows;
  const wanted = id.toLowerCase();
  return (
    rows.data.find(
      (row) => row.builtin === null && groupRoleId(groupId, row.name).toLowerCase() === wanted,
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

/**
 * The group's role named `name`, added when it has none, in its first
 * spelling. A role renamed since is still found by its id (the old name's)
 * and by its new name, so a device that hasn't seen a rename makes no second
 * role. Only a writer gets an answer, even for a name the group already has.
 * The id, when given (a device's upload), must be the derived one. Two
 * transactions adding one name at once wait for each other (an advisory lock
 * on the derived id) instead of colliding.
 */
export const add = (ctx: ServiceContext, input: GroupRoleAddInput) =>
  withTransaction(async (tx) => {
    const parsed = groupRoleAddZSchema.safeParse(input);
    if (!parsed.success) return invalid("groupRoleService:invalid", parsed.error);
    const { groupId, name } = parsed.data;
    if (!ctx.authUser) return rejectError(null);
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!isWriterRole(role)) return rejectError(ctx.authUser);
    }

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
 * `permissions:unauthorized`). A built-in's row isn't a role and can't be
 * renamed (`groupRoleService:notFound`, as a role of no group); a name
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
 * missing one, or another group's, is `groupRoleService:notFound`); a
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
