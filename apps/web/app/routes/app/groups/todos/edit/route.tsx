import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { TodoDue, TodoRow } from "~/lib/todos/todos.sync";

import { todoPages } from "@caretook/data/i18n";
import { useEffect } from "react";
import { redirect } from "react-router";
import { QuickTags } from "~/components/tags";
import { Sheet } from "~/components/ui";
import { loadMemberRows } from "~/lib/care-groups/memberNames.sync";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { addAndAssign } from "~/lib/providers/assignees.sync";
import { useLiveQuery } from "~/lib/sync";
import { undoTodoPerson } from "~/lib/todos/todoPeople.sync";
import {
  linkedLiveEntries,
  restoreDues,
  subtasksQuery,
  todoQuery,
  toTodo,
  updateTodo,
} from "~/lib/todos/todos.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { TodoForm } from "../TodoForm";
import { newPersonFromForm, todoFromForm } from "../todoFormData";
import { loadLinkChoices, useAssigneeMembers, useCloseTodoSheet, useLinkChoices } from "../todoSheet";
import { editTodoGuard } from "~/lib/todos/todoSheets";

const NO_ROWS: TodoRow[] = [];

/** A clamped subtask's field in the edit's Undo: one per subtask, so joined saves keep each one's first due. */
const SUBTASK_DUE = "subtaskDue:";

/**
 * A person saved with the edit, as a field of its Undo (their name before, nothing after), so edits
 * joined in one action each keep theirs.
 */
const SAVED_PERSON = "savedPerson:";

/**
 * Who the edit gave the todo to, as a field of its Undo, its key the time it was saved: of the
 * edits joined in one action the last to assign anyone says who the Undo may take it from.
 */
const GAVE_TO = "gaveTo:";
/** Given to a member, to nobody or by a typed name, which the Undo takes back whatever came since. */
const NOT_SAVED = "notSaved";

const dueFields = (dues: readonly TodoDue[], due: (d: TodoDue) => Omit<TodoDue, "id">) =>
  Object.fromEntries(dues.map((d) => [`${SUBTASK_DUE}${d.id}`, due(d)]));

