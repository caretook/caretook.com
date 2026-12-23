import type { Todo, TodoCreateInput, TodoOccurrenceInput, TodoUpdateInput, TodoUpsertInput, Tx } from "../db";
import type { EntryContact } from "../domain";
import type { IncludeDeleted, TodoUpdateData } from "../models/todo";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import {
  ASSIGNEE_NOT_MEMBER_ISSUE,
  BAD_PARENT_ISSUE,
  BAD_TODO_LINK_ISSUES,
  isPersonType,
  REPEAT_WITH_SUBTASKS_ISSUE,
  TODO_LIMITS,
  todoContentOf,
  todoContentZSchema,
  todoCreateZSchema,
  todoOccurrenceZSchema,
  todoUpdateZSchema,
  todoUpsertZSchema,
} from "../db/schema";
import { isUntouchedNext, nextOccurrence, nextTodoId } from "../db/schema/appointments/series";
import { isError, newError } from "../errors";
import {
  careGroupMemberModel,
  careGroupModel,
  careRecipientModel,
  medicationModel,
  noteDocumentModel,
  providerModel,
  todoModel,
  timelineEntryTodoModel,
  userModel,
} from "../models";
import { isSystemUser, rejectError } from "../permissions";
import { withContact } from "./entryContacts";
import { invalid } from "./invalid";
import { createIfAbsent, WROTE_NOTHING } from "./upserted";
import { enqueue as enqueueCalendarPush } from "./calendarSyncService";
import { copyLinks } from "./recordTagService";
import { removeAll } from "./removeAll";
import {
  assigneeOf,
  canCompleteTodo,
  completionOnly,
  isOwnTodoClaim,
  isTodoCompleter,
  isTodoWriter,
  holderIdOf,
  isUnassigned,
  oneAssignee,
  repeatColumnsFor,
} from "../domain/todos/todoRules";
import type { StepMove } from "../domain/todos/todoTree";
import {
  canHaveSubtask,
  clampDue,
  inheritedDue,
  MAX_TODO_DEPTH,
  movedPositions,
  nextPosition,
  rollupOf,
} from "../domain/todos/todoTree";
import { localDate } from "../domain/core/entryTiming";

// Todos: the group's shared todo list. Write through here, not the model:
// this is where content is validated, the assignee and links are checked,
// and viewers are limited to completing and reopening todos assigned to
// them (the permissions map lets every member update; this narrows it).
// State and order are derived, never stored: todoRules.ts.

export const schemaName = todoModel.schemaName;

const notFound = () => newError({ code: "todoService:notFound" });
const immutable = () => newError({ code: "todoService:immutable" });
/** A completer's refusal (`isTodoCompleter`): one code for a viewer and both easy roles. */
const completionRefused = () => newError({ code: "todoService:completionOnly" });

/**
 * The actor's role in the group, or null. The system acts as an owner; a
 * non-member (staff included) is null.
 */
const roleIn = async (ctx: ServiceContext, tx: Tx, groupId: string) => {
  if (isSystemUser(ctx.authUser)) return "owner" as const;
  if (!ctx.authUser) return null;
  return careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
};

/** Whether the actor, with `role`, may tick or reopen `todo`: a writer, or whoever has it, by account or as a saved person. */
const mayComplete = async (
  ctx: ServiceContext,
  tx: Tx,
  role: Parameters<typeof canCompleteTodo>[0]["role"],
  todo: Todo,
) => {
  if (isTodoWriter(role)) return true;
  const held = await withContact(tx, todo);
  return isError(held) ? held : canCompleteTodo({ role, userId: ctx.authUser?.id, todo: held });
};

/**
 * The recipient a todo is for: `recipientId` when given (it must be in the
 * group), else the group's only recipient. Reads are scoped to the actor,
 * so a non-member learns nothing about the group.
 */
const resolveRecipient = async (ctx: ServiceContext, tx: Tx, groupId: string, recipientId?: string) => {
  const group = await careGroupModel.getById(groupId, { ...ctx, tx });
  if (isError(group)) return group;
  if (!group) return rejectError(ctx.authUser);

  if (recipientId) {
    const recipient = await careRecipientModel.getById(recipientId, { ...ctx, tx });
    if (isError(recipient)) return recipient;
    if (recipient?.groupId !== groupId) return newError({ code: "todoService:recipientNotInGroup" });
    return recipient;
  }

  const recipient = await careRecipientModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(recipient)) return recipient;
  return recipient ?? newError({ code: "todoService:noRecipient" });
};

/**
 * The assignee must be a member of the group. Checked when set or changed:
 * their membership is held (`holdCurrentMember`), so their removal waits for
 * the todo or is waited for, and the held id is what the todo is written
 * with. Null when there's no assignee. A caller that held them already
 * (`lockAssigning`) re-takes the same locks.
 */
const checkAssignee = async (tx: Tx, groupId: string, assigneeId: string | null | undefined) => {
  if (!assigneeId) return null;
  const held = await careGroupMemberModel.holdCurrentMember(groupId, assigneeId, tx);
  if (isError(held)) return held;
  return (
    held ??
    newError({
      code: "todoService:assigneeNotMember",
      meta: { issues: [{ ...ASSIGNEE_NOT_MEMBER_ISSUE }] },
    })
  );
};

const badLink = (field: keyof typeof BAD_TODO_LINK_ISSUES) =>
  newError({ code: "todoService:badLink", meta: { issues: [{ ...BAD_TODO_LINK_ISSUES[field] }] } });

type Links = { providerId?: string | null; medicationId?: string | null };

/**
 * Each link given must be live and in the group. Checked only when set or
 * changed: a provider or medication deleted later stays linked, and shows
 * greyed. Timeline entries link through `entryTodoService`.
 */
const checkLinks = async (ctx: ServiceContext, tx: Tx, groupId: string, links: Links) => {
  if (links.providerId) {
    const provider = await providerModel.getById(links.providerId, { ...ctx, tx });
    if (isError(provider)) return provider;
    if (provider?.groupId !== groupId) return badLink("providerId");
  }
  if (links.medicationId) {
    const medication = await medicationModel.getById(links.medicationId, { ...ctx, tx });
    if (isError(medication)) return medication;
    if (medication?.groupId !== groupId) return badLink("medicationId");
  }
  return null;
};

/**
 * A saved person given as the assignee must be a live person (never a place)
 * of the group. Checked when set or changed: one deleted later stays, and the
 * todo counts as nobody's. `kept`: carried from the todo's chain, so one
 * deleted or made a place since passes, as `insertNext` carries them. Else their row
 * is held until `tx` ends, so a delete of them waits and then sees the todo.
 */
const checkContact = async (
  ctx: ServiceContext,
  tx: Tx,
  groupId: string,
  contactId: string | null | undefined,
  { kept = false } = {},
) => {
  if (!contactId) return null;
  const contact = kept
    ? await providerModel.getById(contactId, { ...ctx, tx, includeDeleted: true })
    : await providerModel.lockLive(contactId, tx, "share");
  if (isError(contact)) return contact;
  return contact?.groupId === groupId && (kept || isPersonType(contact.type)) ? null : badLink("contactId");
};

const changed = <T>(after: T, before: T) => (after !== before ? after : null);

/** Write `data` to the todo, as the actor. A refusal by RBAC means a viewer on a writer's field, or a non-member. */
const write = async (ctx: ServiceContext, tx: Tx, id: string, data: TodoUpdateData) => {
  const updated = await todoModel.update({ ...ctx, tx, filter: { id: { type: "eq", value: id } }, data });
  if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
    return rejectError(ctx.authUser);
  if (isError(updated)) return updated;
  // Todos with a due day reach members' Google calendars.
  const queued = await enqueueCalendarPush(tx, { todoId: id }, "todo");
  return queued ?? updated[0] ?? null;
};

/** What a leaver's todo is named for them: their name, else "Former member". */
const leaverName = async (tx: Tx, userId: string) => {
  const user = await userModel.getById(userId, { authUser: SYSTEM_USER, tx });
  if (isError(user)) return user;
  return (user?.name?.trim() || "Former member").slice(0, TODO_LIMITS.assigneeName);
};

