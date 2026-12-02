import type { GroupRoleAddInput } from "../db";
import type { ServiceContext } from "./types";

import { sql } from "drizzle-orm";
import { isWriterRole } from "../constants";
import { dbMayFail, withTransaction } from "../db";
import { groupRoleAddZSchema, groupRoleId } from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberModel, groupRoleModel } from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { invalid } from "./invalid";

// A care group's own roles. Write through here: the id is derived from the
// group and the name (`groupRoleId`), so adding a name the group already has,
// in any case or spacing, returns that row. Rows are never changed or removed.

export const schemaName = groupRoleModel.schemaName;

/**
 * The role `id` when it's one of `groupId`'s, as any of its members; null for
 * another group's, a missing one, or someone outside the group.
 */
export const getInGroup = async (id: string, groupId: string, ctx: ServiceContext) => {
  const row = await groupRoleModel.getById(id, ctx);
  if (isError(row)) return row;
  return row?.groupId === groupId.toLowerCase() ? row : null;
};

/**
 * The group's role named `name`, added when it has none, in its first
 * spelling. Only a writer gets an answer, even for a name the group already
 * has. The id, when given (a device's upload), must be the derived one. Two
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

    const id = groupRoleId(groupId, name);
    const lock = await dbMayFail(
      () => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`),
      "baseModel:create",
      { schemaName },
    );
    if (isError(lock)) return lock;

    const existing = await groupRoleModel.getById(id, { ...ctx, tx });
    if (isError(existing) || existing) return existing;
    return groupRoleModel.create({ ...ctx, tx, data: { id, groupId, name } });
  }, ctx);
