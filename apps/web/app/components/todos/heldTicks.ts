import type { SyncDb } from "~/lib/sync";
import type { TodoRow } from "~/lib/todos/todos.sync";
import type { TodoTicked } from "~/lib/todos/todoUndo";

import { readRows } from "~/lib/timeline/timeline.sync";
import { todoQuery, toTodo } from "~/lib/todos/todos.sync";

/** A todo a control ticked, and when its tick was written (epoch ms, this device's clock). */
export type HeldTick = TodoTicked & { at: number };

/**
 * The ticks still as they were made: the todo is live, done, by this member,
 * and no later than the tick. One undone since (from its toast, another
 * control, another device) is open, and one ticked again since is someone
 * else's or later. Read from the todos themselves, not the recent-actions
 * store, which forgets a tick after 30 minutes. "No later", not "the same
 * time": the server moves a fast clock's `done_at` back to its own now.
 */
export async function stillTicked(db: SyncDb, ticks: readonly HeldTick[]): Promise<HeldTick[]> {
  const rows = await Promise.all(ticks.map((t) => readRows<TodoRow>(db, todoQuery(t.todoId))));
  return ticks.filter((tick, i) => {
    const row = rows[i]?.[0];
    const todo = row && toTodo(row);
    if (!todo?.doneAt || todo.deletedAt) return false;
    return todo.doneBy === db.userId && Date.parse(todo.doneAt) <= tick.at;
  });
}
