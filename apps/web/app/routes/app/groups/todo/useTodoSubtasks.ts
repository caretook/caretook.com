import type { QuickAddParent, TodoTickProgress } from "~/components/todos";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { loadTodo } from "./loadTodo";

import { useMemo } from "react";
import { useLiveQuery } from "~/lib/sync";
import { todoDescendantsQuery, todoQuery, toTodo, toTodos } from "~/lib/todos/todos.sync";
import { holderIdOf, subtaskProgress } from "@caretook/data/domain";

/**
 * The todo's place in its tree, live: its parent (for "Part
 * of"), every live todo under it (`descendants`, for the band's tree and the
 * delete's count), its own subtasks with their progress, each one's own
 * progress (`progressOf`, for its row), and its ancestor chain: `ancestors`
 * (for whether it may take another: `TodoQuickAdd`'s rule) and `chain` (the
 * todo and its ancestors, above the tree's top level). Two live queries for
 * the page (the parent, the descendants), never one per subtask.
 */
export function useTodoSubtasks(todo: LocalTodo, initial: Awaited<ReturnType<typeof loadTodo>>) {
  const parentQuery = todoQuery(todo.parentId ?? "");
  const parentRows = useLiveQuery<TodoRow>(parentQuery.sql, parentQuery.params, initial.parentRows);
  const parentRow = todo.parentId && parentRows[0] ? toTodo(parentRows[0]) : null;
  const parent = parentRow && !parentRow.deletedAt ? parentRow : null;

  const query = todoDescendantsQuery(todo.groupId, todo.id);
  const rows = useLiveQuery<TodoRow>(query.sql, query.params, initial.descendantRows);
  const descendants = useMemo(() => toTodos(rows), [rows]);

  // Each todo's live subtasks, from the one query: the band's own, and each one's progress.
  const childrenOf = useMemo(() => {
    const byParent = new Map<string, LocalTodo[]>();
    for (const t of descendants) {
      if (!t.parentId) continue;
      const list = byParent.get(t.parentId);
      if (list) list.push(t);
      else byParent.set(t.parentId, [t]);
    }
    return byParent;
  }, [descendants]);
  const subtasks = useMemo(() => childrenOf.get(todo.id) ?? [], [childrenOf, todo.id]);
  const progressOf = useMemo(
    () => new Map([...childrenOf.keys()].map((id) => [id, progressBelow(childrenOf, id)])),
    [childrenOf],
  );
  const progress = useMemo(() => progressBelow(childrenOf, todo.id), [childrenOf, todo.id]);

  // Its ancestors as far as depth needs: its parent, and the parent's parent.
  const ancestors = [todo.parentId, parentRow?.parentId].filter(Boolean);
  // The chain above the tree's top level, for depth: the todo, then its parent. (A todo with a
  // grandparent is at `MAX_TODO_DEPTH` and has no tree.) Its parent stands in by id until it loads.
  const chain: QuickAddParent[] = todo.parentId
    ? [todo, parentRow ?? { id: todo.parentId, title: "", deletedAt: null, repeatRule: null }]
    : [todo];
  return {
    parent,
    subtasks,
    descendants,
    progress,
    progressOf,
    ancestors,
    chain,
  };
}

/**
 * A todo's tick progress from the page's tree (as `progressByParent` reads it from the
 * query): its children's counts, and the members who have its open descendants, at every
 * level, each once (null: no member has it).
 */
const progressBelow = (
  childrenOf: ReadonlyMap<string, readonly LocalTodo[]>,
  id: string,
): TodoTickProgress => {
  const assignees = new Set<string | null>();
  const visit = (list: readonly LocalTodo[]) => {
    for (const child of list) {
      if (child.deletedAt) continue;
      if (!child.doneAt) assignees.add(holderIdOf(child));
      visit(childrenOf.get(child.id) ?? []);
    }
  };
  visit(childrenOf.get(id) ?? []);
  return { ...subtaskProgress(childrenOf.get(id) ?? []), openAssignees: [...assignees] };
};
