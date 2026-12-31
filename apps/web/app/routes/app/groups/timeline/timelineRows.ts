import type { SyncDb } from "~/lib/sync";
import type { EntryProviderLinkRow } from "~/lib/providers/entryProviders";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryFilters, EntryRow, MemberRow, ReadingRow } from "~/lib/timeline/timeline.sync";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { CarePeriodRow } from "~/lib/care-periods/carePeriods.sync";
import type { GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { WhenRange } from "~/lib/timeline/timelineFilterQuery.sync";

import { windowDocumentsQuery } from "~/lib/live-notes/notes.sync";
import { timelineLinksQuery } from "~/lib/providers/providers.sync";
import { timelineMembersQuery } from "~/lib/timeline/entryMembers.sync";
import { groupRolesQuery } from "~/lib/timeline/groupRoles.sync";
import {
  fromLocalTimestamp,
  historyQuery,
  historyWindow,
  membersQuery,
  readingsQuery,
  readRows,
} from "~/lib/timeline/timeline.sync";
import { PAGE_SIZE } from "~/lib/core/paging";
import { historyCutoff } from "~/lib/appointments/upcoming";
import { carePeriodsQuery } from "~/lib/care-periods/carePeriods.sync";
import { aheadQueries } from "./aheadQueries";
import { daySummaryQuery, summaryScope, summarySince } from "~/lib/timeline/daySummary.sync";
import { localTimeZone } from "~/lib/core/format";

// The timeline's first screenful, read from the device's local copy
// (PowerSync) by the route's loader; `useTimelineData` takes over from there
// with live queries over the same rows. Its own module (no hooks), so the
// loader's chunk stays small.

/**
 * The rows the first render needs: the history up to `cutoff` (and a jump's
 * `before`), and what's ahead of it (within the When choice's range, `when`).
 * `nutritionOnly` (the filter set's) has the day summaries read food and drink.
 */
export const loadTimelineRows = async (
  db: SyncDb,
  groupId: string,
  filters: EntryFilters,
  {
    before = null,
    when = null,
    nutritionOnly = false,
  }: { before?: string | null; when?: WhenRange | null; nutritionOnly?: boolean } = {},
  cutoff = historyCutoff(new Date()),
) => {
  const ahead = aheadQueries(groupId, filters, cutoff, when);
  const [
    entryRows,
    memberRows,
    readingRows,
    documentRows,
    linkRows,
    peopleRows,
    nextRows,
    periodRows,
    roleRows,
  ] = await Promise.all([
    readRows<EntryRow>(db, historyQuery(groupId, filters, PAGE_SIZE, cutoff, before)),
    readRows<MemberRow>(db, membersQuery(groupId)),
    readRows<ReadingRow>(db, readingsQuery(groupId)),
    // Only the shown entries' documents (their previews), over the same window.
    readRows<NoteDocRow>(
      db,
      windowDocumentsQuery(groupId, historyWindow(groupId, filters, PAGE_SIZE, cutoff, before)),
    ),
    readRows<EntryProviderLinkRow>(db, timelineLinksQuery(groupId, filters, PAGE_SIZE, cutoff, before)),
    readRows<EntryMemberRow>(db, timelineMembersQuery(groupId, filters, PAGE_SIZE, cutoff, before)),
    readRows<EntryRow>(db, ahead.next),
    // The care periods' track (the current-period line and the markers).
    readRows<CarePeriodRow>(db, carePeriodsQuery(groupId)),
    // The group's own roles, whose names the people line reads.
    readRows<GroupRoleRow>(db, groupRolesQuery(groupId)),
  ]);
  const oldest = entryRows.at(-1)?.occurred_at;
  // The day summaries: whole days from the oldest loaded one's baseline (`summaryScope`: which kinds, if any).
  const since = summarySince(oldest ? fromLocalTimestamp(oldest) : null, cutoff, localTimeZone());
  const summaryRows = await readRows<EntryRow>(
    db,
    daySummaryQuery(groupId, since, cutoff, summaryScope(filters, nutritionOnly), before),
  );
  return {
    cutoff,
    before,
    entryRows,
    memberRows,
    readingRows,
    documentRows,
    linkRows,
    peopleRows,
    nextRows,
    periodRows,
    roleRows,
    summaryRows,
  };
};

export type TimelineRows = Awaited<ReturnType<typeof loadTimelineRows>>;
