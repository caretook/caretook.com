import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** How long after the last tick the ticked rows keep their places. */
export const TICK_HOLD_MS = 500;

/**
 * The Todos tab's open and done rows, held still while someone ticks down the
 * list (B-1981): from a tick until `TICK_HOLD_MS` after the last one, `open`
 * and `done` stay the rows they were, so the lists built from them keep every
 * row's place and the next click lands on the row it was aimed at; then the
 * ticked rows move together. `asNow` puts each held row's current self in its
 * place (ticked, or reopened). `holdFor` runs a tick's or untick's write,
 * which is never delayed; an untick alone holds nothing.
 */
export function useHeldRows(groupId: string, liveOpen: LocalTodo[], liveDone: LocalTodo[]) {
  const [kept, setKept] = useState<{ groupId: string; open: LocalTodo[]; done: LocalTodo[] } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Another group's list is never held by this one's tick.
  const held = kept?.groupId === groupId ? kept : null;

  const holdFor = useCallback(
    async (done: boolean, write: () => Promise<unknown>) => {
      window.clearTimeout(timer.current);
      if (done) setKept(held ?? { groupId, open: liveOpen, done: liveDone });
      try {
        await write();
      } finally {
        // From the write's end, so a slow one's rows don't move before it shows.
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setKept(null), TICK_HOLD_MS);
      }
    },
    [groupId, held, liveOpen, liveDone],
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

  return { open: held?.open ?? liveOpen, done: held?.done ?? liveDone, asNow, holdFor };
}
