import type { AssignMember } from "~/lib/care-groups/assignOptions";
import type { SyncDb } from "~/lib/sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";

import { useCallback, useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import { useCloseLatch } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useLiveQuery } from "~/lib/sync";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { todoEventChoicesQuery } from "~/lib/todos/todos.sync";
import { membersQuery, readRows, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { addedListSearch, listSearch, openedFromApp, savesToTodos } from "~/lib/todos/todoSheets";
import { RECENT_EVENT_DAYS } from "./todoLinks";

// Sheets over the todo list are child routes (`todos/new`,
// `todos/:todoId/edit`): the list stays mounted underneath, with its chip
// and scroll position. Like the medication list's sheets.

/**
 * Close the sheet by leaving its route: back, when it was opened by one of
 * the app's links; otherwise (a bookmark, a reload) the list replaces it,
 * with its chip kept. `close({ saved: true })` after a save from the
 * Planner's Add > Todo (`PLANNER_TODO_STATE`) lands on the list instead,
 * replacing the sheet. `close({ saved: true, added: true })` after a new
 * todo's save, on a list filtered to Done, lands on the list without that
 * filter (`addedListSearch`), replacing the sheet, so the new todo shows.
 * Only the first call counts.
 */
export function useCloseTodoSheet() {
  const navigate = useNavigate();
  const location = useLocation();
  const state: unknown = location.state;
  const { search } = location;
  const { id } = useGroup();
  const isFirstClose = useCloseLatch();
  return useCallback(
    (how?: { saved?: boolean; added?: boolean }) => {
      if (!isFirstClose()) return;
      const saved = how?.saved === true;
      const added = saved && how?.added === true;
      const list = added ? addedListSearch(search) : listSearch(search);
      const toList = (saved && savesToTodos(state)) || list !== listSearch(search);
      if (!toList && openedFromApp(state)) void navigate(-1);
      else void navigate(appUrls.todos(id, list), { replace: true, preventScrollReset: true });
    },
    [isFirstClose, navigate, state, search, id],
  );
}

/** The group's members as the sheet's loader reads them, so the first render has them. */
export const loadMembers = (db: SyncDb, groupId: string) => readRows<MemberRow>(db, membersQuery(groupId));

/** Who a todo can be assigned to, live: the group's members. */
export function useAssigneeMembers(groupId: string, initial: MemberRow[]): AssignMember[] {
  const q = membersQuery(groupId);
  const rows = useLiveQuery<MemberRow>(q.sql, q.params, initial);
  return useMemo(
    () => rows.map((r) => ({ userId: r.user_id, name: r.name, role: r.role, image: r.image })),
    [rows],
  );
}

// --- Link choices -----------------------------------------------------------

/** What the todo form's link pickers read: providers and medications (deleted too, for a chosen one's chip) and recent and upcoming events. */
export type LinkChoiceRows = {
  providerRows: ProviderRow[];
  medicationRows: MedicationRow[];
  eventRows: EntryRow[];
  /** The earliest event the appointment picker reads (ISO 8601): 30 days back from when the sheet opened. */
  eventsFrom: string;
  chosenEventId: string | null;
};

/** The pickers' rows as the sheet's loader reads them, so the first render has them. */
export const loadLinkChoices = async (
  db: SyncDb,
  groupId: string,
  chosenEventId: string | null,
  now = Date.now(),
): Promise<LinkChoiceRows> => {
  const eventsFrom = new Date(now - RECENT_EVENT_DAYS * 86_400_000).toISOString();
  const [providerRows, medicationRows, eventRows] = await Promise.all([
    readRows<ProviderRow>(db, providersQuery(groupId, { includeDeleted: true })),
    readRows<MedicationRow>(db, medicationsQuery(groupId, { includeDeleted: true })),
    readRows<EntryRow>(db, todoEventChoicesQuery(groupId, eventsFrom, chosenEventId)),
  ]);
  return { providerRows, medicationRows, eventRows, eventsFrom, chosenEventId };
};

/** The pickers' choices, live: a provider added on another device shows while the sheet is open. */
export function useLinkChoices(groupId: string, initial: LinkChoiceRows) {
  const pq = providersQuery(groupId, { includeDeleted: true });
  const mq = medicationsQuery(groupId, { includeDeleted: true });
  const evq = todoEventChoicesQuery(groupId, initial.eventsFrom, initial.chosenEventId);
  const providerRows = useLiveQuery<ProviderRow>(pq.sql, pq.params, initial.providerRows);
  const medicationRows = useLiveQuery<MedicationRow>(mq.sql, mq.params, initial.medicationRows);
  const eventRows = useLiveQuery<EntryRow>(evq.sql, evq.params, initial.eventRows);
  return useMemo(
    () => ({
      providers: toProviders(providerRows),
      medications: toMedications(medicationRows),
      events: toTimelineEntries(eventRows),
    }),
    [providerRows, medicationRows, eventRows],
  );
}

export type LinkChoices = ReturnType<typeof useLinkChoices>;