/**
 * Let go of `userId`'s open live todos in `groupId` (only `todoId` when
 * given), as the system: one they claimed is unassigned, with no name; the
 * others keep their name as a typed-in assignee ("Former member" without
 * one). The one place that says what a leaver's todo becomes. Returns the
 * rows changed.
 */
const letGo = async (
  tx: Tx,
  { groupId, userId, todoId }: { groupId: string; userId: string; todoId?: string },
) => {
  const system = { authUser: SYSTEM_USER, tx };
  const name = await leaverName(tx, userId);
  if (isError(name)) return name;

  const theirs = {
    groupId: { type: "eq", value: groupId },
    assigneeId: { type: "eq", value: userId },
    doneAt: { type: "isNull" },
    ...(todoId ? { id: { type: "eq", value: todoId } as const } : {}),
  } as const;
  const unassign = async (
    filter: typeof theirs & { claimed?: { type: "eq"; value: true } },
    to: string | null,
  ) => {
    const updated = await todoModel.update({
      ...system,
      filter,
      data: { assigneeId: null, assigneeName: to, claimed: false },
    });
    return isError(updated) && updated.code === "baseModel:update:nothingUpdated" ? [] : updated;
  };
  const claimed = await unassign({ ...theirs, claimed: { type: "eq", value: true } }, null);
  if (isError(claimed)) return claimed;
  const assigned = await unassign(theirs, name);
  if (isError(assigned)) return assigned;
  return [...claimed, ...assigned];
};

/**
 * A todo `tx` has just written open, from a row that was done or deleted: a
 * removal passes those over, so when the member it names has left it's let go
 * now (`letGo`), and the row returned as it is then. Their membership is held,
 * so a removal waits for this or is waited for. The caller holds it before
 * writing the todo where it can (`lockAssigning`, `rollUp`); here it's again
 * for the row as written, which may name someone else.
 */
const letGoIfLeft = async (tx: Tx, todo: Todo) => {
  const { id, groupId, assigneeId } = todo;
  if (!assigneeId || todo.doneAt || todo.deletedAt) return todo;
  const held = await careGroupMemberModel.holdMember(groupId, assigneeId, tx);
  if (held) return held;
  const role = await careGroupMemberModel.getRole(groupId, assigneeId, { tx });
  if (isError(role)) return role;
  if (role) return todo;
  const changed = await letGo(tx, { groupId, userId: assigneeId, todoId: id });
  return isError(changed) ? changed : (changed[0] ?? todo);
};

/** `write` to bring a todo back open: one whose member has left is let go (`letGoIfLeft`). */
const writeOpen = async (
  ctx: ServiceContext,
  tx: Tx,
  id: string,
  data: Omit<TodoUpdateData, "assigneeId"> = {},
) => {
  const written = await write(ctx, tx, id, { ...data, doneAt: null, doneBy: null });
  if (isError(written) || !written) return written;
  return letGoIfLeft(tx, written);
};

// ---------------------------------------------------------------------------
// Repeats: a repeating todo is one open row. Ticking or skipping
// it makes the next occurrence here, as the system (the server is its
// author; a device's copy is a twin with the same id, see `upsertOccurrence`).
// ---------------------------------------------------------------------------

const system = (tx: Tx) => ({ authUser: SYSTEM_USER, tx });

/** The day it is at `at` where the recipient is: a todo's days are theirs. */
const recipientDay = async (tx: Tx, recipientId: string, at: Date) => {
  const recipient = await careRecipientModel.getById(recipientId, system(tx));
  if (isError(recipient)) return recipient;
  return localDate(at, recipient?.timeZone ?? "UTC");
};

/**
 * Make the occurrence after `todo` (ticked or skipped on `today`), unless a
 * live open row with its id exists (a replay, or another device's tick that
 * day). A live done one with its id (a successor moved off its day and
 * ticked), like `todo` itself, is passed over for the rule's following day
 * (B-386), as the device's `planNext` does. A soft-deleted one (an Undo took
 * it away) comes back as new. Returns the next todo's id, or null when the
 * rule has ended or it doesn't repeat.
 */
const insertNext = async (tx: Tx, todo: Todo, today: string) => {
  const passOver = new Set<string>();
  let next = nextOccurrence(todo, today, passOver);
  let existing = next && (await todoModel.getById(next.id, { ...system(tx), includeDeleted: true }));
  while (next && existing && !isError(existing) && !existing.deletedAt && existing.doneAt) {
    passOver.add(next.id);
    next = nextOccurrence(todo, today, passOver);
    existing = next && (await todoModel.getById(next.id, { ...system(tx), includeDeleted: true }));
  }
  if (!next) return null;
  if (isError(existing)) return existing;
  if (existing && !existing.deletedAt) return next.id;
  const { id, assigneeId, ...content } = next;
  // Made from a done `todo` (a skip of one ticked meanwhile), it may name
  // someone who has left: it's written let go, as `letGo` names them.
  const held = assigneeId ? await careGroupMemberModel.holdCurrentMember(todo.groupId, assigneeId, tx) : null;
  if (isError(held)) return held;
  const left = assigneeId && !held ? await leaverName(tx, assigneeId) : null;
  if (isError(left)) return left;
  const assignee = left === null ? { assigneeId: held } : { assigneeId: null, assigneeName: left };
  const written = existing
    ? await todoModel.restore(id, { ...content, ...assignee, claimed: false }, tx)
    : await todoModel.create({ ...system(tx), data: { ...content, ...assignee, id } });
  if (isError(written)) return written;
  // Made after `todo`, even in the transaction that made `todo` (`laterInChain`).
  const stamped = await todoModel.stampMadeAfter(id, todo.id, tx);
  if (stamped) return stamped;
  // Its tags come along, with the ids the device's twin writes.
  const tagged = await copyLinks(tx, "todo", todo.id, id);
  if (tagged) return tagged;
  return (await enqueueCalendarPush(tx, { todoId: id }, "todo")) ?? next.id;
};

/**
 * What ticking `todo` made (its successor): the live row of its chain, other
 * than it, made at or after its `done_at` and after `todo` itself, the
 * earliest first (then id), whatever its due day now, so one moved to the
 * same day or earlier is still found (B-383). After `todo`: an offline tick's
 * `done_at` is the device's, earlier than the rows the upload makes, so it
 * alone would let an earlier occurrence made at upload pass; `created_at`s
 * are all this clock's, and a successor is made after its predecessor. As
 * the device's `laterInChain` in `reopenTodo`. Relies on `complete` clamping
 * `done_at` to at most the transaction's now (`tickTime`), and on a restored
 * next being made again (`todoModel.restore`).
 *
 * None found, the rule before B-383: the next row made after `todo` by due
 * day (then id). A tick from before B-383 took `done_at` from the app clock
 * after the transaction's now, so its successor can look made a few ms
 * before it (B-1002). For a chain ticked since, a row this misses was made
 * before the tick, and the chain has only `todo`'s predecessors (made before
 * it, so passed over here) and what its tick and later ones made (made after
 * `done_at`, found above): a chain keeps one open row, so no other is made
 * while `todo` is open.
 */
