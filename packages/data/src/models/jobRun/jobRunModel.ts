import type { JobRun, Tx } from "../../db";

import { asc } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../../db";
import { jobRunSchema } from "../../db/schema";
import { isError, newError } from "../../errors";

export const schemaName = "jobRunSchema";

export const dbToModel = (row: JobRun) => row;

// Each background job's latest outcome. Unscoped: only the cron wrapper
// (runCronJob) writes it and only the health check reads it, both as the
// system.

const t = jobRunSchema;

/**
 * Record one run of `name`: a success sets `last_ok_at` and clears the
 * failed steps; a failure sets `last_failed_at` and the failed step names,
 * comma-joined. The other time is kept. Upserts the job's one row.
 */
export const record = async (
  name: string,
  { ok, failedSteps = [], now = new Date() }: { ok: boolean; failedSteps?: readonly string[]; now?: Date },
  tx?: Tx,
) => {
  const at = now.toISOString();
  const set = ok
    ? { lastOkAt: at, failedSteps: "" }
    : { lastFailedAt: at, failedSteps: failedSteps.join(",") };
  const res = await dbMayFail(
    () =>
      txOrDb(tx)
        .insert(t)
        .values({ name, ...set })
        .onConflictDoUpdate({ target: t.name, set })
        .returning(),
    "jobRunModel:record",
  );
  if (isError(res)) return res;
  return res[0] ? dbToModel(res[0]) : newError({ code: "baseModel:create:nothingCreated" });
};

/** Every job's row, by name. */
export const list = async (tx?: Tx) => {
  const rows = await dbMayFail(() => txOrDb(tx).select().from(t).orderBy(asc(t.name)), "jobRunModel:list");
  return isError(rows) ? rows : rows.map(dbToModel);
};
