import type { DbSchemaName, Tx } from "../db";
import type { AppError } from "../errors";
import type { QuerySelectArgs } from "../models";
import type { Filter } from "../models/base/queryHelpers";
import type { ServiceContext } from "./types";

import { isError } from "../errors";
import { rejectError } from "../permissions";

/**
 * Soft-delete every one of `ids` in `groupId`, in one statement: the shared
 * part of the services' `removeMany`. Refused when any of them stays (gone
 * already, another group's, or not the actor's to delete); the caller's
 * transaction then rolls back, so it is all or none.
 */
export const removeAll = async <K extends DbSchemaName>(
  model: { remove: (args: QuerySelectArgs<K>) => Promise<{ ids: string[] } | AppError> },
  ctx: ServiceContext & { tx: Tx },
  groupId: string,
  ids: readonly string[],
): Promise<{ ids: string[] } | AppError> => {
  if (!ids.length) return { ids: [] };
  const filter = { groupId: { type: "eq", value: groupId }, id: { type: "inArray", value: [...ids] } };
  const res = await model.remove({ ...ctx, filter: filter as Filter<K> });
  if (isError(res)) return res.code === "baseModel:remove:nothingRemoved" ? rejectError(ctx.authUser) : res;
  return res.ids.length < new Set(ids).size ? rejectError(ctx.authUser) : res;
};
