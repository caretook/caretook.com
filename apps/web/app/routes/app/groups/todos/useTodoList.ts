import type { LocalTodo, SubtaskProgressRow, TodoRow } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { holderIdOf } from "@caretook/data/domain";
import { groupPages } from "@caretook/data/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { useGroupRecordTags, useGroupTags } from "~/components/tags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import {
  progressByParent,
  subtaskProgressQuery,
  todosQuery,
  todoTreesQuery,
  toTodos,
} from "~/lib/todos/todos.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { matchesText, textTokens } from "~/lib/core/textFilter";
import { tagIdsOn, tagsFilterOf } from "~/lib/tags/tagFilter";
import { showsTodo, todoSections, whoOf } from "~/lib/todos/todoList";
import { doneTreePage, listedMatches, splitTrees, todoTrees } from "~/lib/todos/todoTreeView";
import { todoStatusOf, todoViewOf } from "~/lib/todos/todoView";
import { useHeldRows } from "./useHeldRows";

/** The todos a tree shows: its own and its subtasks', not the ancestors kept as context. */
const shownIn = (node: TodoTreeNode<LocalTodo>): number =>
  (node.context ? 0 : 1) + node.children.reduce((n, child) => n + shownIn(child), 0);

/** How many done trees a page of the Done list shows. */
export const DONE_PAGE = 20;

const MINUTE = 60_000;

/** Now, moving once a minute, so overdue and today follow the clock. */
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export type TodoListRows = {
  openRows: TodoRow[];
  doneRows: TodoRow[];
  memberRows: MemberRow[];
  progressRows: SubtaskProgressRow[];
};

/**
 * The todo list's data, live: the open trees the filter shows, in sections
 * (in the recipient's zone), the Done page, members' names, the group's
 * tags and each todo's. The filter comes from `?who=`; with none it's
 * Everyone. A repeated `?tag=` keeps the todos with any of those tags (ones the
 * group has; any other is dropped). `text` (the search box) keeps
 * the todos whose title or assignee has every word typed.
 * The open list is trees: one query of the group's open
 * todos and the trees' done subtasks (`todoTreesQuery`), built here with the
 * filters (who, tag, text) as the match, so a match keeps its subtree and
 * its ancestors as context rows. Done is trees too (B-1016): one query of the
 * done todos Done lists (`doneListed`: a done subtask of an open tree is
 * struck in that tree instead), built with the same match and paged a whole
 * tree at a time (`doneTreePage`, newest completion first), so older matches
 * are found too. The group's one progress query gives parents' "n of m
 * done". With `?subtasks=own` each open matching todo is its
 * own row (`splitTrees`, no context rows), Done lists every done todo (no
 * `doneListed`) on its own row, and `parentOf` gives a subtask's "Part of"
 * from the open and done rows read. With `?status=done` there are no open
 * sections: Done is the whole list (and the tags offered are the done
 * todos'). A row
 * just ticked keeps its place for a moment (`holdFor`, `useHeldRows`).
 */
