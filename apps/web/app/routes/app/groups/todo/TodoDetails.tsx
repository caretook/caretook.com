import type { ReactNode } from "react";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { Repeat } from "lucide-react";
import { Link } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TodoClaim } from "~/components/todos/TodoClaim";
import { todoPages } from "@caretook/data/i18n";
import { Fact, Facts } from "~/components/facts";
import { Section } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { TodoContactName, TodoContactReach } from "./TodoContactReach";
import { assigneeText, doneByLine, dueLines } from "./todoPage";
import { assigneeOf, todoState, todoRepeatLine } from "@caretook/data/domain";

/**
 * Who the todo is for (taken and given back here, and writers' "Fill it": `TodoClaim`), when it's due (with how many days late it is or its due line while
 * open, and the zone note when the device is elsewhere), how it repeats
 * ("Repeats weekly on Monday"), and who finished it. Under them, `status`
 * (`TodoCompletion`: Mark done or Reopen), for whoever may complete it.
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
  const { easyRole } = useGroup();
  const due = dueLines(todo, now, timeZone, words);
  const doneBy = doneByLine(todo, nameOf, now, timeZone, me, words);
  const overdue = todoState(todo, now, timeZone) === "overdue";
  const repeats = todoRepeatLine(todo, words);
  const who = assigneeOf(todo);
  // Someone who isn't a member: they have a page and a number, and won't see the todo here.
  const person = who.type === "contact" && todo.contact && { id: who.contactId, contact: todo.contact };
  return (
    <Section title={t("page.details.title")} id="details">
      <Facts>
        <Fact label={t("page.details.assigned")}>
          <div data-todo-assignee="">
            {/* An easy role's big button stands clear of the label; a name keeps a value's place. */}
            <TodoClaim
              todo={todo}
              nameOf={nameOf}
              fill
              className={easyRole ? "has-[[data-claim]]:pt-1.5" : undefined}
            >
              {person ? (
                <TodoContactName contactId={person.id} contact={person.contact} />
              ) : who.type === "member" && !easyRole ? (
                <Link
                  to={appUrls.memberPage(todo.groupId, who.userId)}
                  className="link-hover rounded-sm break-words"
                  data-todo-member-link=""
                >
                  {assigneeText(todo, nameOf, words)}
                </Link>
              ) : (
                assigneeText(todo, nameOf, words)
              )}
            </TodoClaim>
          </div>
        </Fact>
        <Fact label={t("page.details.due")}>
          <div data-todo-due="">
            <span>{due.day}</span>
            {due.status && (
              <span
                className={`block text-sm ${overdue ? "text-error-ink" : "text-muted font-normal"}`}
                data-todo-due-status=""
              >
                {due.status}
              </span>
            )}
            {todo.dueTime && zoneNote && (
              <span className="text-muted block text-sm font-normal">{zoneNote}</span>
            )}
          </div>
        </Fact>
      </Facts>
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
      {!todo.doneAt && person && (
        <TodoContactReach todo={todo} contactId={person.id} due={todo.dueOn && due.day} />
      )}
      {status}
    </Section>
  );
}
