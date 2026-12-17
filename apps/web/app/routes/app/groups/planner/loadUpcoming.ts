import type { SyncDb } from "~/lib/sync";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow, LocalQuery, MemberRow } from "~/lib/timeline/timeline.sync";
import type { ContactRow, PastTextRow, RescheduledTargetRow } from "~/lib/appointments/upcomingQueries.sync";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { WindowNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { SubtaskProgressRow, TodoRow } from "~/lib/todos/todos.sync";
import type { GroupTagRow, TagRow } from "~/lib/tags/tags.sync";
import type { UpcomingFilters } from "./upcomingFilters";

import { PAGE_SIZE } from "~/lib/core/paging";
import { groupRecordTagsQuery, tagsQuery } from "~/lib/tags/tags.sync";
import { recipientQuery } from "~/lib/medications/medications.sync";
import type { RecipientRow } from "~/lib/medications/medications.sync";
import { toPreviews } from "~/lib/live-notes/notes.sync";
import { subtaskProgressQuery, todosQuery, todoTreesQuery } from "~/lib/todos/todos.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { historyCutoff } from "~/lib/appointments/upcoming";
import { plannerEntryFilters, upcomingEntryFilters } from "./upcomingFilters";
import {
  pastDocumentsQuery,
  pastQueries,
  pastTextCondition,
  pastTextQuery,
  rescheduledTargetsQuery,
  upcomingQueries,
} from "~/lib/appointments/upcomingQueries.sync";

// The first render's rows for Upcoming and its Past tab, read from the
// device's local copy by the routes' loaders; the hooks (`useUpcomingData`,
// `usePastEvents`) take over with live queries over the same rows.

/** What both lists read besides their entries; `documents` is the list's own (only its entries' documents). */
const shared = (db: SyncDb, groupId: string, documents: LocalQuery) =>
  Promise.all([
    readRows<MemberRow>(db, membersQuery(groupId)),
    readRows<NoteDocRow>(db, documents),
    readRows<RescheduledTargetRow>(db, rescheduledTargetsQuery(groupId)),
    readRows<GroupTagRow>(db, groupRecordTagsQuery(groupId, "entry")),
  ]);

/**
 * The Planner tab's rows at `now`, with the recipient (whose zone the due
 * todos are worked out in). `asked` filters the window as `useUpcomingData`
 * does (`upcomingEntryFilters`); the tags are the hook's to apply.
 */
export const loadUpcoming = async (
  db: SyncDb,
  groupId: string,
  asked: Pick<UpcomingFilters, "show" | "authors">,
  now = new Date(),
) => {
  const queries = upcomingQueries(groupId, upcomingEntryFilters(asked), now);
  const [
    entryRows,
    contactRows,
    [memberRows, documentRows, targetRows, entryTagRows],
    recipientRows,
    todoTagRows,
    progressRows,
    todoRows,
    peopleRows,
    needRows,
    roleRows,
    tagRows,
  ] = await Promise.all([
    readRows<EntryRow>(db, queries.entries),
    readRows<ContactRow>(db, queries.contacts),
    shared(db, groupId, queries.documents),
    readRows<RecipientRow>(db, recipientQuery(groupId)),
    readRows<GroupTagRow>(db, groupRecordTagsQuery(groupId, "todo")),
    // Parents' "n of m done": one query for the list.
    readRows<SubtaskProgressRow>(db, subtaskProgressQuery(groupId)),
    // The trees' rows, cut per day on the device (`plannerDayTrees`).
    readRows<TodoRow>(db, todoTreesQuery(groupId)),
    readRows<EntryMemberRow>(db, queries.people),
    readRows<WindowNeedRow>(db, queries.needs),
    readRows<GroupRoleRow>(db, queries.roles),
    readRows<TagRow>(db, tagsQuery(groupId)),
  ]);
  return {
    entryRows,
    contactRows,
    memberRows,
    documentRows,
    targetRows,
    recipientRows,
    todoRows,
    progressRows,
    peopleRows,
    needRows,
    roleRows,
    tagRows,
    entryTagRows,
    todoTagRows,
  };
};

export type UpcomingRows = Awaited<ReturnType<typeof loadUpcoming>>;

/**
 * The Past tab's first page. Its `cutoff` (where the past ends) is fixed
 * for the visit, so a growing page never waits on a moving query; an event
 * that starts while you look shows on the next visit. `authors` and `tags`
 * filter as `usePastEvents` does (`plannerEntryFilters`); with the search
 * box's text `q`, only the matching events (`pastTextCondition`). The text
 * and documents are every author's, as the hook reads them. With them, the
 * done todos the tab lists (`doneListed`; the hook builds and places the
 * trees), their tags, the recipient (whose zone their dues are in) and
 * parents' progress.
 */
export const loadPast = async (
  db: SyncDb,
  groupId: string,
  { authors, tags }: { authors: readonly string[]; tags: readonly string[] },
  q = "",
  now = new Date(),
) => {
  const cutoff = historyCutoff(now);
  const tagRows = await readRows<TagRow>(db, tagsQuery(groupId));
  const filtersBy = (people: readonly string[]) =>
    plannerEntryFilters(
      people,
      tags,
      tagRows.map((t) => t.id),
    );
  const anyAuthor = filtersBy([]);
  const [
    textRows,
    [memberRows, documentRows, targetRows, entryTagRows],
    doneRows,
    todoTagRows,
    recipientRows,
    progressRows,
  ] = await Promise.all([
    readRows<PastTextRow>(db, pastTextQuery(groupId, anyAuthor, cutoff)),
    shared(db, groupId, pastDocumentsQuery(groupId, anyAuthor, cutoff)),
    readRows<TodoRow>(db, todosQuery(groupId, { done: true, doneListed: true })),
    readRows<GroupTagRow>(db, groupRecordTagsQuery(groupId, "todo")),
    readRows<RecipientRow>(db, recipientQuery(groupId)),
    readRows<SubtaskProgressRow>(db, subtaskProgressQuery(groupId)),
  ]);
  const match = pastTextCondition(textRows, toPreviews(documentRows), q);
  const queries = pastQueries(groupId, { ...filtersBy(authors), match }, PAGE_SIZE, cutoff);
  const [entryRows, contactRows] = await Promise.all([
    readRows<EntryRow>(db, queries.entries),
    readRows<ContactRow>(db, queries.contacts),
  ]);
  return {
    cutoff,
    textRows,
    entryRows,
    contactRows,
    memberRows,
    documentRows,
    targetRows,
    tagRows,
    entryTagRows,
    todoTagRows,
    doneRows,
    recipientRows,
    progressRows,
  };
};

export type PastRows = Awaited<ReturnType<typeof loadPast>>;
