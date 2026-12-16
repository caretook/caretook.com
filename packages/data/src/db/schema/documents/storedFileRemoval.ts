import type { InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Stored objects waiting to be removed from the file store: one row per
// object, queued in the same transaction as the delete of the row that held
// its key. Deleting a group cascades its documents away, so their keys are
// queued first (`careGroupService.deleteGroup`); the purge and a confirm's
// size mismatch queue the keys of the rows they delete, remove the objects
// after commit and dequeue each one that went. The daily purge removes what
// is left, each object, then its row. A row names no group, person or file.
// The system's only (see PERMISSIONS), never through a model, and it never syncs.

export const storedFileRemovalSchema = pgTable("stored_file_removal", {
  storageKey: text("storage_key").primaryKey(),
  // The wall clock, not the transaction's start: a deletion may have waited
  // for an upload that was still being handed its links.
  queuedAt: timestamp("queued_at", { precision: 3, mode: "string", withTimezone: true })
    .default(sql`clock_timestamp()`)
    .notNull(),
});

export type StoredFileRemovalSchema = typeof storedFileRemovalSchema;
export type StoredFileRemoval = InferSelectModel<StoredFileRemovalSchema>;
