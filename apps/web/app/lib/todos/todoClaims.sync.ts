import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";

import {
  holderIdOf,
  isOwnTodoClaim,
  isUnassigned,
  TODO_CLAIM_METADATA,
  TODO_RELEASE_METADATA,
} from "@caretook/data/domain";
import { and, eq } from "drizzle-orm";
import { refuse } from "../core/api";
import { careGroupMembers } from "../sync/schema";
import { forbidden, nowTimestamp } from "../timeline/timeline.sync";
import { liveTodoIn, todoMissing, updateTodoRow } from "./todos.sync";

// Taking an open todo yourself, and giving it back, on this device: any
// member may, writer or not. Each is one update flagged for the upload
// (`TODO_CLAIM_METADATA`, `TODO_RELEASE_METADATA`), where todoService decides
// it again and reads none of the columns: the first claim to reach the server
// wins. The refusals say what the server's say.

const taken = refuse("Someone else already has this");
const claimDone = refuse("This todo is already done");
const notClaimed = refuse("You can only take yourself off a todo you took yourself");

/**
 * Take an open todo nobody has. What decides is read in the write, so two
 * quick taps make one claim. Already this member's (a claim, or a writer's
 * assignment, or a saved person's linked to them): nothing changes.
 */
export const claimTodo = (db: SyncDb, id: string): Promise<CreateResult> =>
  db.drizzle.transaction(async (tx): Promise<CreateResult> => {
    const todo = await liveTodoIn(tx, id);
    if (!todo) return todoMissing;
    const [member] = await tx
      .select({ id: careGroupMembers.id })
      .from(careGroupMembers)
      .where(and(eq(careGroupMembers.groupId, todo.groupId), eq(careGroupMembers.userId, db.userId)));
    if (!member) return forbidden as Refusal;
    if (holderIdOf(todo) === db.userId) return { ok: true, id };
    if (!isUnassigned(todo)) return taken;
    if (todo.doneAt) return claimDone;
    await updateTodoRow(
      tx,
      id,
      {
        assigneeId: db.userId,
        assigneeName: null,
        contactId: null,
        claimed: 1,
        updatedAt: nowTimestamp(),
        updatedBy: db.userId,
      },
      TODO_CLAIM_METADATA,
    );
    return { ok: true, id };
  });

/**
 * Give back a todo this member claimed: nobody has it again. One that's gone,
 * done or not theirs by now is fine and stays as it is; one a writer gave them
 * is refused.
 */
export const releaseTodo = (db: SyncDb, id: string): Promise<ActionResult> =>
  db.drizzle.transaction(async (tx): Promise<ActionResult> => {
    const todo = await liveTodoIn(tx, id);
    if (!todo || todo.assigneeId !== db.userId || todo.doneAt) return { ok: true };
    if (!isOwnTodoClaim(todo, db.userId)) return notClaimed;
    await updateTodoRow(
      tx,
      id,
      { assigneeId: null, claimed: 0, updatedAt: nowTimestamp(), updatedBy: db.userId },
      TODO_RELEASE_METADATA,
    );
    return { ok: true };
  });
