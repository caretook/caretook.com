import type { AssigneeChoice } from "./AssigneeField";
import type { AssignMember } from "~/lib/care-groups/assignOptions";
import type { LinkChoices } from "./todoSheet";
import type { ActionResult, FieldIssue } from "~/lib/core/api";
import type { LinkPick } from "~/lib/todos/linkOptions";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { common, todoPages, todos } from "@caretook/data/i18n";
import { TODO_LIMITS } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { HeldTags } from "~/components/tags";
import { Field, FormFooter, Message, TimeSelect, unfinishedDay } from "~/components/ui";
import { DayField, dayOf } from "~/components/ui/date";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { AssigneeField } from "./AssigneeField";
import { TodoLinkFields } from "./TodoLinkFields";
import { FIELD, initialRepeat, isFieldIssue, prefillRepeat, repeatOnDay } from "./todoFormData";
import { TodoRepeat } from "./TodoRepeat";

const issueFor = (issues: FieldIssue[], path: string) => issues.find((i) => i.path === path)?.message;

/** Whose a todo is, as the field starts: a saved person deleted since is nobody. */
const choiceOf = (todo: LocalTodo): AssigneeChoice => {
  if (todo.assigneeId) return { userId: todo.assigneeId };
  if (todo.contactId) return todo.contact && { contactId: todo.contactId, name: todo.contact.name };
  return todo.assigneeName ? { name: todo.assigneeName } : null;
};

/**
 * A new todo's prefills besides its due day: quick entry's Edit (a member's
 * id only when they're one; a repeat only when its rule parses), and a link
 * from a provider's, medication's or appointment's page.
 */
export type TodoFormPrefill = {
  title?: string | null;
  assigneeId?: string | null;
  dueTime?: string | null;
  providerId?: string | null;
  medicationId?: string | null;
  /** An event to link (`todos/new?eventId=`): one of the starting `entryIds`. */
  eventId?: string | null;
  /** A live note or event to link (`todos/new?entryId=`): one of the starting `entryIds`. */
  entryId?: string | null;
  repeatRule?: string | null;
};

/**
 * The record a new todo's sheet was opened from (B-947: the box suggests it
 * first): its link prefill, a provider's, a medication's or an event's or
 * note's page. An `entryId` is a note or an event; the box reads which.
 */
const cameFromOf = (prefill: TodoFormPrefill | undefined): LinkPick | null => {
  if (prefill?.providerId) return { type: "provider", id: prefill.providerId };
  if (prefill?.medicationId) return { type: "medication", id: prefill.medicationId };
  if (prefill?.eventId) return { type: "event", id: prefill.eventId };
  if (prefill?.entryId) return { type: "note", id: prefill.entryId };
  return null;
};

/**
 * Add or edit a todo: the title, who does it, an optional due day with an
 * optional time (both in the recipient's zone), how it repeats (once it
 * has a day; none for a subtask or a todo with subtasks), and optional
 * links (the shared "Link to" box: a
 * provider, a medication, any notes and events). Posts to its sheet
 * route's clientAction, which writes on the device; the shared Zod schema's
 * messages show on the fields.
 */
