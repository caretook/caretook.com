import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// One row per background job (`calendar`, ...): when it last succeeded, when
// it last failed, and the names of the steps that failed in its latest run
// (comma-separated; empty after a success). Job and step names and times
// only, never health data, names or emails. Written by the cron wrapper
// (`runCronJob`) through jobRunModel.record; read by the health check. Not
// synced.
export const jobRunSchema = pgTable("job_run", {
  name: text("name").primaryKey(),
  lastOkAt: timestamp("last_ok_at", { precision: 3, mode: "string", withTimezone: true }),
  lastFailedAt: timestamp("last_failed_at", { precision: 3, mode: "string", withTimezone: true }),
  failedSteps: text("failed_steps").notNull().default(""),
});

export type JobRunSchema = typeof jobRunSchema;
export type JobRun = InferSelectModel<JobRunSchema>;
export type JobRunInsert = InferInsertModel<JobRunSchema>;
