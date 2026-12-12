import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// The environment this database belongs to (`local`, `staging`,
// `production`), written once by the migrate script from `APP_ENV` the first
// time it migrates the database, and read before every later migrate (and
// seed or reset) so a script pointed at the wrong database refuses. One row at
// most (the unique index on a constant). Only `db/environmentMarker.ts` reads
// and writes it; nothing updates or deletes it, and the staging reset keeps it.
export const databaseEnvironmentSchema = pgTable(
  "database_environment",
  {
    name: text("name").primaryKey(),
    writtenAt: timestamp("written_at", { precision: 3, mode: "string", withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  () => [uniqueIndex("database_environment_one_row_idx").on(sql`(true)`)],
);

export type DatabaseEnvironmentSchema = typeof databaseEnvironmentSchema;
export type DatabaseEnvironment = InferSelectModel<DatabaseEnvironmentSchema>;
export type DatabaseEnvironmentInsert = InferInsertModel<DatabaseEnvironmentSchema>;