export function TodoForm({
  todo,
  members,
  meId,
  dueOn,
  prefill,
  links,
  zoneNote,
  repeatable = true,
  onDone,
  onCancel,
}: {
  /** Editing this todo; omit to add one. */
  todo?: LocalTodo;
  members: readonly AssignMember[];
  meId: string;
  /** A new todo's due day (a prefill). */
  dueOn?: string | null;
  /** A new todo's title, assignee, due time and links. */
  prefill?: TodoFormPrefill;
  /** What the link pickers offer. */
  links: LinkChoices;
  /** "Times are in Los Angeles time", when the device is elsewhere. */
  zoneNote: string | null;
  /** False for a subtask or a todo with subtasks: no Repeat. */
  repeatable?: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useText(todoPages);
  const c = useText(common);
  const quick = useText(todos);
  const fetcher = useFetcher<ActionResult>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const formRef = useRef<HTMLFormElement>(null);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const issues = result && !result.ok ? result.issues : [];
  const busy = fetcher.state !== "idle";
  // As the day field reads it: a prefilled day that doesn't exist is none, for Time and Repeat too.
  const startsOn = dayOf(todo?.dueOn ?? dueOn)?.toString() ?? "";
  const [day, setDay] = useState(startsOn);
  const [time, setTime] = useState(todo?.dueTime ?? prefill?.dueTime ?? "");
  const [repeat, setRepeat] = useState(() =>
    todo ? initialRepeat(todo) : prefillRepeat(prefill?.repeatRule, startsOn),
  );

  // A save closes the sheet; a refusal moves focus to the first field it's about.
  const handled = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (fetcher.data.ok) {
      onDone();
      return;
    }
    const form = formRef.current;
    const target =
      form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form?.querySelector<HTMLElement>(
        ':is([data-assignee-field], [data-link-picker]):has([data-picker-error]) :is(input:not([type="hidden"]), button)',
      );
    target?.focus();
  }, [fetcher.state, fetcher.data, onDone]);

  const unshown = issues.filter((i) => !isFieldIssue(i.path));
  const general =
    result && !result.ok && (issues.length === 0 || unshown.length > 0)
      ? (unshown[0]?.message ?? result.error)
      : undefined;
  const assigneeError = [FIELD.assigneeId, FIELD.contactId, FIELD.assigneeName]
    .map((field) => issueFor(issues, field))
    .find(Boolean);

  return (
    <fetcher.Form
      method="post"
      ref={formRef}
      className="space-y-1"
      noValidate
      onSubmit={submitOnce((e) => {
        if (unfinishedDay(e.currentTarget)) e.preventDefault();
      })}
      data-todo-form
    >
      <Field label={t("form.todo")} kind="input" required error={issueFor(issues, FIELD.title)}>
        {(control) => (
          <input
            {...control}
            name={FIELD.title}
            maxLength={TODO_LIMITS.title}
            defaultValue={todo?.title ?? prefill?.title ?? ""}
            placeholder={t("form.placeholder")}
            autoComplete="off"
            required
          />
        )}
      </Field>

      <AssigneeField
        members={members}
        meId={meId}
        initial={
          todo
            ? choiceOf(todo)
            : prefill?.assigneeId && members.some((m) => m.userId === prefill.assigneeId)
              ? { userId: prefill.assigneeId }
              : null
        }
        onlyChanged={!!todo}
        error={assigneeError}
      />

      <div className="grid gap-x-3 sm:grid-cols-2">
        {/* Half typed, the day stays as it was, so the repeat does too. */}
        <DayField
          label={t("form.due")}
          name={FIELD.dueOn}
          defaultValue={day}
          error={issueFor(issues, FIELD.dueOn)}
          onChange={(next) => {
            setDay(next);
            setRepeat((r) => repeatOnDay(r, next));
          }}
        />
        <TimeSelect
          label={t("form.time")}
          name={FIELD.dueTime}
          optional
          help={zoneNote ?? undefined}
          error={issueFor(issues, FIELD.dueTime)}
          value={time}
          onChange={setTime}
          disabled={!day}
        />
      </div>

      {repeatable && (
        <TodoRepeat
          day={day}
          dueTime={time}
          draft={repeat}
          onChange={setRepeat}
          error={issueFor(issues, FIELD.repeatRule)}
        />
      )}

      <TodoLinkFields
        choices={links}
        todoId={todo?.id ?? null}
        cameFrom={todo ? null : cameFromOf(prefill)}
        initial={{
          providerId: todo ? todo.providerId : (prefill?.providerId ?? null),
          medicationId: todo ? todo.medicationId : (prefill?.medicationId ?? null),
          // An edited todo's notes and events are its link rows (read by the fields).
          entryIds: todo ? [] : [prefill?.eventId, prefill?.entryId].filter((id): id is string => !!id),
        }}
        errors={{
          providerId: issueFor(issues, FIELD.providerId),
          medicationId: issueFor(issues, FIELD.medicationId),
        }}
      />

      {!todo && <HeldTags target="todo" />}

      {general && (
        <Message tone="error" data-form-error="">
          {general}
        </Message>
      )}

      <FormFooter
        submitLabel={todo ? c("actions.save") : quick("quickAdd.todo.add")}
        busy={busy}
        cancel={{ label: c("kit.cancel"), onCancel }}
        className="pt-3"
      />
    </fetcher.Form>
  );
}
