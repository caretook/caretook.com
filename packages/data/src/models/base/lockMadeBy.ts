import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Tx } from "../../db";

import { and, asc, eq, inArray } from "drizzle-orm";
import { dbMayFail } from "../../db";

/**
 * The ids, of `ids`, of the rows `userId` made, each locked until `tx` ends:
 * a link is hard-deleted and its id derived, so one taken off and put back by
 * someone else meanwhile would have the same id. In id order, so two callers
 * wait on each other instead of deadlocking. Internal: no permission scope.
 */
export const lockMadeBy = async (
  table: PgTable & { id: AnyPgColumn; createdBy: AnyPgColumn },
  ids: readonly string[],
  userId: string,
  tx: Tx,
) => {
  if (!ids.length) return [];
  const { id, createdBy } = table;
  return dbMayFail(async () => {
    const rows = await tx
      .select({ id })
      .from(table)
      .where(and(inArray(id, [...ids]), eq(createdBy, userId)))
      .orderBy(asc(id))
      .for("update");
    return rows.map((row) => row.id as string);
  }, "baseModel:list");
};
