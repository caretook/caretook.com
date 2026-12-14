import type { InferSelectModel } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// The stored objects of deleted groups, waiting to be removed from the file
// store: one row per object. Deleting a group cascades its documents away, so
// their storage keys are queued here first, in the same transaction
// (`careGroupService.deleteGroup`); the daily purge removes each object, then
// its row. A row names no group, person or file.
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