const laterInChain = async (tx: Tx, todo: Todo) => {
  if (!todo.repeatId || !todo.doneAt) return null;
  const chain = {
    groupId: { type: "eq", value: todo.groupId },
    repeatId: { type: "eq", value: todo.repeatId },
    id: { type: "ne", value: todo.id },
  } as const;
  const made = await todoModel.list({
    ...system(tx),
    filter: {
      ...chain,
      createdAt: {
        type: "and",
        value: [
          { type: "gte", value: todo.doneAt },
          { type: "gt", value: todo.createdAt },
        ],
      },
    },
    orderBy: [
      { field: "createdAt", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
    paginate: { limit: 1, page: 1 },
  });
  if (isError(made)) return made;
  if (made.data[0] || !todo.dueOn) return made.data[0] ?? null;
  const byDay = await todoModel.list({
    ...system(tx),
    filter: {
      ...chain,
      dueOn: { type: "gt", value: todo.dueOn },
      createdAt: { type: "gt", value: todo.createdAt },
    },
    orderBy: [
      { field: "dueOn", direction: "asc" },
      { field: "id", direction: "asc" },
    ],
    paginate: { limit: 1, page: 1 },
  });
  if (isError(byDay)) return byDay;
  return byDay.data[0] ?? null;
};

const hasNotes = async (tx: Tx, todoId: string) => {
  const doc = await noteDocumentModel.getById(todoId, system(tx));
  if (isError(doc)) return doc;
  return !!doc;
};

/** Whether a timeline entry links the todo (any link row: someone's deliberate work). */
const hasEntryLinks = async (tx: Tx, todoId: string) => {
  const link = await timelineEntryTodoModel.get({
    ...system(tx),
    filter: { todoId: { type: "eq", value: todoId } },
  });
  if (isError(link)) return link;
  return !!link;
};

/** A next occurrence counts as touched with notes or an entry linking it, as well as by content. */
const isTouched = async (tx: Tx, todoId: string) => {
  const notes = await hasNotes(tx, todoId);
  if (isError(notes) || notes) return notes;
  return hasEntryLinks(tx, todoId);
};

// ---------------------------------------------------------------------------
// Subtasks: a subtask is a todo with a parent, set on create
// only. The parent must be live, in the group, not repeating, and leave the
// subtask within `MAX_TODO_DEPTH` (todoTree.ts); a subtask never repeats,
// nor does a todo with live subtasks.
// ---------------------------------------------------------------------------

const badParent = () =>
  newError({ code: "todoService:badParent", meta: { issues: [{ ...BAD_PARENT_ISSUE }] } });

const repeatWithSubtasks = () =>
  newError({ code: "todoService:repeatWithSubtasks", meta: { issues: [{ ...REPEAT_WITH_SUBTASKS_ISSUE }] } });

/**
 * `todo`'s ancestors, its parent first, deleted ones included (they still
 * count for depth). Stops past `MAX_TODO_DEPTH`: enough to refuse.
 */
const ancestorsOf = async (tx: Tx, todo: Todo) => {
  const chain: Todo[] = [];
  let parentId = todo.parentId;
  while (parentId && chain.length < MAX_TODO_DEPTH) {
    const parent = await todoModel.getById(parentId, { ...system(tx), includeDeleted: true });
    if (isError(parent)) return parent;
    if (!parent) break;
    chain.push(parent);
    parentId = parent.parentId;
  }
  return chain;
};

/** A new subtask's parent must be able to take one (`canHaveSubtask`). Read as the actor. */
const checkParent = async (ctx: ServiceContext, tx: Tx, groupId: string, parentId: string | null) => {
  if (!parentId) return null;
  const parent = await todoModel.getById(parentId, { ...ctx, tx });
  if (isError(parent)) return parent;
  if (parent?.groupId !== groupId) return badParent();
  const ancestors = await ancestorsOf(tx, parent);
  if (isError(ancestors)) return ancestors;
  return canHaveSubtask(ancestors, parent) ? null : badParent();
};

/** The position a new step under `parentId` takes: after its siblings' (deleted ones too, so an Undo never ties). */
const lastPosition = async (tx: Tx, parentId: string) => {
  const siblings = await todoModel.list({
    ...system(tx),
    includeDeleted: true,
    filter: { parentId: { type: "eq", value: parentId } },
  });
  if (isError(siblings)) return siblings;
  return nextPosition(siblings.data.map((s) => s.position));
};

/** Whether the todo has a live subtask. */
const hasLiveSubtasks = async (tx: Tx, todo: Todo) => {
  const child = await todoModel.get({
    ...system(tx),
    filter: { groupId: { type: "eq", value: todo.groupId }, parentId: { type: "eq", value: todo.id } },
  });
  if (isError(child)) return child;
  return !!child;
};

/** A new rule on a subtask, or on a todo with live subtasks, is refused. */
const checkRepeatInTree = async (tx: Tx, todo: Todo) => {
  if (todo.parentId) return repeatWithSubtasks();
  const hasSubtasks = await hasLiveSubtasks(tx, todo);
  if (isError(hasSubtasks)) return hasSubtasks;
  return hasSubtasks ? repeatWithSubtasks() : null;
};

/** A subtask's parent, live, read as the system (its due caps the subtask's); null for a top-level todo. */
const liveParentOf = async (tx: Tx, parentId: string | null) =>
  parentId ? todoModel.getById(parentId, system(tx)) : null;

/**
 * A todo's due day just changed: its open live
 * descendants, all levels, are clamped (`clampDue`), each under its own
 * parent's due as clamped here. Each goes through `write`, so each queues
 * its calendar push. Done ones are left as they are.
 */
const clampDescendants = async (ctx: ServiceContext, tx: Tx, todo: Todo) => {
  const dueOf = new Map([[todo.id, { dueOn: todo.dueOn, dueTime: todo.dueTime }]]);
  let level = [todo.id];
  for (let depth = 1; level.length && depth < MAX_TODO_DEPTH + 1; depth++) {
    const rows = await todoModel.list({
      ...system(tx),
      filter: { groupId: { type: "eq", value: todo.groupId }, parentId: { type: "inArray", value: level } },
    });
    if (isError(rows)) return rows;
    for (const child of rows.data) {
      const own = { dueOn: child.dueOn, dueTime: child.dueTime };
      const due = child.doneAt ? own : clampDue(own, child.parentId ? dueOf.get(child.parentId) : null);
      dueOf.set(child.id, due);
      if (due.dueOn === own.dueOn && due.dueTime === own.dueTime) continue;
      const written = await write(ctx, tx, child.id, due);
      if (isError(written)) return written;
    }
    level = rows.data.map((r) => r.id);
  }
  return null;
};

const openSubtasks = () => newError({ code: "todoService:openSubtasks" });

/** Whether the todo has a live subtask still open: then only its subtasks tick it. */
const hasOpenSubtasks = async (tx: Tx, todo: Todo) => {
  const child = await todoModel.get({
    ...system(tx),
    filter: {
      groupId: { type: "eq", value: todo.groupId },
      parentId: { type: "eq", value: todo.id },
      doneAt: { type: "isNull" },
    },
  });
  if (isError(child)) return child;
  return !!child;
};

/**
 * The ids of `todo`'s live descendants, all levels, read as the system.
 * Bounded by `MAX_TODO_DEPTH`; a deleted subtask's own subtasks were
 * deleted with it.
 */
const liveDescendantsOf = async (tx: Tx, groupId: string, todoIds: readonly string[]) => {
  const ids: string[] = [];
  let level = [...todoIds];
  for (let depth = 1; level.length && depth < MAX_TODO_DEPTH + 1; depth++) {
    const rows = await todoModel.list({
      ...system(tx),
      filter: { groupId: { type: "eq", value: groupId }, parentId: { type: "inArray", value: level } },
    });
    if (isError(rows)) return rows;
    level = rows.data.map((r) => r.id);
    ids.push(...level);
  }
  return ids;
};

/** A live todo and what its live children make of it (`rollupOf`), or null when it's deleted or not there. */
const rollupAt = async (tx: Tx, id: string) => {
  const parent = await todoModel.getById(id, system(tx));
  if (isError(parent) || !parent) return parent;
  const children = await todoModel.list({
    ...system(tx),
    filter: { groupId: { type: "eq", value: parent.groupId }, parentId: { type: "eq", value: parent.id } },
  });
  if (isError(children)) return children;
  return { parent, step: rollupOf(parent, children.data) };
};

/**
 * The rollup: recompute the todo `parentId` names from its live children
 * (`rollupOf`), then its parent from theirs, up to the top. A done one with
 * an open child reopens; one whose every live child is done is left for
 * someone to tick (never completed here). Written as the system, so a
 * viewer's reopen of their own subtask reopens a parent assigned to someone
 * else; a parent whose member has left is let go as it opens. Their
 * membership is held only then, with the todos below it locked already, so a
 * removal can deadlock with it: whichever Postgres ends runs again (`retryOnDeadlock`,
 * or the upload's retry). Decided by the rows alone, so it's idempotent and two devices'
 * changes land on the same answer in either order. Runs in the caller's
 * transaction; exported for the upload switch (a device's flagged parent
 * write). Returns null, or an error.
 */
export const rollUp = async (tx: Tx, parentId: string | null) => {
  let id = parentId;
  for (let depth = 0; id && depth < MAX_TODO_DEPTH; depth++) {
    let at = await rollupAt(tx, id);
    // A deleted parent (or none) stops the climb: its own parent no longer counts it.
    if (isError(at) || !at) return at;
    if (at.step && at.parent.assigneeId) {
      // Its member before the parent, then it's read again: their removal may have been waited for.
      const held = await careGroupMemberModel.holdMember(at.parent.groupId, at.parent.assigneeId, tx);
      if (held) return held;
      at = await rollupAt(tx, id);
      if (isError(at) || !at) return at;
    }
    if (at.step) {
      const written = await writeOpen(system(tx), tx, id);
      if (isError(written)) return written;
    }
    id = at.parent.parentId;
  }
  return null;
};

const actorIdOf = (ctx: ServiceContext) => ctx.authUser?.id ?? SYSTEM_USER.id;

/** When a tick happened: a device's time (offline), else `now`, and never after `now`. */
const tickTime = (doneAt?: string | null, now: Date = new Date()) => {
  const at = doneAt && Number.isFinite(new Date(doneAt).getTime()) ? new Date(doneAt) : now;
  // A device clock ahead of the server's.
  return at.getTime() > now.getTime() ? now : at;
};

/**
 * Lock the todo (`todoModel.lockById`) and return the locked row when the
 * actor can see it, else null; a deleted one only with `includeDeleted`.
 * The edit, claim, release, tick, reopen, skip, Undo and restore take it first and decide
 * from it, so two at once on one todo run one after the other (B-384).
 */
const lockVisible = async (ctx: ServiceContext, tx: Tx, id: string, opts: IncludeDeleted = {}) => {
  const locked = await todoModel.lockById(id, tx);
  if (isError(locked) || !locked) return locked;
  const visible = await todoModel.getById(id, { ...ctx, tx, includeDeleted: true });
  if (isError(visible)) return visible;
  if (!visible || (locked.deletedAt && !opts.includeDeleted)) return null;
  return locked;
};

/**
 * `lockVisible`, for a write that gives the todo (or its next) to a member,
 * or brings it back open to one:
 * `naming` says whom, from the row, or null. Their membership is held first,
 * as a removal locks the two, going by an unlocked read. When the locked row
 * names someone else it's held then; a removal that deadlocks with that, or
 * with a write that has other todos locked already, runs again (`retryOnDeadlock`).
 */
const lockAssigning = async (
  ctx: ServiceContext,
  tx: Tx,
  id: string,
  naming: (todo: Todo) => string | null,
  opts: IncludeDeleted = {},
) => {
  const seen = await todoModel.getById(id, { ...ctx, tx, ...opts });
  if (isError(seen) || !seen) return seen;
  const named = naming(seen);
  const held = named ? await careGroupMemberModel.holdMember(seen.groupId, named, tx) : null;
  if (held) return held;
  const locked = await lockVisible(ctx, tx, id, opts);
  if (isError(locked) || !locked) return locked;
  const now = naming(locked);
  const late = now && now !== named ? await careGroupMemberModel.holdMember(locked.groupId, now, tx) : null;
  return late ?? locked;
};

/** The member a todo's next occurrence goes to (a claimed one's is unassigned). */
const nextAssignee = (todo: Todo) => (todo.repeatRule && !todo.claimed ? todo.assigneeId : null);

/**
 * A device's rollup write to a parent (the upload's `ROLLUP_METADATA`): the
 * device followed a child's change up the chain; here the parent and those
 * above it are recomputed from the server's rows (`rollUp`), whatever the
 * device wrote, so a late write never undoes a newer change and two
 * devices end on the same answer. Any member may (the rollup is the
 * system's; a viewer's reopen of their subtask reopens a parent that isn't
 * theirs): never `completionOnly`. The device's `doneAt` is unused, as the
 * rollup never completes a parent. A deleted parent is left alone.
 */
export const rollUpUploaded = (ctx: ServiceContext, id: string, _upload: { doneAt?: string | null } = {}) =>
  withTransaction(async (tx) => {
    const parent = await todoModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(parent)) return parent;
    if (!parent) return notFound();
    const role = await roleIn(ctx, tx, parent.groupId);
    if (isError(role)) return role;
    if (!role) return rejectError(ctx.authUser);
    if (parent.deletedAt) return parent;
    const rolled = await rollUp(tx, id);
    if (rolled) return rolled;
    return todoModel.getById(id, system(tx));
  }, ctx);

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** One todo, if the actor can see it. Deleted ones only with `includeDeleted`. */
export const getById = (ctx: ServiceContext, id: string, opts: IncludeDeleted = {}) =>
  todoModel.getById(id, { ...ctx, ...opts });

/** A group's todos (storage order: sort with `todoOrder` / `doneOrder`). */
export const list = (ctx: ServiceContext, { groupId, ...opts }: IncludeDeleted & { groupId: string }) =>
  todoModel.list({ ...ctx, ...opts, filter: { groupId: { type: "eq", value: groupId } } });

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/**
 * Server-only write options, never from a device: `via` is the assistant a
 * todo was added through ("Claude"), set only by
 * `assistantActionService.run`.
 */
export type TodoWriteOptions = { via?: string | null };

/**
 * Add a todo. `id` may come from an offline device; creating one that
 * exists returns it (a replay). Writers only. `parentId` makes it a
 * subtask (`checkParent`), which never repeats.
 */
export const create = (ctx: ServiceContext, input: TodoCreateInput, opts: TodoWriteOptions = {}) =>
  withTransaction(async (tx) => {
    const parsed = todoCreateZSchema.safeParse(input);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    // An old client's `eventId` is ignored: entries link through `entryTodoService`.
    const { recipientId, eventId: _eventId, ...data } = parsed.data;

    if (data.id) {
      const existing = await todoModel.getById(data.id, { authUser: SYSTEM_USER, tx, includeDeleted: true });
      if (isError(existing)) return existing;
      if (existing) {
        const visible = await todoModel.getById(data.id, { ...ctx, tx, includeDeleted: true });
        if (isError(visible)) return visible;
        if (!visible) return rejectError(ctx.authUser);
        return visible.groupId === data.groupId ? visible : immutable();
      }
    }

    const recipient = await resolveRecipient(ctx, tx, data.groupId, recipientId);
    if (isError(recipient)) return recipient;

    const role = await roleIn(ctx, tx, data.groupId);
    if (isError(role)) return role;
    if (!isTodoWriter(role)) return rejectError(ctx.authUser);

    const assignee = await checkAssignee(tx, data.groupId, data.assigneeId);
    if (isError(assignee)) return assignee;
    const contact = await checkContact(ctx, tx, data.groupId, data.contactId);
    if (contact) return contact;
    const links = await checkLinks(ctx, tx, data.groupId, data);
    if (links) return links;
    const parent = await checkParent(ctx, tx, data.groupId, data.parentId);
    if (parent) return parent;
    if (data.parentId && data.repeatRule) return repeatWithSubtasks();
    // A subtask with no due takes its parent's; any due is never after the parent's day (clamped).
    const parentRow = await liveParentOf(tx, data.parentId);
    if (isError(parentRow)) return parentRow;
    const due = parentRow ? clampDue(data.dueOn ? data : inheritedDue(parentRow), parentRow) : null;
    // A step goes where the device placed it, else last; a top-level todo keeps the date order.
    const position = data.parentId ? (data.position ?? (await lastPosition(tx, data.parentId))) : null;
    if (isError(position)) return position;

    const id = data.id ?? randomUUID();
    const created = await todoModel.create({
      ...ctx,
      tx,
      data: {
        ...data,
        assigneeId: assignee,
        ...(due ? { dueOn: due.dueOn, dueTime: due.dueTime } : {}),
        position,
        id,
        recipientId: recipient.id,
        ...repeatColumnsFor(id, null, data),
        ...(opts.via ? { via: opts.via } : {}),
      },
    });
    if (isError(created) || !created) return created;
    const queued = await enqueueCalendarPush(tx, { todoId: created.id }, "todo");
    if (queued) return queued;
    // A new open subtask reopens a done parent (and up the chain).
    const rolled = await rollUp(tx, created.parentId);
    return rolled ?? created;
  }, ctx);

/**
 * Edit a todo's content: title, assignee, due and links. The group and
 * recipient are fixed; the merged todo must be valid; a changed assignee
 * must be a member or a live person of the group and a changed link live in
 * it. Setting one assignee clears any other (`oneAssignee`). The parent never
 * changes, and a new rule is refused in a tree. The row is locked first,
 * so writing the whole content never undoes a change of assignee made
 * meanwhile; a changed assignee is no longer a claim. Viewers and the
 * easy roles are refused (`completionOnly`):
 * they only complete and reopen.
 */
export const update = (ctx: ServiceContext, id: string, input: TodoUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = todoUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    // An old client's `eventId` is ignored, as on create.
    const { eventId: _eventId, ...given } = parsed.data;
    const patch = oneAssignee(Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)));

    const named = given.assigneeId;
    const existing = named
      ? await lockAssigning(ctx, tx, id, (todo) => (named === todo.assigneeId ? null : named))
      : await lockVisible(ctx, tx, id);
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    const merged = todoContentZSchema.safeParse({ ...todoContentOf(existing), ...patch });
    if (!merged.success) return invalid("todoService:invalid", merged.error);

    const role = await roleIn(ctx, tx, existing.groupId);
    if (isError(role)) return role;
    if (isTodoCompleter(role)) {
      const own = await mayComplete(ctx, tx, role, existing);
      if (isError(own)) return own;
      if (!own || !completionOnly(existing, merged.data)) return completionRefused();
    } else if (!isTodoWriter(role)) return rejectError(ctx.authUser);

    // An unchanged assignee is left as stored (the row is locked), so a done
    // todo whose member has left is still edited.
    const reassigning = (merged.data.assigneeId ?? null) !== existing.assigneeId;
    const assignee = reassigning ? await checkAssignee(tx, existing.groupId, merged.data.assigneeId) : null;
    if (isError(assignee)) return assignee;
    const contact = await checkContact(
      ctx,
      tx,
      existing.groupId,
      changed(merged.data.contactId, existing.contactId),
    );
    if (contact) return contact;
    const links = await checkLinks(ctx, tx, existing.groupId, {
      providerId: changed(merged.data.providerId, existing.providerId),
      medicationId: changed(merged.data.medicationId, existing.medicationId),
    });
    if (links) return links;
    if (merged.data.repeatRule && merged.data.repeatRule !== existing.repeatRule) {
      const tree = await checkRepeatInTree(tx, existing);
      if (tree) return tree;
    }

    const {
      doneAt: _doneAt,
      doneBy: _doneBy,
      eventId: _event,
      assigneeId: _assigneeId,
      ...edited
    } = merged.data;
    // A writer's edit keeps a subtask's due on or before its parent's day (clamped,
    // never refused). Not a completer's: theirs changes no due (`completionOnly`).
    const writer = isTodoWriter(role);
    const parent = writer ? await liveParentOf(tx, existing.parentId) : null;
    if (isError(parent)) return parent;
    const content = parent ? { ...edited, ...clampDue(edited, parent) } : edited;
    const reassigned =
      reassigning ||
      content.assigneeName !== existing.assigneeName ||
      content.contactId !== existing.contactId;
    // A new rule or due day moves the anchor; no rule clears all three.
    const written = await write(ctx, tx, id, {
      ...content,
      ...(reassigning ? { assigneeId: assignee } : {}),
      ...repeatColumnsFor(id, existing, content),
      ...(reassigned ? { claimed: false } : {}),
    });
    if (isError(written) || !written) return written;
    // A new day (moved, or a first one) clamps the open subtasks below; clearing it changes none.
    if (writer && content.dueOn && content.dueOn !== existing.dueOn) {
      const clamped = await clampDescendants(ctx, tx, written);
      if (clamped) return clamped;
    }
    return written;
  }, ctx);

