import type { SQL, SQLWrapper } from "drizzle-orm";
import type { PurgeLimits, Tx } from "../db";
import type { StoredFileRemoval } from "../db/schema";
import type { FileOwnerColumns } from "../domain/documents/documentRules";
import type { AppError } from "../errors";
import type { FileStore } from "../files";

import { and, asc, eq, exists, gt, inArray, isNotNull, lt, or } from "drizzle-orm";
import { dbMayFail, getDb, PURGE_BATCH_SIZE, PURGE_MAX_BATCHES, withTransaction } from "../db";
import {
  carePeriodSchema,
  medicationSchema,
  providerSchema,
  recipientDocumentSchema,
  storedFileRemovalSchema,
  timelineEntrySchema,
  todoSchema,
} from "../db/schema";
import { DAY_MS } from "../domain/core/time";
import { PURGE_AFTER_MS } from "../domain/documents/documentRules";
import { isError } from "../errors";
import { LINK_SECONDS } from "../files";
import { logError } from "../logging";

// The daily purge of stored files, for good: files removed more than 30 days
// ago, files whose entry, provider, medication, care period or todo was
// deleted more than 30 days ago, and uploads never confirmed within a day. And the objects of deleted groups, queued by
// their deletion (`storedFileRemovalSchema`). Not a model service: it runs as the system,
// across every group. Each batch is one `DELETE … RETURNING` whose `WHERE`
// holds the rule again, so a row restored since it was picked stays; its
// storage keys are queued in the same transaction, and its stored objects are
// removed only after that commits, each one's queue row with it. An object
// that fails to go is logged by its storage key and stays queued, so a later
// run tries it again (a stray object is unreadable without its row's wrapped
// key; a lost one is worse). A queued object goes before its row. An object
// a document row still names, as its file or preview (another group's copy
// sharing the stored bytes), stays in the store; only its queue row goes.

/** How long an upload may stay unconfirmed before the purge. */
export const PENDING_PURGE_AFTER_MS = DAY_MS;
/**
 * How long a deleted group's object waits in the queue: well past the life of
 * any upload link made before the deletion, so an upload still running can't
 * store it again after it went.
 */
export const QUEUED_PURGE_AFTER_MS = 6 * LINK_SECONDS * 1000;

const d = recipientDocumentSchema;
const q = storedFileRemovalSchema;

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
  /** Files of deleted entries, providers, medications, care periods and todos purged. */
  entryDeleted: number;
  /** Uploads never confirmed, purged. */
  unconfirmed: number;
  /**
   * Queued stored objects removed: a deleted group's, and those that failed
   * to go after an earlier run or confirm deleted their rows.
   */
  groupDeleted: number;
  /** Stored objects that failed to go (logged by key). */
  objectsFailed: number;
};

/** The tables a file's owner is in, by the column that names it. */
const OWNER_TABLES = {
  entryId: timelineEntrySchema,
  providerId: providerSchema,
  medicationId: medicationSchema,
  carePeriodId: carePeriodSchema,
  todoId: todoSchema,
} as const satisfies Record<keyof FileOwnerColumns, unknown>;

/** The files whose owner, named by `column`, was deleted over 30 days before `now`. */
const ownerDeleted = (column: keyof FileOwnerColumns, now: number): Rule => {
  // One type for every table: only the columns they share are read.
  const o = OWNER_TABLES[column] as typeof timelineEntrySchema;
  const db = getDb();
  const gone = and(
    eq(o.groupId, d.groupId),
    eq(o.id, d[column]),
    isNotNull(o.deletedAt),
    lt(o.deletedAt, iso(now - PURGE_AFTER_MS)),
  )!;
  return {
    where: exists(db.select({ id: o.id }).from(o).where(gone)),
    pick: (limit) =>
      db.select({ id: d.id }).from(d).innerJoin(o, gone).orderBy(asc(o.deletedAt), asc(d.id)).limit(limit),
  };
};

/** Each rule, in the order they run, with the count it adds to. */
const rules = (now: number): [Exclude<keyof PurgeResult, "groupDeleted" | "objectsFailed">, Rule][] => {
  const removedWhere = and(isNotNull(d.deletedAt), lt(d.deletedAt, iso(now - PURGE_AFTER_MS)))!;
  const pendingWhere = and(eq(d.state, "pending"), lt(d.createdAt, iso(now - PENDING_PURGE_AFTER_MS)))!;
  const db = getDb();
  return [
    [
      "removed",
      {
        where: removedWhere,
        pick: (limit) =>
          db
            .select({ id: d.id })
            .from(d)
            .where(removedWhere)
            .orderBy(asc(d.deletedAt), asc(d.id))
            .limit(limit),
      },
    ],
    ...(Object.keys(OWNER_TABLES) as (keyof FileOwnerColumns)[]).map((column): ["entryDeleted", Rule] => [
      "entryDeleted",
      ownerDeleted(column, now),
    ]),
    [
      "unconfirmed",
      {
        where: pendingWhere,
        pick: (limit) =>
          db
            .select({ id: d.id })
            .from(d)
            .where(pendingWhere)
            .orderBy(asc(d.createdAt), asc(d.id))
            .limit(limit),
      },
    ],
  ];
};

/** Remove one stored object; false, logged by its key, when it fails to go. */
const removeObject = async (store: FileStore, key: string) => {
  try {
    await store.remove(key);
    return true;
  } catch (error) {
    logError("documents: a purged file's object wasn't removed", error, { recordId: key });
    return false;
  }
};

/**
 * Queue `keys` for removal inside `tx`, the transaction deleting the row that
 * held them, so an object whose removal fails or never runs is still known.
 */
