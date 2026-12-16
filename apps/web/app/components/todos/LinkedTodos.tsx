import type { LocalTodo, TodoLink } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { UserRound } from "lucide-react";
import { useMemo, useRef } from "react";
import { Link } from "react-router";
import { Badge, Message, Section, TITLE_SECTION } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { linkOf } from "~/lib/todos/todos.sync";
import { TodoClaim } from "./TodoClaim";
import { mayAddTodo, TodoQuickAdd } from "./TodoQuickAdd";
import { TodoTick } from "./TodoTick";
import { useLinkedTodos } from "./useLinkedTodos";
import { useQuickAddChains } from "./useQuickAddChains";
import { asTicked, useFoldFrom, useTickHold } from "./useTickHold";
import { useTodoTick } from "./useTodoTick";
import { canCompleteTodo, todoState, assigneeLabel, dueText } from "@caretook/data/domain";

/**
 * The open todos linked to this provider, medication or appointment (todos
 * PRD): each with its tick (for whoever may complete it; Undo in the
 * toast for about 10 s), its title opening the todo, its due line and assignee (or,
 * for any role, the control to take it: `TodoClaim`). Writers
 * get the full quick add (a todo linked here) under the list, even while
 * it's empty (one steady section, so the field keeps focus as the first
 * one lists), and each open row's compact one (a subtask, linked here too,
 * so it lists here); readers see nothing while there are none.
 *
 * `band`: on a banded page (a provider's, a medication's) it is a `Section`
 * of its own; without it, a plain section. An entry's page has its own
 * Todos (`EntryTodos`).
 */
export function LinkedTodos({
  link,
  band = false,
  className = "",
}: {
  link: TodoLink;
  band?: boolean;
  className?: string;
}) {
  const group = useGroup();
  const t = useText(todoText);
  const words = useWords();
  const linked = useLinkedTodos(link);
  const { nameOf, now, timeZone } = linked;
  const { complete, reopen, busy, error } = useTodoTick(group.id);
  // A ticked todo holds, done, then folds away (B-2427): the list is of open todos.
  const live = useMemo(() => ({ todos: linked.todos, shown: linked.shown }), [linked.todos, linked.shown]);
  const tickHold = useTickHold(group.id, live);
  const { ticked } = tickHold;
  const { shown } = tickHold.shown;
  const todos = useMemo(
    () => tickHold.shown.todos.map((todo) => (ticked.has(todo.id) ? asTicked(todo) : todo)),
    [tickHold.shown.todos, ticked],
  );
  const listRef = useRef<HTMLUListElement>(null);
  useFoldFrom(listRef, tickHold.leaving);
  const chainOf = useQuickAddChains(todos);
  const { id } = linkOf(link);
  const writer = mayAddTodo(group.role);
  if (!shown && !writer) return null;

  const tick = (todo: LocalTodo, done: boolean) =>
    tickHold.hold(todo.id, done, () => (done ? complete(todo) : reopen(todo)));
  const list = (
    <>
      {todos.length > 0 && (
        <ul
          ref={listRef}
          data-todos-leaving={tickHold.leaving ? "" : undefined}
          className="rounded-box border-base-300 bg-base-100 divide-base-200 divide-y border px-3"
          aria-label={t("linked.list")}
        >
          {todos.map((todo) => {
            const state = todoState(todo, now, timeZone);
            const assignee = assigneeLabel(todo, nameOf, words);
            return (
              <li
                key={todo.id}
                className="flex items-start gap-3 py-2.5"
                data-todo={todo.id}
                data-todo-state={state}
                data-ticked-out={ticked.has(todo.id) ? "" : undefined}
              >
                {canCompleteTodo({ role: group.role, userId: group.userId, todo: todo }) ? (
                  <TodoTick
                    title={todo.title}
                    done={!!todo.doneAt}
                    busy={busy}
                    onChange={(done) => tick(todo, done)}
                  />
                ) : (
                  <span className="w-6 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <Link
                    to={appUrls.todo(group.id, todo.id)}
                    className="link-hover block font-medium break-words"
                    data-todo-title
                  >
                    {todo.title}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className={state === "overdue" ? "text-error-ink" : "text-muted"} data-todo-due>
                      {dueText(todo, now, timeZone, words)}
                    </span>
                    <TodoClaim todo={todo} nameOf={nameOf} compact>
                      <Badge
                        icon={assignee.type === "name" ? UserRound : undefined}
                        className="whitespace-nowrap"
                        data-todo-assignee={assignee.type}
                      >
                        {assignee.label}
                      </Badge>
                    </TodoClaim>
                  </div>
                  <TodoQuickAdd
                    parent={todo}
                    ancestors={chainOf(todo)}
                    link={link}
                    form="compact"
                    className="mt-1"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <TodoQuickAdd link={link} form="full" />
      {error && <Message tone="error">{error}</Message>}
    </>
  );
  if (band) {
    return (
      <Section title={t("linked.title")} className={className} data-linked-todos="">
        {list}
      </Section>
    );
  }
  return (
    <section aria-labelledby={`linked-todos-${id}`} className={`space-y-2 ${className}`} data-linked-todos="">
      <h2 id={`linked-todos-${id}`} className={TITLE_SECTION}>
        {t("linked.title")}
      </h2>
      {list}
    </section>
  );
}
