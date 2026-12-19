import type { SearchPageData } from "./loadSearch";
import type { LocalTodo, SubtaskProgressRow } from "~/lib/todos/todos.sync";
import type { SearchTodoRow } from "~/lib/search/searchPage.sync";
import type { ParsedSearch } from "@caretook/data/domain";

import { useMemo } from "react";
import { TodoTree, useTodoTick } from "~/components/todos";
import { Message } from "~/components/ui";
import { useNow } from "~/lib/live-notes/editors.sync";
import { searchTodoTreesQuery } from "~/lib/search/searchPage.sync";
import { useLiveQuery } from "~/lib/sync";
import { progressByParent, subtaskProgressQuery, toTodos } from "~/lib/todos/todos.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { notesSnippet } from "@caretook/data/domain";
import { NotesSnippet } from "./resultParts";

const NO_PROGRESS: SubtaskProgressRow[] = [];

/**
 * The todos found, each in its whole tree (B-2529): the shared `TodoTree`,
 * as on the Todos page, from the top todo down, done steps struck in place,
 * best match first. A tree with several matches shows once. Only the rows
 * that matched are marked: their title's words, and a line from their notes
 * when the match is only there. Every row ticks and unticks for whoever may
 * (`useTodoTick`, with its Undo); a ticked one stays, as it's still a match.
 * The rows are live, so a tick shows at once, not when the index catches up.
 */
export function SearchTodos({
  groupId,
  hits,
  found,
  notes,
  search,
  timeZone,
  tagsOf,
  nameOf,
  imageOf,
}: {
  groupId: string;
  /** The shown trees, by their top todos' ids, best match first. */
  hits: readonly { id: string }[];
  /** The trees' rows as the search read them, and which of them matched. */
  found: SearchPageData["todos"];
  /** The matched todos' notes, by id. */
  notes: Readonly<Record<string, string>>;
  search: ParsedSearch;
  /** The recipient's zone: due days and times are theirs. */
  timeZone: string;
  /** A todo's tags, live, the ones the text names first. */
  tagsOf: (todoId: string) => readonly { id: string; name: string }[];
  nameOf: (userId: string) => string;
  imageOf: (userId: string) => string | null;
}) {
  const now = useNow(60_000);
  const query = searchTodoTreesQuery(
    groupId,
    hits.map((h) => h.id),
  );
  const rows = useLiveQuery<SearchTodoRow>(query.sql, query.params, found.rows);
  const progressQuery = subtaskProgressQuery(groupId);
  const progressRows = useLiveQuery<SubtaskProgressRow>(progressQuery.sql, progressQuery.params, NO_PROGRESS);
  const progress = useMemo(() => progressByParent(progressRows), [progressRows]);
  const { complete, reopen, busy, error } = useTodoTick(groupId);
  const trees = useMemo(() => {
    const byRoot = new Map(todoTrees(toTodos(rows), { now, timeZone }).map((tree) => [tree.todo.id, tree]));
    return hits.flatMap((h) => byRoot.get(h.id) ?? []);
  }, [rows, hits, now, timeZone]);
  const matched = useMemo(() => new Set(found.matched), [found.matched]);
  const rowOf = (todo: LocalTodo) => {
    if (!matched.has(todo.id)) return {};
    const snippet = notesSnippet([todo.title], notes[todo.id], search);
    return {
      search,
      // No empty footer: the row's claim sits on its last line (`TodoRow`).
      footer: snippet && <NotesSnippet snippet={snippet} />,
      "data-result": "todo",
      "data-result-id": todo.id,
      "data-done": todo.doneAt ? "" : undefined,
    };
  };

  return (
    <>
      <TodoTree
        trees={trees}
        adding
        // The rows leave the sides to their list.
        className="divide-base-300 border-base-300 divide-y rounded-box border px-3"
        rowOf={rowOf}
        now={now}
        timeZone={timeZone}
        busy={busy}
        onTick={(todo, done) => void (done ? complete(todo) : reopen(todo))}
        nameOf={nameOf}
        imageOf={imageOf}
        progressOf={(id) => progress.get(id)}
        tagsOf={tagsOf}
      />
      {error && <Message tone="error">{error}</Message>}
    </>
  );
}
