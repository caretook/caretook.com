import type { TodoLink, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { useCallback, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { useNow } from "~/lib/live-notes/editors.sync";
import { linkedTodosQuery, toTodos } from "~/lib/todos/todos.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { todoOrder } from "@caretook/data/domain";

const NO_TODOS: TodoRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

/**
 * The open todos linked to one provider, medication or event, in list order
 * (`todoOrder`: overdue, today, later days, undated), live and re-evaluated
 * once a minute; members' names for the assignee ("you" for me). `shown`
 * is whether the list is up: while there are open todos (a tick's Undo is
 * the shared toast, so it needs no list). The todos wait for the members' first answer, so an assignee
 * is never "Former member" just because the names haven't loaded.
 */
export function useLinkedTodos(link: TodoLink) {
  const group = useGroup();
  const t = useText(todoText);
  const timeZone = group.recipient?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = useNow(60_000);
  const query = linkedTodosQuery(group.id, link);
  const rows = useLiveQuery<TodoRow>(query.sql, query.params, NO_TODOS);
  const mq = membersQuery(group.id);
  const { rows: members, fresh: membersAnswered } = useLiveRows<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const todos = useMemo(
    () => (membersAnswered ? todoOrder(toTodos(rows), now, timeZone) : []),
    [membersAnswered, rows, now, timeZone],
  );
  const nameOf = useCallback(
    (userId: string) =>
      userId === group.userId
        ? t("linked.you")
        : (members.find((m) => m.user_id === userId)?.name ?? t("linked.formerMember")),
    [members, group.userId, t],
  );

  return { todos, nameOf, now, timeZone, shown: todos.length > 0 };
}