export function useTodoList(groupId: string, initial: TodoListRows, text = "") {
  const group = useGroup();
  const t = useText(groupPages);
  const words = useWords();
  const { search } = useLocation();
  const timeZone = group.recipient?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = useMinuteClock();

  const openQuery = todoTreesQuery(groupId);
  const openRows = useLiveQuery<TodoRow>(openQuery.sql, openQuery.params, initial.openRows);
  const liveOpen = useMemo(() => toTodos(openRows), [openRows]);

  const progressQuery = subtaskProgressQuery(groupId);
  const progressRows = useLiveQuery<SubtaskProgressRow>(
    progressQuery.sql,
    progressQuery.params,
    initial.progressRows,
  );
  const progress = useMemo(() => progressByParent(progressRows), [progressRows]);
  const progressOf = useCallback((todoId: string) => progress.get(todoId), [progress]);

  const who = whoOf(search);
  const view = todoViewOf(search);
  const status = todoStatusOf(search);
  const doneListed = view === "tree";
  const tags = useGroupTags(groupId);
  const chosenTags = useMemo(() => tagsFilterOf(search, tags), [search, tags]);
  const tagsOf = useGroupRecordTags(groupId, "todo");

  const memberQuery = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(memberQuery.sql, memberQuery.params, initial.memberRows);
  const nameOf = useCallback(
    (userId: string) =>
      userId === group.userId
        ? t("members.you")
        : (members.find((m) => m.user_id === userId)?.name ?? t("members.former")),
    [members, group.userId, t],
  );
  const imageOf = useCallback(
    (userId: string) => members.find((m) => m.user_id === userId)?.image,
    [members],
  );
  const tokens = useMemo(() => textTokens(text), [text]);
  const matches = useCallback(
    (todo: LocalTodo) =>
      matchesText(
        tokens,
        todo.title,
        todo.assigneeName ?? todo.contact?.name,
        members.find((m) => m.user_id === holderIdOf(todo))?.name,
      ),
    [tokens, members],
  );

  const [doneLimit, setDoneLimit] = useState(DONE_PAGE);
  // Every done todo Done may list is read, and the trees built and paged here (who, tag and text
  // are the trees' match, as in the open list, so a page of the table would cut trees and miss matches).
  const doneQuery = todosQuery(groupId, { done: true, doneListed });
  const doneRows = useLiveQuery<TodoRow>(doneQuery.sql, doneQuery.params, initial.doneRows);
  const liveDone = useMemo(() => toTodos(doneRows), [doneRows]);
  // While a tick's hold lasts, the lists are placed by the rows as they were, each shown as it is now.
  const { open, done: doneAll, asNow, holdFor, leaving } = useHeldRows(groupId, liveOpen, liveDone);
  const whoAndTextMatch = useCallback(
    (t: LocalTodo) => showsTodo(who, t, group.userId) && matches(t),
    [who, group.userId, matches],
  );
  const listMatches = useCallback(
    (t: LocalTodo) =>
      whoAndTextMatch(t) &&
      (!chosenTags.length || !!tagsOf.get(t.id)?.some((l) => chosenTags.some((c) => c.id === l.id))),
    [whoAndTextMatch, chosenTags, tagsOf],
  );
  const donePage = useMemo(() => {
    const { trees, more } = doneTreePage(doneAll, {
      now,
      timeZone,
      matches: listMatches,
      split: view === "own",
      limit: doneLimit,
    });
    return { trees: asNow(trees), more };
  }, [doneAll, now, timeZone, listMatches, view, doneLimit, asNow]);
  // The React Compiler memoizes it.
  const showMoreDone = () => setDoneLimit((n) => n + DONE_PAGE);

  const sections = useMemo(
    () =>
      status === "done"
        ? []
        : todoSections(
            (view === "own" ? splitTrees : todoTrees)(open, {
              now,
              timeZone,
              matches: listMatches,
            }),
            now,
            timeZone,
            words,
          ).map((section) => ({ ...section, trees: asNow(section.trees) })),
    [status, view, open, listMatches, now, timeZone, words, asNow],
  );

  /**
   * The tags that would show a todo, given who and the text (not the tags chosen): those on an open
   * tree's listed matches or on any done todo, past the page too. Only the open sheet calls it.
   */
  const availableTags = () => {
    const trees = (view === "own" ? splitTrees : todoTrees)(open, {
      now,
      timeZone,
      matches: whoAndTextMatch,
    });
    const listed = [
      ...(status === "done" ? [] : listedMatches(trees, whoAndTextMatch, (t) => !t.doneAt)),
      ...doneAll.filter(whoAndTextMatch),
    ];
    return tagIdsOn(
      listed.map((t) => t.id),
      tagsOf,
    );
  };

  // On their own, a subtask's "Part of": its parent among the rows read (a parent in neither shows no line).
  const parents = useMemo(
    () => (view === "own" ? new Map([...open, ...doneAll].map((t) => [t.id, t])) : null),
    [view, open, doneAll],
  );
  const parentOf = useMemo(
    () => (parents ? (parentId: string) => parents.get(parentId) : undefined),
    [parents],
  );

  const shown = useMemo(
    () =>
      [...sections.flatMap((section) => section.trees), ...donePage.trees].reduce(
        (n, tree) => n + shownIn(tree),
        0,
      ),
    [sections, donePage.trees],
  );

  return {
    status,
    who,
    view,
    shown,
    tags,
    chosenTags,
    tagsOf,
    availableTags,
    sections,
    done: donePage.trees,
    moreDone: donePage.more,
    showMoreDone,
    nameOf,
    imageOf,
    progressOf,
    parentOf,
    holdFor,
    leaving,
    now,
    timeZone,
  };
}
