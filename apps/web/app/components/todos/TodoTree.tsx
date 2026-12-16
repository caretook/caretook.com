import type { QuickAddParent } from "./TodoQuickAdd";
import type { DataHooks, TodoRowLook } from "./TodoRow";
import type { GuideIndent } from "./todoGuides";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { useRef } from "react";
import { ancestorChain } from "~/lib/todos/todoTreeView";
import { TodoQuickAdd } from "./TodoQuickAdd";
import { TodoRow } from "./TodoRow";
import { guideIndent } from "./todoGuides";
import { useStepMoves } from "./useStepMoves";

type RowProps = Omit<
  Parameters<typeof TodoRow>[0],
  | "todo"
  | "look"
  | "addSubtask"
  | "subtaskAncestors"
  | "planner"
  | "children"
  | "stepsLevel"
  | "tickDelayMs"
  | "place"
>;

/** What one row shows that the others don't (`rowOf`): search's marks and notes line. */
type OwnRowProps = Pick<Parameters<typeof TodoRow>[0], "search" | "footer"> & DataHooks;

/** The run down a ticked parent's steps: each step's tick this much after the one above, all of them within `RUN_MS`. */
const STEP_MS = 90;
const RUN_MS = 700;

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
 * `MAX_TODO_DEPTH` offers none there either. A ticked parent's steps tick
 * one after another down the tree (`tickDelayMs`, B-2427). With `ticksLeave`
 * (a list of open todos) a done top row is on its way out: `data-ticked-out`,
 * which folds while its list is `data-todos-leaving` (`useTickHold`); a top
 * row in `arriving` (a Done list) grows in (`data-ticked-in`). A
 * linked list (a provider's, medication's or entry's Todos) passes `link`,
 * so a step added in it is linked there too, and may pass `action` (a row's
 * own control, before its ⋯). A step listed under its parent here (a level
 * below, or the top of a `rootId` tree) has Move up and Move down in its ⋯
 * past the siblings shown beside it (`place`), so in a filtered tree a move
 * skips the hidden ones between, and steps that swap places slide there
 * (`useStepMoves`); a top row standing alone (a linked
 * step, a split list's) has none, its siblings not being there. `rowOf`
 * gives one todo's row props of its own (search: the matched rows' marks).
 */
export function TodoTree({
  trees,
  look = "list",
  adding = false,
  ancestors = [],
  className = "",
  planner = false,
  ticksLeave = false,
  arriving,
  label,
  rowOf,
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
  /** A list of open todos: a done top row folds away (`data-ticked-out`). */
  ticksLeave?: boolean;
  /** Top rows just ticked out of the open list above, growing in here (`data-ticked-in`). */
  arriving?: ReadonlySet<string>;
  /** The top level's accessible name ("Open todos"). */
  label?: string;
  /** A todo's own row props, over the tree's. */
  rowOf?: (todo: LocalTodo) => OwnRowProps;
} & RowProps) {
  const delays = tickDelays(trees);
  const list = useRef<HTMLUListElement>(null);
  useStepMoves(list);
  const level = (
    nodes: readonly TodoTreeNode<LocalTodo>[],
    above: readonly unknown[],
    top: boolean,
    under?: GuideIndent,
  ) =>
    nodes.map((node, index) => {
      const nodeLook = node.context ? "context" : look;
      // A context row in an easy tree is easy-sized (`easyContext`): its steps' indent is easy mode's.
      const indent = guideIndent(node.context ? look : nodeLook, !!row.onTick);
      // A split row is a top row but not a top-level todo: its chain is its tree's (B-994).
      const chain =
        top && !above.length && node.todo.parentId && row.parentOf
          ? ancestorChain(node.todo, row.parentOf)
          : above;
      const adds = adding && !node.context;
      const delay = delays.get(node.todo.id);
      const underParent = !!node.todo.parentId && (!top || ancestors.length > 0);
      return (
        <TodoRow
          key={node.todo.id}
          todo={node.todo}
          look={nodeLook}
          subtaskAncestors={adds && nodeLook === "list" ? chain : undefined}
          addSubtask={
            adds && nodeLook !== "list" ? (
              <TodoQuickAdd
                parent={node.todo}
                ancestors={chain}
                link={row.link}
                form="compact"
                inline
                className="mt-1"
              />
            ) : undefined
          }
          planner={planner && top && !node.context}
          step={under}
          easyContext={look === "easy"}
          stepsLevel={above.length + 2}
          tickDelayMs={delay}
          place={
            underParent
              ? { above: nodes[index - 1]?.todo.id ?? null, below: nodes[index + 1]?.todo.id ?? null }
              : undefined
          }
          data-ticked-out={ticksLeave && top && node.todo.doneAt ? "" : undefined}
          data-ticked-in={top && arriving?.has(node.todo.id) ? "" : undefined}
          {...row}
          {...rowOf?.(node.todo)}
        >
          {/* Its steps: the row lists them (with Add step's new one last), indented to its text. */}
          {node.children.length > 0 && level(node.children, [node.todo, ...chain], false, indent)}
        </TodoRow>
      );
    });

  return (
    <ul
      ref={list}
      className={className}
      aria-label={label}
      data-todo-tree=""
      data-todo-level={ancestors.length + 1}
    >
      {level(trees, ancestors, true)}
    </ul>
  );
}

const countRows = (node: TodoTreeNode<LocalTodo>): number =>
  1 + node.children.reduce((n, child) => n + countRows(child), 0);

/**
 * The run down each done top row's tree: each done row's wait, top first, `STEP_MS` apart,
 * all within `RUN_MS`. A step ticked alone under an open top draws at once (none listed).
 */
const tickDelays = (trees: readonly TodoTreeNode<LocalTodo>[]) => {
  const delays = new Map<string, number>();
  for (const top of trees) {
    if (!top.todo.doneAt) continue;
    const step = Math.min(STEP_MS, RUN_MS / Math.max(1, countRows(top) - 1));
    let order = 0;
    const walk = (node: TodoTreeNode<LocalTodo>) => {
      if (node.todo.doneAt) {
        if (order) delays.set(node.todo.id, order * step);
        order += 1;
      }
      node.children.forEach(walk);
    };
    walk(top);
  }
  return delays;
};
