import type { GroupRole, HideableBuiltInRole } from "../../db";
import type { QueryCommonArgs } from "../base/queryHelpers";

import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "groupRoleSchema";

export const dbToModel = (row: GroupRole) => row;

// A role's `name` and `hidden` change (owners and admins, in SQL); nothing
// removes a row but deleting its group.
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
