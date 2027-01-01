import type { TodoTicked } from "~/lib/todos/todoUndo";
import type { ToastAction } from "~/components/ui/toastQueue";
import type { UndoOutcome } from "~/lib/app-shell/recentActions";
import type { ParentReady } from "~/lib/todos/todos.sync";
import type { HeldTick } from "./heldTicks";

import { todos as todoText } from "@caretook/data/i18n";
import { useCallback, useRef, useState } from "react";
import { amendAction, dropAction, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { feltTick } from "~/lib/core/savedTap";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { todoUndoLabel } from "~/lib/todos/todoUndo";
import { getSync } from "~/lib/sync";
import { completeTodo, openTodoIds, reopenTodo } from "~/lib/todos/todos.sync";
import { stillTicked } from "./heldTicks";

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

/** What a recent action for `ticks` says, holds and undoes. */
const fields = (ticks: readonly TodoTicked[]) => ({
  label: todoUndoLabel(ticks, activeWords()),
  data: ticks,
  undo: () => reopenTicks(ticks),
});

/**
 * Record a tick in the recent-actions store: its toast "Done: Call the
 * pharmacy · Undo"; a tick while that toast is up joins it ("Done: 3
 * to-dos"), its Undo reopening them all. A toast closed while it's still the
 * entry's own (its x, its time up) ends the joining, so the next tick starts
 * afresh. `ticks`: every todo the tick ticked (a parent's open subtasks, then
 * the parent), all in the one action. `own`: a tick of its own, joining
 * nothing (a parent's Mark done from a toast). `offer`: the parent the tick
 * left ready.
 */
function recordTick(
  groupId: string,
  ticks: readonly TodoTicked[],
  { own = false, offer }: { own?: boolean; offer?: ParentOffer },
) {
  const ids = new Set(ticks.map((t) => t.todoId));
  recordAction<readonly TodoTicked[]>({
    groupId,
    ...fields(ticks),
    toastData: TOAST_DATA,
    ...offer,
    join: own
      ? undefined
      : {
          key: TICK_JOIN,
          merge: (previous) => fields([...(previous.data ?? []).filter((t) => !ids.has(t.todoId)), ...ticks]),
        },
  });
}

const isTicks = (data: unknown): data is readonly TodoTicked[] =>
  Array.isArray(data) &&
  data.length > 0 &&
  data.every((t: unknown) => typeof t === "object" && t !== null && "todoId" in t);

/**
 * Take the ticked todos that are open again (one reopened, and the parents
 * that reopened with it) out of their actions: the toast counts, and its
 * Undo reopens, only those still done. An action with none left goes, its
 * toast with it.
 */
async function forgetReopened(groupId: string) {
  const ticked = recentActions(groupId).flatMap((a) => (isTicks(a.data) ? a.data : []));
  if (!ticked.length) return;
  const open = new Set(
    await openTodoIds(
      getSync(),
      ticked.map((t) => t.todoId),
    ),
  );
  for (const { id, data } of recentActions(groupId)) {
    if (!isTicks(data)) continue;
    const left = data.filter((t) => !open.has(t.todoId));
    if (!left.length) dropAction(id);
    else if (left.length < data.length) amendAction(id, fields(left));
  }
}

/**
 * Ticking todos done and reopening them: the one path for every todo tick
 * (the list, the page, Upcoming, the easy card, `LinkedTodos`). Local
 * writes, so they work offline. Each tick offers Undo in the shared toast
 * for about 20 s; ticks close together share one toast whose Undo reopens
 * them all (`lib/app-shell/recentActions.ts`). A parent's tick ticks its
 * open subtasks too (`completeTodo`): one action, its toast counting them
 * all, its Undo reopening the parent first. A subtask's tick that left
 * its parent ready (`parentReady`: every live subtask done, and this member
 * may tick it) asks "Mark “…” done too?": its Mark done ticks the parent
 * through this same complete, as an action of its own, while the toast's
 * Undo reopens the subtask. Reopening a todo a toast counts takes it out
 * (`forgetReopened`). Reopening, from the same control, a todo it ticked
 * is that tick's Undo (B-2471): the steps it ticked reopen with it, not just
 * the todo, so nobody has to catch the toast. Only while they are still that
 * tick's (`stillTicked`, B-2499): the todo undone and ticked again elsewhere
 * reopens alone. A reopen that fails keeps its ticks, so the todo's next one
 * reopens the steps left too. Each control has its own, so
 * `busy`, `error` and what it ticked are its own.
 */
export function useTodoTick(groupId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What each of this control's ticks ticked, by the todo pressed: its reopen undoes them all.
  // `failed`: a reopen of them didn't reopen them all.
  const ticked = useRef(new Map<string, { ticks: readonly HeldTick[]; failed?: boolean }>());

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
          // Already done (ticked elsewhere): nothing of this member's to undo.
          if (result.ok && result.ticked.length) {
            feltTick();
            const ready = result.parentReady;
            const at = Date.now();
            const ticks = result.ticked.map((t) => ({ todoId: t.id, title: t.title, at }));
            // Steps a failed reopen left done are still to reopen with it.
            const before = ticked.current.get(target.id);
            const ids = new Set(ticks.map((t) => t.todoId));
            const left = before?.failed ? before.ticks.filter((t) => !ids.has(t.todoId)) : [];
            ticked.current.set(target.id, { ticks: [...left, ...ticks] });
            recordTick(groupId, ticks, {
              own,
              offer: ready ? offerFor(ready, () => void tick(ready, true)) : undefined,
            });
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
        const own = ticked.current.get(todo.id);
        const held = own ? await stillTicked(getSync(), own.ticks) : [];
        const undoes = held.some((t) => t.todoId === todo.id);
        const result = undoes ? await reopenTicks(held) : await reopenTodo(getSync(), todo.id);
        if (result.ok) feltTick();
        // Unless it was ticked again meanwhile.
        if (own && ticked.current.get(todo.id) === own) {
          if (result.ok) ticked.current.delete(todo.id);
          else if (undoes) ticked.current.set(todo.id, { ...own, failed: true });
        }
        // After a failure too: some may have reopened. What reopened has, whatever comes of this: a
        // failed read only leaves it counted.
        await forgetReopened(groupId).catch((e: unknown) =>
          console.error("Couldn't update the tick's Undo", e),
        );
        return result.ok ? result : { ok: false as const, error: result.error };
      }),
    [groupId, run],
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
