import type { FormEvent, KeyboardEvent } from "react";
import type { LocalTodo, TodoLink } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { afterMenuCloses, Button, Field, IconButton, Message } from "~/components/ui";
import { TickBox } from "./TickBox";
import { useGroup } from "~/lib/app-shell/group";
import { feltSave } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { createTodo } from "~/lib/todos/todos.sync";
import { canHaveSubtask, isTodoWriter } from "@caretook/data/domain";

/** What the quick add needs of the todo it adds under. */
export type QuickAddParent = Pick<LocalTodo, "id" | "title" | "deletedAt" | "repeatRule">;

/** What a quick-added todo links to: a provider, a medication, or a note or event (`entryId`). */
export type QuickAddLink = TodoLink | { entryId: string };

/** Whether this person may add a todo here: a writer (`isTodoWriter`). */
export const mayAddTodo = (role: string | null | undefined) => isTodoWriter(role);

/**
 * Whether this person may add a subtask to `parent` here: a writer, and the
 * todo may take one (`canHaveSubtask`: live, not repeating, within depth).
 * `ancestors` is the parent's own chain (its parent, …, up to the top).
 */
export const mayAddSubtask = (
  role: string | null | undefined,
  ancestors: readonly unknown[],
  parent: QuickAddParent,
) => isTodoWriter(role) && canHaveSubtask(ancestors, parent);

/**
 * The one way to add a todo inline: a title
 * field over `createTodo`, under `parent` (a subtask), with `link` (a
 * provider's, medication's, note's or event's page), or both (a linked
 * subtask, so it shows on the page). Enter adds and keeps the field focused
 * and open for the next; a failed write says so inline. `full` (a page's band)
 * shows the field with its Add button. `compact` (a list row's, shown by its
 * ⋯'s Add step; it needs a parent) looks like the step it will make (the
 * row puts it last in its steps, B-2385): a greyed tick (`GREYED_TICK`), then
 * the name field in the title's place, the shared field at its small size. It
 * takes focus once the menu has closed, and its close button (lucide `X`, at
 * the row's end, for touch) or Escape calls `onClose` (the row hides it and
 * puts focus back on its ⋯).
 * Nothing for a non-writer or a parent that can't take a subtask.
 */
export function TodoQuickAdd({
  parent,
  ancestors = [],
  link,
  form,
  onClose,
}: (
  | {
      form: "compact";
      parent: QuickAddParent;
      /** Its close button, or Escape in its field. */
      onClose: () => void;
    }
  | {
      form: "full";
      /** Without one, a top-level todo. */
      parent?: QuickAddParent;
      onClose?: never;
    }
) & {
  /** The parent's own chain (its parent, …, up to the top). */
  ancestors?: readonly unknown[];
  /** What the new todo links to. */
  link?: QuickAddLink;
}) {
  const group = useGroup();
  const t = useText(todoText);
  const compact = form === "compact";
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // Opened from a menu: focus waits for the menu to close and put focus back on its button.
  useEffect(() => (compact ? afterMenuCloses(() => field.current?.focus()) : undefined), [compact]);
  if (parent ? !mayAddSubtask(group.role, ancestors, parent) : !mayAddTodo(group.role)) return null;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const title = value.trim();
    if (!title || busy) return;
    setBusy(true);
    setError(null);
    void createTodo(getSync(), group.id, { title, parentId: parent?.id, ...link })
      .then((result) => {
        if (!result.ok) return setError(result.error);
        feltSave("form");
        setValue("");
      })
      .catch((err: unknown) => {
        console.error(parent ? "Couldn't add the subtask" : "Couldn't add the todo", err);
        setError(t("writeFailed"));
      })
      .finally(() => setBusy(false));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    if (onClose) onClose();
    else setValue("");
  };

  const adds = parent ? "subtask" : "todo";
  return (
    <div data-todo-quick-add={form}>
      <form className="space-y-2" onSubmit={submit} data-subtask-add="">
        <div className={compact ? "flex items-center gap-3" : "flex items-end gap-2"}>
          {compact && (
            // The step to be: a greyed tick where its tick will be (a context row's look, `TodoRow`).
            <TickBox
              greyed
              checked={false}
              disabled
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              data-subtask-add-tick=""
            />
          )}
          <Field label={t(`quickAdd.${adds}.label`)} labelHidden kind="input" className="min-w-0 flex-1">
            {(control) => (
              <input
                {...control}
                ref={field}
                type="text"
                // As a step: the shared field, small (`-my-1` keeps the row to a title's height), in the title's weight.
                className={compact ? `${control.className} input-sm -my-1 font-medium` : control.className}
                placeholder={t(`quickAdd.${adds}.placeholder`)}
                value={value}
                onChange={(e) => setValue(e.currentTarget.value)}
                onKeyDown={onKeyDown}
              />
            )}
          </Field>
          {compact && (
            <IconButton
              icon={X}
              label={t("quickAdd.close", { title: parent?.title ?? "" })}
              onPress={onClose}
              className="-my-1 -me-2 shrink-0"
            />
          )}
          {!compact && (
            <Button
              type="submit"
              variant="outlined"
              icon={Plus}
              disabled={!value.trim()}
              busy={busy}
              busyLabel={t("quickAdd.adding")}
            >
              {t(`quickAdd.${adds}.add`)}
            </Button>
          )}
        </div>
        {error && <Message tone="error">{error}</Message>}
      </form>
    </div>
  );
}
