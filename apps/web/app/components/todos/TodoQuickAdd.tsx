import type { FormEvent, KeyboardEvent } from "react";
import type { LocalTodo, TodoLink } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { ListPlus, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { afterMenuCloses, Button, Field, IconButton, Message } from "~/components/ui";
import { GREYED_TICK } from "./todoGuides";
import { useGroup } from "~/lib/app-shell/group";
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
 * and open for the next; a failed write says so inline. `compact` (a list
 * row, a tree; it needs a parent) is an icon-only "Add subtask to <title>"
 * button that opens the field in place, and Escape closes it; `full` (a
 * page's band) shows the field with its Add button. `inline` (a compact
 * one on a tree's row, B-980) lays its parts into the row's title line: the
 * closed button at the line's end, the opened field on its own full-width
 * line below. A compact one given `open` (a list row's, opened from its ⋯'s
 * Add step) has no opening button and looks like the step it will make (the
 * row puts it last in its steps, B-2385): a greyed tick (`GREYED_TICK`), then
 * the name field in the title's place, the shared field at its small size. It shows while `open`, takes focus once
 * the menu has closed, and its close button (lucide `X`, at the row's end,
 * for touch) or Escape calls `onClose` (the row puts focus back on its ⋯).
 * Nothing for a non-writer or a parent that can't take a subtask.
 */
export function TodoQuickAdd({
  parent,
  ancestors = [],
  link,
  form,
  inline = false,
  open: shown,
  onClose,
  className = "",
}: (
  | {
      form: "compact";
      parent: QuickAddParent;
      /** Its button and field are items of the title line it sits in (a wrapping flex row). */
      inline?: boolean;
      /** Opened from elsewhere (a row's ⋯): no button of its own; the field shows while true. */
      open?: boolean;
      /** Escape on an `open` one's field. */
      onClose?: () => void;
    }
  | {
      form: "full";
      /** Without one, a top-level todo. */
      parent?: QuickAddParent;
      inline?: never;
      open?: never;
      onClose?: never;
    }
) & {
  /** The parent's own chain (its parent, …, up to the top). */
  ancestors?: readonly unknown[];
  /** What the new todo links to. */
  link?: QuickAddLink;
  /** Classes for the outer element (`inline`: for the opened field). */
  className?: string;
}) {
  const group = useGroup();
  const t = useText(todoText);
  const [ownOpen, setOpen] = useState(form === "full");
  const opened = shown !== undefined;
  const open = opened ? shown : ownOpen;
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const formId = useId();
  // Opened from a menu: focus waits for the menu to close and put focus back on its button.
  useEffect(
    () => (opened && open ? afterMenuCloses(() => field.current?.focus()) : undefined),
    [opened, open],
  );
  if (parent ? !mayAddSubtask(group.role, ancestors, parent) : !mayAddTodo(group.role)) return null;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const title = value.trim();
    if (!title || busy) return;
    setBusy(true);
    setError(null);
    void createTodo(getSync(), group.id, { title, parentId: parent?.id, ...link })
      .then((result) => (result.ok ? setValue("") : setError(result.error)))
      .catch((err: unknown) => {
        console.error(parent ? "Couldn't add the subtask" : "Couldn't add the todo", err);
        setError(t("writeFailed"));
      })
      .finally(() => setBusy(false));
  };

  const close = () => {
    setValue("");
    setError(null);
    if (opened) return onClose?.();
    setOpen(false);
    opener.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    if (form === "compact") close();
    else setValue("");
  };

  const compact = form === "compact";
  const adds = parent ? "subtask" : "todo";
  return (
    // `contents` when inline: the button and the field join the title line's flex row.
    <div className={inline ? "contents" : `space-y-2 ${className}`} data-todo-quick-add={form}>
      {compact && !opened && (
        // Its own gap from the row's other controls (`ml-1`; inline, the line's gap
        // and `ms-auto` at its end), so a tap lands on it. Inline, `-my-1` keeps the
        // small button to the title's line height, and `z-10` lifts it over a card's link.
        <IconButton
          ref={opener}
          icon={ListPlus}
          label={t("quickAdd.addTo", { title: parent?.title ?? "" })}
          expanded={open}
          controls={formId}
          className={inline ? "relative z-10 -my-1 ms-auto shrink-0" : "ml-1"}
          onPress={() => (open ? close() : setOpen(true))}
        />
      )}
      {open && (
        <form
          id={formId}
          className={inline ? `relative z-10 basis-full space-y-2 ${className}` : "space-y-2"}
          onSubmit={submit}
          data-subtask-add=""
        >
          <div className={opened ? "flex items-center gap-3" : "flex items-end gap-2"}>
            {opened && (
              // The step to be: a greyed tick where its tick will be (a context row's look, `TodoRow`).
              <input
                type="checkbox"
                className={GREYED_TICK}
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
                  className={opened ? `${control.className} input-sm -my-1 font-medium` : control.className}
                  placeholder={t(`quickAdd.${adds}.placeholder`)}
                  // Opened from its button: straight to typing.
                  // eslint-disable-next-line jsx-a11y/no-autofocus -- the person just asked for the field
                  autoFocus={compact && !opened}
                  value={value}
                  onChange={(e) => setValue(e.currentTarget.value)}
                  onKeyDown={onKeyDown}
                />
              )}
            </Field>
            {opened && (
              <IconButton
                icon={X}
                label={t("quickAdd.close", { title: parent?.title ?? "" })}
                onPress={close}
                className="-my-1 -me-2 shrink-0"
              />
            )}
            {!compact && (
              <Button
                type="submit"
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
      )}
    </div>
  );
}
