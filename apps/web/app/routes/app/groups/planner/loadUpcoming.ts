import type { SyncDb } from "~/lib/sync";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow, MemberRow } from "~/lib/timeline/timeline.sync";
import type { ContactRow, RescheduledTargetRow } from "~/lib/appointments/upcomingQueries.sync";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { WindowNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { SubtaskProgressRow, TodoRow } from "~/lib/todos/todos.sync";
import type { GroupTagRow, TagRow } from "~/lib/tags/tags.sync";
import type { UpcomingFilters } from "./upcomingFilters";

import { groupRecordTagsQuery, tagsQuery } from "~/lib/tags/tags.sync";
import { recipientQuery } from "~/lib/medications/medications.sync";
import type { RecipientRow } from "~/lib/medications/medications.sync";
import { subtaskProgressQuery, todoTreesQuery } from "~/lib/todos/todos.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { upcomingEntryFilters } from "./upcomingFilters";
import { rescheduledTargetsQuery, upcomingQueries } from "~/lib/appointments/upcomingQueries.sync";

// The first render's rows for Upcoming, read from the device's local copy by
// the route's loader; the hook (`useUpcomingData`) takes over with live
// queries over the same rows.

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
    memberRows,
    documentRows,
    targetRows,
    entryTagRows,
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
    readRows<MemberRow>(db, membersQuery(groupId)),
    readRows<NoteDocRow>(db, queries.documents),
    readRows<RescheduledTargetRow>(db, rescheduledTargetsQuery(groupId)),
    readRows<GroupTagRow>(db, groupRecordTagsQuery(groupId, "entry")),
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
