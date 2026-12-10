import type { SQL, SQLWrapper } from "drizzle-orm";
import type { PurgeLimits } from "../db";
import type { AppError } from "../errors";
import type { FileStore } from "../files";

import { and, asc, eq, exists, inArray, isNotNull, lt } from "drizzle-orm";
import { dbMayFail, getDb, PURGE_BATCH_SIZE, PURGE_MAX_BATCHES } from "../db";
import { recipientDocumentSchema, timelineEntrySchema } from "../db/schema";
import { isError } from "../errors";
import { logError } from "../logging";

// The daily purge of stored files, for good: files removed more than 30 days
// ago, files of notes and events deleted more than 30 days ago, and uploads
// never confirmed within a day. Not a model service: it runs as the system,
// across every group. Each batch is one `DELETE … RETURNING` whose `WHERE`
// holds the rule again, so a row restored since it was picked stays; its
// stored objects are removed only after that delete commits. An object that
// fails to go is logged by its storage key and stays (a stray object is
// unreadable without its row's wrapped key; a lost one is worse).

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a removed file, or a deleted entry's file, is kept before the purge. */
export const PURGE_AFTER_MS = 30 * DAY_MS;
/** How long an upload may stay unconfirmed before the purge. */
export const PENDING_PURGE_AFTER_MS = DAY_MS;

const d = recipientDocumentSchema;
const e = timelineEntrySchema;

const iso = (ms: number) => new Date(ms).toISOString();

type Rule = {
  /** The rule, checked again by the delete itself. */
  where: SQL;
  /** The ids of the next batch, oldest first. */
  pick: (limit: number) => SQLWrapper;
};

export type PurgeResult = {
  /** Removed files purged. */
  removed: number;
  /** Files of deleted notes and events purged. */
  entryDeleted: number;
  /** Uploads never confirmed, purged. */
  unconfirmed: number;
  /** Stored objects that failed to go (logged by key). */
  objectsFailed: number;
};

const rules = (now: number): Record<keyof Omit<PurgeResult, "objectsFailed">, Rule> => {
  const removedWhere = and(isNotNull(d.deletedAt), lt(d.deletedAt, iso(now - PURGE_AFTER_MS)))!;
  const entryGone = and(
    eq(e.groupId, d.groupId),
    eq(e.id, d.entryId),
    isNotNull(e.deletedAt),
    lt(e.deletedAt, iso(now - PURGE_AFTER_MS)),
  )!;
  const pendingWhere = and(eq(d.state, "pending"), lt(d.createdAt, iso(now - PENDING_PURGE_AFTER_MS)))!;
  const db = getDb();
  return {
    removed: {
      where: removedWhere,
      pick: (limit) =>
        db.select({ id: d.id }).from(d).where(removedWhere).orderBy(asc(d.deletedAt), asc(d.id)).limit(limit),
    },
    entryDeleted: {
      where: exists(db.select({ id: e.id }).from(e).where(entryGone)),
      pick: (limit) =>
        db
          .select({ id: d.id })
          .from(d)
          .innerJoin(e, entryGone)
          .orderBy(asc(e.deletedAt), asc(d.id))
          .limit(limit),
    },
    unconfirmed: {
      where: pendingWhere,
      pick: (limit) =>
        db.select({ id: d.id }).from(d).where(pendingWhere).orderBy(asc(d.createdAt), asc(d.id)).limit(limit),
    },
  };
};

/**
 * Delete what one rule takes, a batch per statement, until a batch comes
 * back short or `maxBatches` have run, removing each batch's stored objects
 * after it commits. Returns how many rows went and how many objects failed,
 * or the error that stopped it (the batches before it stay done).
 */
const purgeRule = async (
  rule: Rule,
  store: FileStore,
  { batchSize = PURGE_BATCH_SIZE, maxBatches = PURGE_MAX_BATCHES }: PurgeLimits,
): Promise<{ rows: number; failed: number; error: AppError | null }> => {
  let rows = 0;
  let failed = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const gone = await dbMayFail(
      () =>
        getDb()
          .delete(d)
          .where(and(inArray(d.id, rule.pick(batchSize)), rule.where))
          .returning({ id: d.id, fileKey: d.fileKey, previewKey: d.previewKey }),
      "recipientDocumentModel:remove",
    );
    if (isError(gone)) return { rows, failed, error: gone };
    rows += gone.length;
    for (const row of gone) {
      for (const key of [row.fileKey, row.previewKey]) {
        if (key === null) continue;
        try {
          await store.remove(key);
        } catch (error) {
          failed++;
          logError("documents: a purged file's object wasn't removed", error, { recordId: key });
        }
      }
    }
    if (gone.length < batchSize) break;
  }
  return { rows, failed, error: null };
};

/**
 * Run the purge as of `now`. With no store configured it deletes nothing
 * and says so (`skipped`). Each rule runs in turn, capped by `limits`; what
 * is over a run's cap waits for the next one. A database error stops the
 * run and is returned; what earlier batches removed stays removed.
 */
export const purge = async ({
  now = Date.now(),
  store,
  limits = {},
}: {
  now?: number;
  store: FileStore | null;
  limits?: PurgeLimits;
}): Promise<PurgeResult | { skipped: true } | AppError> => {
  if (!store) return { skipped: true };
  const result: PurgeResult = { removed: 0, entryDeleted: 0, unconfirmed: 0, objectsFailed: 0 };
  for (const [name, rule] of Object.entries(rules(now)) as [keyof ReturnType<typeof rules>, Rule][]) {
    const { rows, failed, error } = await purgeRule(rule, store, limits);
    result[name] += rows;
    result.objectsFailed += failed;
    if (error) return error;
  }
  return result;
};