// ---------------------------------------------------------------------------
// A step's order: its place among its siblings (`compareSiblings`), set by
// a writer as any edit is. Viewers and the easy roles are refused
// (`completionOnly`); a top-level todo keeps the date order, so moving or
// placing one writes nothing.
// ---------------------------------------------------------------------------

/** The actor may reorder steps in the group: a writer; a completer's refusal, else RBAC's. */
const orderRefusal = (ctx: ServiceContext, role: string | null | undefined) => {
  if (isTodoWriter(role)) return null;
  return isTodoCompleter(role) ? completionRefused() : rejectError(ctx.authUser);
};

/** Write a step's position, as the actor, with no calendar push (the order isn't on a calendar). */
const writePosition = async (ctx: ServiceContext, tx: Tx, id: string, position: number) => {
  const updated = await todoModel.update({
    ...ctx,
    tx,
    filter: { id: { type: "eq", value: id } },
    data: { position },
  });
  if (isError(updated) && updated.code === "baseModel:update:nothingUpdated")
    return rejectError(ctx.authUser);
  return isError(updated) ? updated : null;
};

/**
 * Move step `id` one place up or down among its live siblings
 * (`movedPositions`): it swaps with its neighbor, and the siblings are
 * numbered in the new order. Rows are written in id order, so two moves
 * under one parent never deadlock; the later one's positions win per row,
 * as two devices' do. First (up) or last (down): no change. Returns the step.
 */
