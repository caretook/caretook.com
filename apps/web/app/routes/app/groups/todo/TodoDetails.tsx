import type { ReactNode } from "react";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { Repeat } from "lucide-react";
import { TodoClaim } from "~/components/todos/TodoClaim";
import { todoPages } from "@caretook/data/i18n";
import { Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { assigneeText, doneByLine, dueLines } from "./todoPage";
import { todoState, todoRepeatLine } from "@caretook/data/domain";

/**
 * Who the todo is for (taken and given back here, and writers' "Fill it": `TodoClaim`), when it's due (with the overdue or due line while
 * open, and the zone note when the device is elsewhere), how it repeats
 * ("Repeats weekly on Monday"), and who finished it. `status` is the Status
 * row (`TodoCompletion`: Mark done or Reopen), for whoever may complete it.
 */
export function TodoDetails({
  todo,
  nameOf,
  me,
  now,
  timeZone,
  zoneNote,
  status,
}: {
  todo: LocalTodo;
  nameOf: (userId: string) => string;
  me: string;
  now: number;
  timeZone: string;
  zoneNote: string | null;
  status?: ReactNode;
}) {
  const t = useText(todoPages);
  const words = useWords();
  const due = dueLines(todo, now, timeZone, words);
  const doneBy = doneByLine(todo, nameOf, now, timeZone, me, words);
  const overdue = todoState(todo, now, timeZone) === "overdue";
  const repeats = todoRepeatLine(todo, words);
  return (
    <Section title={t("page.details.title")} id="details">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">{t("page.details.assigned")}</dt>
        <dd data-todo-assignee>
          <TodoClaim todo={todo} nameOf={nameOf} fill>
            {assigneeText(todo, nameOf, words)}
          </TodoClaim>
        </dd>
        <dt className="text-muted">{t("page.details.due")}</dt>
        <dd data-todo-due>
          <span>{due.day}</span>
          {due.status && (
            <span className={`block ${overdue ? "text-error-ink" : "text-muted"}`}>{due.status}</span>
          )}
          {todo.dueTime && zoneNote && <span className="text-muted block">{zoneNote}</span>}
        </dd>
        {status}
      </dl>
      {repeats && (
        <p className="text-muted flex items-center gap-1.5 text-sm" data-todo-repeat>
          <Repeat className="size-4 shrink-0" aria-hidden="true" />
          <span>{repeats}</span>
        </p>
      )}
      {doneBy && (
        <p className="text-success-ink text-sm font-medium" data-todo-done-by>
          {doneBy}
        </p>
      )}
    </Section>
  );
}
