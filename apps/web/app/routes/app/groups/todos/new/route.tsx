import type { Route } from "./+types/route";
import type { Location } from "react-router";
import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { PrefillEntryRow } from "~/lib/todos/todos.sync";

import { entryMembers, todoPages, todos as todoText } from "@caretook/data/i18n";
import { NOTE_DOCUMENT_KINDS } from "@caretook/data/schema";
import { useMemo } from "react";
import { redirect, useLocation } from "react-router";
import { Sheet, toast } from "~/components/ui";
import { loadMemberRows } from "~/lib/care-groups/memberNames.sync";
import { todoDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { TODO_PREFILL_PARAMS } from "~/lib/todos/urls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { addAndAssign } from "~/lib/providers/assignees.sync";
import { undoTodoPerson } from "~/lib/todos/todoPeople.sync";
import { createTodo, prefillEntryQuery } from "~/lib/todos/todos.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { TodoForm } from "../TodoForm";
import { newPersonFromForm, todoFromForm } from "../todoFormData";
import { loadLinkChoices, useAssigneeMembers, useCloseTodoSheet, useLinkChoices } from "../todoSheet";
import { newTodoGuard } from "~/lib/todos/todoSheets";

// Shared by web + native. `todos/new`: the add sheet, over the list. It can
// start with a due day (`?dueOn=`), from a provider's, medication's or
// appointment's page its link (`?providerId=`, `?medicationId=`, `?eventId=`),
// and from quick entry's Edit a whole draft (history state, its writer's
// only). A viewer lands on the list. `?entryId=` links any live note or event:
// an event's shows in the picker, a note's is a hidden field, and an id
// that's neither is ignored. Either is saved as a link row with the todo.

/**
 * The URL's prefills. Quick entry's drafts once came in the URL and can still
 * be in someone's history, for the next person's Back: one is known by its
 * title, and none of it is read.
 */
const prefillQuery = (search: string) => {
  const query = new URLSearchParams(search);
  return query.has("title") ? new URLSearchParams() : query;
};

type EntryPrefill = { eventId: string | null; entryId: string | null };

/** The link prefills: `eventId` as given (else `entryId` when it's a live event), and `entryId` when it's a live note or event. */
const entryPrefill = async (db: SyncDb, groupId: string, query: URLSearchParams): Promise<EntryPrefill> => {
  const eventId = query.get(TODO_PREFILL_PARAMS.eventId);
  const entryId = query.get(TODO_PREFILL_PARAMS.entryId);
  const [entry] = entryId ? await readRows<PrefillEntryRow>(db, prefillEntryQuery(groupId, entryId)) : [];
  if (entry?.kind === "event" && !eventId) return { eventId: entry.id, entryId: null };
  const linkable = !!entry && (NOTE_DOCUMENT_KINDS as readonly (string | null)[]).includes(entry.kind);
  return { eventId, entryId: linkable ? entry.id : null };
};

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const decision = newTodoGuard({
    groupId: group.id,
    search: new URL(request.url).search,
    canWrite: group.canWrite,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  const { db } = context.get(sessionContext);
  const entry = await entryPrefill(db, group.id, prefillQuery(new URL(request.url).search));
  const [memberRows, linkRows] = await Promise.all([
    loadMemberRows(db, group.id),
    loadLinkChoices(db, group.id, entry.eventId),
  ]);
  return { memberRows, linkRows, entry };
}

/** The Undo of a new person saved with the todo; a refusal shows in a toast, as the sheet is gone. */
const undoOrSay = async (db: SyncDb, todoId: string, person: { id: string; name: string }) => {
  try {
    const undone = await undoTodoPerson(db, todoId, person);
    if (!undone.ok) toast({ message: undone.error });
  } catch (e) {
    console.error("Couldn't undo the new person", e);
    toast({ message: textOf(todoText)("writeFailed") });
  }
};

/** A local write; the list's live query shows it, and PowerSync uploads it. */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const input = todoFromForm(form);
  const name = newPersonFromForm(form);
  const added = name
    ? await addAndAssign(db, group.id, name, (newPerson) => createTodo(db, group.id, { ...input, newPerson }))
    : null;
  const result = added ?? (await createTodo(db, group.id, input));
  if (!result.ok) return result;
  if (added?.ok) {
    const { id, person } = added;
    toast({
      message: textOf(entryMembers)("assign.saved", { name: person.name }),
      undo: () => void undoOrSay(db, id, person),
      data: { "data-person-saved": person.id },
    });
  }
  await saveHeldTags(db, group.id, "todo", [result.id], form);
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function NewTodoSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(todoPages);
  const close = useCloseTodoSheet();
  const group = useGroup();
  const zoneNote = useZoneNote(group.recipient?.timeZone ?? null);
  const { search, state, key } = useLocation() as Location<unknown>;
  const draft = useMemo(() => todoDraftFrom(state), [state]);
  const members = useAssigneeMembers(params.groupId, loaderData.memberRows);
  const links = useLinkChoices(params.groupId, loaderData.linkRows);
  const query = prefillQuery(search);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("sheet.addTitle")}>
      <TodoForm
        // A new draft or a new URL is a new form.
        key={draft ? key : search}
        members={members}
        meId={group.userId}
        dueOn={draft ? draft.dueOn : query.get(TODO_PREFILL_PARAMS.dueOn)}
        prefill={
          draft ?? {
            providerId: query.get(TODO_PREFILL_PARAMS.providerId),
            medicationId: query.get(TODO_PREFILL_PARAMS.medicationId),
            eventId: loaderData.entry.eventId,
            entryId: loaderData.entry.entryId,
          }
        }
        links={links}
        zoneNote={zoneNote}
        // From the Planner's Upcoming, a save lands on the Todos tab;
        // from a list filtered to Done, on the list without that filter.
        onDone={() => close({ saved: true, added: true })}
        onCancel={() => close()}
      />
    </Sheet>
  );
}