export const move = (ctx: ServiceContext, id: string, direction: StepMove) =>
  withTransaction(async (tx) => {
    const seen = await todoModel.getById(id, { ...ctx, tx });
    if (isError(seen)) return seen;
    if (!seen) return notFound();
    const role = await roleIn(ctx, tx, seen.groupId);
    if (isError(role)) return role;
    const refused = orderRefusal(ctx, role);
    if (refused) return refused;
    if (!seen.parentId) return seen;

    const siblings = await todoModel.list({
      ...system(tx),
      filter: {
        groupId: { type: "eq", value: seen.groupId },
        parentId: { type: "eq", value: seen.parentId },
      },
    });
    if (isError(siblings)) return siblings;
    const writes = movedPositions(siblings.data, id, direction).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const write of writes) {
      const written = await writePosition(ctx, tx, write.id, write.position);
      if (written) return written;
    }
    return todoModel.getById(id, { ...ctx, tx });
  }, ctx);

/**
 * A device's position for a step (the upload of its move, one PATCH per
 * sibling renumbered): written as it is, last write wins per row, by a
 * writer. A top-level todo's is ignored. Returns the todo.
 */
export const place = (ctx: ServiceContext, id: string, position: unknown) =>
  withTransaction(async (tx) => {
    const parsed = z.number().int().min(1).safeParse(position);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    const existing = await lockVisible(ctx, tx, id);
    if (isError(existing)) return existing;
    if (!existing) return notFound();
    const role = await roleIn(ctx, tx, existing.groupId);
    if (isError(role)) return role;
    const refused = orderRefusal(ctx, role);
    if (refused) return refused;
    if (!existing.parentId || existing.position === parsed.data) return existing;
    const written = await writePosition(ctx, tx, id, parsed.data);
    return written ?? todoModel.getById(id, { ...ctx, tx });
  }, ctx);

/** Someone has the todo: their name, in the issues' shape, for the one refused. */
const taken = async (ctx: ServiceContext, tx: Tx, todo: Todo & { contact: EntryContact | null }) => {
  const holder = assigneeOf(todo);
  let name = holder.type === "name" ? holder.name : null;
  if (holder.type === "contact") name = todo.contact?.name ?? null;
  if (holder.type === "member") {
    const user = await userModel.getById(holder.userId, { ...ctx, tx });
    if (isError(user)) return user;
    name = user?.name ?? null;
  }
  const issues = name ? [{ path: "holder", message: name }] : [];
  return newError({ code: "todoService:taken", meta: { issues } });
};

/**
 * Lock the todo for its claim or release (null: not found). A `taking` one
 * holds the actor's membership first, for any open todo, so `takingMember`
 * after the row lock re-takes it.
 */
const lockForMember = async (ctx: ServiceContext, tx: Tx, id: string, { taking = false } = {}) => {
  const userId = ctx.authUser?.id;
  return taking && userId
    ? lockAssigning(ctx, tx, id, (todo) => (todo.doneAt ? null : userId))
    : lockVisible(ctx, tx, id);
};

