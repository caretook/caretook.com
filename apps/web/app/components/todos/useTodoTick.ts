import type { TodoTicked } from "~/lib/todos/todoUndo";
import type { ToastAction } from "~/components/ui/toastQueue";
import type { UndoOutcome } from "~/lib/app-shell/recentActions";
import type { ParentReady } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { useCallback, useState } from "react";
import { recordAction } from "~/lib/app-shell/recentActions";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { todoUndoLabel } from "~/lib/todos/todoUndo";
import { getSync } from "~/lib/sync";
import { completeTodo, reopenTodo } from "~/lib/todos/todos.sync";

const writeFailed = () => textOf(todoText)("writeFailed");

/** A local write that throws (B-527) is a failed result, so every caller can show it. */
async function caught<T extends { ok: boolean }>(write: () => Promise<T>) {
  try {
    return await write();
  } catch (e) {
    console.error("Couldn't save the todo", e);
    return { ok: false as const, error: writeFailed() };
  }
}

/** Ticks join one recent action while its toast is up. */
const TICK_JOIN = "todo-tick";
const TOAST_DATA = { "data-todo-undo-toast": "" } as const;

/** What a tick's toast offers for the parent it left ready: "Mark “Pack the bag” done too?" and Mark done. */
type ParentOffer = { prompt: string; action: ToastAction };

/**
 * Record a tick in the recent-actions store: its toast "Done: Call the
 * pharmacy · Undo"; a tick while that toast is up joins it ("Done: 3
 * to-dos"), its Undo reopening them all. A toast closed while it's still the
 * entry's own (its x, its time up) ends the joining, so the next tick starts
 * afresh. `own`: a tick of its own, joining nothing (a parent's Mark done
 * from a toast). `offer`: the parent the tick left ready.
 */
function recordTick(
  groupId: string,
  tick: TodoTicked,
  { own = false, offer }: { own?: boolean; offer?: ParentOffer },
) {
  const fields = (ticks: readonly TodoTicked[]) => ({
    label: todoUndoLabel(ticks, activeWords()),
    data: ticks,
    undo: () => reopenTicks(ticks),
  });
  recordAction<readonly TodoTicked[]>({
    groupId,
    ...fields([tick]),
    toastData: TOAST_DATA,
    ...offer,
    join: own
      ? undefined
      : {
          key: TICK_JOIN,
          merge: (previous) =>
            fields([...(previous.data ?? []).filter((t) => t.todoId !== tick.todoId), tick]),
        },
  });
}

/**
 * Ticking todos done and reopening them: the one path for every todo tick
 * (the list, the page, Upcoming, the easy card, `LinkedTodos`). Local
 * writes, so they work offline. Each tick offers Undo in the shared toast
 * for about 20 s; ticks close together share one toast whose Undo reopens
 * them all (`lib/app-shell/recentActions.ts`). A subtask's tick that left
 * its parent ready (`parentReady`: every live subtask done, and this member
 * may tick it) asks "Mark “…” done too?": its Mark done ticks the parent
 * through this same complete, as an action of its own, while the toast's
 * Undo reopens the subtask. Each control has its own, so `busy` and `error`
 * are its own.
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
    (todo: { id: string; title: string }) => {
      const tick = (target: { id: string; title: string }, own: boolean): Promise<boolean> =>
        run(async () => {
          const result = await completeTodo(getSync(), target.id);
          if (result.ok) {
            const ready = result.parentReady;
            recordTick(
              groupId,
              { todoId: target.id, title: target.title },
              { own, offer: ready ? offerFor(ready, () => void tick(ready, true)) : undefined },
            );
          }
          return result;
        });
      return tick(todo, false);
    },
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

const offerFor = (parent: ParentReady, markDone: () => void): ParentOffer => ({
  prompt: textOf(todoText)("tick.parentReady", { title: parent.title }),
  action: { label: textOf(todoText)("tick.markDone"), onAction: markDone },
});

/**
 * Undo ticks: reopens the todos, newest first. A reopen that fails leaves
 * the todos still done to retry (the store's toast offers Undo again).
 */
async function reopenTicks(ticks: readonly TodoTicked[]): Promise<UndoOutcome<readonly TodoTicked[]>> {
  const failed: TodoTicked[] = [];
  let error: string = writeFailed();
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
    retry: { label: todoUndoLabel(failed, activeWords()), data: failed, undo: () => reopenTicks(failed) },
  };
}