export const queueRemoval = async (tx: Tx, keys: (string | null)[]) => {
  const values = keys.filter((key) => key !== null).map((storageKey) => ({ storageKey }));
  if (values.length === 0) return null;
  const res = await dbMayFail(() => tx.insert(q).values(values).onConflictDoNothing(), "baseModel:create", {
    schemaName: "storedFileRemovalSchema",
  });
  return isError(res) ? res : null;
};

/** Which of `keys` a document row, removed or not, still names as its file or preview. */
const stillNamed = async (keys: string[]): Promise<Set<string> | AppError> => {
  if (keys.length === 0) return new Set();
  const rows = await dbMayFail(
    () =>
      getDb()
        .select({ fileKey: d.fileKey, previewKey: d.previewKey })
        .from(d)
        .where(or(inArray(d.fileKey, keys), inArray(d.previewKey, keys))),
    "baseModel:list",
    { schemaName: "recipientDocumentSchema" },
  );
  if (isError(rows)) return rows;
  const asked = new Set(keys);
  return new Set(
    rows
      .flatMap((row) => [row.fileKey, row.previewKey])
      .filter((key): key is string => key !== null && asked.has(key)),
  );
};

const unqueue = (key: string) =>
  dbMayFail(() => getDb().delete(q).where(eq(q.storageKey, key)), "baseModel:remove", {
    schemaName: "storedFileRemovalSchema",
  });

/**
 * Remove queued objects now, once the delete that queued them has committed,
 * and each one's queue row after it; one a document row still names stays in
 * the store, its queue row gone. One that fails, or whose queue row can't
 * go, stays queued for a later run. Returns how many objects failed.
 */
export const removeQueued = async (store: FileStore, keys: (string | null)[]) => {
  const present = keys.filter((key) => key !== null);
  const named = await stillNamed(present);
  if (isError(named)) {
    logError("documents: queued objects stayed, their document rows unread", named);
    return present.length;
  }
  let failed = 0;
  for (const key of present) {
    if (!named.has(key) && !(await removeObject(store, key))) {
      failed++;
      continue;
    }
    const gone = await unqueue(key);
    if (isError(gone)) logError("documents: a removed object's queue row stayed", gone, { recordId: key });
  }
  return failed;
};

/**
 * Delete what one rule takes, a batch per statement, until a batch comes
 * back short or `maxBatches` have run, queueing each batch's stored objects
 * in its transaction and removing them after it commits. Returns how many rows went and how many objects failed,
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
    const gone = await withTransaction(async (tx) => {
      const deleted = await dbMayFail(
        () =>
          tx
            .delete(d)
            .where(and(inArray(d.id, rule.pick(batchSize)), rule.where))
            .returning({ id: d.id, fileKey: d.fileKey, previewKey: d.previewKey }),
        "recipientDocumentModel:remove",
      );
      if (isError(deleted)) return deleted;
      const queued = await queueRemoval(
        tx,
        deleted.flatMap((row) => [row.fileKey, row.previewKey]),
      );
      return queued ?? deleted;
    });
    if (isError(gone)) return { rows, failed, error: gone };
    rows += gone.length;
    failed += await removeQueued(
      store,
      gone.flatMap((row) => [row.fileKey, row.previewKey]),
    );
    if (gone.length < batchSize) break;
  }
  return { rows, failed, error: null };
};

/**
 * Remove the queued objects of deleted groups, oldest first, within `limits`,
 * keeping those a document row still names. Each object's row goes right
 * after it, so a run cut short keeps its progress; one that fails keeps its
 * row, and the run goes on past it.
 */
const purgeQueued = async (
  now: number,
  store: FileStore,
  { batchSize = PURGE_BATCH_SIZE, maxBatches = PURGE_MAX_BATCHES }: PurgeLimits,
): Promise<{ rows: number; failed: number; error: AppError | null }> => {
  const due = lt(q.queuedAt, iso(now - QUEUED_PURGE_AFTER_MS));
  let rows = 0;
  let failed = 0;
  let last: StoredFileRemoval | undefined;
  for (let batch = 0; batch < maxBatches; batch++) {
    const after =
      last &&
      or(
        gt(q.queuedAt, last.queuedAt),
        and(eq(q.queuedAt, last.queuedAt), gt(q.storageKey, last.storageKey)),
      );
    const picked = await dbMayFail(
      () =>
        getDb()
          .select()
          .from(q)
          .where(and(due, after))
          .orderBy(asc(q.queuedAt), asc(q.storageKey))
          .limit(batchSize),
      "baseModel:list",
      { schemaName: "storedFileRemovalSchema" },
    );
    if (isError(picked)) return { rows, failed, error: picked };
    const named = await stillNamed(picked.map((row) => row.storageKey));
    if (isError(named)) return { rows, failed, error: named };
    for (const { storageKey } of picked) {
      const shared = named.has(storageKey);
      if (!shared && !(await removeObject(store, storageKey))) {
        failed++;
        continue;
      }
      const gone = await unqueue(storageKey);
      if (isError(gone)) return { rows, failed, error: gone };
      if (!shared) rows++;
    }
    last = picked.at(-1);
    if (picked.length < batchSize) break;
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
  const result: PurgeResult = {
    removed: 0,
    entryDeleted: 0,
    unconfirmed: 0,
    groupDeleted: 0,
    objectsFailed: 0,
  };
  for (const [name, rule] of rules(now)) {
    const { rows, failed, error } = await purgeRule(rule, store, limits);
    result[name] += rows;
    result.objectsFailed += failed;
    if (error) return error;
  }
  const queued = await purgeQueued(now, store, limits);
  result.groupDeleted = queued.rows;
  result.objectsFailed += queued.failed;
  return queued.error ?? result;
};
