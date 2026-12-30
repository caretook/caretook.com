import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { SyncDb } from "./index";

import { getTableColumns, type SQL, sql } from "drizzle-orm";

/**
 * Update the rows of `table` that `where` finds with `row` in one local write, its upload flagged with `metadata`:
 * `_metadata` is PowerSync's, outside the Drizzle table (one that tracks it, `powerSyncSchema`).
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
    const column = columns[key];
    return column && value !== undefined
      ? [sql`${sql.identifier(column.name)} = ${sql.param(value, column)}`]
      : [];
  });
  await tx.run(sql`UPDATE ${table} SET ${sql.join(set, sql`, `)}, _metadata = ${metadata} WHERE ${where}`);
};
