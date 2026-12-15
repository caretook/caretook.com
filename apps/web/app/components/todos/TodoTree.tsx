import type { QuickAddParent } from "./TodoQuickAdd";
import type { TodoRowLook } from "./TodoRow";
import type { GuideIndent } from "./todoGuides";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { ancestorChain } from "~/lib/todos/todoTreeView";
import { TodoQuickAdd } from "./TodoQuickAdd";
import { TodoRow } from "./TodoRow";
import { GUIDE_INDENT, guideIndent } from "./todoGuides";

type RowProps = Omit<
  Parameters<typeof TodoRow>[0],
  "todo" | "look" | "addSubtask" | "subtaskAncestors" | "planner" | "children"
>;

/**
 * The one tree display: `trees` (`todoTrees`,
 * `todoDayTrees`) as nested `TodoRow`s in the row's `look`, a list per level,
 * each level indented to the row's text. A node marked `context` shows in
 * the `context` look, and a guide line runs from each row's tick through its
 * steps, curving in to each (`todoGuides`). With `adding`, each row that may take a subtask
 * offers one (not a context row: it's there only to place its branch): a
 * `list` row as Add subtask in its ⋯ (`subtaskAncestors`), any other its
 * compact `TodoQuickAdd`'s button. `ancestors` is the chain above the trees' top level (for a
 * `rootId` tree: the root and its own ancestors), so depth holds. With
 * `planner` (the Planner's days) each top row but a context one is marked a
 * Planner row (`data-planner-todo`). The `easy` look (easy mode)
 * is every level's; a context row keeps its look but at easy mode's size (`easyContext`). A split list (subtasks on their
 * own) passes `parentOf`: a top row that is a subtask then
 * takes its quick add's chain from it (`ancestorChain`, B-994), so a todo at
 * `MAX_TODO_DEPTH` offers none there either.
 */
export function TodoTree({
  trees,
  look = "list",
  adding = false,
  ancestors = [],
  className = "",
  planner = false,
  ...row
}: {
  trees: readonly TodoTreeNode<LocalTodo>[];
  look?: Exclude<TodoRowLook, "context">;
  /** Each row offers its quick add (writers; where a subtask may go). */
  adding?: boolean;
  ancestors?: readonly QuickAddParent[];
  /** Classes for the top level's list. */
  className?: string;
  /** The Planner's days: the top rows are its rows (`data-planner-todo`). */
  planner?: boolean;
} & RowProps) {
  const level = (
    nodes: readonly TodoTreeNode<LocalTodo>[],
    above: readonly unknown[],
    top: boolean,
    under?: GuideIndent,
  ) =>
    nodes.map((node) => {
      const nodeLook = node.context ? "context" : look;
      // A context row in an easy tree is easy-sized (`easyContext`): its steps' indent is easy mode's.
      const indent = guideIndent(node.context ? look : nodeLook, !!row.onTick);
      // A split row is a top row but not a top-level todo: its chain is its tree's (B-994).
      const chain =
        top && !above.length && node.todo.parentId && row.parentOf
          ? ancestorChain(node.todo, row.parentOf)
          : above;
      const adds = adding && !node.context;
      return (
        <TodoRow
          key={node.todo.id}
          todo={node.todo}
          look={nodeLook}
          subtaskAncestors={adds && nodeLook === "list" ? chain : undefined}
          addSubtask={
            adds && nodeLook !== "list" ? (
              <TodoQuickAdd parent={node.todo} ancestors={chain} form="compact" inline className="mt-1" />
            ) : undefined
          }
          planner={planner && top && !node.context}
          step={under}
          easyContext={look === "easy"}
          {...row}
        >
          {node.children.length > 0 && (
            // To the row's text, the guide line at its tick's centre (`todoGuides`).
            <ul className={GUIDE_INDENT[indent]} data-todo-level={above.length + 2}>
              {level(node.children, [node.todo, ...chain], false, indent)}
            </ul>
          )}
        </TodoRow>
      );
    });

  return (
    <ul className={className} data-todo-tree="" data-todo-level={ancestors.length + 1}>
      {level(trees, ancestors, true)}
    </ul>
  );
}
