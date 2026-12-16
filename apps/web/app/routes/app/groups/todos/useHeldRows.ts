import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { useCallback, useMemo } from "react";
import { LEAVE_MS, TICK_HOLD_MS, useHold } from "~/lib/core/useHold";

/**
 * The Todos tab's open and done rows, held still (`useHold`) while someone ticks down the
 * list (B-1981): from a tick until `TICK_HOLD_MS` after the last one, `open`
 * and `done` stay the rows they were, so the lists built from them keep every
 * row's place and the next click lands on the row it was aimed at; then the
 * ticked rows move together. `asNow` puts each held row's current self in its
 * place (ticked, or reopened). `holdFor` runs a tick's or untick's write,
 * which is never delayed; an untick alone holds nothing. `leaving`: the hold's
 * last moment, when the ticked rows animate out (`TodoSections`).
 */
export function useHeldRows(groupId: string, liveOpen: LocalTodo[], liveDone: LocalTodo[]) {
  const live = useMemo(() => ({ open: liveOpen, done: liveDone }), [liveOpen, liveDone]);
  const {
    held,
    leaving,
    holdFor: hold,
  } = useHold(groupId, live, { holdMs: TICK_HOLD_MS, leaveMs: LEAVE_MS });
  const holdFor = useCallback(
    (done: boolean, write: () => Promise<unknown>) => hold(write, { keep: done }),
    [hold],
  );

  // The two queries answer apart: a row in both is done, one in neither is shown as it was.
  const current = useMemo(
    () => (held ? new Map([...liveOpen, ...liveDone].map((t) => [t.id, t])) : null),
    [held, liveOpen, liveDone],
  );
  const asNow = useCallback(
    <N extends TodoTreeNode<LocalTodo>>(trees: N[]): N[] => {
      if (!current) return trees;
      const shown = <T extends TodoTreeNode<LocalTodo>>(node: T): T => ({
        ...node,
        todo: current.get(node.todo.id) ?? node.todo,
        children: node.children.map(shown),
      });
      return trees.map(shown);
    },
    [current],
  );

  return { open: held?.open ?? liveOpen, done: held?.done ?? liveDone, asNow, holdFor, leaving };
}