/**
 * The actor taking a todo in `groupId`, held (`holdCurrentMember`) to be
 * written as its assignee. Only a present member (any role) may, never the
 * system or staff outside the group.
 */
const takingMember = async (ctx: ServiceContext, tx: Tx, groupId: string) => {
  const userId = ctx.authUser?.id;
  const held = userId ? await careGroupMemberModel.holdCurrentMember(groupId, userId, tx) : null;
  if (isError(held)) return held;
  return held ?? rejectError(ctx.authUser);
};

/**
 * Take an open todo nobody has (a saved person deleted since holds nothing):
 * any member, whatever their role. It's locked
 * first, so of two claims at once one holds and the other is refused with the
 * holder's name (`taken`). One that's already the actor's (a replay, a
 * writer's assignment, or a saved person's linked to them) is returned as it is.
 */
export const claim = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const existing = await lockForMember(ctx, tx, id, { taking: true });
    if (isError(existing)) return existing;
    if (!existing) return notFound();
    const userId = await takingMember(ctx, tx, existing.groupId);
    if (isError(userId)) return userId;
    const held = await withContact(tx, existing);
    if (isError(held)) return held;
    if (holderIdOf(held) === userId) return existing;
    if (!isUnassigned(held)) return taken(ctx, tx, held);
    if (existing.doneAt) return newError({ code: "todoService:claimDone" });
    return write(ctx, tx, id, { assigneeId: userId, assigneeName: null, contactId: null, claimed: true });
  }, ctx);

/**
 * Give back a todo the actor claimed: it's unassigned again. One that isn't
 * theirs by now, or is done (its claimer still reopens it), is returned as it
 * is; one they were assigned is refused (`notClaimed`).
 */
export const release = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const existing = await lockForMember(ctx, tx, id);
    if (isError(existing)) return existing;
    if (!existing) return notFound();
    // Only a present member (any role) may, never the system or staff outside the group.
    const userId = ctx.authUser?.id;
    const role = userId ? await careGroupMemberModel.getRole(existing.groupId, userId, { tx }) : null;
    if (isError(role)) return role;
    if (!userId || !role) return rejectError(ctx.authUser);
    if (existing.assigneeId !== userId || existing.doneAt) return existing;
    if (!isOwnTodoClaim(existing, userId)) return newError({ code: "todoService:notClaimed" });
    return write(ctx, tx, id, { assigneeId: null, claimed: false });
  }, ctx);

/**
 * Tick a todo done. The server records the actor as `done_by`; `doneAt`
 * may come from an offline device (when it was ticked), else now. Writers
 * complete any todo; a viewer only one assigned to them. Completing a done
 * todo keeps who finished it first (a replay).
 */
export const complete = (ctx: ServiceContext, id: string, { doneAt }: { doneAt?: string | null } = {}) =>
  withTransaction(async (tx) => {
    const existing = await lockAssigning(ctx, tx, id, (todo) => (todo.doneAt ? null : nextAssignee(todo)));
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    const role = await roleIn(ctx, tx, existing.groupId);
    if (isError(role)) return role;
    const may = await mayComplete(ctx, tx, role, existing);
    if (isError(may)) return may;
    if (!may) return isTodoCompleter(role) ? completionRefused() : rejectError(ctx.authUser);
    if (existing.doneAt) return existing;
    // A parent is ticked by hand once its subtasks are done, never while one is open.
    const open = await hasOpenSubtasks(tx, existing);
    if (isError(open)) return open;
    if (open) return openSubtasks();

    const now = await todoModel.transactionNow(tx);
    if (isError(now)) return now;
    // Never after the transaction's now, which the next occurrence's
    // `created_at` is: `reopen` finds the successor as the row made at or
    // after `done_at` (`laterInChain`), so this clamp keeps that true. (On
    // the device, both times come from its clock.)
    const when = tickTime(doneAt, now);
    const done = await write(ctx, tx, id, { doneAt: when.toISOString(), doneBy: actorIdOf(ctx) });
    if (isError(done)) return done;
    if (existing.parentId) {
      const rolled = await rollUp(tx, existing.parentId);
      if (rolled) return rolled;
    }
    if (!existing.repeatRule) return done;

    // A repeating todo: the next one, after the day it was ticked (the
    // device's tick time, so an offline tick and its twin agree on the day).
    const today = await recipientDay(tx, existing.recipientId, when);
    if (isError(today)) return today;
    const next = await insertNext(tx, existing, today);
    return isError(next) ? next : done;
  }, ctx);

/**
 * Reopen a done todo: clears who finished it and when. The same people as
 * `complete`. One whose member has left since is let go (`letGoIfLeft`).
 */
export const reopen = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const existing = await lockAssigning(ctx, tx, id, (todo) => (todo.doneAt ? todo.assigneeId : null));
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    const role = await roleIn(ctx, tx, existing.groupId);
    if (isError(role)) return role;
    const may = await mayComplete(ctx, tx, role, existing);
    if (isError(may)) return may;
    if (!may) return isTodoCompleter(role) ? completionRefused() : rejectError(ctx.authUser);
    if (!existing.doneAt) return existing;
    if (!existing.repeatRule) {
      // Only this todo reopens (its subtasks stay as they are); a done parent above it follows.
      const reopened = await writeOpen(ctx, tx, id);
      if (isError(reopened)) return reopened;
      return (await rollUp(tx, existing.parentId)) ?? reopened;
    }

    // A repeating todo: the next one goes when nobody has touched it (open,
    // as ticking made it, no notes, no entry linking it). Otherwise both
    // stay, and the later one carries the repeat: this one stops repeating.
    const next = await laterInChain(tx, existing);
    if (isError(next)) return next;
    const touched = next ? await isTouched(tx, next.id) : false;
    if (isError(touched)) return touched;
    if (next && isUntouchedNext(existing, next) && !touched) {
      const removed = await todoModel.remove({
        ...system(tx),
        filter: { id: { type: "eq", value: next.id } },
      });
      if (isError(removed)) return removed;
      const queued = await enqueueCalendarPush(tx, { todoId: next.id }, "todo");
      if (queued) return queued;
      return writeOpen(ctx, tx, id);
    }
    const stops = next ? { repeatRule: null, repeatStartsOn: null, repeatId: null } : {};
    return writeOpen(ctx, tx, id, stops);
  }, ctx);

/** The open row of `next`'s chain due just before it (the one an Undo reopened), if any. */
const openBeforeInChain = async (tx: Tx, next: Todo) => {
  if (!next.repeatId || next.repeatId === next.id || !next.dueOn) return null;
  const rows = await todoModel.list({
    ...system(tx),
    filter: {
      groupId: { type: "eq", value: next.groupId },
      repeatId: { type: "eq", value: next.repeatId },
      id: { type: "ne", value: next.id },
      dueOn: { type: "lt", value: next.dueOn },
      doneAt: { type: "isNull" },
    },
    orderBy: [
      { field: "dueOn", direction: "desc" },
      { field: "id", direction: "desc" },
    ],
    paginate: { limit: 1, page: 1 },
  });
  if (isError(rows)) return rows;
  return rows.data[0] ?? null;
};

/**
 * A device's Undo taking away the next occurrence its tick made (that
 * row's soft delete, flagged on the upload, B-382). `reopen`, uploaded just
 * before it, has already decided; this removes the next only when it's
 * still untouched after the reopened todo (the same test as `reopen`), so
 * a next another member edited, completed or wrote notes on meanwhile
 * stays. The same people as `reopen` (for this row and the reopened one),
 * checked before anything else. Returns the row when it stays.
 *
 * `reopenedId` is the todo the Undo reopened. A live, open claim of the
 * actor's own in the same group lets them too, as its next is unassigned:
 * then only the next made from that very todo goes, and otherwise nothing
 * changes, which is never a refusal (the reopen in the same upload stands).
 */
