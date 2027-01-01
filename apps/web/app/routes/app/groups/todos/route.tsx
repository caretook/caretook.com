import { todoPages } from "@caretook/data/i18n";
import { EmptyState, Message, Page } from "~/components/ui";
import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { LocalTodo, SubtaskProgressRow, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { TAG_PARAM } from "@caretook/data/schema";
import { useCallback, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { tagOptionMark } from "~/components/tags";
import { useTodoTick } from "~/components/todos";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { isFirstLoad } from "~/lib/core/revalidate";
import { sessionContext } from "~/lib/auth/session";
import { formatOrList } from "~/lib/core/format";
import { textOf } from "~/lib/i18n/text";
import { useWords } from "~/lib/i18n/useWords";
import { subtaskProgressQuery, todosQuery, todoTreesQuery } from "~/lib/todos/todos.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { emptyDoneText, emptyTodosText, todoQueryOf } from "~/lib/todos/todoList";
import { todoViewOf } from "~/lib/todos/todoView";
import { PlannerHeader } from "../planner/PlannerHeader";
import { DoneTodos } from "./DoneTodos";
import { todoFilterBar } from "./TodoFilters";
import { TodoSections } from "./TodoSections";
import { onlyTodoSheetChanged } from "~/lib/todos/todoSheets";
import { useTodoList } from "./useTodoList";

// Shared by web + native. The Planner section's Todos tab: the group's
// todos, read from the device's local copy (live, so it works offline and
// follows other members' changes): the open ones the filter sheet's Assigned
// to shows (Everyone, or `?who=` Mine / Unassigned) and the search box's text
// (`?q=`) keeps, as trees (a subtask shows only in its tree,
// with a quick add on each row for writers; or, with `?subtasks=own`, each on
// its own row with "Part of") in sections by due, then Done (trees too); the
// sheet's Status Done (`?status=done`) lists only Done, at the top. A tick
// completes a todo on the device, with Undo; its row keeps its place until
// just after the last of a run of ticks. The add and edit sheets render
// over it (the header's Add menu opens the add sheet).

export const meta = () => [{ title: pageTitle(textOf(todoPages)("list.title")) }];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { db } = context.get(sessionContext);
  const [openRows, memberRows, progressRows] = await Promise.all([
    readRows<TodoRow>(db, todoTreesQuery(params.groupId)),
    readRows<MemberRow>(db, membersQuery(params.groupId)),
    readRows<SubtaskProgressRow>(db, subtaskProgressQuery(params.groupId)),
  ]);
  const search = new URL(request.url).search;
  const doneRows = await readRows<TodoRow>(
    db,
    todosQuery(params.groupId, { done: true, doneListed: todoViewOf(search) === "tree" }),
  );
  return { openRows, doneRows, memberRows, progressRows };
}

/**
 * The live queries follow every change and the filter is applied on the
 * device, so a filter change (same path) or a sheet opening and closing over
 * the list doesn't rerun the loader. Anything else (another group) does.
 */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  nextParams,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (isFirstLoad()) return true;
  if (currentUrl.pathname === nextUrl.pathname) return false;
  if (nextParams.groupId && onlyTodoSheetChanged(nextParams.groupId, currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}

export default function Todos({ loaderData, params }: Route.ComponentProps) {
  // The box filters as you type; the URL follows (see `SearchFilterBar`).
  const words = useWords();
  const urlQuery = todoQueryOf(useLocation().search);
  const [text, setText] = useState(urlQuery);
  const list = useTodoList(params.groupId, loaderData, text);
  const { complete, reopen, busy, error } = useTodoTick(params.groupId);
  const { holdFor } = list;
  const onTick = useCallback(
    (todo: LocalTodo, done: boolean) => void holdFor(done, () => (done ? complete(todo) : reopen(todo))),
    [holdFor, complete, reopen],
  );
  const tagsOf = useCallback((todoId: string) => list.tagsOf.get(todoId), [list.tagsOf]);
  const row = {
    nameOf: list.nameOf,
    imageOf: list.imageOf,
    now: list.now,
    timeZone: list.timeZone,
    onTick,
    busy,
    tagsOf,
    progressOf: list.progressOf,
    parentOf: list.parentOf,
  };

  return (
    <Page width="frame">
      <PlannerHeader
        bar={todoFilterBar({
          status: list.status,
          who: list.who,
          view: list.view,
          tags: list.tags,
          chosenTags: list.chosenTags,
          count: list.shown,
          available: () => ({ [TAG_PARAM]: list.availableTags() }),
          optionIcon: tagOptionMark(TAG_PARAM, list.tags),
          value: text,
          urlQuery,
          onChange: setText,
          words,
        })}
      />

      {error && <Message tone="error">{error}</Message>}

      {list.status === "done" ? (
        !list.done.length && (
          <EmptyState data-todos-empty="">
            {emptyDoneText(list.who !== "everyone" || !!list.chosenTags.length || !!text.trim(), words)}
          </EmptyState>
        )
      ) : (
        <TodoSections
          sections={list.sections}
          leaving={list.leaving}
          empty={emptyTodosText(
            list.who,
            text,
            list.chosenTags.length
              ? formatOrList(
                  list.chosenTags.map((t) => t.name),
                  words.language,
                )
              : null,
            words,
          )}
          {...row}
        />
      )}
      <DoneTodos trees={list.done} more={list.moreDone} onMore={list.showMoreDone} {...row} />

      {/* The add and edit sheets render here, over the list. */}
      <Outlet />
    </Page>
  );
}
