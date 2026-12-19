import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTree as Tree } from "~/lib/todos/todoTreeView";

import { todoPages } from "@caretook/data/i18n";
import { Button, LIST_BOX, TITLE_DAY } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { TodoTree } from "~/components/todos";

type TreeProps = Omit<
  Parameters<typeof TodoTree>[0],
  "trees" | "look" | "adding" | "ancestors" | "className"
>;

/**
 * Done, below the open todos (B-1016): the open list's shared `TodoTree`, a
 * done todo with its done subtasks nested under it, newest completion first,
 * a page of whole trees at a time (`doneTreePage`). A done subtask of an open
 * tree is struck in that tree, not here. Unticking one (for whoever may
 * complete it) reopens it. No quick add: a subtask goes on an open todo.
 */
export function DoneTodos({
  trees,
  more,
  onMore,
  ...row
}: { trees: readonly Tree<LocalTodo>[]; more: boolean; onMore: () => void } & TreeProps) {
  const t = useText(todoPages);
  if (!trees.length) return null;
  return (
    <section aria-labelledby="todos-done" className="border-base-300 border-t pt-4" data-todo-section="done">
      <h2 id="todos-done" className={`${TITLE_DAY} text-base-content`}>
        {t("list.done")}
      </h2>
      <TodoTree trees={trees} className={`${LIST_BOX} mt-1 [&>li]:px-3`} {...row} />
      {more && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={onMore} data-done-more="">
          {t("list.showMore")}
        </Button>
      )}
    </section>
  );
}
