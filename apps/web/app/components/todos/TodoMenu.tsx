import type { Words } from "@caretook/data/i18n";
import type { MenuEntry } from "~/components/ui";
import type { LocalTodo, RemovedTodos } from "~/lib/todos/todos.sync";

import { ArrowDown, ArrowUp, Ellipsis, ListPlus, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { ENGLISH, tallyText, todos as todoText } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useManageTags } from "~/components/tags";
import { Menu, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useText } from "~/lib/i18n/useText";
import { activeWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { moveTodo, removeTodo, restoreTodo, skipTodo } from "~/lib/todos/todos.sync";
import { listSearch, TODO_SHEET_STATE } from "~/lib/todos/todoSheets";
import { RepeatDeleteDialog } from "./RepeatDeleteDialog";
import { useTodoTick } from "./useTodoTick";

/** A delete's toast: "Deleted: Hospital stay and 2 subtasks". */
export const deletedLabel = (title: string, subtasks: number, words: Words = ENGLISH) =>
  subtasks > 0
    ? words.of(tallyText)("todo.deletedWith", { title, count: subtasks })
    : words.of(tallyText)("todo.deleted", { title });

/**
 * A step's place among the siblings its tree shows (`TodoTree`): the shown
 * one above and below it (null at either end). Move up and Move down show
 * by them and move it past them, hidden siblings between staying put.
 */
export type StepPlace = { above: string | null; below: string | null };

const TOAST_DATA = { "data-todo-delete-toast": "" } as const;

/** Record a delete in the recent-actions store: its toast and Undo bring the tree back. */
const recordDelete = (removed: RemovedTodos) =>
  recordAction({
    groupId: removed.groupId,
    label: deletedLabel(removed.title, removed.rows.length - 1, activeWords()),
    toastData: TOAST_DATA,
    undo: () => restoreTodo(getSync(), removed),
  });

/**
 * A writer's ⋯ on a todo (B-1022): the one menu on its rows (`TodoRow`) and
 * its page's header. Add subtask (with `onAddSubtask`: a row's, opening its
 * quick add; disabled while it's open, `addingSubtask`) comes first; Manage tags (`useManageTags`, for whoever
 * `canTagRecord` allows) after Edit. Edit opens the edit sheet, which closes back to where
 * it was opened (the list under it keeps its chip and scroll); Reopen, once
 * it's done; Delete, at once, with its subtasks (every level), its toast
 * offering Undo ("Deleted: … and 2 subtasks"), or, for an open repeating
 * todo, the choice of skipping this one (no Undo) or stopping the repeat
 * (with Undo) (`RepeatDeleteDialog`). The delete and skip are local writes
 * (`removeTodo`, `skipTodo`): a row leaves its list by its live query;
 * `onDelete` hears one as it's sent (the page then goes back to its list),
 * and `onDeleteFailed` each of those refused or thrown. A step in a tree
 * (`place`) has Move up (not the first shown) and Move down (not the last), after
 * Manage tags: a local write (`moveTodo`) moving it past the shown step there,
 * focus back on this ⋯ once the row has moved.
 * Readers get nothing.
 */
export function TodoMenu({
  todo,
  onAddSubtask,
  addingSubtask = false,
  onDelete,
  onDeleteFailed,
  place,
  className = "",
}: {
  todo: Pick<LocalTodo, "id" | "groupId" | "title" | "doneAt" | "repeatRule" | "createdBy">;
  /** Add subtask: given where the todo may take one here (a row opens its quick add). */
  onAddSubtask?: () => void;
  /** Its Add step field is open already: Add step is disabled (B-2385). */
  addingSubtask?: boolean;
  onDelete?: () => void;
  onDeleteFailed?: () => void;
  /** A step's place among its shown siblings: Move up and Move down. */
  place?: StepPlace;
  /** Outer classes for the trigger (a margin). */
  className?: string;
}) {
  const group = useGroup();
  const t = useText(todoText);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const tick = useTodoTick(todo.groupId);
  // The repeat choice is mounted once Delete is first asked (a list's rows hold none
  // until then); it stays, so closing gives focus back to the ⋯.
  const [asked, setAsked] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manage = useManageTags({
    target: "todo",
    recordId: todo.id,
    label: todo.title,
    createdBy: todo.createdBy,
  });
  // After a move, the row's new place takes focus back to its ⋯ (a moved row can lose it).
  const moved = useRef(false);
  const above = place?.above;
  const below = place?.below;
  const at = place && `${above}:${below}`;
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    document.querySelector<HTMLElement>(`[data-todo-menu="${todo.id}"]`)?.focus();
  }, [at, todo.id]);
  if (!group.canWrite) return null;

  const done = !!todo.doneAt;
  const asksRepeat = !!todo.repeatRule && !done;
  // Over the Todos list, the list under the sheet keeps its chip.
  const onList = pathname === appUrls.todos(todo.groupId);
  const edit = () =>
    void navigate(appUrls.editTodo(todo.groupId, todo.id, onList ? listSearch(search) : undefined), {
      // Closing the sheet goes back here; the list under it stays where it was scrolled.
      state: TODO_SHEET_STATE,
      preventScrollReset: true,
    });
  const failed = (e: unknown) => {
    console.error("Couldn't change the todo", e);
    setError(t("writeFailed"));
  };
  const move = (direction: "up" | "down", past: string) => {
    setError(null);
    moved.current = true;
    moveTodo(getSync(), todo.id, direction, past)
      .then((result) => {
        if (result.ok) return;
        moved.current = false;
        setError(result.error);
      })
      .catch((e: unknown) => {
        moved.current = false;
        failed(e);
      });
  };
  // A delete or skip, told to `onDelete` as it's sent and to `onDeleteFailed` if it doesn't land.
  const send = async <R extends { ok: boolean }>(write: () => Promise<R>) => {
    setOpen(false);
    onDelete?.();
    let landed = false;
    try {
      const result = await write();
      landed = result.ok;
      return result;
    } finally {
      if (!landed) onDeleteFailed?.();
    }
  };
  const remove = () => {
    send(() => removeTodo(getSync(), todo.id))
      .then((result) => {
        if (!result.ok) return setError(result.error);
        if (result.removed) recordDelete(result.removed);
      })
      .catch(failed);
  };
  const skip = () => {
    send(() => skipTodo(getSync(), todo.id))
      .then((result) => !result.ok && setError(result.error))
      .catch(failed);
  };
  const askDelete = () => {
    setError(null);
    if (!asksRepeat) return remove();
    setAsked(true);
    setOpen(true);
  };
  const items: MenuEntry[] = [
    !!onAddSubtask && {
      id: "add-subtask",
      label: t("menu.addSubtask"),
      icon: ListPlus,
      isDisabled: addingSubtask,
      onAction: onAddSubtask,
    },
    { id: "edit", label: t("menu.edit"), icon: Pencil, onAction: edit },
    manage.item,
    !!above && {
      id: "move-up",
      label: t("menu.moveUp"),
      icon: ArrowUp,
      onAction: () => move("up", above),
    },
    !!below && {
      id: "move-down",
      label: t("menu.moveDown"),
      icon: ArrowDown,
      onAction: () => move("down", below),
    },
    done && {
      id: "reopen",
      label: t("menu.reopen"),
      icon: RotateCcw,
      isDisabled: tick.busy,
      onAction: () => void tick.reopen(todo),
    },
    { id: "delete", label: t("menu.delete"), icon: Trash2, tone: "danger", onAction: askDelete },
  ];
  const message = error ?? tick.error;

  return (
    <>
      <Menu
        label={t("menu.label", { title: todo.title })}
        items={items}
        variant="ghost"
        size="sm"
        shape="square"
        className={`shrink-0 ${className}`}
        data-todo-menu={todo.id}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </Menu>
      {message && <Message tone="error">{message}</Message>}
      {manage.sheet}
      {asked && (
        <RepeatDeleteDialog
          open={open}
          title={todo.title}
          onClose={() => setOpen(false)}
          onSkip={skip}
          onStop={remove}
        />
      )}
    </>
  );
}
