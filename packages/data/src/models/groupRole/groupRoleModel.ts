import type { GroupRole, HideableBuiltInRole, Tx } from "../../db";
import type { QueryCommonArgs } from "../base/queryHelpers";

import { and, eq, isNotNull } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { groupRoleSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "groupRoleSchema";

export const dbToModel = (row: GroupRole) => row;

// A role's `name` and `hidden` change (owners and admins, in SQL), and a
// here-only role's blanked name comes back (`restoreName`); nothing removes a
// row but deleting its group, or a here-only one's entry.
export const { create, get, getById, list, update } = baseModel.getFunctions({ schemaName, dbToModel });

/**
 * A built-in's row in a group, made with `hidden` when missing, else given
 * it. The caller holds a lock on the id, so two first hides write one row.
 */
export const upsertBuiltIn = async (
  args: QueryCommonArgs & {
    data: { id: string; groupId: string; builtin: HideableBuiltInRole; name: string; hidden: boolean };
  },
) => {
  const { data, ...common } = args;
  const existing = await getById(data.id, common);
  if (isError(existing)) return existing;
  if (!existing) return create({ ...common, data });
  const updated = await update({
    ...common,
    filter: { id: { type: "eq", value: data.id } },
    data: { hidden: data.hidden },
  });
  return isError(updated) ? updated : (updated[0] ?? null);
};

/**
 * Put back a here-only role's name its entry's delete blanked. Only onto a
 * blank one with an entry; null when there was nothing to write. No
 * permission scope: the caller has checked the actor may change the entry.
 */
export const restoreName = async (id: string, name: string, actorId: string, tx: Tx) => {
  const t = groupRoleSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ name, updatedBy: actorId })
        .where(and(eq(t.id, id), eq(t.name, ""), isNotNull(t.entryId)))
        .returning({ id: t.id }),
    "groupRoleModel:restoreName",
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};
