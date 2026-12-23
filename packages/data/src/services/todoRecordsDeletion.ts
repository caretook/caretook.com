import type { SQL } from "drizzle-orm";
import type { Tx } from "../db";

import { and, count, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail } from "../db";
import { adminAuditLogSchema as audit, todoSchema as todo } from "../db/schema";
import { isError } from "../errors";
import { todoModel } from "../models";
import { enqueue as enqueueCalendarPush } from "./calendarSyncService";
import { empty as emptyNote } from "./noteDocumentService";
import { remove } from "./todoService";

// Deleting the todos someone made (recordsDeletionService.deleteRecordsOf,
// which locks their groups first). A todo holding up another's subtask
// can't go, so it stays emptied of what its author wrote.

const BATCH = 500;
const EMPTIED_TITLE = "Deleted todo";

const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "recordsDeletionService:db");

/** The todos earlier runs emptied: what's in them since is the group's. */
const emptiedBefore = async (tx: Tx, userId: string) => {
  const rows = await dbFails(() =>
    tx
      .select({ changes: audit.changes })
      .from(audit)
      .where(and(eq(audit.action, "user.recordsDeleted"), eq(audit.targetUserId, userId))),
  );
  if (isError(rows)) return rows;
  const ids = rows.flatMap(({ changes }) => changes.emptied?.[1] ?? []);
  return ids.filter((id) => typeof id === "string");
};

/**
 * The todos that are `userId`'s to delete: those they made, but not a later
 * occurrence of a repeating todo, nor one an earlier run emptied (`before`).
 * An occurrence's chain is another todo's (`isOccurrence`); one that left its
 * chain still has the version 5 id only a chain gives (`nextTodoId`), whoever
 * ticked or skipped the one before it.
 */
const todosBy = (userId: string, before: string[]) =>
  and(
    eq(todo.createdBy, userId),
    or(isNull(todo.repeatId), eq(todo.repeatId, todo.id)),
    sql`substr(${todo.id}::text, 15, 1) <> '5'`,
    notInArray(todo.id, before),
  )!;

/**
 * How many live todos of `userId`'s each group has, by group id: the most
 * `deleteTodosOf` would delete there, as one over another's subtask stays,
 * emptied. Locks nothing.
 */
export const countTodosOf = async (tx: Tx, { userId }: { userId: string }) => {
  const before = await emptiedBefore(tx, userId);
  if (isError(before)) return before;
  return dbFails(() =>
    tx
      .select({ groupId: todo.groupId, count: count() })
      .from(todo)
      .where(and(todosBy(userId, before), isNull(todo.deletedAt)))
      .groupBy(todo.groupId),
  );
};

const chunksOf = <T>(items: readonly T[]) =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

type LockedTodo = { id: string; parentId: string | null; deletedAt: string | null; theirs: boolean };

/**
 * Lock the todos `ids`, then their children, deleted ones too, a level at a
 * time and in id order: each level is read only once the one above is
 * locked. Returns every locked row, and whether it's `theirs`, as it is after
 * the last lock: an Undo locks only its own row, so it either finished first
 * and shows here, or waits for this transaction.
 */
const lockTrees = async (tx: Tx, ids: readonly string[], theirs: SQL) => {
  const locked = new Set<string>();
  let level = [...ids];
  while (level.length) {
    const groups = new Set<string>();
    const parents: string[] = [];
    for (const id of level.sort()) {
      if (locked.has(id)) continue;
      locked.add(id);
      const row = await todoModel.lockById(id, tx);
      if (isError(row)) return row;
      if (!row) continue;
      groups.add(row.groupId);
      parents.push(id);
    }
    level = [];
    for (const some of chunksOf(parents)) {
      const children = await dbFails(() =>
        tx
          .select({ id: todo.id })
          .from(todo)
          .where(and(inArray(todo.groupId, [...groups]), inArray(todo.parentId, some))),
      );
      if (isError(children)) return children;
      for (const { id } of children) level.push(id);
    }
  }

  const rows = new Map<string, LockedTodo>();
  for (const some of chunksOf([...locked].sort())) {
    const read = await dbFails(() =>
      tx
        .select({
          id: todo.id,
          parentId: todo.parentId,
          deletedAt: todo.deletedAt,
          theirs: sql<boolean>`${theirs}`,
        })
        .from(todo)
        .where(inArray(todo.id, some))
        .orderBy(todo.id),
    );
    if (isError(read)) return read;
    for (const row of read) rows.set(row.id, row);
  }
  return rows;
};

/** Take what its author wrote out of a todo that stays, its note included. */
const empty = async (tx: Tx, id: string) => {
  const updated = await todoModel.update({
    authUser: SYSTEM_USER,
    tx,
    filter: { id: { type: "eq", value: id } },
    data: {
      title: EMPTIED_TITLE,
      assigneeName: null,
      contactId: null,
      providerId: null,
      medicationId: null,
      repeatRule: null,
      repeatStartsOn: null,
      repeatId: null,
    },
  });
  if (isError(updated)) return updated;
  const note = await emptyNote(tx, id);
  if (note) return note;
  return enqueueCalendarPush(tx, { todoId: id }, "todo");
};

/**
 * Delete `userId`'s todos inside `tx`, whose caller holds their groups. One
 * with a live todo anywhere below it that isn't theirs stays, emptied. Later
 * occurrences of a repeating todo, and todos an earlier run emptied, are
 * never theirs here. Returns how many were deleted and which were emptied.
 */
export const deleteTodosOf = async (tx: Tx, { userId }: { userId: string }) => {
  const before = await emptiedBefore(tx, userId);
  if (isError(before)) return before;
  const theirs = todosBy(userId, before);

  const candidates = await dbFails(() =>
    tx
      .select({ id: todo.id })
      .from(todo)
      .where(and(theirs, isNull(todo.deletedAt))),
  );
  if (isError(candidates)) return candidates;
  const rows = await lockTrees(
    tx,
    candidates.map(({ id }) => id),
    theirs,
  );
  if (isError(rows)) return rows;
  const live = [...rows.values()].filter((row) => !row.deletedAt);

  /** Every todo above a live one that isn't theirs. */
  const kept = new Set<string>();
  for (const row of live) {
    if (row.theirs) continue;
    for (let id = row.parentId; id && !kept.has(id); id = rows.get(id)?.parentId ?? null) kept.add(id);
  }

  const gone = new Set<string>();
  const emptied: string[] = [];
  for (const { id } of live.filter((row) => row.theirs)) {
    if (kept.has(id)) {
      const done = await empty(tx, id);
      if (done) return done;
      emptied.push(id);
    } else if (!gone.has(id)) {
      const removed = await remove({ authUser: SYSTEM_USER, tx }, id);
      if (isError(removed)) return removed;
      for (const removedId of removed.ids) gone.add(removedId);
    }
  }
  return { count: gone.size, emptied };
};
