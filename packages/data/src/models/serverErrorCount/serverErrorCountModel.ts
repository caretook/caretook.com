import type { ServerErrorCount, Tx } from "../../db";

import { gte, lt, sql } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../../db";
import { serverErrorCountSchema } from "../../db/schema";
import { isError } from "../../errors";
import { logError } from "../../logging";

export const schemaName = "serverErrorCountSchema";

export const dbToModel = (row: ServerErrorCount) => row;

// Server errors per five-minute bucket. Unscoped: only the server's error
// logs write it and only the health check reads it, both as the system.

const t = serverErrorCountSchema;

const BUCKET_MS = 5 * 60_000;
/** How long a bucket is kept: the health check reads minutes, this leaves room to look back. */
const KEEP_MS = 48 * 60 * 60_000;

/** The start of `time`'s five-minute bucket, as an ISO string. */
const bucketOf = (time: Date) => new Date(Math.floor(time.getTime() / BUCKET_MS) * BUCKET_MS).toISOString();

/** The start of the first bucket that starts at or after `time`, as an ISO string. */
const firstBucketFrom = (time: Date) =>
  new Date(Math.ceil(time.getTime() / BUCKET_MS) * BUCKET_MS).toISOString();

/**
 * Count one server error in `now`'s bucket (upserting it), then delete the
 * buckets older than 48 hours.
 */
export const record = async (now = new Date(), tx?: Tx) => {
  const counted = await dbMayFail(
    () =>
      txOrDb(tx)
        .insert(t)
        .values({ bucketStart: bucketOf(now), count: 1 })
        .onConflictDoUpdate({ target: t.bucketStart, set: { count: sql`${t.count} + 1` } }),
    "serverErrorCountModel:record",
  );
  if (isError(counted)) return counted;
  const purged = await dbMayFail(
    () =>
      txOrDb(tx)
        .delete(t)
        .where(lt(t.bucketStart, new Date(now.getTime() - KEEP_MS).toISOString())),
    "serverErrorCountModel:record",
  );
  return isError(purged) ? purged : undefined;
};

/**
 * The server errors counted in the buckets that start at or after `time`.
 * A bucket that starts before `time` is left out whole, so a window never
 * reads more than asked: up to one bucket (five minutes) less.
 */
export const since = async (time: Date, tx?: Tx) => {
  const rows = await dbMayFail(
    () =>
      txOrDb(tx)
        .select({ total: sql<number>`coalesce(sum(${t.count}), 0)::int` })
        .from(t)
        .where(gte(t.bucketStart, firstBucketFrom(time))),
    "serverErrorCountModel:since",
  );
  return isError(rows) ? rows : (rows[0]?.total ?? 0);
};

/**
 * Count one server error now. Never throws and never changes what the
 * caller answers: a failed count is logged once under its own event and
 * not counted again. `record` is injectable for tests.
 */
export const countServerError = async (
  now = new Date(),
  { record: save = record }: { record?: (now: Date) => Promise<unknown> } = {},
) => {
  try {
    const saved = await save(now);
    if (isError(saved)) logError("serverErrorCount: record failed", saved);
  } catch (error) {
    logError("serverErrorCount: record failed", error);
  }
};
