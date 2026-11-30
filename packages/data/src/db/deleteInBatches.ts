import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { and, asc, inArray } from "drizzle-orm";
import { getDb } from "./client";

/** Rows one delete statement of a purge takes, well inside the app role's statement timeout. */
export const PURGE_BATCH_SIZE = 1000;
/** Delete statements one run of a purge makes per table; the rest waits for the next run. */
export const PURGE_MAX_BATCHES = 10;

/** How much one run of a purge deletes per table. */
export type PurgeLimits = { batchSize?: number; maxBatches?: number };

/**
 * Delete the rows matching `where`, the oldest (by `oldest`) first, a batch
 * per statement, until a batch comes back short or `maxBatches` have run.
 * Returns how many went. Each batch commits on its own, so one that throws
 * (wrap the call in `dbMayFail`) keeps what the earlier ones removed. Never
 * inside a transaction.
 */
export const deleteInBatches = async (
  {
    table,
    where,
    oldest,
  }: {
    table: PgTable & { id: PgColumn };
    where: SQL;
    oldest: PgColumn;
  },
  { batchSize = PURGE_BATCH_SIZE, maxBatches = PURGE_MAX_BATCHES }: PurgeLimits = {},
): Promise<number> => {
  const db = getDb();
  let total = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    // The order is total, so a plan that runs the subquery twice picks the same rows.
    const ids = db
      .select({ id: table.id })
      .from(table as PgTable)
      .where(where)
      .orderBy(asc(oldest), asc(table.id))
      .limit(batchSize);
    // `where` again: a row changed since the subquery picked it (a rate-limit
    // counter hit just now) is checked again, and stays.
    const { rowCount } = await db.delete(table).where(and(inArray(table.id, ids), where));
    total += rowCount ?? 0;
    if ((rowCount ?? 0) < batchSize) break;
  }
  return total;
};