export const removeUndoneNext = (ctx: ServiceContext, id: string, reopenedId?: string | null) =>
  withTransaction(async (tx) => {
    const next = await lockVisible(ctx, tx, id, { includeDeleted: true });
    if (isError(next)) return next;
    if (!next) return notFound();

    // The role first, so a refused write reads as refused whatever the row's state (B-510).
    const role = await roleIn(ctx, tx, next.groupId);
    if (isError(role)) return role;
    if (!role) return rejectError(ctx.authUser);
    // The id comes from the upload: anything but a uuid names no todo.
    const named = z.uuid().safeParse(reopenedId);
    const reopened = named.success ? await todoModel.getById(named.data, system(tx)) : null;
    if (isError(reopened)) return reopened;
    const claimedId =
      reopened?.groupId === next.groupId && !reopened.doneAt && isOwnTodoClaim(reopened, ctx.authUser?.id)
        ? reopened.id
        : null;
    const may = claimedId ? true : await mayComplete(ctx, tx, role, next);
    if (isError(may)) return may;
    if (!may) return isTodoCompleter(role) ? completionRefused() : rejectError(ctx.authUser);
    if (next.deletedAt) return next;

    const before = await openBeforeInChain(tx, next);
    if (isError(before)) return before;
    if (!before?.repeatRule) return next;
    if (claimedId && before.id !== claimedId) return next;
    const mayBefore = claimedId ? true : await mayComplete(ctx, tx, role, before);
    if (isError(mayBefore)) return mayBefore;
    if (!mayBefore) return isTodoCompleter(role) ? completionRefused() : rejectError(ctx.authUser);

    const touched = await isTouched(tx, id);
    if (isError(touched)) return touched;
    if (!isUntouchedNext(before, next) || touched) return next;

    const removed = await todoModel.remove({ ...system(tx), filter: { id: { type: "eq", value: id } } });
    if (isError(removed)) return removed;
    const queued = await enqueueCalendarPush(tx, { todoId: id }, "todo");
    return queued ?? removed;
  }, ctx);

/**
 * Skip this occurrence of a repeating todo: it's soft-deleted and the next
 * one made, in one transaction. A todo that doesn't repeat (or whose rule
 * has ended) is just deleted. Writers only. Returns the next one's id, or
 * null. "Delete and stop repeating" is the ordinary `remove`.
 */
export const skip = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const existing = await lockAssigning(ctx, tx, id, nextAssignee);
    if (isError(existing)) return existing;
    if (!existing) return notFound();

    const role = await roleIn(ctx, tx, existing.groupId);
    if (isError(role)) return role;
    if (!isTodoWriter(role)) return rejectError(ctx.authUser);

    const removed = await todoModel.remove({ ...ctx, tx, filter: { id: { type: "eq", value: id } } });
    if (isError(removed)) return removed;
    const queued = await enqueueCalendarPush(tx, { todoId: id }, "todo");
    if (queued) return queued;

    const today = await recipientDay(tx, existing.recipientId, new Date());
    if (isError(today)) return today;
    const next = await insertNext(tx, existing, today);
    if (isError(next)) return next;
    return { nextId: next };
  }, ctx);

/**
 * A device bringing a later occurrence back (its PATCH of `deleted_at` to
 * null): its tick or skip remade one an Undo had taken away. A tick's is
 * already back (`complete` restores it); a skip's comes back here when the
 * chain has no other open todo, for writers. A stale one changes nothing,
 * and a todo that isn't a later occurrence is never undeleted. A tick's
 * (`fromTick`, the upload's `TICK_NEXT_METADATA`) never restores: with no
 * open row the chain was stopped since that tick, so it stays stopped and
 * null says nothing was written, for any role (B-1003). Returns the row as
 * it now is, or null.
 *
 * A deleted todo was scrubbed, so it comes back with
 * `content`, the device's columns from the upload: checked like an edit's
 * (the merged todo valid, the assignee a member). Its links are the
 * chain's, as `insertNext` makes them, and stay in the group by their
 * composite keys. The rule isn't the device's to change here.
 */
