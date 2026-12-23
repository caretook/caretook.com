import type { DeviceRow, todos as todoTable } from "~/lib/sync/schema";
import type { LinkedTodoRow, SubtaskProgressRow, TodoHolder, TodoLink } from "~/lib/todos/todos.sync";
import type { LocalQuery, MemberRow } from "~/lib/timeline/timeline.sync";
import type { TodoParentRef } from "./TodoRow";

import { todos as todoText } from "@caretook/data/i18n";
import { useCallback, useMemo } from "react";
import { useGroupRecordTags } from "~/components/tags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { useNow } from "~/lib/live-notes/editors.sync";
import {
  assignedTodosQuery,
  linkedTodosQuery,
  progressByParent,
  subtaskProgressQuery,
  todoAncestorsQuery,
  toTodos,
} from "~/lib/todos/todos.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";

type AncestorRow = DeviceRow<typeof todoTable, "id" | "parent_id" | "title">;

const NO_TODOS: LinkedTodoRow[] = [];
const NO_MEMBERS: MemberRow[] = [];
const NO_PROGRESS: SubtaskProgressRow[] = [];
const NO_ANCESTORS: AncestorRow[] = [];

/**
 * What a linked list's `TodoTree` needs (a provider's, medication's or
 * entry's Todos): the todos linked here (open ones, or with `done` done ones
 * too) and every live todo under them (`linkedTodosQuery`), for `todoTrees`;
 * `linked`, the ids linked themselves; and the rows' helpers, each one live
 * query for the list: members' names ("you" for me) and pictures, parents'
 * progress, tags, and `parentOf`. A linked step whose parent isn't listed
 * stands as a top row of its own (`todoTrees`' rule for a parent it wasn't
 * given), with "Part of <parent>" as on the Todos page's subtasks on their
 * own; `parentOf` answers only for such parents (and theirs, for its quick
 * add's chain), so a step under its listed parent shows no "Part of". The
 * clock re-evaluates once a minute. The todos wait for the members' first
 * answer, so an assignee is never "Former member" just because the names
 * haven't loaded.
 */
export function useLinkedTodos(link: TodoLink, { done = false }: { done?: boolean } = {}) {
  const group = useGroup();
  return useListedTodos(linkedTodosQuery(group.id, link, { done }));
}

/** The same for the todos someone has (`assignedTodosQuery`). */
export function useAssignedTodos(holder: TodoHolder) {
  const group = useGroup();
  return useListedTodos(assignedTodosQuery(group.id, holder));
}

function useListedTodos(query: LocalQuery) {
  const group = useGroup();
  const t = useText(todoText);
  const timeZone = group.recipient?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = useNow(60_000);
  const rows = useLiveQuery<LinkedTodoRow>(query.sql, query.params, NO_TODOS);
  const mq = membersQuery(group.id);
  const { rows: members, fresh: membersAnswered } = useLiveRows<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const todos = useMemo(() => (membersAnswered ? toTodos(rows) : []), [membersAnswered, rows]);
  const linked = useMemo(() => new Set(rows.flatMap((r) => (Number(r.linked) ? [r.id] : []))), [rows]);

  const pq = subtaskProgressQuery(group.id);
  const progressRows = useLiveQuery<SubtaskProgressRow>(pq.sql, pq.params, NO_PROGRESS);
  const progress = useMemo(() => progressByParent(progressRows), [progressRows]);
  const progressOf = useCallback((todoId: string) => progress.get(todoId), [progress]);
  const tags = useGroupRecordTags(group.id, "todo");
  const tagsOf = useCallback((todoId: string) => tags.get(todoId), [tags]);

  // The parents not listed, of the steps that stand on their own.
  const unlisted = useMemo(() => {
    const ids = new Set(todos.map((todo) => todo.id));
    return [
      ...new Set(todos.flatMap((todo) => (todo.parentId && !ids.has(todo.parentId) ? [todo.parentId] : []))),
    ].sort();
  }, [todos]);
  const aq = todoAncestorsQuery(unlisted);
  const ancestorRows = useLiveQuery<AncestorRow>(aq.sql, aq.params, NO_ANCESTORS);
  const parents = useMemo(
    () =>
      new Map<string, TodoParentRef>(
        ancestorRows.map((r) => [r.id, { id: r.id, title: r.title ?? "", parentId: r.parent_id }]),
      ),
    [ancestorRows],
  );
  const parentOf = useCallback((parentId: string) => parents.get(parentId), [parents]);

  const nameOf = useCallback(
    (userId: string) =>
      userId === group.userId
        ? t("linked.you")
        : (members.find((m) => m.user_id === userId)?.name ?? t("linked.formerMember")),
    [members, group.userId, t],
  );
  const imageOf = useCallback(
    (userId: string) => members.find((m) => m.user_id === userId)?.image,
    [members],
  );

  return { todos, linked, nameOf, imageOf, progressOf, tagsOf, parentOf, now, timeZone };
}
