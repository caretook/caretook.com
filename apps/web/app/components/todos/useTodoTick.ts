import type { TodoTicked, TodoUndo } from "~/lib/todos/todoUndo";

import { useCallback, useState } from "react";
import { dismissToast, toast } from "~/components/ui";
import { clearTodoUndo, offerTodoUndo, TODO_UNDO_MS, todoUndoLabel } from "~/lib/todos/todoUndo";
import { getSync } from "~/lib/sync";
import { completeTodo, reopenTodo } from "~/lib/todos/todos.sync";

const WRITE_FAILED = "Couldn't save that. Try again.";

/** A local write that throws (B-527) is a failed result, so every caller can show it. */
async function caught<T extends { ok: boolean }>(write: () => Promise<T>) {
  try {
    return await write();
  } catch (e) {
    console.error("Couldn't save the todo", e);
    return { ok: false as const, error: WRITE_FAILED };
  }
}

/** The toast showing the live Undo; the next tick replaces it. */
let undoToastId: string | null = null;

/**
 * Show (or replace) the Undo toast for an offer: "Done: Call the pharmacy ·
 * Undo", "Done: 3 to-dos · Undo". A toast that goes while it's still the live
 * one (its x, its time up) ends the offer, so the next tick starts afresh; one
 * replaced by the next tick, or whose Undo was used, leaves the offer alone.
 */
function showUndoToast(offer: TodoUndo, message = todoUndoLabel(offer.ticks)) {
  const replaced = undoToastId;
  undoToastId = null;
  if (replaced) dismissToast(replaced);
  const id = toast({
    message,
    timeout: TODO_UNDO_MS,
    data: { "data-todo-undo-toast": "" },
    undo: () => void undoTodoTicks(offer),
    onClose: () => {
      if (undoToastId !== id) return;
      undoToastId = null;
      clearTodoUndo(offer.key);
    },
  });
  undoToastId = id;
}

/**
 * Ticking todos done and reopening them: the one path for every todo tick
 * (the list, the page, Upcoming, the easy card, `LinkedTodos`). Local
 * writes, so they work offline. Each tick offers Undo in the shared toast
 * for about 10 s; ticks close together share one toast whose Undo reopens
 * them all (`lib/todos/todoUndo.ts`). Each control has its own, so `busy`
 * and `error` are its own.
 */
export function useTodoTick(groupId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (write: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await caught(write);
      if (!result.ok) setError(result.error);
      return result.ok;
    } finally {
      setBusy(false);
    }
  }, []);

  const complete = useCallback(
    (todo: { id: string; title: string }) =>
      run(async () => {
        const result = await completeTodo(getSync(), todo.id);
        if (result.ok) showUndoToast(offerTodoUndo(groupId, { todoId: todo.id, title: todo.title }));
        return result;
      }),
    [groupId, run],
  );

  const reopen = useCallback(
    (todo: { id: string }) =>
      run(async () => {
        const result = await reopenTodo(getSync(), todo.id);
        return result;
      }),
    [run],
  );

  return { complete, reopen, busy, error };
}

/**
 * Undo an offer: reopens its todos, newest first, and ends the offer. A
 * reopen that fails says so in a toast that offers Undo again for the
 * todos still done.
 */
export async function undoTodoTicks(offer: TodoUndo) {
  clearTodoUndo(offer.key);
  undoToastId = null;
  const failed: TodoTicked[] = [];
  let error = WRITE_FAILED;
  for (const tick of [...offer.ticks].reverse()) {
    const result = await caught(() => reopenTodo(getSync(), tick.todoId));
    if (!result.ok) {
      failed.unshift(tick);
      error = result.error;
    }
  }
  if (failed.length) showUndoToast({ ...offer, ticks: failed }, error);
}
