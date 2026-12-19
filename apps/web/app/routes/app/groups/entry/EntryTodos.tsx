import type { NoteDocumentKind } from "@caretook/data/schema";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { Link2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  TodoQuickAdd,
  TodoTree,
  useArriveTo,
  useFoldFrom,
  useLinkedTodos,
  useTickHold,
  useTodoTick,
  withTicked,
} from "~/components/todos";
import { Button, IconButton, Message, TITLE_SECTION } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync, useLiveQuery } from "~/lib/sync";
import { todoPickerOptions } from "~/lib/todos/entryTodoPicker";
import { linkTodo, unlinkTodo } from "~/lib/todos/entryTodos.sync";
import { todosQuery, toTodos } from "~/lib/todos/todos.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { doneOrder, isTodoWriter } from "@caretook/data/domain";

const NO_TODOS: TodoRow[] = [];

/** How many done trees the section shows, newest first. */
export const ENTRY_DONE_LIMIT = 20;

const LIST = "rounded-box border-base-300 bg-base-100 divide-base-200 divide-y border px-3";

/**
 * A stored note's, event's or lab results' Todos (replacing `LinkedTodos` here), as the
 * shared `TodoTree` (B-2339): its linked todos with their steps under them
 * (`useLinkedTodos`; a linked step whose parent isn't linked stands on its
 * own with "Part of"), the open trees in list order, each row the Todos
 * page's (tick for whoever may complete it, a parent's running down its
 * steps; Undo for about 10 s; the claim, with writers' "Fill it"; writers' ⋯ with Add step, a step
 * added here linked here too), a ticked tree held, done, then folded away
 * and grown into Done (B-2427, B-2471); then the done trees, newest first (at most 20), with
 * who did them and when. Writers get the full quick add (a todo linked to
 * this entry; todo-links-6), Link a todo (a picker over the group's open
 * todos not listed here) and each linked row's Remove (the link only; the
 * todo stays; a step listed only under its linked parent has none). All
 * local, so it works offline. Hidden from readers while nothing is linked.
 */
