import type { TodoLink } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { Message, Section, TITLE_SECTION } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { linkOf } from "~/lib/todos/todos.sync";
import { OpenTodoList, useOpenTodos } from "./OpenTodoList";
import { mayAddTodo, TodoQuickAdd } from "./TodoQuickAdd";
import { useLinkedTodos } from "./useLinkedTodos";

/**
 * The open todos linked to this provider or medication, as the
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
 * `absentWhenEmpty`: nothing for writers either while there are none (a member's page).
 * `band`: on a banded page (a provider's, a medication's) it is a `Section`
 * of its own; without it, a plain section. An entry's page has its own
 * Todos (`EntryTodos`).
 */
export function LinkedTodos({
  link,
  band = false,
  absentWhenEmpty = false,
  className = "",
}: {
  link: TodoLink;
  band?: boolean;
  absentWhenEmpty?: boolean;
  className?: string;
}) {
  const group = useGroup();
  const t = useText(todoText);
  const open = useOpenTodos(useLinkedTodos(link));
  const { id } = linkOf(link);
  if (!open.trees.length && (absentWhenEmpty || !mayAddTodo(group.role))) return null;

  const list = (
    <>
      <OpenTodoList open={open} label={t("linked.list")} link={link} />
      <TodoQuickAdd link={link} form="full" />
      {open.error && <Message tone="error">{open.error}</Message>}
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
