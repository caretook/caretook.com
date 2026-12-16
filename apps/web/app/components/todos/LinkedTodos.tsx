import type { LocalTodo, TodoLink } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { useMemo, useRef } from "react";
import { Message, Section, TITLE_SECTION } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { linkOf } from "~/lib/todos/todos.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { mayAddTodo, TodoQuickAdd } from "./TodoQuickAdd";
import { TodoTree } from "./TodoTree";
import { useLinkedTodos } from "./useLinkedTodos";
import { useFoldFrom, useTickHold, withTicked } from "./useTickHold";
import { useTodoTick } from "./useTodoTick";

/**
 * The open todos linked to this provider or medication (todos PRD), as the
 * shared `TodoTree` (B-2339): each with its steps under it (done ones struck
 * in place), in list order, each row the Todos page's (tick for whoever may
 * complete it, a parent's running down its steps; Undo in the toast; the
 * claim; writers' ⋯ with Add step). A linked step whose parent isn't linked
 * stands on its own with "Part of" (`useLinkedTodos`). A ticked tree holds,
 * done, then folds away (B-2427). Writers get the full quick add (a todo
 * linked here) under the list, even while it's empty (one steady section,
 * so the field keeps focus as the first one lists); a step added here is
 * linked here too. Readers see nothing while there are none.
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
  const { todos, now, timeZone, nameOf, imageOf, progressOf, tagsOf, parentOf } = useLinkedTodos(link);
  const { complete, reopen, busy, error } = useTodoTick(group.id);
  const live = useMemo(() => todoTrees(todos, { now, timeZone }), [todos, now, timeZone]);
  const tickHold = useTickHold(group.id, live);
  const { ticked } = tickHold;
  const trees = useMemo(
    () => (ticked.size ? tickHold.shown.map((tree) => withTicked(tree, ticked)) : tickHold.shown),
    [tickHold.shown, ticked],
  );
  const listRef = useRef<HTMLDivElement>(null);
  useFoldFrom(listRef, tickHold.leaving);
  const { id } = linkOf(link);
  const writer = mayAddTodo(group.role);
  if (!trees.length && !writer) return null;

  const tick = (todo: LocalTodo, done: boolean) =>
    tickHold.hold(todo, done, () => (done ? complete(todo) : reopen(todo)));
  const list = (
    <>
      {trees.length > 0 && (
        <div ref={listRef} data-todos-leaving={tickHold.leaving ? "" : undefined}>
          <TodoTree
            trees={trees}
            adding
            ticksLeave
            link={link}
            label={t("linked.list")}
            className="rounded-box border-base-300 bg-base-100 divide-base-200 divide-y border px-3"
            now={now}
            timeZone={timeZone}
            busy={busy}
            onTick={tick}
            nameOf={nameOf}
            imageOf={imageOf}
            progressOf={progressOf}
            tagsOf={tagsOf}
            parentOf={parentOf}
          />
        </div>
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
