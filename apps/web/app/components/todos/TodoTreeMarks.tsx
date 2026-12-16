import type { Words } from "@caretook/data/i18n";
import type { TodoTickProgress } from "./TodoTick";

import { todos as todoText } from "@caretook/data/i18n";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { RichText } from "~/lib/i18n/RichText";
import { useTodoLinkState } from "~/lib/todos/todoOrigin";
import { activeWords, useWords } from "~/lib/i18n/useWords";

/** A parent's subtasks done: "2 of 3 done". */
export const progressText = (
  { done, total }: Pick<TodoTickProgress, "done" | "total">,
  words: Words = activeWords(),
) => words.of(todoText)("row.progress", { done, count: total });

/**
 * The marks a list row shows for the todo tree, beside its
 * due line: a parent's "n of m done" (`subtaskProgress`, from the list's one
 * progress query) and a listed subtask's "Part of <parent>", linking up.
 * Each is nothing when it doesn't apply.
 */
export function TodoProgressMark({
  progress,
  className = "",
}: {
  progress: TodoTickProgress | undefined;
  className?: string;
}) {
  const words = useWords();
  if (!progress?.total) return null;
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`} data-todo-progress>
      {progressText(progress, words)}
    </span>
  );
}

/** "Part of <parent>" on a subtask that lists on its own; the title opens the parent's page. */
export function TodoPartOf({
  groupId,
  parent,
  className = "",
}: {
  groupId: string;
  parent: { id: string; title: string } | undefined;
  className?: string;
}) {
  const linkState = useTodoLinkState();
  if (!parent) return null;
  return (
    <span className={`min-w-0 break-words ${className}`} data-todo-part-of>
      <RichText
        of={todoText}
        k="row.partOf"
        parts={{ parent: <Link to={appUrls.todo(groupId, parent.id)} state={linkState} className={LINK} /> }}
        values={{ title: parent.title }}
      />
    </span>
  );
}
