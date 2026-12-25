import type { EntryFilters, LocalQuery } from "../timeline/timeline.sync";
import type { DeviceRow, providers, timelineEntries, timelineEntryProviders } from "../sync/schema";

import { windowMembersQuery } from "../timeline/entryMembers.sync";
import { windowNeedsQuery } from "../timeline/entryNeeds.sync";
import { windowDocumentsQuery } from "../live-notes/notes.sync";
import { groupRolesQuery } from "../timeline/groupRoles.sync";
import { UPCOMING_HORIZON_DAYS, upcomingWindow } from "../timeline/timeline.sync";

// The Planner tab's local queries, built on `lib/timeline/timeline.sync`'s
// window (which shares the timeline's filter conditions). Pure, so web:unit
// tests them.

const DAY_MS = 86_400_000;

/**
 * The moment the Planner tab's window is built from: the start of `now`'s UTC
 * day, so the live query changes once a day, never on the clock's 30 s tick
 * (B-910). The window then holds a little more than what's upcoming at `now`
 * (items that passed earlier that day), and the screen splits them by the
 * live clock (`upcomingSections`); its far end is a day further out, and
 * `inUpcomingHorizon` keeps the horizon at `now`'s.
 */
export const windowStart = (now: Date | number) =>
  new Date(Math.floor(new Date(now).getTime() / DAY_MS) * DAY_MS);

/** A provider linked to a listed entry: the link's ends, then the provider's name, type and how to reach them. */
export type ContactRow = DeviceRow<typeof timelineEntryProviders, "entry_id" | "provider_id"> &
  DeviceRow<typeof providers, "name" | "type" | "is_primary" | "deleted_at" | "phones" | "address">;

/**
 * The providers linked to the entries in `window` (a `… FROM timeline_entry
 * WHERE …` tail, such as `upcomingWindow`), in link order: one live query
 * for the whole list, never one per row. Deleted providers are included
 * (greyed in the "with …" line, never called).
 */
export const contactsQuery = (window: LocalQuery): LocalQuery => ({
  sql: `SELECT l.entry_id, l.provider_id, p.name, p.type, p.is_primary, p.deleted_at, p.phones, p.address
        FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
        WHERE l.entry_id IN (SELECT id ${window.sql})
        ORDER BY l.entry_id, l.created_at, l.id`,
  params: window.params,
});

/**
 * The Planner tab's entries, their linked providers, their documents (the
 * previews), the people on them and the roles they need, for one window,
 * and the group's own roles, whose names the people read as (one query for
 * the list, never one per row).
 */
export const upcomingQueries = (
  groupId: string,
  filters: EntryFilters,
  now: Date | number,
): Record<"entries" | "contacts" | "documents" | "people" | "needs" | "roles", LocalQuery> => {
  const window = upcomingWindow(groupId, filters, windowStart(now), UPCOMING_HORIZON_DAYS + 1);
  return {
    entries: { sql: `SELECT * ${window.sql}`, params: window.params },
    contacts: contactsQuery(window),
    documents: windowDocumentsQuery(groupId, window),
    people: windowMembersQuery(window),
    needs: windowNeedsQuery(window),
    roles: groupRolesQuery(groupId),
  };
};

/** True while an entry starts within Upcoming's horizon from `now` (the window reads a day more). */
export const inUpcomingHorizon = (entry: { occurredAt: string }, now: Date | number) =>
  new Date(entry.occurredAt).getTime() < new Date(now).getTime() + UPCOMING_HORIZON_DAYS * DAY_MS;

/** A rescheduled event's new one: its id and start (local text). */
export type RescheduledTargetRow = DeviceRow<typeof timelineEntries, "id" | "occurred_at">;

/**
 * The group's events that others were rescheduled to (not deleted), for
 * "Rescheduled to …": the new event may be outside the list's window (one
 * moved past its horizon), so it's looked up on its own.
 */
export const rescheduledTargetsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, occurred_at FROM timeline_entry
        WHERE group_id = ? AND deleted_at IS NULL
          AND id IN (SELECT rescheduled_to FROM timeline_entry WHERE group_id = ? AND rescheduled_to IS NOT NULL)`,
  params: [groupId, groupId],
});
