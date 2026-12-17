import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LEAVE_MS, TICK_HOLD_MS, useHold } from "~/lib/core/useHold";

const NONE: ReadonlySet<string> = new Set();

/** How long a ticked tree grows into a Done list once it has folded out of the open one (`arriving`). */
export const ARRIVE_MS = 350;

/**
 * How a ticked todo leaves a list of open todos (B-2427), one way for every
 * such list (Upcoming, easy mode's My todos, a provider's or medication's
 * todos, an entry's; the Todos tab's `useHeldRows` is its twin): from a tick
 * until `TICK_HOLD_MS` after its write, `shown` stays what `live` was, with
 * each ticked todo shown done (`asTicked`) where it was, so its tick draws in
 * and runs down its steps; then `leaving` (`LEAVE_MS`) while it folds away
 * (`data-todos-leaving` on the list, `data-ticked-out` on what folds; app.css);
 * then `live`. `hold` runs the tick's write; an untick holds nothing, and once
 * it lands its todo and its parent (a done parent reopens with a step) are no
 * longer shown done. A tick that fails is never shown done. A list that keeps
 * its done todos below (an entry's Done) marks `arriving` for `ARRIVE_MS` once
 * the fold ends: the ticked todos, now in it, grow in (`data-ticked-in`,
 * `useArriveTo`), so the tree reads as moving there, not flashing back.
 */
export function useTickHold<T>(groupId: string, live: T) {
  const { held, leaving, holdFor } = useHold(groupId, live, { holdMs: TICK_HOLD_MS, leaveMs: LEAVE_MS });
  const [ticked, setTicked] = useState(NONE);
  if (!held && ticked.size) setTicked(NONE);

  const hold = useCallback(
    (todo: Pick<LocalTodo, "id" | "parentId">, done: boolean, write: () => Promise<boolean>) =>
      void holdFor(
        async () => {
          if (!(await write())) return;
          setTicked((now) => {
            const next = new Set(now);
            if (done) next.add(todo.id);
            else [todo.id, todo.parentId].forEach((id) => id && next.delete(id));
            return next;
          });
        },
        { keep: done },
      ),
    [holdFor],
  );

  const isLeaving = leaving && ticked.size > 0;
  const [arriving, setArriving] = useState(NONE);
  const left = useRef(NONE);
  const arriveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(arriveTimer.current), []);
  // Before paint, so the first frame of the tree in Done is already growing.
  useLayoutEffect(() => {
    if (isLeaving) {
      left.current = ticked;
      return;
    }
    if (!left.current.size) return;
    setArriving(left.current);
    left.current = NONE;
    window.clearTimeout(arriveTimer.current);
    arriveTimer.current = window.setTimeout(() => setArriving(NONE), ARRIVE_MS);
  }, [isLeaving, ticked]);

  return { shown: held ?? live, ticked, leaving: isLeaving, arriving, hold };
}

/** A held todo its tick has done, shown done (its own row may not have caught up). */
export const asTicked = <T extends Pick<LocalTodo, "doneAt">>(todo: T): T =>
  todo.doneAt ? todo : { ...todo, doneAt: new Date().toISOString() };

/** A held tree its top's tick has done: every row in it done (a parent's tick ticks its steps). */
export const treeAsTicked = <N extends TodoTreeNode<LocalTodo>>(node: N): N => ({
  ...node,
  todo: asTicked(node.todo),
  children: node.children.map(treeAsTicked),
});

/** A held tree with each ticked todo's branch done (`treeAsTicked`), wherever it is in it. */
export const withTicked = <N extends TodoTreeNode<LocalTodo>>(node: N, ticked: ReadonlySet<string>): N =>
  ticked.has(node.todo.id)
    ? treeAsTicked(node)
    : { ...node, children: node.children.map((child) => withTicked(child, ticked)) };

/** Whether a tick here did any todo in the tree (it shows done with `withTicked`). */
export const hasTicked = (node: TodoTreeNode<LocalTodo>, ticked: ReadonlySet<string>): boolean =>
  ticked.has(node.todo.id) || node.children.some((child) => hasTicked(child, ticked));

/** Whether a held tree (`withTicked`) has nothing open left but its context rows: the whole tree leaves the list. */
export const allDone = (node: TodoTreeNode<LocalTodo>): boolean =>
  (node.context || !!node.todo.doneAt) && node.children.every(allDone);

/**
 * Each folding row's own height (`--leave-from`), read while it's held and
 * before its list starts leaving (the fold's own `max-height` would cap it):
 * CSS can't fold from `auto`. `list` holds the rows (`data-ticked-out`).
 */
export function useFoldFrom(list: RefObject<HTMLElement | null>, leaving: boolean) {
  // Every commit, as the held rows change; a few rows at most.
  useLayoutEffect(() => {
    if (leaving) return;
    for (const row of list.current?.querySelectorAll<HTMLElement>("[data-ticked-out]") ?? [])
      row.style.setProperty("--leave-from", `${row.offsetHeight}px`);
  });
}

/**
 * Each arriving row's own height (`--arrive-to`, `data-ticked-in`), read before
 * paint so it grows from nothing to its height: CSS can't grow to `auto`.
 * `list` holds the rows.
 */
export function useArriveTo(list: RefObject<HTMLElement | null>, arriving: ReadonlySet<string>) {
  useLayoutEffect(() => {
    if (!arriving.size) return;
    for (const row of list.current?.querySelectorAll<HTMLElement>("[data-ticked-in]") ?? [])
      row.style.setProperty("--arrive-to", `${row.scrollHeight}px`);
  }, [list, arriving]);
}
