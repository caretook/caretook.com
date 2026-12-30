import type { DeviceRow, timelineEntryProviders } from "../sync/schema";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";
import type { SuggestedEvent } from "./paperSuggest";

import { dayKeyIn } from "../timeline/timelineDays";
import { toTimelineEntries } from "../timeline/timeline.sync";

// The group's events as a paper's check matches them to the paper (`visitFor`): each one's day where it took
// place, and the contacts linked to it. The events themselves are `linkableEventsNearQuery`'s.

export type LinkedContactRow = DeviceRow<typeof timelineEntryProviders, "entry_id" | "provider_id">;

/** The contacts linked to these entries. */
export const eventContactsQuery = (ids: readonly string[]): LocalQuery => ({
  sql: `SELECT entry_id, provider_id FROM timeline_entry_provider
        WHERE entry_id IN (SELECT value FROM json_each(?)) ORDER BY entry_id, provider_id`,
  params: [JSON.stringify(ids)],
});

/** One live event of the group, or none. */
export const eventByIdQuery = (groupId: string, id: string): LocalQuery => ({
  sql: "SELECT * FROM timeline_entry WHERE id = ? AND group_id = ? AND kind = 'event' AND deleted_at IS NULL",
  params: [id, groupId],
});

/** The events a paper may have come from: one that was cancelled never took place. */
export const toSuggestedEvents = (
  events: EntryRow[],
  linked: readonly LinkedContactRow[],
): SuggestedEvent[] =>
  toTimelineEntries(events)
    .filter((event) => !event.cancelledAt)
    .map(({ id, occurredAt, timeZone }) => ({
      id,
      day: dayKeyIn(occurredAt, timeZone),
      providerIds: linked.flatMap((link) =>
        link.entry_id === id && link.provider_id ? [link.provider_id] : [],
      ),
    }));
