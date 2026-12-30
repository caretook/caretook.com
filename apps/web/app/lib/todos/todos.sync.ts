import type { StepMove } from "@caretook/data/domain";
import type { TodoContent, TodoUpdateInput } from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { NoteDocParts } from "../live-notes/noteStart.sync";
import type { SyncDb } from "../sync/index";
import type { Computed, Filled, Loose } from "../sync/deviceRow";
import type { careGroupMembers, careRecipients, DeviceRow, timelineEntries } from "../sync/schema";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";

import {
  ASSIGNEE_NOT_MEMBER_ISSUE,
  BAD_PARENT_ISSUE,
  BAD_TODO_LINK_ISSUES,
  entryTodoId,
  NOTE_DOCUMENT_KINDS,
  REPEAT_WITH_SUBTASKS_ISSUE,
  todoContentOf,
  todoContentZSchema,
  todoCreateZSchema,
  todoUpdateZSchema,
} from "@caretook/data/schema";
import {
  canCompleteTodo,
  canHaveSubtask,
  clampDue,
  DUE_AFTER_PARENT_ISSUE,
  fromBase64,
  inheritedDue,
  isDueAfterParent,
  isTodoCompleter,
  isTodoWriter,
  MAX_TODO_DEPTH,
  movedPositions,
  nextPosition,
  ONE_ASSIGNEE_FIELDS,
  oneAssignee,
  repeatColumnsFor,
  ROLLUP_METADATA,
  rollupOf,
  SIBLING_ORDER_SQL,
  TICK_NEXT_METADATA,
  toBase64,
  undoNextMetadata,
} from "@caretook/data/domain";
import { eq, getTableColumns, inArray, sql } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
import { noteDocuments, noteUpdates, providers, recordTags, timelineEntryTodos, todos } from "../sync/schema";
import { recordTagRow } from "../tags/tags.sync";
import {
  forbidden,
  fromLocalTimestamp,
  groupFor,
  myGroupQuery,
  nowTimestamp,
  readIn,
  readRows,
} from "../timeline/timeline.sync";
import { entryTodoRow } from "./entryTodos.sync";
import { contactMemberSql, contactOf, isLivePerson, type HeldContact } from "../providers/heldContact.sync";
import { todoRowSql } from "./todoRow.sync";

// Todos on this device: local queries for `useLiveQuery` and loaders, and
// local writes that validate with the shared Zod schemas and check the role
// (writers, or a viewer completing their own todo: `canCompleteTodo`), like
// carePeriods.ts. Writes queue for upload (sync.upload's todoOp), where
// todoService checks them again. State and order come from todoRules.
//
// A todo's events are link rows (`timeline_entry_todo`). Creating with an
// event or an entry writes the todo and its link in one local transaction.

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** A todo's row. `Loose`: optional, as rows from before those columns synced lack them. */
export type TodoRow = Loose<
  DeviceRow<typeof todos>,
  // Added through a member's AI assistant (connectors); repeating: the rule, anchor and chain; a subtask's
  // parent; a step's place.
  "via" | "repeat_rule" | "repeat_starts_on" | "repeat_id" | "parent_id" | "position" | "contact_id"
> &
  Computed<{ contact?: string | null }>;

/** The saved person a todo is assigned to, as `todoRowSql` reads them. */
export type TodoContact = HeldContact;

export type LocalTodo = {
  id: string;
  groupId: string;
  recipientId: string;
  title: string;
  assigneeId: string | null;
  assigneeName: string | null;
  contactId: string | null;
  /** The person `contactId` names; null once they're deleted (nobody has the todo then). */
  contact: TodoContact | null;
  dueOn: string | null;
  dueTime: string | null;
  /** ISO 8601, or null while open. */
  doneAt: string | null;
  doneBy: string | null;
  providerId: string | null;
  medicationId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
  /** The assistant it was added through ("Claude"), or null. */
  via: string | null;
  /** RRULE text when it repeats (with its anchor day and chain id), else all null. */
  repeatRule: string | null;
  repeatStartsOn: string | null;
  repeatId: string | null;
  /** The todo it's a subtask of, or null for a top-level one. */
  parentId: string | null;
  /** A step's place among its siblings (`compareSiblings`); null keeps the date order. */
  position?: number | null;
  /** The assignee took it themselves (server-decided; a device's claim shows at once). */
  claimed: boolean;
};

/** A local row as a todo, or null for a half-synced one. */
export const toTodo = (row: TodoRow): LocalTodo | null => {
  if (!row.group_id || row.title == null) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    title: row.title,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    contactId: row.contact_id ?? null,
    contact: contactOf(row.contact),
    dueOn: row.due_on,
    dueTime: row.due_time,
    doneAt: row.done_at ? fromLocalTimestamp(row.done_at) : null,
    doneBy: row.done_by,
    providerId: row.provider_id,
    medicationId: row.medication_id,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    updatedAt: row.updated_at ? fromLocalTimestamp(row.updated_at) : "",
    createdBy: row.created_by ?? "",
    updatedBy: row.updated_by ?? "",
    via: row.via ?? null,
    repeatRule: row.repeat_rule ?? null,
    repeatStartsOn: row.repeat_starts_on ?? null,
    repeatId: row.repeat_id ?? null,
    parentId: row.parent_id ?? null,
    position: row.position ?? null,
    claimed: row.claimed === 1,
  };
};

export const toTodos = (rows: TodoRow[]) => rows.map(toTodo).filter((t): t is LocalTodo => t !== null);

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export type TodosFilter = {
  /** Open todos (the default), or done ones (newest first). */
  done?: boolean;
  /** Only the chip's todos (see `showsTodo` in lib/todos/todoList.ts): mine needs `userId`. */
  who?: "mine" | "unassigned" | "everyone";
  userId?: string;
  /** At most this many (the Done list's pages). */
  limit?: number;
  /** Only the todos carrying this tag (`?tag=`). */
  tagId?: string | null;
  /**
   * The Done list's rule: top-level todos, and subtasks whose
   * top-level todo is done too. One whose top-level todo is open shows struck in
   * that tree (`todoTreesQuery`) instead.
   */
  doneListed?: boolean;
};

/**
 * A todo's top-level todo's `done_at`, as a correlated subquery on the outer
 * `todo` (never a join: the other conditions' columns are unqualified). With
 * `MAX_TODO_DEPTH` 3 the top is the parent or the parent's parent.
 */
const TOP_DONE_AT_SQL = `(SELECT top_todo.done_at FROM todo top_todo WHERE top_todo.id = COALESCE(
  (SELECT up_todo.parent_id FROM todo up_todo WHERE up_todo.id = todo.parent_id), todo.parent_id))`;

/** `doneListed` in SQL: top-level, or under a done top-level todo. */
const DONE_LISTED_SQL = ` AND (parent_id IS NULL OR ${TOP_DONE_AT_SQL} IS NOT NULL)`;

const whoCondition = ({ who, userId }: TodosFilter): { sql: string; params: unknown[] } => {
  if (who === "mine")
    return {
      sql: ` AND COALESCE(assignee_id, ${contactMemberSql("todo")}) = ?`,
      params: [userId ?? ""],
    };
  if (who === "unassigned")
    return {
      sql: ` AND assignee_id IS NULL AND (assignee_name IS NULL OR TRIM(assignee_name) = '')
        AND NOT EXISTS (SELECT 1 FROM provider held WHERE held.id = todo.contact_id AND held.deleted_at IS NULL)`,
      params: [],
    };
  return { sql: "", params: [] };
};

/** The chip's condition, the tag's and the listing rule's, ANDed. */
const filterCondition = (filter: TodosFilter): { sql: string; params: unknown[] } => {
  const chip = whoCondition(filter);
  const listing = filter.doneListed ? DONE_LISTED_SQL : "";
  const who = listing ? { sql: chip.sql + listing, params: chip.params } : chip;
  if (!filter.tagId) return who;
  return {
    sql: `${who.sql} AND id IN (SELECT todo_id FROM record_tag WHERE tag_id = ? AND todo_id IS NOT NULL)`,
    params: [...who.params, filter.tagId],
  };
};

/**
 * A group's live todos: open ones by due day (sort them with `todoOrder`,
 * which knows the zone), or done ones newest first.
 */
export const todosQuery = (groupId: string, filter: TodosFilter = {}): LocalQuery => {
  const who = filterCondition(filter);
  return {
    sql: `SELECT ${todoRowSql()} FROM todo WHERE group_id = ? AND deleted_at IS NULL
          AND done_at IS ${filter.done ? "NOT NULL" : "NULL"}${who.sql}
          ORDER BY ${filter.done ? "done_at DESC, id" : "due_on IS NULL, due_on, due_time, created_at, id"}
          ${filter.limit ? "LIMIT ?" : ""}`,
    params: [groupId, ...who.params, ...(filter.limit ? [filter.limit] : [])],
  };
};

/** How many done todos the chip shows (the Done list's "Show more"). */
export const doneCountQuery = (
  groupId: string,
  filter: Pick<TodosFilter, "who" | "userId" | "tagId" | "doneListed"> = {},
): LocalQuery => {
  const who = filterCondition(filter);
  return {
    sql: `SELECT COUNT(*) AS count FROM todo WHERE group_id = ? AND deleted_at IS NULL AND done_at IS NOT NULL${who.sql}`,
    params: [groupId, ...who.params],
  };
};

/** One todo, deleted or not (screens decide: a deleted one is a 404). */
export const todoQuery = (id: string): LocalQuery => ({
  sql: `SELECT ${todoRowSql()} FROM todo WHERE id = ?`,
  params: [id],
});

/**
 * The trees' rows: the group's open live todos and its live
 * done subtasks whose top-level todo is open (they show struck in their tree),
 * in `siblingOrder`. One live query for a whole list of trees (`todoTrees`
 * builds them on the device), never one per row.
 */
