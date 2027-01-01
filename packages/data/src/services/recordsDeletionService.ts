import type { Tx } from "../db";

import { and, asc, count, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail } from "../db";
import { appointmentSeriesSchema as series, timelineEntrySchema as entry } from "../db/schema";
import { isError } from "../errors";
import * as accountDeletionService from "./accountDeletionService";
import * as timelineEntryService from "./timelineEntryService";
import { countTodosOf, deleteTodosOf } from "./todoRecordsDeletion";

// Deleting the records someone wrote, in every group they wrote them in, also
// ones they've left. Server work, as the system, in the caller's transaction.
// Shared lists (medications, dose times, providers, conditions, allergies,
// care periods, event series) and the change entries written with them stay.

/** The kinds that go: what a member logs. The system-written ones are the shared lists' history. */
const ENTRY_KINDS = [
  "note",
  "event",
  "dose",
  "vital",
  "symptom",
  "nutrition",
  "labResults",
  "paperwork",
] as const;

const BATCH = 500;

const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "recordsDeletionService:db");

/** The entries `userId` wrote, and the visits the top-up wrote (as the system) for a series of theirs. */
const entriesBy = (userId: string, tx: Tx) =>
  or(
    eq(entry.createdBy, userId),
    and(
      eq(entry.createdBy, SYSTEM_USER.id),
      inArray(entry.seriesId, tx.select({ id: series.id }).from(series).where(eq(series.createdBy, userId))),
    ),
  );

/** The live entries that go with `userId`'s records. */
const entriesToDelete = (userId: string, tx: Tx) =>
  and(entriesBy(userId, tx), inArray(entry.kind, [...ENTRY_KINDS]), isNull(entry.deletedAt));

/**
 * What `deleteRecordsOf` would take, by group id: how many entries, and how
 * many todos at most (one over another's subtask stays, emptied). Only groups
 * with some. Counts only, and locks nothing. The caller has checked who may.
 */
export const countRecordsOf = async (tx: Tx, { userId }: { userId: string }) => {
  const entries = await dbFails(() =>
    tx
      .select({ groupId: entry.groupId, count: count() })
      .from(entry)
      .where(entriesToDelete(userId, tx))
      .groupBy(entry.groupId),
  );
  if (isError(entries)) return entries;
  const todos = await countTodosOf(tx, { userId });
  if (isError(todos)) return todos;
  const byGroup = new Map<string, { entries: number; todos: number }>();
  for (const row of entries) byGroup.set(row.groupId, { entries: row.count, todos: 0 });
  for (const row of todos)
    byGroup.set(row.groupId, { entries: byGroup.get(row.groupId)?.entries ?? 0, todos: row.count });
  return byGroup;
};

/**
 * Delete `userId`'s entries inside `tx` (from `withTransaction`; an error
 * means the caller rolls it back), in id order. Their groups are locked
 * first, and each row before it is deleted, so one someone else deletes
 * meanwhile is passed over. Returns how many were deleted. The caller has
 * checked who may.
 */
export const deleteEntriesOf = async (tx: Tx, { userId }: { userId: string }) => {
  const locked = await accountDeletionService.lockRecordGroups(userId, tx);
  if (locked) return locked;

  let deleted = 0;
  let after: string | undefined;
  for (;;) {
    const rows = await dbFails(() =>
      tx
        .select({ id: entry.id })
        .from(entry)
        .where(and(entriesToDelete(userId, tx), after ? gt(entry.id, after) : undefined))
        .orderBy(asc(entry.id))
        .limit(BATCH)
        .for("update"),
    );
    if (isError(rows)) return rows;
    for (const { id } of rows) {
      const removed = await timelineEntryService.remove({ authUser: SYSTEM_USER, tx }, id);
      if (isError(removed)) return removed;
      deleted++;
    }
    after = rows.at(-1)?.id;
    if (!after) return deleted;
  }
};

/**
 * Delete `userId`'s entries, then their todos, inside `tx` (an error means
 * the caller rolls it back). Their groups are locked before the first read.
 * Returns how many of each went, and the ids of the todos that stay emptied:
 * the caller keeps them in its audit entry (`user.recordsDeleted`,
 * `changes.emptied`), so the next run leaves those alone. The caller has
 * checked who may.
 */
export const deleteRecordsOf = async (tx: Tx, { userId }: { userId: string }) => {
  const locked = await accountDeletionService.lockRecordGroups(userId, tx);
  if (locked) return locked;
  const entries = await deleteEntriesOf(tx, { userId });
  if (isError(entries)) return entries;
  const todos = await deleteTodosOf(tx, { userId });
  if (isError(todos)) return todos;
  return { entries, todos: todos.count, emptied: todos.emptied };
};
