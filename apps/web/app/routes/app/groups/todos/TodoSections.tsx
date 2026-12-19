import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoSection } from "~/lib/todos/todoList";

import { useRef } from "react";

import { EmptyState, LIST_BOX, TITLE_DAY } from "~/components/ui";
import { TodoTree, useFoldFrom } from "~/components/todos";

type TreeProps = Omit<
  Parameters<typeof TodoTree>[0],
  "trees" | "look" | "adding" | "ancestors" | "className"
>;

/**
 * The open trees, in sections (Overdue, Today, a day per later day, No due
 * date): the shared `TodoTree`, each row with its quick add (writers only;
 * `TodoQuickAdd` decides).
 */
export function TodoSections({
  sections,
  empty,
  leaving = false,
  ...row
}: {
  sections: TodoSection<LocalTodo>[];
  empty: string;
  /** The hold's last moment (`useHeldRows`): its ticked top-level rows fade and fold away (app.css). */
  leaving?: boolean;
} & TreeProps) {
  const list = useRef<HTMLDivElement>(null);
  useFoldFrom(list, leaving);
  if (!sections.length) return <EmptyState data-todos-empty="">{empty}</EmptyState>;
  return (
    <div ref={list} className="space-y-4" data-todos-leaving={leaving ? "" : undefined}>
      {sections.map((section) => (
        <section
          key={section.key}
          aria-labelledby={`todos-${section.key}`}
          data-todo-section={section.key}
          // A section of only ticked trees folds with them.
          data-ticked-out={section.trees.every((tree) => tree.todo.doneAt) ? "" : undefined}
        >
          <h2
            id={`todos-${section.key}`}
            className={`${TITLE_DAY} ${section.key === "overdue" ? "text-error-ink" : "text-base-content"}`}
          >
            {section.label}
          </h2>
          <TodoTree
            trees={section.trees}
            adding
            ticksLeave
            className={`${LIST_BOX} mt-1 [&>li]:px-3`}
            {...row}
          />
        </section>
      ))}
    </div>
  );
}
