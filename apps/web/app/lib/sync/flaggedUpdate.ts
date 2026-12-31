import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { SyncDb } from "./index";

import { getTableColumns, type SQL, sql } from "drizzle-orm";

/**
 * Update the rows of `table` that `where` finds with `row` in one local write, its upload flagged with `metadata`:
 * `_metadata` is PowerSync's, outside the Drizzle table (one that tracks it, `powerSyncSchema`). A `row` that sets nothing is the caller's fault.
 */
export const flaggedUpdate = async (
  tx: Pick<SyncDb["drizzle"], "run">,
  table: SQLiteTable,
  row: Readonly<Record<string, unknown>>,
  metadata: string,
  where: SQL | undefined,
) => {
  const columns = getTableColumns(table);
  const set = Object.entries(row).flatMap(([key, value]) => {
    if (value === undefined) return [];
    const column = columns[key];
    if (!column) throw new Error(`flaggedUpdate: no column ${key}`);
    return [sql`${sql.identifier(column.name)} = ${sql.param(value, column)}`];
  });
  if (!set.length) throw new Error("flaggedUpdate: no column to set");
  await tx.run(sql`UPDATE ${table} SET ${sql.join(set, sql`, `)}, _metadata = ${metadata} WHERE ${where}`);
};
