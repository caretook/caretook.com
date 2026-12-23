import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { TodoRow } from "./todos.sync";

import { undoAddAndAssign } from "../providers/assignees.sync";
import { readRows } from "../timeline/timeline.sync";
import { todoQuery, updateTodo } from "./todos.sync";

/**
 * Undo saving a new person with a todo of theirs: the todo is nobody's again,
 * unless it was given to someone else since, and the person goes
 * (`undoAddAndAssign`).
 */
export const undoTodoPerson = (
  db: SyncDb,
  todoId: string,
  person: { id: string; name: string },
): Promise<ActionResult> =>
  undoAddAndAssign(db, person, async () => {
    const [row] = await readRows<TodoRow>(db, todoQuery(todoId));
    if (!row || row.deleted_at || row.contact_id !== person.id) return { ok: true };
    // Asked again in the write itself: a reassignment may sync in between.
    return updateTodo(db, todoId, { contactId: null, whileContactId: person.id });
  });