export function EntryTodos({ entryId, kind }: { entryId: string; kind: NoteDocumentKind }) {
  const group = useGroup();
  const t = useText(sectionText);
  const writer = isTodoWriter(group.role);
  const link = useMemo(() => ({ eventId: entryId }), [entryId]);
  const { todos, linked, now, timeZone, nameOf, imageOf, progressOf, tagsOf, parentOf } = useLinkedTodos(
    link,
    { done: true },
  );
  const live = useMemo(() => {
    const trees = todoTrees(todos, { now, timeZone });
    const doneTops = new Map(trees.filter((tree) => tree.todo.doneAt).map((tree) => [tree.todo.id, tree]));
    return {
      open: trees.filter((tree) => !tree.todo.doneAt),
      done: doneOrder([...doneTops.values()].map((tree) => tree.todo))
        .slice(0, ENTRY_DONE_LIMIT)
        .map((top) => doneTops.get(top.id)!),
    };
  }, [todos, now, timeZone]);
  const tickHold = useTickHold(group.id, live);
  const { ticked } = tickHold;
  const open = useMemo(
    () => (ticked.size ? tickHold.shown.open.map((tree) => withTicked(tree, ticked)) : tickHold.shown.open),
    [tickHold.shown.open, ticked],
  );
  const { done } = tickHold.shown;
  const openList = useRef<HTMLDivElement>(null);
  useFoldFrom(openList, tickHold.leaving);
  const doneList = useRef<HTMLDivElement>(null);
  useArriveTo(doneList, tickHold.arriving);
  const { complete, reopen, busy, error: tickError } = useTodoTick(group.id);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const linkButton = useRef<HTMLButtonElement>(null);
  // Picking or Escape puts focus back on Link a todo once the picker has gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (picking || !refocus.current) return;
    refocus.current = false;
    linkButton.current?.focus();
  }, [picking]);

  if (!writer && todos.length === 0) return null;

  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const closePicker = (focusLink: boolean) => {
    setPicking(false);
    refocus.current = focusLink;
  };
  const pick = async (todoId: string) => {
    closePicker(true);
    report(await linkTodo(getSync(), entryId, todoId));
  };
  const unlink = async (todoId: string) => report(await unlinkTodo(getSync(), entryId, todoId));
  const tick = (todo: LocalTodo, isDone: boolean) =>
    tickHold.hold(todo, isDone, () => (isDone ? complete(todo) : reopen(todo)));
  // Remove, on the rows linked here (a writer's).
  const remove = (todo: LocalTodo) =>
    writer && linked.has(todo.id) ? (
      <IconButton
        label={t(`todos.remove.${kind}`, { title: todo.title })}
        icon={X}
        onPress={() => void unlink(todo.id)}
        data-entry-todo-remove=""
      />
    ) : null;
  const tree = {
    adding: true,
    fill: true,
    link: { entryId },
    className: LIST,
    now,
    timeZone,
    busy,
    onTick: tick,
  };
  const rows = { nameOf, imageOf, progressOf, tagsOf, parentOf, action: remove };

  return (
    <section aria-labelledby={`entry-todos-${entryId}`} className="space-y-2" data-entry-todos="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`entry-todos-${entryId}`} className={TITLE_SECTION}>
          {t("todos.title")}
        </h2>
        {writer && (
          <Button
            ref={linkButton}
            variant="ghost"
            size="sm"
            icon={Link2}
            onClick={() => setPicking((p) => !p)}
            expanded={picking}
            data-entry-todos-link=""
          >
            {t("todos.link")}
          </Button>
        )}
      </div>
      {writer && picking && (
        <TodoPicker
          groupId={group.id}
          linked={todos}
          now={now}
          timeZone={timeZone}
          onPick={(id) => void pick(id)}
          onClose={(reason) => closePicker(reason === "escape")}
        />
      )}
      {open.length > 0 && (
        <div ref={openList} data-todos-leaving={tickHold.leaving ? "" : undefined}>
          <TodoTree trees={open} ticksLeave label={t("todos.open")} {...tree} {...rows} />
        </div>
      )}
      {writer && todos.length === 0 && !picking && (
        <p className="text-muted text-sm">{t(`todos.empty.${kind}`)}</p>
      )}
      <TodoQuickAdd link={{ entryId }} form="full" />
      {done.length > 0 && (
        <div ref={doneList} data-entry-todos-done="">
          <TodoTree trees={done} arriving={tickHold.arriving} label={t("todos.done")} {...tree} {...rows} />
        </div>
      )}
      {(tickError || error) && <Message tone="error">{tickError || error}</Message>}
    </section>
  );
}

/** Link a todo: a combo box over the group's open todos not linked here, live. */
function TodoPicker({
  groupId,
  linked,
  now,
  timeZone,
  onPick,
  onClose,
}: {
  groupId: string;
  linked: readonly LocalTodo[];
  now: number;
  timeZone: string;
  onPick: (todoId: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(sectionText);
  const query = todosQuery(groupId);
  const rows = useLiveQuery<TodoRow>(query.sql, query.params, NO_TODOS);
  const todos = useMemo(() => toTodos(rows), [rows]);
  const [text, setText] = useState("");
  const linkedIds = useMemo(() => new Set(linked.map((t) => t.id)), [linked]);
  const options = useMemo(
    () => todoPickerOptions(todos, linkedIds, text, now, timeZone),
    [todos, linkedIds, text, now, timeZone],
  );
  return (
    <div className="w-full max-w-sm">
      <ComboBox
        label={t("todos.picker.label")}
        placeholder={t("todos.picker.placeholder")}
        options={options}
        inputValue={text}
        onInputChange={setText}
        onSelect={onPick}
        emptyText={text.trim() ? t("todos.picker.noMatch") : t("todos.picker.none")}
        onClose={onClose}
        focusOnMount
      />
    </div>
  );
}