export const todoTreesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT ${todoRowSql()} FROM todo WHERE group_id = ? AND deleted_at IS NULL
        AND (done_at IS NULL OR (parent_id IS NOT NULL AND ${TOP_DONE_AT_SQL} IS NULL))
        ORDER BY ${SIBLING_ORDER_SQL}`,
  params: [groupId],
});

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export type TodoWriteResult = { ok: true; id: string } | Refusal;

/** A todo's due, by id. */
export type TodoDue = { id: string; dueOn: string | null; dueTime: string | null };

/** An edit's result: on success, the subtasks its new day clamped (when any), at their dues before it. */
export type TodoUpdateResult = { ok: true; id: string; clamped?: TodoDue[] } | Refusal;

const TODO_INVALID = "The todo is invalid";
export const todoMissing = refuse("That todo is gone. It may have been deleted.");
/** A completer's refusal (a viewer or an easy role), the server's `todoService:completionOnly` twin. */
const completionOnly = refuse("You can only complete or reopen todos assigned to you");

const liveTodo = async (db: SyncDb, id: string) => {
  const [row] = await readRows<TodoRow>(db, todoQuery(id));
  const todo = row ? toTodo(row) : null;
  return todo && !todo.deletedAt ? todo : null;
};

/** The live todo as it is inside a local write: what decides there can't change before the write lands. */
export const liveTodoIn = async (tx: Tx, id: string) => {
  const [row] = await tx.all<TodoRow>(sql`SELECT ${sql.raw(todoRowSql())} FROM todo WHERE id = ${id}`);
  const todo = row ? toTodo(row) : null;
  return todo && !todo.deletedAt ? todo : null;
};

/** This member's role in the group inside a local write (as `groupFor` reads it). */
const roleIn = async (tx: Tx, db: SyncDb, groupId: string) => {
  const [group] = await readIn<DeviceRow<typeof careGroupMembers, "role">>(
    tx,
    myGroupQuery(db.userId, groupId),
  );
  return group?.role;
};

const recipientOf = async (db: SyncDb, groupId: string) => {
  const [row] = await readRows<DeviceRow<typeof careRecipients, "id">>(db, {
    sql: "SELECT id FROM care_recipient WHERE group_id = ?",
    params: [groupId],
  });
  return row?.id ?? null;
};

/** The assignee must be a member of the group (see `todoService`'s `checkAssignee`). */
const assigneeRefusal = async (db: SyncDb, groupId: string, assigneeId: string | null) => {
  if (!assigneeId) return null;
  const rows = await readRows<Filled<DeviceRow<typeof careGroupMembers, "user_id">, "user_id">>(db, {
    sql: "SELECT user_id FROM care_group_member WHERE group_id = ? AND user_id = ?",
    params: [groupId, assigneeId],
  });
  return rows.length
    ? null
    : refuse("The assignee must be a member of this care group", [{ ...ASSIGNEE_NOT_MEMBER_ISSUE }]);
};

/** A saved person given as the assignee must be a live person of the group (see `todoService`'s `checkContact`). */
const contactRefusal = async (db: SyncDb, groupId: string, contactId: string | null) => {
  return !contactId || (await isLivePerson(db.drizzle, groupId, contactId))
    ? null
    : refuse(BAD_TODO_LINK_ISSUES.contactId.message, [{ ...BAD_TODO_LINK_ISSUES.contactId }]);
};

const LINK_TABLES = {
  providerId: "provider",
  medicationId: "medication",
  eventId: "timeline_entry",
} as const;

/** Each link given must be live in the group, and the event an event (see `todoService`'s `checkLinks`). */
const linkRefusal = async (
  db: SyncDb,
  groupId: string,
  links: Partial<Record<keyof typeof LINK_TABLES, string | null>>,
) => {
  for (const field of Object.keys(LINK_TABLES) as (keyof typeof LINK_TABLES)[]) {
    const id = links[field];
    if (!id) continue;
    const table = LINK_TABLES[field];
    const [row] = await readRows<
      Loose<DeviceRow<typeof timelineEntries, "group_id" | "deleted_at" | "kind">, "kind">
    >(db, {
      sql: `SELECT group_id, deleted_at${table === "timeline_entry" ? ", kind" : ""} FROM ${table} WHERE id = ?`,
      params: [id],
    });
    const ok =
      !!row &&
      !row.deleted_at &&
      row.group_id === groupId &&
      (table !== "timeline_entry" || row.kind === "event");
    if (!ok) return refuse("A linked item must be in this care group", [{ ...BAD_TODO_LINK_ISSUES[field] }]);
  }
  return null;
};

const contentColumns = (content: Omit<TodoContent, "doneAt" | "doneBy">) => ({
  title: content.title,
  assigneeId: content.assigneeId,
  assigneeName: content.assigneeName,
  contactId: content.contactId,
  dueOn: content.dueOn,
  dueTime: content.dueTime,
  providerId: content.providerId,
  medicationId: content.medicationId,
  repeatRule: content.repeatRule,
});

// Subtasks: the tree rules are todoTree's, checked against
// the local copy as todoService checks them, so a refused upload is never
// queued. The device doesn't roll a parent up yet: the server does.

const badParent = refuse("Choose a todo in this care group that can have steps", [{ ...BAD_PARENT_ISSUE }]);
const repeatWithSubtasks = refuse("A step, or a todo with steps, can't repeat", [
  { ...REPEAT_WITH_SUBTASKS_ISSUE },
]);
/** `todos:dueAfterParent`: an edit moving a subtask's due day past its parent's (`isDueAfterParent`). */
const dueAfterParent = refuse(DUE_AFTER_PARENT_ISSUE.message, [{ ...DUE_AFTER_PARENT_ISSUE }]);

/**
 * A todo's ancestors, its parent first, deleted ones included (they still
 * count for depth). Stops past `MAX_TODO_DEPTH`: enough to refuse.
 */
const ancestorsOf = async (db: SyncDb, todo: { parentId: string | null }) => {
  const chain: LocalTodo[] = [];
  let parentId = todo.parentId;
  while (parentId && chain.length < MAX_TODO_DEPTH) {
    const [row] = await readRows<TodoRow>(db, todoQuery(parentId));
    const parent = row ? toTodo(row) : null;
    if (!parent) break;
    chain.push(parent);
    parentId = parent.parentId;
  }
  return chain;
};

/** A new subtask's parent must be live in the group and able to take one (`canHaveSubtask`). */
const parentRefusal = async (db: SyncDb, groupId: string, parentId: string | null | undefined) => {
  if (!parentId) return null;
  const parent = await liveTodo(db, parentId);
  if (parent?.groupId !== groupId) return badParent;
  return canHaveSubtask(await ancestorsOf(db, parent), parent) ? null : badParent;
};

/** Whether the todo has a live subtask. */
const hasLiveSubtasks = async (db: SyncDb, id: string) =>
  (
    await readRows<DeviceRow<typeof todos, "id">>(db, {
      sql: "SELECT id FROM todo WHERE parent_id = ? AND deleted_at IS NULL LIMIT 1",
      params: [id],
    })
  ).length > 0;

export type TodoInput = {
  title: string;
  assigneeId?: string | null;
  assigneeName?: string | null;
  /** A saved person of the group, in place of a member or a name. */
  contactId?: string | null;
  /** A new person it's assigned to (`addAndAssign`): their row, written first in the same local write. */
  newPerson?: typeof providers.$inferInsert;
  dueOn?: string | null;
  dueTime?: string | null;
  providerId?: string | null;
  medicationId?: string | null;
  /** `createTodo` only (old callers, quick entry): an event to link, written as a link row. */
  eventId?: string | null;
  /**
   * `createTodo` only (old callers): a live note or event to link. One that
   * isn't live in the group is ignored.
   */
  entryId?: string | null;
  /**
   * `createTodo` only: the notes and events the todo links (the add sheet);
   * each live one in the group is linked (others are ignored).
   */
  entryIds?: readonly string[];
  /**
   * `updateTodo` only (the edit sheet's own changes, B-990): notes and
   * events to link (each live one in the group) and to unlink. Other link
   * rows are left as they are, whoever made them.
   */
  addEntryIds?: readonly string[];
  removeEntryIds?: readonly string[];
  /** RRULE text (`ruleText`) to repeat; it needs a due day. */
  repeatRule?: string | null;
  /** `createTodo` only: the todo this is a subtask of (`canHaveSubtask`; it never repeats). */
  parentId?: string | null;
};

/** The positions of `parentId`'s steps on this device, deleted ones too (as the server counts them). */
const siblingPositions = async (db: SyncDb, parentId: string) =>
  (
    await readRows<DeviceRow<typeof todos, "position">>(db, {
      sql: "SELECT position FROM todo WHERE parent_id = ?",
      params: [parentId],
    })
  ).map((r) => r.position);

/**
 * The row `createTodo` writes and the event it links, checked as it checks
 * them (the writer role, the shared schema, a member assignee, live links),
 * without writing them: quick entry's runner does, in its own transaction.
 */
export const plannedTodo = async (
  db: SyncDb,
  groupId: string,
  input: TodoInput,
): Promise<{ ok: true; row: typeof todos.$inferInsert; eventId: string | null } | Refusal> => {
  const group = await groupFor(db, groupId);
  if (!isTodoWriter(group?.role)) return forbidden as Refusal;
  const recipientId = await recipientOf(db, groupId);
  if (!recipientId) return refuse("This care group has no care recipient yet");

  const {
    entryId: _entryId,
    entryIds: _entryIds,
    addEntryIds: _addEntryIds,
    removeEntryIds: _removeEntryIds,
    newPerson,
    ...fields
  } = input;
  const parsed = todoCreateZSchema.safeParse({
    groupId,
    ...fields,
    ...(newPerson && { contactId: newPerson.id }),
  });
  if (!parsed.success) return invalid(TODO_INVALID, parsed.error);
  const { groupId: _g, recipientId: _r, id: _id, ...content } = parsed.data;
  const assignee = await assigneeRefusal(db, groupId, content.assigneeId);
  if (assignee) return assignee;
  const contact = newPerson ? null : await contactRefusal(db, groupId, content.contactId);
  if (contact) return contact;
  const links = await linkRefusal(db, groupId, content);
  if (links) return links;
  const parent = await parentRefusal(db, groupId, content.parentId);
  if (parent) return parent;
  if (content.parentId && content.repeatRule) return repeatWithSubtasks;
  // A subtask with no due takes its parent's; one past the parent's day is clamped (as todoService).
  const parentTodo = content.parentId ? await liveTodo(db, content.parentId) : null;
  const due = parentTodo ? clampDue(content.dueOn ? content : inheritedDue(parentTodo), parentTodo) : content;
  // A new step goes last among its siblings (as todoService); a top-level todo keeps the date order.
  const position = content.parentId ? nextPosition(await siblingPositions(db, content.parentId)) : null;

  const now = nowTimestamp();
  const id = crypto.randomUUID();
  return {
    ok: true,
    row: {
      id,
      groupId,
      recipientId,
      ...contentColumns(content),
      dueOn: due.dueOn,
      dueTime: due.dueTime,
      parentId: content.parentId,
      position,
      ...repeatColumnsFor(id, null, content),
      doneAt: null,
      doneBy: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    },
    eventId: content.eventId,
  };
};

// The rollup on the device: a child's reopen, delete or
// restore, or a new subtask, moves its parent chain in the same local
// transaction, as `todoService.rollUp` does on the server (it never
// completes one: `rollupOf`). Each parent's write is flagged
// (`ROLLUP_METADATA`), so the upload recomputes it from the server's rows
// rather than replaying it as a reopen.

type Tx = Parameters<Parameters<SyncDb["drizzle"]["transaction"]>[0]>[0];

/** A todo as the rollup sees it after this write: under `parentId`, done or not, live or not. */
type TreeChange = { id: string; parentId: string | null; doneAt: string | null; deletedAt: string | null };

/**
 * The parent writes `change` makes, from its parent up to the top: each is
 * `rollupOf` its live children here, `change` (and the writes below it)
 * counted as written: each a reopen. Returns the writes to run in the
 * caller's transaction (none: a no-op).
 */
const planRollup = async (db: SyncDb, change: TreeChange) => {
  const changed = new Map([[change.id, change]]);
  const writes: string[] = [];
  let id = change.parentId;
  for (let depth = 0; id && depth < MAX_TODO_DEPTH; depth++) {
    const [parent] = await readRows<DeviceRow<typeof todos, "parent_id" | "done_at" | "deleted_at">>(db, {
      sql: "SELECT parent_id, done_at, deleted_at FROM todo WHERE id = ?",
      params: [id],
    });
    // A deleted parent (or one not on this device) stops the climb, as on the server.
    if (!parent || parent.deleted_at) break;
    const rows = await readRows<DeviceRow<typeof todos, "id" | "done_at" | "deleted_at">>(db, {
      sql: "SELECT id, done_at, deleted_at FROM todo WHERE parent_id = ?",
      params: [id],
    });
    const children = [
      ...rows.filter((r) => !changed.has(r.id)).map((r) => ({ doneAt: r.done_at, deletedAt: r.deleted_at })),
      ...[...changed.values()].filter((c) => c.parentId === id),
    ];
    const step = rollupOf({ doneAt: parent.done_at }, children);
    if (step) {
      writes.push(id);
      changed.set(id, { id, parentId: parent.parent_id ?? null, doneAt: null, deletedAt: null });
    }
    id = parent.parent_id ?? null;
  }
  return async (tx: Tx) => {
    for (const write of writes) {
      // `_metadata` is PowerSync's, outside the Drizzle table (as an Undo's flag).
      await tx.run(
        sql`UPDATE todo SET done_at = NULL, done_by = NULL, _metadata = ${ROLLUP_METADATA} WHERE id = ${write}`,
      );
    }
  };
};

const KIND_LIST = NOTE_DOCUMENT_KINDS.map(() => "?").join(", ");

/** Which of `ids` are live notes or events in the group (what a todo may link), in their order. */
const linkableEntries = async (db: SyncDb, groupId: string, ids: readonly (string | null | undefined)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (wanted.length === 0) return [];
  const rows = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
    sql: `SELECT id FROM timeline_entry WHERE id IN (SELECT value FROM json_each(?)) AND group_id = ?
            AND deleted_at IS NULL AND kind IN (${KIND_LIST})`,
    params: [JSON.stringify(wanted), groupId, ...NOTE_DOCUMENT_KINDS],
  });
  const live = new Set(rows.map((r) => r.id));
  return wanted.filter((id) => live.has(id));
};

/** The notes and events a todo links that are live (what the sheet shows and may unlink). */
export const linkedLiveEntries = async (db: SyncDb, todoId: string) =>
  (
    await readRows<Filled<DeviceRow<typeof timelineEntryTodos, "entry_id">, "entry_id">>(db, {
      sql: `SELECT l.entry_id FROM timeline_entry_todo l
            JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
            WHERE l.todo_id = ? AND e.deleted_at IS NULL AND e.kind IN (${KIND_LIST})`,
      params: [todoId, ...NOTE_DOCUMENT_KINDS],
    })
  ).map((r) => r.entry_id);

/**
 * Add a todo on this device (writers). It syncs when the device is online.
 * Its `entryIds` and an old caller's `entryId` (each a live note or event in
 * the group, else ignored) and `eventId` (checked live) become link rows in
 * the same local transaction.
 */
export const createTodo = async (db: SyncDb, groupId: string, input: TodoInput): Promise<TodoWriteResult> => {
  const planned = await plannedTodo(db, groupId, input);
  if (!planned.ok) return planned;
  const { row, eventId } = planned;
  const entries = await linkableEntries(db, groupId, [input.entryId, ...(input.entryIds ?? [])]);
  const linked = [...new Set([eventId, ...entries].filter((id): id is string => !!id))];
  // A new open subtask reopens a done parent (and those above it).
  const rollup = row.parentId
    ? await planRollup(db, { id: row.id, parentId: row.parentId, doneAt: null, deletedAt: null })
    : null;
  await db.drizzle.transaction(async (tx) => {
    // A new person before the todo that names them, and it before its links, as the upload queue sends them.
    if (input.newPerson) await tx.insert(providers).values(input.newPerson);
    await tx.insert(todos).values(row);
    for (const entryId of linked) {
      await tx.insert(timelineEntryTodos).values(entryTodoRow(db, groupId, entryId, row.id));
    }
    await rollup?.(tx);
  });
  return { ok: true, id: row.id };
};

/** An edit's changes but for whose the todo is. */
const withoutAssignee = <T extends object>(changes: T) =>
  Object.fromEntries(
    Object.entries(changes).filter(([key]) => !(ONE_ASSIGNEE_FIELDS as readonly string[]).includes(key)),
  ) as Partial<T>;

/**
 * What a writer's edit (`changes`, the fields it gives) makes of `existing`:
 * the merged content, valid and kept on or before the live parent's day, or
 * the refusal.
 */
const editedContent = (existing: LocalTodo, changes: Partial<TodoContent>, parent: LocalTodo | null) => {
  const merged = todoContentZSchema.safeParse({ ...todoContentOf(existing), ...changes });
  if (!merged.success) return invalid(TODO_INVALID, merged.error);
  const { doneAt: _doneAt, doneBy: _doneBy, ...edited } = merged.data;
  // A subtask's due never passes its parent's day: moving it there is refused; any
  // other edit of one that's already late is clamped, as todoService clamps it.
  if (parent && edited.dueOn !== existing.dueOn && isDueAfterParent(edited, parent)) return dueAfterParent;
  return { ok: true as const, content: parent ? { ...edited, ...clampDue(edited, parent) } : edited };
};

/**
 * Edit a todo's title, assignee, due, repeat or provider and medication
 * links (writers). The merged todo must be valid; a changed assignee must be
 * a member or a live person of the group and a changed link live. Setting one
 * assignee clears any other (`oneAssignee`). Its notes and events are link rows,
 * changed only as the edit sheet changed them (B-990), in the same
 * transaction: each live note or event in `addEntryIds` it doesn't link yet
 * is linked, each it links in `removeEntryIds` unlinked; the rest stay, so
 * a link another member made or removed meanwhile is kept as they made it.
 * A patch's `eventId`, `entryId` and `entryIds` are ignored. What it writes
 * is decided inside the write, so a change synced meanwhile (a claim) stays
 * unless the edit names that field; a changed assignee is no longer a claim.
 * A new day clamps open subtasks past it; the result names them at their
 * dues before (`clamped`, left off when none), for an Undo (`restoreDues`).
 */
export const updateTodo = async (
  db: SyncDb,
  id: string,
  {
    eventId: _eventId,
    entryId: _entryId,
    entryIds: _entryIds,
    addEntryIds = [],
    removeEntryIds = [],
    newPerson,
    whileContactId,
    ...patch
  }: TodoUpdateInput &
    Pick<TodoInput, "entryId" | "entryIds" | "addEntryIds" | "removeEntryIds" | "newPerson"> & {
      /** Write the assignee only while this saved person still has it (an Undo): given to someone else since, it stays theirs. */
      whileContactId?: string;
    },
): Promise<TodoUpdateResult> => {
  const existing = await liveTodo(db, id);
  if (!existing) return todoMissing;
  const group = await groupFor(db, existing.groupId);
  if (isTodoCompleter(group?.role)) return completionOnly;
  if (!isTodoWriter(group?.role)) return forbidden as Refusal;

  const shape = todoUpdateZSchema.safeParse(newPerson ? { ...patch, contactId: newPerson.id } : patch);
  if (!shape.success) return invalid(TODO_INVALID, shape.error);
  const defined = oneAssignee(
    Object.fromEntries(Object.entries(shape.data).filter(([, v]) => v !== undefined)),
  );
  const parent = existing.parentId ? await liveTodo(db, existing.parentId) : null;
  const planned = editedContent(existing, defined, parent);
  if (!planned.ok) return planned;
  const { content } = planned;

  if (content.assigneeId !== existing.assigneeId) {
    const assignee = await assigneeRefusal(db, existing.groupId, content.assigneeId);
    if (assignee) return assignee;
  }
  if (content.contactId !== existing.contactId && content.contactId !== newPerson?.id) {
    const contact = await contactRefusal(db, existing.groupId, content.contactId);
    if (contact) return contact;
  }
  const links = await linkRefusal(db, existing.groupId, {
    providerId: content.providerId !== existing.providerId ? content.providerId : null,
    medicationId: content.medicationId !== existing.medicationId ? content.medicationId : null,
  });
  if (links) return links;
  if (
    content.repeatRule &&
    content.repeatRule !== existing.repeatRule &&
    (existing.parentId || (await hasLiveSubtasks(db, id)))
  )
    return repeatWithSubtasks;

  // A new day (moved, or a first one) clamps the open subtasks below; clearing it changes none.
  const clamps =
    content.dueOn && content.dueOn !== existing.dueOn ? await descendantClamps(db, id, content) : [];
  const entryLinks =
    addEntryIds.length || removeEntryIds.length
      ? await linkChanges(db, existing.groupId, id, addEntryIds, removeEntryIds)
      : null;
  const now = nowTimestamp();
  return db.drizzle.transaction(async (tx): Promise<TodoUpdateResult> => {
    const current = await liveTodoIn(tx, id);
    if (!current) return todoMissing;
    const reassignedSince = !!whileContactId && current.contactId !== whileContactId;
    const changes = reassignedSince ? withoutAssignee(defined) : defined;
    if (reassignedSince && !Object.keys(changes).length && !entryLinks) return { ok: true, id };
    const edit = editedContent(current, changes, parent);
    if (!edit.ok) return edit;
    const reassigned =
      edit.content.assigneeId !== current.assigneeId ||
      edit.content.assigneeName !== current.assigneeName ||
      edit.content.contactId !== current.contactId;
    if (newPerson) await tx.insert(providers).values(newPerson);
    // A new rule or due day moves the anchor; no rule clears all three (as todoService).
    await updateTodoRow(
      tx,
      id,
      {
        ...contentColumns(edit.content),
        ...repeatColumnsFor(id, current, edit.content),
        ...(current.claimed && reassigned ? { claimed: 0 } : {}),
        updatedAt: now,
        updatedBy: db.userId,
      },
      null,
    );
    for (const clamp of clamps) {
      await tx
        .update(todos)
        .set({ dueOn: clamp.dueOn, dueTime: clamp.dueTime, updatedAt: now, updatedBy: db.userId })
        .where(eq(todos.id, clamp.id));
    }
    for (const entryId of entryLinks?.link ?? []) {
      await tx.insert(timelineEntryTodos).values(entryTodoRow(db, existing.groupId, entryId, id));
    }
    for (const entryId of entryLinks?.unlink ?? []) {
      await tx.delete(timelineEntryTodos).where(eq(timelineEntryTodos.id, entryTodoId(entryId, id)));
    }
    if (!clamps.length) return { ok: true, id };
    return { ok: true, id, clamped: clamps.map((clamp) => ({ id: clamp.id, ...clamp.from })) };
  });
};

/**
 * Put todos' dues back (writers): an edit's Undo for the subtasks its new
 * day clamped (`updateTodo`'s `clamped`). Last write wins: each live one
 * gets its due as given, in one local write; a deleted one is left alone.
 */
export const restoreDues = async (db: SyncDb, dues: readonly TodoDue[]): Promise<ActionResult> => {
  const rows = (
    await Promise.all(dues.map(async (due) => ({ due, todo: await liveTodo(db, due.id) })))
  ).filter((r): r is { due: TodoDue; todo: LocalTodo } => !!r.todo);
  for (const groupId of new Set(rows.map((r) => r.todo.groupId))) {
    if (!isTodoWriter((await groupFor(db, groupId))?.role)) return forbidden;
  }
  const now = nowTimestamp();
  await db.drizzle.transaction(async (tx) => {
    for (const { due } of rows) {
      if (!(await liveTodoIn(tx, due.id))) continue;
      await tx
        .update(todos)
        .set({ dueOn: due.dueOn, dueTime: due.dueTime, updatedAt: now, updatedBy: db.userId })
        .where(eq(todos.id, due.id));
    }
  });
  return { ok: true };
};

/**
 * What adding `add` and removing `remove` takes: the live notes and events
 * in `add` (in the group) the todo doesn't link yet, and the live ones it
 * links that are in `remove` (one in both is removed).
 */
const linkChanges = async (
  db: SyncDb,
  groupId: string,
  todoId: string,
  add: readonly string[],
  remove: readonly string[],
) => {
  const [wanted, linked] = await Promise.all([
    linkableEntries(db, groupId, add),
    linkedLiveEntries(db, todoId),
  ]);
  const drop = new Set(remove);
  const has = new Set(linked);
  return {
    link: wanted.filter((e) => !has.has(e) && !drop.has(e)),
    unlink: linked.filter((e) => drop.has(e)),
  };
};

/**
 * The clamps a todo's new due (`due`) makes below it (as
 * `todoService`'s): its open live descendants, all levels, each under its
 * own parent's due as clamped here (`clampDue`), each with its due before
 * (`from`). Done ones stay as they are.
 */
const descendantClamps = async (
  db: SyncDb,
  id: string,
  due: { dueOn: string | null; dueTime: string | null },
) => {
  const rows = await readRows<
    Filled<DeviceRow<typeof todos, "id" | "parent_id" | "due_on" | "due_time" | "done_at">, "parent_id">
  >(db, {
    sql: `WITH RECURSIVE below(id, depth) AS (
            SELECT id, 1 FROM todo WHERE parent_id = ? AND deleted_at IS NULL
            UNION ALL
            SELECT t.id, below.depth + 1 FROM todo t JOIN below ON t.parent_id = below.id
              WHERE t.deleted_at IS NULL AND below.depth < ?
          )
          SELECT todo.id, todo.parent_id, todo.due_on, todo.due_time, todo.done_at
          FROM todo JOIN below ON below.id = todo.id ORDER BY below.depth`,
    params: [id, MAX_TODO_DEPTH],
  });
  const dueOf = new Map([[id, due]]);
  const clamps: (TodoDue & { from: Omit<TodoDue, "id"> })[] = [];
  for (const row of rows) {
    const own = { dueOn: row.due_on, dueTime: row.due_time };
    const next = row.done_at ? own : clampDue(own, dueOf.get(row.parent_id));
    dueOf.set(row.id, next);
    if (next.dueOn !== own.dueOn || next.dueTime !== own.dueTime)
      clamps.push({ id: row.id, ...next, from: own });
  }
  return clamps;
};

// Repeats: ticking a repeating todo makes the next occurrence on
// the device at once, an optimistic twin of the one todoService makes (the
// same id, `nextTodoId`); sync replaces it with the server's. Making it needs
// rrule, so `@caretook/data/series` loads only for a repeating todo.

/** The recipient's day now: a todo's days are theirs. */
const recipientToday = async (tx: Tx, recipientId: string) => {
  const [row] = await readIn<DeviceRow<typeof careRecipients, "time_zone">>(tx, {
    sql: "SELECT time_zone FROM care_recipient WHERE id = ?",
    params: [recipientId],
  });
  return localDate(new Date(), row?.time_zone ?? "UTC");
};

/** The todo columns `row` sets, with their values (undefined ones left out). */
const todoColumns = (row: Partial<typeof todos.$inferInsert>) => {
  const columns = getTableColumns(todos);
  return Object.entries(row).flatMap(([key, value]) => {
    const column = columns[key as keyof typeof columns];
    return column && value !== undefined ? [{ column, value }] : [];
  });
};

/**
 * Insert a todo row, its upload flagged with `metadata` when given.
 * `_metadata` is PowerSync's, outside the Drizzle table, so a flagged insert
 * names the columns itself (a later UPDATE of it alone would upload a second op).
 */
// A soft delete scrubs: this device's copy of a todo it
// deletes is left as the server's trigger leaves it (`SCRUB_SPECS.todo`), so
// bringing it back (`planNext`) uploads every content column the server cleared.
import { scrubbedColumns } from "@caretook/data/domain";

const SCRUBBED_TODO_COLUMNS = Object.entries(scrubbedColumns("todo"));
const SCRUBBED_TODO = Object.fromEntries(
  SCRUBBED_TODO_COLUMNS.map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    value,
  ]),
) as Partial<typeof todos.$inferInsert>;
/** `SCRUBBED_TODO` as a raw `SET` list. */
const scrubbedTodoSql = () =>
  sql.join(
    SCRUBBED_TODO_COLUMNS.map(([column, value]) => sql`${sql.identifier(column)} = ${value}`),
    sql`, `,
  );

const insertTodo = async (tx: Tx, row: typeof todos.$inferInsert, metadata: string | null) => {
  if (!metadata) return tx.insert(todos).values(row);
  const set = todoColumns(row);
  return tx.run(
    sql`INSERT INTO ${todos} (${sql.join(
      set.map(({ column }) => sql.identifier(column.name)),
      sql`, `,
    )}, _metadata) VALUES (${sql.join(
      set.map(({ column, value }) => sql.param(value, column)),
      sql`, `,
    )}, ${metadata})`,
  );
};

/** Update todo `id` with `row` in one local write, its upload flagged with `metadata` when given (as `insertTodo`). */
export const updateTodoRow = async (
  tx: Tx,
  id: string,
  row: Partial<typeof todos.$inferInsert>,
  metadata: string | null,
) => {
  if (!metadata) return tx.update(todos).set(row).where(eq(todos.id, id));
  const set = todoColumns(row).map(
    ({ column, value }) => sql`${sql.identifier(column.name)} = ${sql.param(value, column)}`,
  );
  return tx.run(sql`UPDATE ${todos} SET ${sql.join(set, sql`, `)}, _metadata = ${metadata} WHERE id = ${id}`);
};

/**
 * Plan the occurrence after `todo` (ticked or skipped in `tx` next) and return its write,
 * unless a live open row with its id exists; a live done one, like `todo`
 * itself, is passed over for the rule's following day (B-386), and a
 * soft-deleted one (an Undo took it away) comes back as new. As
 * `todoService`'s `insertNext`, so both write the same row. `now` is the
 * tick's time: the next is made then (and after `todo`, whose `created_at`
 * may be the server's, ahead of this clock), so `reopenTodo` finds it.
 * `metadata` flags the next's upload, new or made again (a tick's: `TICK_NEXT_METADATA`).
 */
const planNext = async (
  tx: Tx,
  db: SyncDb,
  todo: LocalTodo,
  { tickedAt = nowTimestamp(), metadata = null }: { tickedAt?: string; metadata?: string | null } = {},
) => {
  if (!todo.repeatRule) return null;
  const made = todo.createdAt ? new Date(todo.createdAt).getTime() + 1 : 0;
  const now =
    new Date(fromLocalTimestamp(tickedAt)).getTime() >= made ? tickedAt : toLocalTimestamp(new Date(made));
  const { nextOccurrence } = await import("@caretook/data/series");
  const today = await recipientToday(tx, todo.recipientId);
  const passOver = new Set<string>();
  let next = nextOccurrence(todo, today, passOver);
  let [row] = next ? await readIn<TodoRow>(tx, todoQuery(next.id)) : [];
  while (next && row && !row.deleted_at && row.done_at) {
    passOver.add(next.id);
    next = nextOccurrence(todo, today, passOver);
    [row] = next ? await readIn<TodoRow>(tx, todoQuery(next.id)) : [];
  }
  if (!next) return null;
  if (row && !row.deleted_at) return null;
  // The group and recipient never change.
  const { id, groupId, recipientId, ...content } = next;
  // The ticked todo's tags go on the next, with the link ids the
  // server's copy derives, so a viewer's upload of them is a replay. Not a
  // tagging: whoever may tick carries them (a restored next may have some).
  const tagLinks = await readIn<Filled<DeviceRow<typeof recordTags, "tag_id">, "tag_id">>(tx, {
    sql: `SELECT tag_id FROM record_tag WHERE todo_id = ?
            AND tag_id NOT IN (SELECT tag_id FROM record_tag WHERE todo_id = ?)
          ORDER BY created_at, id`,
    params: [todo.id, id],
  });
  return async () => {
    if (row) {
      // Made again: `created_at` is now, so `reopenTodo` finds it as the
      // occurrence made after this tick (`laterInChain`), as the server's
      // restore. A tick's is flagged too, so a stale one never brings a
      // stopped chain back on the server (B-1003). Nobody has claimed it.
      await updateTodoRow(
        tx,
        id,
        { ...content, claimed: 0, createdAt: now, updatedAt: now, updatedBy: db.userId },
        metadata,
      );
    } else {
      await insertTodo(
        tx,
        {
          id,
          groupId,
          recipientId,
          ...content,
          createdAt: now,
          updatedAt: now,
          createdBy: db.userId,
          updatedBy: db.userId,
        },
        metadata,
      );
    }
    for (const { tag_id: tagId } of tagLinks) {
      await tx.insert(recordTags).values(recordTagRow(db, groupId, tagId, "todo", id));
    }
  };
};

/** Why someone with `role` may not tick or reopen `todo`, or null when they may. */
const doneRefusal = (db: SyncDb, role: string | null | undefined, todo: LocalTodo) => {
  if (canCompleteTodo({ role, userId: db.userId, todo })) return null;
  return isTodoCompleter(role) ? completionOnly : (forbidden as Refusal);
};

/**
 * Load what makes the next occurrence before the write that may need it, so a
 * download never holds the write open. One that fails is met in the write, if
 * it needs it: as it does for a todo made to repeat just before.
 */
const loadRepeats = async (todo: LocalTodo | null) => {
  if (todo?.repeatRule) await import("@caretook/data/series").catch(() => null);
};

/** A parent a tick left open with every live subtask done, for this member to tick too. */
export type ParentReady = { id: string; title: string };

/**
 * The parent `todo`'s tick left ready (`ParentReady`): live and open, every
 * other live child done, and this member may tick it (`canCompleteTodo`).
 * A viewer's parent that isn't theirs waits for someone who may. Else null.
 */
const readyParent = async (db: SyncDb, todo: LocalTodo): Promise<ParentReady | null> => {
  if (!todo.parentId) return null;
  const parent = await liveTodo(db, todo.parentId);
  if (!parent || parent.doneAt) return null;
  const [open] = await readRows<DeviceRow<typeof todos, "id">>(db, {
    sql: "SELECT id FROM todo WHERE parent_id = ? AND id != ? AND deleted_at IS NULL AND done_at IS NULL LIMIT 1",
    params: [parent.id, todo.id],
  });
  if (open) return null;
  const group = await groupFor(db, parent.groupId);
  if (doneRefusal(db, group?.role, parent)) return null;
  return { id: parent.id, title: parent.title };
};

/** A todo a tick ticked: the todo itself, or one of its open subtasks. */
export type TodoTickedRow = { id: string; title: string };

/**
 * `todoId`'s open live descendants, every level, deepest first (then id):
 * the order a parent's tick writes them, so each uploads before its parent.
 */
const openDescendantsIn = async (tx: Tx, todoId: string) =>
  (
    await readIn<TodoRow>(tx, {
      sql: `WITH RECURSIVE below(id, depth) AS (
              SELECT id, 1 FROM todo WHERE parent_id = ? AND deleted_at IS NULL
              UNION ALL
              SELECT t.id, below.depth + 1 FROM todo t JOIN below ON t.parent_id = below.id
                WHERE t.deleted_at IS NULL AND below.depth < ?
            )
            SELECT ${todoRowSql()} FROM todo JOIN below ON below.id = todo.id
            WHERE todo.done_at IS NULL ORDER BY below.depth DESC, todo.id`,
      params: [todoId, MAX_TODO_DEPTH],
    })
  ).flatMap((row) => toTodo(row) ?? []);

/**
 * Tick a todo done (writers, or a viewer or an easy role on their own todo). Ticking a done
 * one is fine. A parent's tick ticks its open subtasks too, every level, deepest first, in
 * the same local transaction and with the same `done_at`, and only if this member may tick
 * every one (else the same refusal as the todo's own). `ticked`: what it ticked, subtasks
 * first, the todo last; empty when the todo was already done. A repeating todo's next
 * occurrence is written in the same transaction. A subtask's parent stays open (the rollup
 * never completes one): `parentReady` names it when this tick left it ready.
 */
export const completeTodo = async (
  db: SyncDb,
  id: string,
): Promise<{ ok: true; id: string; parentReady: ParentReady | null; ticked: TodoTickedRow[] } | Refusal> => {
  await loadRepeats(await liveTodo(db, id));
  const ticked = await db.drizzle.transaction(async (tx) => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return todoMissing;
    const role = await roleIn(tx, db, todo.groupId);
    const refusal = doneRefusal(db, role, todo);
    if (refusal) return refusal;
    if (todo.doneAt) return { ok: true as const, todo: null, ticked: [] };
    const below = await openDescendantsIn(tx, id);
    for (const child of below) {
      const childRefusal = doneRefusal(db, role, child);
      if (childRefusal) return childRefusal;
    }
    // The tick's time is the next's `created_at` too: `laterInChain` finds it as
    // made at or after `done_at`. A new next is flagged as the tick's (B-387).
    const now = nowTimestamp();
    const next = await planNext(tx, db, todo, { tickedAt: now, metadata: TICK_NEXT_METADATA });
    // Only the done columns change, so the upload maps each to complete. One write per
    // todo, deepest first: the server completes a parent only once its subtasks are done.
    for (const t of [...below, todo]) {
      await tx.update(todos).set({ doneAt: now, doneBy: db.userId }).where(eq(todos.id, t.id));
    }
    await next?.();
    return { ok: true as const, todo, ticked: [...below, todo].map((t) => ({ id: t.id, title: t.title })) };
  });
  if (!ticked.ok) return ticked;
  return {
    ok: true,
    id,
    parentReady: ticked.todo && (await readyParent(db, ticked.todo)),
    ticked: ticked.ticked,
  };
};

/**
 * What ticking `todo` made (its successor): the live row of its chain, other
 * than it, made at or after its `done_at` and after `todo` itself, the
 * earliest first (then id), whatever its due day now (B-383), as
 * todoService's `laterInChain` (which says why both). The tick writes both
 * times from this device's clock, the next made after `todo` (`planNext`);
 * synced rows carry the server's. `julianday` compares the device's and
 * PowerSync's timestamp texts alike. None found, the rule before B-383: the
 * next row made after `todo` by due day, for a tick from before it whose
 * successor looks made a few ms earlier (B-1002), as todoService's.
 */
const laterInChain = async (tx: Tx, todo: LocalTodo) => {
  if (!todo.repeatId || !todo.doneAt) return null;
  const chain = `group_id = ? AND repeat_id = ? AND id != ? AND deleted_at IS NULL`;
  const [made] = await readIn<TodoRow>(tx, {
    sql: `SELECT ${todoRowSql()} FROM todo WHERE ${chain}
            AND julianday(created_at) >= julianday(?) AND julianday(created_at) > julianday(?)
          ORDER BY julianday(created_at), id LIMIT 1`,
    params: [todo.groupId, todo.repeatId, todo.id, todo.doneAt, todo.createdAt],
  });
  const [byDay] =
    made || !todo.dueOn
      ? []
      : await readIn<TodoRow>(tx, {
          sql: `SELECT ${todoRowSql()} FROM todo WHERE ${chain} AND due_on > ? AND julianday(created_at) > julianday(?)
                ORDER BY due_on, id LIMIT 1`,
          params: [todo.groupId, todo.repeatId, todo.id, todo.dueOn, todo.createdAt],
        });
  const row = made ?? byDay;
  return row ? toTodo(row) : null;
};

/** Which of `ids` are open todos on this device now. */
export const openTodoIds = async (db: SyncDb, ids: readonly string[]) =>
  (
    await readRows<DeviceRow<typeof todos, "id">>(db, {
      sql: "SELECT id FROM todo WHERE id IN (SELECT value FROM json_each(?)) AND done_at IS NULL ORDER BY id",
      params: [JSON.stringify(ids)],
    })
  ).map((r) => r.id);

/**
 * Reopen a done todo, or undo a tick (the same people as `completeTodo`).
 * A repeating todo's next occurrence goes when nobody has touched it (open,
 * as the tick made it, no notes); otherwise both stay and this one stops
 * repeating. Its subtasks stay as they are; a done parent above it reopens
 * (the rollup). One local transaction, as `todoService.reopen`.
 */
export const reopenTodo = async (db: SyncDb, id: string): Promise<TodoWriteResult> => {
  const existing = await liveTodo(db, id);
  if (!existing) return todoMissing;
  await loadRepeats(existing);
  // Planned outside: of this todo it reads only the parent, which never changes.
  const rollup = await planRollup(db, { id, parentId: existing.parentId, doneAt: null, deletedAt: null });
  return db.drizzle.transaction(async (tx): Promise<TodoWriteResult> => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return todoMissing;
    const refusal = doneRefusal(db, await roleIn(tx, db, todo.groupId), todo);
    if (refusal) return refusal;
    if (!todo.doneAt) return { ok: true, id };

    const next = todo.repeatRule ? await laterInChain(tx, todo) : null;
    let untouched = false;
    if (next) {
      const { isUntouchedNext } = await import("@caretook/data/series");
      // Notes or an entry linking it (any link row: as todoService's `isTouched`) touch it too.
      const touches = await readIn<DeviceRow<typeof noteDocuments, "id">>(tx, {
        sql: `SELECT id FROM note_document WHERE id = ?
              UNION ALL SELECT id FROM timeline_entry_todo WHERE todo_id = ? LIMIT 1`,
        params: [next.id, next.id],
      });
      untouched = isUntouchedNext(todo, next) && !touches.length;
    }
    const now = nowTimestamp();
    // The done columns (and a stopped repeat, which the server decides for
    // itself): the upload maps it to reopen.
    const stops = next && !untouched ? { repeatRule: null, repeatStartsOn: null, repeatId: null } : {};
    await tx
      .update(todos)
      .set({ doneAt: null, doneBy: null, ...stops })
      .where(eq(todos.id, id));
    if (next && untouched) {
      // Flagged for the upload: the server takes it away only while it's
      // still untouched there, as its reopen does (B-382), and for whoever
      // claimed this one, since it names it. `_metadata` is PowerSync's, outside the Drizzle table.
      await tx.run(
        sql`UPDATE todo SET ${scrubbedTodoSql()}, deleted_at = ${now}, updated_at = ${now},
              updated_by = ${db.userId}, _metadata = ${undoNextMetadata(id)} WHERE id = ${next.id}`,
      );
    }
    await rollup(tx);
    return { ok: true, id };
  });
};

/**
 * Skip this occurrence of a repeating todo (writers): it's soft-deleted and
 * the next one written, in one local transaction (as `todoService.skip`).
 * One that doesn't repeat, or whose rule has ended, is just deleted.
 */
export const skipTodo = async (db: SyncDb, id: string): Promise<TodoWriteResult> => {
  const existing = await liveTodo(db, id);
  if (!existing) return todoMissing;
  const group = await groupFor(db, existing.groupId);
  if (!isTodoWriter(group?.role)) return forbidden as Refusal;
  await loadRepeats(existing);
  return db.drizzle.transaction(async (tx): Promise<TodoWriteResult> => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return todoMissing;
    if (!isTodoWriter(await roleIn(tx, db, todo.groupId))) return forbidden as Refusal;
    const next = await planNext(tx, db, todo);
    const now = nowTimestamp();
    await tx
      .update(todos)
      .set({ ...SCRUBBED_TODO, deletedAt: now, updatedAt: now, updatedBy: db.userId })
      .where(eq(todos.id, id));
    await next?.();
    return { ok: true, id };
  });
};

/**
 * The live todos under `id` (its subtasks, theirs, …), not `id` itself,
 * parents before their children, and open ones before done ones on each
 * level (so bringing them back in this order never finishes a parent on the
 * way: the rollup).
 */
const liveDescendantIds = async (tx: Tx, id: string) =>
  (
    await readIn<DeviceRow<typeof todos, "id">>(tx, {
      sql: `WITH RECURSIVE below(id, depth) AS (
              SELECT id, 1 FROM todo WHERE parent_id = ? AND deleted_at IS NULL
              UNION ALL
              SELECT t.id, below.depth + 1 FROM todo t JOIN below ON t.parent_id = below.id
                WHERE t.deleted_at IS NULL AND below.depth < ?
            )
            SELECT below.id FROM below JOIN todo t ON t.id = below.id
            ORDER BY below.depth, t.done_at IS NOT NULL, t.created_at, t.id`,
      params: [id, MAX_TODO_DEPTH],
    })
  ).map((r) => r.id);

/** A todo's scrubbed columns as they were before its delete (what its Undo writes back). */
type KeptTodo = { id: string; content: Partial<typeof todos.$inferInsert> };

/**
 * What a todo delete took away (`removeTodo`), as it was on this device,
 * for its Undo (`restoreTodo`): the todo, then its live descendants (parents
 * first), each with the columns the delete scrubbed, and their notes, each
 * the document's snapshot and updates (the server empties them). Memory
 * only, like the Undo that holds it.
 */
export type RemovedTodos = {
  groupId: string;
  title: string;
  rows: readonly KeptTodo[];
  documents: readonly { id: string; parts: NoteDocParts }[];
};

export type TodoRemoval = { ok: true; removed: RemovedTodos | null } | Refusal;

const SCRUBBED_TODO_KEYS = Object.keys(SCRUBBED_TODO) as (keyof typeof todos.$inferInsert)[];

/** The scrubbed columns of `ids` as they are now, in that order, and the notes they have. */
const keptTodos = async (tx: Tx, groupId: string, title: string, ids: readonly string[]) => {
  const marks = ids.map(() => "?").join(", ");
  const rows = await tx
    .select()
    .from(todos)
    .where(inArray(todos.id, [...ids]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const kept = ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    const content = Object.fromEntries(SCRUBBED_TODO_KEYS.map((key) => [key, row[key] ?? null]));
    return [{ id, content }];
  });
  const docs = await readIn<DeviceRow<typeof noteDocuments, "id" | "snapshot">>(tx, {
    sql: `SELECT id, snapshot FROM note_document WHERE id IN (${marks})`,
    params: [...ids],
  });
  const updates = docs.length
    ? await readIn<Filled<DeviceRow<typeof noteUpdates, "id" | "document_id" | "data">, "document_id">>(tx, {
        sql: `SELECT id, document_id, data FROM note_update WHERE document_id IN (${marks})
              ORDER BY created_at, id`,
        params: [...ids],
      })
    : [];
  const documents = docs.flatMap((doc) => {
    const own = updates.filter((u) => u.document_id === doc.id && u.data);
    return doc.snapshot || own.length
      ? [
          {
            id: doc.id,
            parts: { snapshot: doc.snapshot, updates: own.map(({ id, data }) => ({ id, data })) },
          },
        ]
      : [];
  });
  return { groupId, title, rows: kept, documents } satisfies RemovedTodos;
};

/**
 * Soft delete (writers), with its live subtasks and theirs in the same
 * local transaction (as `todoService.remove`). The todo goes first, so the
 * server's cascade has taken the rest before their own deletes upload
 * (replays); then its parent chain follows the children left (the rollup).
 * Returns what it took away, as it was, for `restoreTodo` (null when the
 * todo was gone already: deleting what's gone is fine). `metadata` flags the todo's own upload.
 */
export const removeTodo = async (
  db: SyncDb,
  id: string,
  { metadata = null }: { metadata?: string | null } = {},
): Promise<TodoRemoval> => {
  const existing = await liveTodo(db, id);
  if (!existing) return { ok: true, removed: null };
  const group = await groupFor(db, existing.groupId);
  if (!isTodoWriter(group?.role)) return forbidden as Refusal;
  const now = nowTimestamp();
  // Planned outside: deleted, this todo counts for nothing, and its parent never changes.
  const rollup = await planRollup(db, {
    id,
    parentId: existing.parentId,
    doneAt: existing.doneAt,
    deletedAt: now,
  });
  return db.drizzle.transaction(async (tx): Promise<TodoRemoval> => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return { ok: true, removed: null };
    if (!isTodoWriter(await roleIn(tx, db, todo.groupId))) return forbidden as Refusal;
    const below = await liveDescendantIds(tx, id);
    const removed = await keptTodos(tx, todo.groupId, todo.title, [id, ...below]);
    const scrubbed = { ...SCRUBBED_TODO, deletedAt: now, updatedAt: now, updatedBy: db.userId };
    await updateTodoRow(tx, id, scrubbed, metadata);
    if (below.length) await tx.update(todos).set(scrubbed).where(inArray(todos.id, below));
    await rollup(tx);
    return { ok: true, removed };
  });
};

/**
 * Undo a delete (`removeTodo`'s `removed`; writers): each row still deleted
 * here comes back with the columns the delete scrubbed, parents first, each
 * in a local transaction of its own (its own upload, so the server's
 * `restoreOwn` decides each, and refuses another member's delete), with its
 * parent chain following it (the rollup). Then their notes, each document
 * as one update. Rows the server keeps deleted come back deleted by sync.
 */
export const restoreTodo = async (db: SyncDb, removed: RemovedTodos): Promise<ActionResult> => {
  const group = await groupFor(db, removed.groupId);
  if (!isTodoWriter(group?.role)) return forbidden;
  const restored = new Set<string>();
  for (const { id, content } of removed.rows) {
    const [row] = await readRows<TodoRow>(db, todoQuery(id));
    if (!row?.deleted_at) continue;
    // A subtask whose parent stays deleted stays deleted with it, as on the server.
    if (row.parent_id) {
      const [parent] = await readRows<TodoRow>(db, todoQuery(row.parent_id));
      if (!parent || parent.deleted_at) continue;
    }
    const now = nowTimestamp();
    const rollup = await planRollup(db, {
      id,
      parentId: row.parent_id ?? null,
      doneAt: row.done_at ?? null,
      deletedAt: null,
    });
    await db.drizzle.transaction(async (tx) => {
      await tx
        .update(todos)
        .set({ ...content, deletedAt: null, updatedAt: now, updatedBy: db.userId })
        .where(eq(todos.id, id));
      await rollup(tx);
    });
    restored.add(id);
  }
  const documents = removed.documents.filter((d) => restored.has(d.id));
  if (!documents.length) return { ok: true };
  // Yjs loads only here, as with the note editor (never in the shell's chunks).
  const Y = await import("yjs");
  for (const { id, parts } of documents) {
    const pieces = [parts.snapshot, ...parts.updates.map((u) => u.data)].flatMap((p) =>
      p ? [fromBase64(p)] : [],
    );
    await db.drizzle.insert(noteUpdates).values({
      id: crypto.randomUUID(),
      groupId: removed.groupId,
      documentId: id,
      data: toBase64(Y.mergeUpdates(pieces)),
      createdAt: nowTimestamp(),
      createdBy: db.userId,
    });
  }
  return { ok: true };
};

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

/**
 * Make a todo's notes document (writers), on the first real change: its id
 * is the todo's. Idempotent; it syncs like the medication page's
 * (`noteDocumentService.create` checks the todo is live and in the group).
 */
export const createTodoDocument = async (db: SyncDb, todoId: string): Promise<ActionResult> => {
  const todo = await liveTodo(db, todoId);
  if (!todo) return todoMissing;
  const group = await groupFor(db, todo.groupId);
  if (!isTodoWriter(group?.role)) return forbidden;
  const existing = await readRows<DeviceRow<typeof noteDocuments, "id">>(db, {
    sql: "SELECT id FROM note_document WHERE id = ?",
    params: [todoId],
  });
  if (existing.length) return { ok: true };
  const now = nowTimestamp();
  await db.drizzle.insert(noteDocuments).values({
    id: todoId,
    groupId: todo.groupId,
    subject: "todo",
    entryId: null,
    providerId: null,
    medicationId: null,
    carePeriodId: null,
    todoId: todoId,
    snapshot: null,
    text: "",
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  });
  return { ok: true };
};

// ---------------------------------------------------------------------------
// Due todos (Upcoming and the timeline's todo strip)
// ---------------------------------------------------------------------------

// Kept with this block (not at the top) so parallel slices' additions merge
// as separate hunks; imports are hoisted either way.
import { addDays, localDate, todoOrder } from "@caretook/data/domain";
import { useMemo } from "react";
import { useNow } from "../live-notes/editors.sync";
import { useRememberedQuery } from "../sync/useRememberedQuery";

/**
 * A group's open (not done, not deleted) todos with a due day, from `from`
 * through `to` ("YYYY-MM-DD", either null for no bound), by due day. Undated
 * todos are never due. Sort with `todoOrder`, which knows the zone.
 */
export const dueTodosQuery = (groupId: string, from: string | null, to: string | null): LocalQuery => ({
  sql: `SELECT ${todoRowSql()} FROM todo WHERE group_id = ? AND deleted_at IS NULL AND done_at IS NULL
          AND due_on IS NOT NULL${from ? " AND due_on >= ?" : ""}${to ? " AND due_on <= ?" : ""}
        ORDER BY due_on, due_time IS NOT NULL, due_time, created_at, id`,
  params: [groupId, ...(from ? [from] : []), ...(to ? [to] : [])],
});

/** How often due todos are re-evaluated (overdue and today follow the clock). */
export const DUE_TODOS_TICK_MS = 60_000;

/** The last day `useDueTodos` reads, `days` after today in the recipient's zone. */
export const dueTodosThrough = (now: Date | number, timeZone: string, days: number) =>
  addDays(localDate(now, timeZone), days);

const NO_TODO_ROWS: TodoRow[] = [];

/**
 * A group's open dated todos due by `days` after today (0: overdue and
 * today's only), in `todoOrder`, live and re-evaluated once a minute.
 * `timeZone` is the recipient's: due days and times are wall-clock there.
 * `initial` is a loader's rows (from `dueTodosQuery`). Left out, the query
 * reads through the tile cache (`useRememberedQuery`, under `name`, which
 * differs per `days`): `ready` is true once there's an answer, remembered
 * from earlier this session or live, and `fresh` once it has answered live.
 */
export function useDueTodos(
  groupId: string,
  timeZone: string,
  { days = 0, initial }: { days?: number; initial?: TodoRow[] } = {},
) {
  const now = useNow(DUE_TODOS_TICK_MS);
  // Keyed on the day, so the query only changes at midnight.
  const query = dueTodosQuery(groupId, null, dueTodosThrough(now, timeZone, days));
  const { value, fresh } = useRememberedQuery<TodoRow>({ groupId, name: `dueTodos:${days}` }, query, initial);
  const rows = value ?? NO_TODO_ROWS;
  const todos = useMemo(() => todoOrder(toTodos(rows), now, timeZone), [rows, now, timeZone]);
  return { todos, now, timeZone, ready: value !== undefined, fresh };
}

// ---------------------------------------------------------------------------
// Links (the pickers, the todo page's link rows, LinkedTodos)
// ---------------------------------------------------------------------------

/** What a todo can link to: one of each. `also`: a member's other contacts, whose todos a list shows with the first's. */
export type TodoLink =
  { providerId: string; also?: readonly string[] } | { medicationId: string } | { eventId: string };

const LINK_COLUMNS = {
  providerId: "provider_id",
  medicationId: "medication_id",
} as const;

/** The one link a `TodoLink` names, as its form field and id. */
export const linkOf = (link: TodoLink): { field: "providerId" | "medicationId" | "eventId"; id: string } => {
  if ("providerId" in link) return { field: "providerId", id: link.providerId };
  if ("medicationId" in link) return { field: "medicationId", id: link.medicationId };
  return { field: "eventId", id: link.eventId };
};

/** A linked-todos row: the todo, and whether it's linked itself (1) or only listed under one that is (0). */
export type LinkedTodoRow = TodoRow & { linked: number };

/**
 * A group's live todos linked to one provider, medication or entry (`eventId`,
 * through its link rows), open ones only unless `done`, each with every
 * live todo under it (open and done, to `MAX_TODO_DEPTH`), once each:
 * the rows a linked list builds its trees from (`todoTrees`), `linked` on
 * the ones linked themselves. Sort with `todoTrees`, which knows the zone.
 */
export const linkedTodosQuery = (
  groupId: string,
  link: TodoLink,
  { done = false }: { done?: boolean } = {},
): LocalQuery => {
  const { field, id } = linkOf(link);
  const linked =
    field === "eventId"
      ? "id IN (SELECT todo_id FROM timeline_entry_todo WHERE entry_id = ? AND group_id = todo.group_id)"
      : `${LINK_COLUMNS[field]} IN (SELECT value FROM json_each(?))`;
  const ids = "providerId" in link && link.also ? [id, ...link.also] : [id];
  return {
    sql: `WITH RECURSIVE listed(id, depth) AS (
            SELECT id, 0 FROM todo WHERE group_id = ? AND ${linked}
              AND deleted_at IS NULL${done ? "" : " AND done_at IS NULL"}
            UNION
            SELECT t.id, listed.depth + 1 FROM todo t JOIN listed ON t.parent_id = listed.id
              WHERE t.deleted_at IS NULL AND listed.depth < ?
          )
          SELECT ${todoRowSql()}, todo.id IN (SELECT id FROM listed WHERE depth = 0) AS linked FROM todo
          WHERE todo.id IN (SELECT id FROM listed)
          ORDER BY todo.created_at, todo.id`,
    params: [groupId, field === "eventId" ? id : JSON.stringify(ids), MAX_TODO_DEPTH],
  };
};

/** Whose todos: a saved person's, or a member's (`userId`), by their account and by the contacts linked to them. */
export type TodoHolder = { contactIds: readonly string[]; userId?: string };

/**
 * Someone's open todos: only the ones they have themselves, a step
 * too, never the steps under one of theirs. Sort with `todoTrees`.
 */
export const assignedTodosQuery = (groupId: string, { contactIds, userId }: TodoHolder): LocalQuery => ({
  sql: `SELECT ${todoRowSql()}, 1 AS linked FROM todo
        WHERE group_id = ? AND (assignee_id = ? OR contact_id IN (SELECT value FROM json_each(?)))
          AND deleted_at IS NULL AND done_at IS NULL
        ORDER BY created_at, id`,
  params: [groupId, userId ?? "", JSON.stringify(contactIds)],
});

/**
 * The events the todo form's appointment picker reads: the group's live
 * events from `from` (a moment, ISO 8601) on, plus `chosenId` wherever it
 * is (an older or cancelled one a todo already links to, for its chip).
 * `todoLinks.ts` picks and orders the choices.
 */
export const todoEventChoicesQuery = (
  groupId: string,
  from: string,
  chosenId: string | null,
): LocalQuery => ({
  sql: `SELECT * FROM timeline_entry WHERE group_id = ? AND kind = 'event' AND deleted_at IS NULL
          AND (occurred_at >= ? OR id = ?)
        ORDER BY occurred_at, id`,
  params: [groupId, toLocalTimestamp(from), chosenId ?? ""],
});

/**
 * A chosen entry's row with its document (an untitled note's first line
 * names it): the server's text and snapshot, and this device's pending
 * updates as a JSON array of base64 (`previewText` reads all three, B-991).
 */
export type ChosenEntryRow = EntryRow & {
  document_text: string | null;
  document_snapshot: string | null;
  document_updates: string;
};

/**
 * The todo sheet's chosen notes and events, for their chips:
 * those of `ids` that are live notes or events in the group, with their
 * documents and pending updates.
 */
export const chosenEntriesQuery = (groupId: string, ids: readonly string[]): LocalQuery => ({
  sql: `SELECT e.*, d.text AS document_text, d.snapshot AS document_snapshot,
               (SELECT json_group_array(u.data) FROM note_update u WHERE u.document_id = e.id) AS document_updates
        FROM timeline_entry e
        LEFT JOIN note_document d ON d.id = e.id
        WHERE e.id IN (SELECT value FROM json_each(?)) AND e.group_id = ? AND e.deleted_at IS NULL
          AND e.kind IN (${KIND_LIST})`,
  params: [JSON.stringify(ids), groupId, ...NOTE_DOCUMENT_KINDS],
});

/** A prefilled entry's id and kind, for the add sheet's link. */
export type PrefillEntryRow = DeviceRow<typeof timelineEntries, "id" | "kind">;

/** The add sheet's `?entryId=`: the entry, when it's live and in the group. */
export const prefillEntryQuery = (groupId: string, entryId: string): LocalQuery => ({
  sql: "SELECT id, kind FROM timeline_entry WHERE id = ? AND group_id = ? AND deleted_at IS NULL",
  params: [entryId, groupId],
});

import { toLocalTimestamp } from "../timeline/timeline.sync";

// ---------------------------------------------------------------------------
// Subtasks
// ---------------------------------------------------------------------------

/** A todo's live subtasks, done ones too, in `siblingOrder` (`SIBLING_ORDER_SQL`). */
export const subtasksQuery = (todoId: string): LocalQuery => ({
  sql: `SELECT ${todoRowSql()} FROM todo WHERE parent_id = ? AND deleted_at IS NULL ORDER BY ${SIBLING_ORDER_SQL}`,
  params: [todoId],
});

/**
 * The todos above `parentIds` (each id's todo, its parent, and on up to
 * `MAX_TODO_DEPTH`), deleted ones too (they count for depth): a linked
 * list's "Part of" and quick-add chain for a step whose parent isn't listed
 * (`useLinkedTodos`).
 */
export const todoAncestorsQuery = (parentIds: readonly string[]): LocalQuery => ({
  sql: `WITH RECURSIVE up(id, depth) AS (
          SELECT id, 1 FROM todo WHERE id IN (${parentIds.map(() => "?").join(", ") || "NULL"})
          UNION
          SELECT t.parent_id, up.depth + 1 FROM todo t JOIN up ON t.id = up.id
            WHERE t.parent_id IS NOT NULL AND up.depth < ?
        )
        SELECT id, parent_id, title FROM todo WHERE id IN (SELECT id FROM up) ORDER BY id`,
  params: [...parentIds, MAX_TODO_DEPTH],
});

/**
 * One row per parent with live subtasks: how many, how many are done (`subtaskProgress`), its
 * title, and its open descendants' assignees (`open_assignees`, a JSON array, every level).
 */
export type SubtaskProgressRow = Filled<DeviceRow<typeof todos, "parent_id">, "parent_id"> &
  Loose<DeviceRow<typeof todos, "title">, "title"> & { done: number; total: number; open_assignees: string };

/**
 * A group's subtask progress, every parent in one query (one live query per
 * list, never one per row): live children only, as `subtaskProgress` counts,
 * with the parent's title for a listed subtask's "Part of <parent>", and the
 * members who have its open live descendants at every level (each once, one
 * no member has as null, which `json_group_array` keeps), for whether this
 * member may tick it (`waitsOnSubtasks`).
 */
export const subtaskProgressQuery = (groupId: string): LocalQuery => ({
  sql: `WITH RECURSIVE below(top, id, depth) AS (
          SELECT parent_id, id, 1 FROM todo
            WHERE group_id = ? AND parent_id IS NOT NULL AND deleted_at IS NULL
          UNION ALL
          SELECT below.top, t.id, below.depth + 1 FROM todo t JOIN below ON t.parent_id = below.id
            WHERE t.deleted_at IS NULL AND below.depth < ?
        )
        , open_below(top, a) AS (
          SELECT DISTINCT b.top, COALESCE(t.assignee_id, ${contactMemberSql("t")}) AS holder
            FROM below b JOIN todo t ON t.id = b.id
            WHERE t.done_at IS NULL ORDER BY b.top, holder
        )
        , assignees(top, list) AS (SELECT top, json_group_array(a) FROM open_below GROUP BY top)
        SELECT c.parent_id, p.title AS title, COUNT(c.done_at) AS done, COUNT(*) AS total,
          COALESCE(MAX(x.list), '[]') AS open_assignees
        FROM todo c LEFT JOIN todo p ON p.id = c.parent_id LEFT JOIN assignees x ON x.top = c.parent_id
        WHERE c.group_id = ? AND c.parent_id IS NOT NULL AND c.deleted_at IS NULL
        GROUP BY c.parent_id`,
  params: [groupId, MAX_TODO_DEPTH, groupId],
});

/** A row's `open_assignees`: member ids, null for an unassigned or named one. */
const openAssigneesOf = (json: string | null | undefined): (string | null)[] => {
  const parsed: unknown = JSON.parse(json || "[]");
  return Array.isArray(parsed) ? parsed.map((a) => (typeof a === "string" ? a : null)) : [];
};

/** The query's rows by parent id; a todo with no live subtask isn't there. */
export const progressByParent = (rows: readonly SubtaskProgressRow[]) =>
  new Map(
    rows.map((r) => [
      r.parent_id,
      { done: Number(r.done), total: Number(r.total), openAssignees: openAssigneesOf(r.open_assignees) },
    ]),
  );

// ---------------------------------------------------------------------------
// One todo's tree
// ---------------------------------------------------------------------------

/**
 * The group's live todos under `todoId` (its subtasks, theirs, …), done ones
 * too, not `todoId` itself: the todo page's tree (`todoTrees` with
 * `rootId`), in one live query. Deleted ones and what's under them are left
 * out, as the delete takes them.
 */
export const todoDescendantsQuery = (groupId: string, todoId: string): LocalQuery => ({
  sql: `WITH RECURSIVE below(id, depth) AS (
          SELECT id, 1 FROM todo WHERE parent_id = ? AND group_id = ? AND deleted_at IS NULL
          UNION ALL
          SELECT t.id, below.depth + 1 FROM todo t JOIN below ON t.parent_id = below.id
            WHERE t.group_id = ? AND t.deleted_at IS NULL AND below.depth < ?
        )
        SELECT ${todoRowSql()} FROM todo JOIN below ON below.id = todo.id ORDER BY todo.created_at, todo.id`,
  params: [todoId, groupId, groupId, MAX_TODO_DEPTH],
});

// ---------------------------------------------------------------------------
// A step's order
// ---------------------------------------------------------------------------

/**
 * Move step `id` one place up or down among its live siblings on this
 * device (writers), as `todoService.move`: it goes just past `past` (the
 * next sibling its tree shows; by default its neighbor) and the siblings are
 * numbered in the new order (`movedPositions`), in one local write. Each
 * renumbered sibling uploads its `position` (the server's `place`). First
 * (up) or last (down), or a top-level todo: no change.
 */
export const moveTodo = async (
  db: SyncDb,
  id: string,
  direction: StepMove,
  past?: string,
): Promise<TodoWriteResult> =>
  db.drizzle.transaction(async (tx) => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return todoMissing;
    const role = await roleIn(tx, db, todo.groupId);
    if (isTodoCompleter(role)) return completionOnly;
    if (!isTodoWriter(role)) return forbidden as Refusal;
    if (!todo.parentId) return { ok: true as const, id };
    const siblings = toTodos(
      await tx.all<TodoRow>(
        sql`SELECT ${sql.raw(todoRowSql())} FROM todo WHERE parent_id = ${todo.parentId} AND deleted_at IS NULL`,
      ),
    );
    for (const write of movedPositions(siblings, id, direction, past)) {
      await tx.update(todos).set({ position: write.position }).where(eq(todos.id, write.id));
    }
    return { ok: true as const, id };
  });