export const restoreOccurrence = (
  ctx: ServiceContext,
  id: string,
  { fromTick = false, content = {} }: { fromTick?: boolean; content?: TodoUpdateInput } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = todoUpdateZSchema.safeParse(content);
    const given = parsed.success ? parsed.data.assigneeId : null;
    const naming = (todo: Todo) => {
      if (fromTick || !todo.deletedAt || !isOccurrence(todo)) return null;
      return given === undefined ? todo.assigneeId : given;
    };
    const visible = await lockAssigning(ctx, tx, id, naming, { includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt || !visible.repeatId || visible.repeatId === id) return visible;

    const open = await todoModel.get({
      ...system(tx),
      filter: {
        groupId: { type: "eq", value: visible.groupId },
        repeatId: { type: "eq", value: visible.repeatId },
        doneAt: { type: "isNull" },
      },
    });
    if (isError(open)) return open;
    if (open) return visible;
    if (fromTick) return null;

    const role = await roleIn(ctx, tx, visible.groupId);
    if (isError(role)) return role;
    if (!isTodoWriter(role)) return rejectError(ctx.authUser);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    const { repeatRule: _rule, eventId: _eventId, ...rest } = parsed.data;
    const patch = oneAssignee(Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
    const merged = todoContentZSchema.safeParse({ ...todoContentOf(visible), ...patch });
    if (!merged.success) return invalid("todoService:invalid", merged.error);
    const assignee = await checkAssignee(tx, visible.groupId, merged.data.assigneeId);
    if (isError(assignee)) return assignee;
    const contact = await checkContact(ctx, tx, visible.groupId, merged.data.contactId, { kept: true });
    if (contact) return contact;
    const { assigneeId: _assigneeId, ...columns } = patch;
    const restored = await todoModel.restore(id, { ...columns, assigneeId: assignee, claimed: false }, tx);
    if (isError(restored)) return restored;
    if (!restored) return visible;
    return (await enqueueCalendarPush(tx, { todoId: id }, "todo")) ?? restored;
  }, ctx);

/**
 * A repeating todo's later occurrence: its chain is another todo's. Its
 * restore is `restoreOccurrence`, every other todo's `restoreOwn`.
 */
export const isOccurrence = (todo: Pick<Todo, "id" | "repeatId">) =>
  !!todo.repeatId && todo.repeatId !== todo.id;

/**
 * A restored todo's links, as the device kept them: each in the group,
 * deleted or not (a provider deleted since stays linked, greyed).
 */
const checkKeptLinks = async (ctx: ServiceContext, tx: Tx, groupId: string, links: Links) => {
  const seen = { ...ctx, tx, includeDeleted: true };
  if (links.providerId) {
    const provider = await providerModel.getById(links.providerId, seen);
    if (isError(provider)) return provider;
    if (provider?.groupId !== groupId) return badLink("providerId");
  }
  if (links.medicationId) {
    const medication = await medicationModel.getById(links.medicationId, seen);
    if (isError(medication)) return medication;
    if (medication?.groupId !== groupId) return badLink("medicationId");
  }
  return null;
};

/**
 * Undo of one's own todo delete (a device's PATCH clearing `deleted_at`):
 * the same row comes back, its id, author, creation time, tags and entry
 * links (a soft delete keeps them), with `content`, the columns the device
 * kept because the delete scrubbed them here (title, assignee name, links).
 * Only the member who deleted it, while they may still delete it
 * (`restoreOwnDelete`, in SQL), and only under a live parent (a subtask
 * whose parent stays deleted stays deleted with it). The merged todo must be
 * valid and the links in the group. A member assigned is the stored one, never the
 * device's: one who has left since isn't refused, the open todo is let go
 * (`letGoIfLeft`); a done one stays theirs until it's reopened. Its parent then
 * follows the children it has again (the rollup: a done parent reopens for
 * an open subtask). Null, with nothing written, when it isn't theirs to
 * bring back. Its notes come back after it, as an ordinary `note_update`.
 * A repeating todo's later occurrence is `restoreOccurrence`'s.
 */
export const restoreOwn = (ctx: ServiceContext, id: string, content: TodoUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = todoUpdateZSchema.safeParse(content);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    // Whom it comes back to; a done one isn't let go, so holds nobody.
    const naming = (todo: Todo) =>
      todo.deletedAt && !todo.doneAt && todo.updatedBy === ctx.authUser?.id ? todo.assigneeId : null;
    const visible = await lockAssigning(ctx, tx, id, naming, { includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt || visible.updatedBy !== ctx.authUser?.id) return null;
    if (visible.parentId) {
      const parent = await liveParentOf(tx, visible.parentId);
      if (isError(parent)) return parent;
      if (!parent) return null;
    }

    // Only the scrubbed columns come back from the device; the rest stay as stored.
    const { title, assigneeName, providerId, medicationId } = parsed.data;
    const given = { title, assigneeName, providerId, medicationId };
    const patch = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
    const merged = todoContentZSchema.safeParse({ ...todoContentOf(visible), ...patch });
    if (!merged.success) return invalid("todoService:invalid", merged.error);
    const links = await checkKeptLinks(ctx, tx, visible.groupId, {
      providerId: merged.data.providerId,
      medicationId: merged.data.medicationId,
    });
    if (links) return links;

    const restored = await todoModel.restoreOwnDelete(
      id,
      {
        title: merged.data.title,
        assigneeName: merged.data.assigneeName ?? null,
        providerId: merged.data.providerId ?? null,
        medicationId: merged.data.medicationId ?? null,
      },
      { ...ctx, tx },
    );
    if (isError(restored) || !restored) return restored;
    const queued = await enqueueCalendarPush(tx, { todoId: id }, "todo");
    if (queued) return queued;
    const kept = await letGoIfLeft(tx, restored);
    if (isError(kept)) return kept;
    return (await rollUp(tx, restored.parentId)) ?? kept;
  }, ctx);

/**
 * A device's copy of a later occurrence (PowerSync's upload of the row its
 * tick or skip made, with the id `nextTodoId` gives). When the server has
 * the row (it made it on the tick), the upload is satisfied as it is,
 * whatever the uploader's role: it changes nothing. When the chain already
 * has another open todo (two devices ticked it on different days), it's a
 * stale twin: nothing is written. Otherwise it's a skip the device made: a
 * writer's create. A tick's twin (`fromTick`, the upload's
 * `TICK_NEXT_METADATA`) never creates: the tick made its row here, so with
 * none it's a stale tick's, and a chain stopped since stays stopped (B-387).
 * Says whether it created (`Upserted`), or null when nothing was written.
 */
export const upsertOccurrence = (
  ctx: ServiceContext,
  input: TodoOccurrenceInput,
  { fromTick = false }: { fromTick?: boolean } = {},
) =>
  withTransaction(async (tx) => {
    const parsed = todoOccurrenceZSchema.safeParse(input);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    const { id, groupId, recipientId, repeatStartsOn, repeatId, eventId: _eventId, ...content } = parsed.data;
    if (!content.dueOn || id !== nextTodoId(repeatId, content.dueOn))
      return newError({ code: "todoService:notAnOccurrence" });

    return createIfAbsent({
      ctx,
      tx,
      getById: todoModel.getById,
      id,
      create: async () => {
        const role = await roleIn(ctx, tx, groupId);
        if (isError(role)) return role;
        if (!role) return rejectError(ctx.authUser);
        if (fromTick) return WROTE_NOTHING;
        const open = await todoModel.get({
          ...system(tx),
          filter: {
            groupId: { type: "eq", value: groupId },
            repeatId: { type: "eq", value: repeatId },
            doneAt: { type: "isNull" },
          },
        });
        if (isError(open)) return open;
        if (open) return WROTE_NOTHING;

        if (!isTodoWriter(role)) return rejectError(ctx.authUser);
        const recipient = await resolveRecipient(ctx, tx, groupId, recipientId);
        if (isError(recipient)) return recipient;
        const assignee = await checkAssignee(tx, groupId, content.assigneeId);
        if (isError(assignee)) return assignee;
        const contact = await checkContact(ctx, tx, groupId, content.contactId, { kept: true });
        if (contact) return contact;
        // Links are carried from the chain as they are (a provider deleted
        // since stays linked, greyed), so they aren't checked again.
        const created = await todoModel.create({
          ...ctx,
          tx,
          data: {
            ...content,
            assigneeId: assignee,
            id,
            groupId,
            recipientId: recipient.id,
            repeatStartsOn,
            repeatId,
          },
        });
        if (isError(created)) return created;
        if (!created) return WROTE_NOTHING;
        return (await enqueueCalendarPush(tx, { todoId: id }, "todo")) ?? created;
      },
      immutable: (visible) => (visible.groupId !== groupId ? immutable() : undefined),
    });
  }, ctx);

/**
 * Create the todo with this id if there is none: what PowerSync's upload
 * queue sends for a row a device created. A replay changes nothing (only a
 * PATCH edits), whatever the actor's role now (a viewer's device replaying
 * the create included), so it never reverts a newer edit. The group and
 * recipient never change, and an id the actor can't see is refused without
 * saying whether it exists. Says whether it created (`Upserted`).
 */
export const upsert = (ctx: ServiceContext, input: TodoUpsertInput) =>
  withTransaction(async (tx) => {
    const parsed = todoUpsertZSchema.safeParse(input);
    if (!parsed.success) return invalid("todoService:invalid", parsed.error);
    const { id, groupId, recipientId } = parsed.data;

    return createIfAbsent({
      ctx,
      tx,
      getById: todoModel.getById,
      id,
      create: () => create({ ...ctx, tx }, input),
      immutable: (visible) =>
        visible.groupId !== groupId || (recipientId !== undefined && visible.recipientId !== recipientId)
          ? immutable()
          : undefined,
    });
  }, ctx);

/**
 * Soft delete (a mistake, a cancelled errand). Writers only. Its live
 * subtasks, all levels, go with it in the same statement; then its parent
 * follows the children it has left (the rollup).
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const existing = await todoModel.getById(id, { ...ctx, tx });
    if (isError(existing)) return existing;
    if (!existing) return notFound();
    const descendants = await liveDescendantsOf(tx, existing.groupId, [id]);
    if (isError(descendants)) return descendants;

    const ids = [...descendants, id];
    const res = await todoModel.remove({ ...ctx, tx, filter: { id: { type: "inArray", value: ids } } });
    if (isError(res) && res.code === "baseModel:remove:nothingRemoved") return rejectError(ctx.authUser);
    if (isError(res)) return res;
    for (const todoId of res.ids) {
      const queued = await enqueueCalendarPush(tx, { todoId }, "todo");
      if (queued) return queued;
    }
    return (await rollUp(tx, existing.parentId)) ?? res;
  }, ctx);

/** `remove` for many of a group's todos at once, in a few statements, their subtasks too: all of them or none. */
export const removeMany = (ctx: ServiceContext, groupId: string, ids: readonly string[]) =>
  withTransaction(async (tx) => {
    const asked = await todoModel.list({
      ...ctx,
      tx,
      filter: { groupId: { type: "eq", value: groupId }, id: { type: "inArray", value: [...ids] } },
    });
    if (isError(asked)) return asked;
    const descendants = await liveDescendantsOf(tx, groupId, ids);
    if (isError(descendants)) return descendants;

    const all = new Set([...descendants, ...ids]);
    const res = await removeAll(todoModel, { ...ctx, tx }, groupId, [...all]);
    if (isError(res)) return res;
    const queued = await enqueueCalendarPush(tx, { todoIds: res.ids }, "todo");
    if (queued) return queued;
    for (const parentId of new Set(asked.data.map((todo) => todo.parentId))) {
      if (!parentId || all.has(parentId)) continue;
      const failed = await rollUp(tx, parentId);
      if (failed) return failed;
    }
    return res;
  }, ctx);

/**
 * A member is leaving `groupId` (removed, or leaving): their open todos
 * there keep their name as a typed-in assignee (`assignee_id` null,
 * `assignee_name` their display name now), so the group still knows who
 * had them and can reassign. One they claimed is unassigned again, with no
 * name. Done and deleted todos are left alone until they come back open
 * (`letGoIfLeft`). Runs as the system, inside the caller's transaction.
 */
export const releaseAssignee = async (tx: Tx, groupId: string, userId: string) => {
  const changed = await letGo(tx, { groupId, userId });
  return isError(changed) ? changed : { count: changed.length };
};
