import type { SyncDb } from "~/lib/sync";
import type { TodoOrigin } from "~/lib/todos/todoOrigin";
import type { TodoRow } from "~/lib/todos/todos.sync";

import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { readRows } from "~/lib/timeline/timeline.sync";
import { todoOriginFromState } from "~/lib/todos/todoOrigin";
import { todoQuery } from "~/lib/todos/todos.sync";

/** Whether the todo whose page is at `url` is still there (a delete takes its steps too). */
const isLiveTodo = async (db: SyncDb, url: string) => {
  const id = url.split(/[?#]/)[0]!.split("/").pop()!;
  const [row] = await readRows<TodoRow>(db, todoQuery(id));
  return !!row && !row.deleted_at;
};

/**
 * Deleted from its own page: back to where the page was opened from (the page
 * would only say it's gone), or to the fallback (the list; easy roles: the
 * Timeline) when that was another todo that's gone too, such as its own step.
 * Counts the deletes sent (`deleting`) and not failed (`deleteFailed`): one
 * that failed leaves a later delete by someone else to read as theirs, and
 * doesn't hide another still in flight.
 */
export function useLeaveOnDelete({
  db,
  groupId,
  deleted,
  origin,
  easy,
}: {
  db: SyncDb;
  groupId: string;
  deleted: boolean;
  origin: TodoOrigin;
  easy: boolean;
}) {
  const navigate = useNavigate();
  const removedHere = useRef(0);
  const deleting = useCallback(() => void (removedHere.current += 1), []);
  const deleteFailed = useCallback(() => void (removedHere.current -= 1), []);
  useEffect(() => {
    if (!deleted || removedHere.current <= 0) return;
    const leave = (url: string) => void navigate(url, { replace: true });
    if (origin.where !== "todo") return leave(origin.url);
    let left = false;
    void isLiveTodo(db, origin.url)
      .catch(() => false)
      .then((live) => {
        if (!left) leave(live ? origin.url : todoOriginFromState(groupId, null, easy).url);
      });
    return () => void (left = true);
  }, [db, groupId, deleted, origin, easy, navigate]);
  return { deleting, deleteFailed };
}
