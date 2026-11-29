import type { TodoTicked } from "~/lib/todos/todoUndo";
import type { UndoOutcome } from "~/lib/app-shell/recentActions";

import { useCallback, useState } from "react";
import { recordAction } from "~/lib/app-shell/recentActions";
import { todoUndoLabel } from "~/lib/todos/todoUndo";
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

/** Ticks join one recent action while its toast is up. */
const TICK_JOIN = "todo-tick";
const TOAST_DATA = { "data-todo-undo-toast": "" } as const;

/**
 * Record a tick in the recent-actions store: its toast "Done: Call the
 * pharmacy · Undo"; a tick while that toast is up joins it ("Done: 3
 * to-dos"), its Undo reopening them all. A toast closed while it's still the
 * entry's own (its x, its time up) ends the joining, so the next tick starts
 * afresh.
 */
function recordTick(groupId: string, tick: TodoTicked) {
  const fields = (ticks: readonly TodoTicked[]) => ({
    label: todoUndoLabel(ticks),
    data: ticks,
    undo: () => reopenTicks(ticks),
  });
  recordAction<readonly TodoTicked[]>({
    groupId,
    ...fields([tick]),
    toastData: TOAST_DATA,
    join: {
      key: TICK_JOIN,
      merge: (previous) => fields([...(previous.data ?? []).filter((t) => t.todoId !== tick.todoId), tick]),
    },
  });
}

/**
 * Ticking todos done and reopening them: the one path for every todo tick
 * (the list, the page, Upcoming, the easy card, `LinkedTodos`). Local
 * writes, so they work offline. Each tick offers Undo in the shared toast
 * for about 20 s; ticks close together share one toast whose Undo reopens
 * them all (`lib/app-shell/recentActions.ts`). Each control has its own, so `busy`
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
        if (result.ok) recordTick(groupId, { todoId: todo.id, title: todo.title });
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
 * Undo ticks: reopens the todos, newest first. A reopen that fails leaves
 * the todos still done to retry (the store's toast offers Undo again).
 */
async function reopenTicks(ticks: readonly TodoTicked[]): Promise<UndoOutcome<readonly TodoTicked[]>> {
  const failed: TodoTicked[] = [];
  let error = WRITE_FAILED;
  for (const tick of [...ticks].reverse()) {
    const result = await caught(() => reopenTodo(getSync(), tick.todoId));
    if (!result.ok) {
      failed.unshift(tick);
      error = result.error;
    }
  }
  if (!failed.length) return { ok: true };
  return {
    ok: false,
    error,
    retry: { label: todoUndoLabel(failed), data: failed, undo: () => reopenTicks(failed) },
  };
}
