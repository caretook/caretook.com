import type { LocalTodo, TodoLink } from "~/lib/todos/todos.sync";
import type { useLinkedTodos } from "./useLinkedTodos";

import { useMemo, useRef } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { TodoTree } from "./TodoTree";
import { useFoldFrom, useTickHold, withTicked } from "./useTickHold";
import { useTodoTick } from "./useTodoTick";

/** A record page's open todos as trees, with their ticks: a ticked tree holds, done, then folds away. */
export function useOpenTodos({
  todos,
  linked: _,
  now,
  timeZone,
  ...rows
}: ReturnType<typeof useLinkedTodos>) {
  const group = useGroup();
  const { complete, reopen, busy, error } = useTodoTick(group.id);
  const live = useMemo(() => todoTrees(todos, { now, timeZone }), [todos, now, timeZone]);
  const { shown, ticked, leaving, hold } = useTickHold(group.id, live);
  const trees = useMemo(
    () => (ticked.size ? shown.map((tree) => withTicked(tree, ticked)) : shown),
    [shown, ticked],
  );
  const onTick = (todo: LocalTodo, done: boolean) =>
    hold(todo, done, () => (done ? complete(todo) : reopen(todo)));
  return { trees, leaving, error, rows: { ...rows, now, timeZone, busy, onTick } };
}

/** Those todos in their box (nothing while there are none). With `link`, a step added here is linked here too. */
export function OpenTodoList({
  open: { trees, leaving, rows },
  label,
  link,
}: {
  open: ReturnType<typeof useOpenTodos>;
  label: string;
  link?: TodoLink;
}) {
  const list = useRef<HTMLDivElement>(null);
  useFoldFrom(list, leaving);
  if (trees.length === 0) return null;
  return (
    <div ref={list} data-todos-leaving={leaving ? "" : undefined}>
      <TodoTree
        trees={trees}
        adding={!!link}
        ticksLeave
        link={link}
        label={label}
        className="rounded-box border-base-300 bg-base-100 divide-base-200 divide-y border px-3"
        {...rows}
      />
    </div>
  );
}
