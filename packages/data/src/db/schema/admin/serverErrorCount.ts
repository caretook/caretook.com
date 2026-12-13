import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { integer, pgTable, timestamp } from "drizzle-orm/pg-core";

// Server errors (5xx) counted in five-minute buckets: a bucket's start (the
// time floored to five minutes) and how many errors it saw. Times and counts
// only, never what failed or for whom. Written where a 5xx is logged
// (serverErrorCountModel.countServerError); buckets past 48 hours are deleted
// on write; read by the health check. Not synced.
export const serverErrorCountSchema = pgTable("server_error_count", {
  bucketStart: timestamp("bucket_start", { precision: 3, mode: "string", withTimezone: true }).primaryKey(),
  count: integer("count").notNull(),
});

export type ServerErrorCountSchema = typeof serverErrorCountSchema;
export type ServerErrorCount = InferSelectModel<ServerErrorCountSchema>;
export type ServerErrorCountInsert = InferInsertModel<ServerErrorCountSchema>;