// Shared by web + native. `todos/:todoId/edit`: the edit sheet, over the
// list. A viewer, and a todo that's missing, deleted or in another group,
// land on the list. Its tags (`QuickTags`) sit under the form: each
// tap is its own local write, never part of Save. A save offers Undo (`recordEdit`),
// which also puts back the subtasks its new day clamped.

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [row] = await readRows<TodoRow>(db, todoQuery(params.todoId));
  const decision = editTodoGuard({
    groupId: group.id,
    search: new URL(request.url).search,
    canWrite: group.canWrite,
    todo: row ? toTodo(row) : null,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  const [memberRows, linkRows, subtaskRows] = await Promise.all([
    loadMemberRows(db, group.id),
    // No appointment picker on edit: a todo's events are link rows, which the form leaves alone.
    loadLinkChoices(db, group.id, null),
    readRows<TodoRow>(db, subtasksQuery(params.todoId)),
  ]);
  return { todo: decision.sheet, memberRows, linkRows, subtaskRows };
}

/** A local write; the list's live query shows it, and PowerSync uploads it. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const id = params.todoId;
  const form = await request.formData();
  const input = todoFromForm(form);
  const name = newPersonFromForm(form);
  const [row] = await readRows<TodoRow>(db, todoQuery(id));
  const linkedBefore = await linkedLiveEntries(db, id);
  const added = name
    ? await addAndAssign(db, group.id, name, (newPerson) => updateTodo(db, id, { ...input, newPerson }))
    : null;
  const result = added ?? (await updateTodo(db, id, input));
  if (!result.ok) return result;
  const person = added?.ok ? added.person : null;
  const before = row ? toTodo(row) : null;
  if (!before) return { ok: true };
  // Undo writes the changed fields back through the same save; its links as a whole list;
  // then each subtask the new day clamped (now at the todo's new due) to its due before.
  const [savedRow] = await readRows<TodoRow>(db, todoQuery(id));
  const clamped = result.clamped ?? [];
  const saved = savedRow ? toTodo(savedRow) : null;
  const { addEntryIds: _add, removeEntryIds: _remove, entryIds: _entries, ...fields } = input;
  const heldBy = person?.id ?? fields.contactId ?? NOT_SAVED;
  // Only an edit that changed the assignee has these fields, nobody (all null) included.
  const gave = !!person || fields.contactId !== undefined;
  const gaveTo = `${GAVE_TO}${Date.now()}`;
  recordEdit<Record<string, unknown>>({
    groupId: group.id,
    name: saved?.title || input.title,
    key: `todo:${id}`,
    before: {
      ...before,
      ...(person && { [`${SAVED_PERSON}${person.id}`]: person.name }),
      ...(gave && { [gaveTo]: heldBy }),
      entryIds: [...linkedBefore].sort(),
      ...dueFields(clamped, ({ dueOn, dueTime }) => ({ dueOn, dueTime })),
    },
    after: {
      ...fields,
      ...(person && { contactId: person.id, [`${SAVED_PERSON}${person.id}`]: null }),
      ...(gave && { [gaveTo]: null }),
      entryIds: [...(await linkedLiveEntries(db, id))].sort(),
      ...dueFields(clamped, () => ({ dueOn: saved?.dueOn ?? null, dueTime: saved?.dueTime ?? null })),
    },
    write: async (changed) => {
      const { entryIds, ...rest } = changed as { entryIds?: string[] } & Record<string, unknown>;
      const prior = Object.fromEntries(
        Object.entries(rest).filter(
          ([key]) => ![SUBTASK_DUE, SAVED_PERSON, GAVE_TO].some((prefix) => key.startsWith(prefix)),
        ),
      );
      const people = Object.entries(rest)
        .filter(([key]) => key.startsWith(SAVED_PERSON))
        .map(([key, name]) => ({ id: key.slice(SAVED_PERSON.length), name: name as string }));
      const dues = Object.entries(rest)
        .filter(([key]) => key.startsWith(SUBTASK_DUE))
        .map(([key, due]) => ({ id: key.slice(SUBTASK_DUE.length), ...(due as Omit<TodoDue, "id">) }));
      const [, whileContactId] =
        Object.entries(rest)
          .filter(([key]) => key.startsWith(GAVE_TO))
          .sort(([a], [b]) => Number(b.slice(GAVE_TO.length)) - Number(a.slice(GAVE_TO.length)))[0] ?? [];
      const now = entryIds ? await linkedLiveEntries(db, id) : [];
      const todo = await updateTodo(db, id, {
        ...prior,
        // Theirs still: given to someone else since the last of these edits, it stays so.
        ...(people.length && whileContactId && whileContactId !== NOT_SAVED
          ? { whileContactId: whileContactId as string }
          : {}),
        ...(entryIds && {
          addEntryIds: entryIds.filter((entryId) => !now.includes(entryId)),
          removeEntryIds: now.filter((entryId) => !entryIds.includes(entryId)),
        }),
      });
      if (!todo.ok) return todo;
      const restored = dues.length ? await restoreDues(db, dues) : todo;
      // A person saved with these edits goes with them, unless they've been used since.
      for (const person of people) {
        const undone = await undoTodoPerson(db, id, person);
        if (!undone.ok) return undone;
      }
      return restored;
    },
  });
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditTodoSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(todoPages);
  const close = useCloseTodoSheet();
  const group = useGroup();
  const zoneNote = useZoneNote(group.recipient?.timeZone ?? null);
  const members = useAssigneeMembers(params.groupId, loaderData.memberRows);
  const links = useLinkChoices(params.groupId, loaderData.linkRows);

  // Deleted elsewhere: nothing left to edit.
  const query = todoQuery(params.todoId);
  const rows = useLiveQuery<TodoRow>(query.sql, query.params, NO_ROWS);
  const live = rows[0] ? toTodo(rows[0]) : undefined;
  const gone = !!live?.deletedAt;
  // A subtask, or a todo with subtasks, doesn't repeat: no Repeat.
  const subQuery = subtasksQuery(params.todoId);
  const subtaskRows = useLiveQuery<TodoRow>(subQuery.sql, subQuery.params, loaderData.subtaskRows);
  const repeatable = !loaderData.todo.parentId && subtaskRows.length === 0;
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  return (
    <Sheet guardChanges={!gone} isOpen onOpenChange={(open) => !open && close()} title={t("sheet.editTitle")}>
      <TodoForm
        key={loaderData.todo.id}
        todo={loaderData.todo}
        members={members}
        meId={group.userId}
        links={links}
        zoneNote={zoneNote}
        repeatable={repeatable}
        onDone={close}
        onCancel={close}
      />
      {!gone && (
        <div className="mt-4" data-todo-edit-tags="">
          <QuickTags
            target="todo"
            recordId={params.todoId}
            label={live?.title ?? loaderData.todo.title}
            createdBy={loaderData.todo.createdBy}
            max={null}
            look="row"
          />
        </div>
      )}
    </Sheet>
  );
}
