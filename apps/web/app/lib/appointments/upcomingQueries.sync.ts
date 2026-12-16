import type { EntryCondition, EntryFilters, LocalQuery } from "../timeline/timeline.sync";
import type { DeviceRow, providers, timelineEntries, timelineEntryProviders } from "../sync/schema";

import { matchesText, textTokens } from "../core/textFilter";
import { entryTiming } from "./upcoming";
import { windowMembersQuery } from "../timeline/entryMembers.sync";
import { windowNeedsQuery } from "../timeline/entryNeeds.sync";
import { windowDocumentsQuery } from "../live-notes/notes.sync";
import { groupRolesQuery } from "../timeline/groupRoles.sync";
import {
  pastEventsFrom,
  pastEventsWindow,
  toEntryTimes,
  UPCOMING_HORIZON_DAYS,
  upcomingWindow,
} from "../timeline/timeline.sync";

// The Planner and Past tabs' local queries, built on `lib/timeline/timeline.sync`'s
// windows (which share the timeline's filter conditions). Pure, so web:unit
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

/** The Past tab's events (newest first, one more than `limit`) and their linked providers. */
export const pastQueries = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff: string,
): { entries: LocalQuery; contacts: LocalQuery } => {
  const window = pastEventsWindow(groupId, filters, limit, cutoff);
  return {
    entries: { sql: `SELECT * ${window.sql}`, params: window.params },
    contacts: contactsQuery(window),
  };
};

/**
 * A past event's own text for the search box: its title and place (its
 * document's text is the preview), its times (whether the list shows it yet)
 * and who logged it (the author filter, applied on the device).
 */
export type PastTextRow = DeviceRow<
  typeof timelineEntries,
  "id" | "title" | "place" | "occurred_at" | "time_zone" | "ends_at" | "all_day" | "created_by"
>;

/** What the search box matches of a past event (`PastTextRow`'s text). */
type PastText = Pick<PastTextRow, "id" | "title" | "place">;

/**
 * Every past event under the other filters (uncapped: the text filter
 * searches all of them, not the loaded page, and the result line counts
 * them), with its text, times and who logged it. Past reads it without its
 * authors, so one read answers the count and the people to offer.
 */
export const pastTextQuery = (groupId: string, filters: EntryFilters, cutoff: string): LocalQuery => {
  const from = pastEventsFrom(groupId, { ...filters, match: null }, cutoff);
  return {
    sql: `SELECT id, title, place, occurred_at, time_zone, ends_at, all_day, created_by ${from.sql}`,
    params: from.params,
  };
};

/**
 * The documents of every past event `pastTextQuery` reads (the search box
 * matches their text, and the page's previews are among them): events only,
 * never the group's notes or what's ahead.
 */
export const pastDocumentsQuery = (groupId: string, filters: EntryFilters, cutoff: string): LocalQuery =>
  windowDocumentsQuery(groupId, pastEventsFrom(groupId, { ...filters, match: null }, cutoff));

/**
 * The Past window's condition for the search box's text `q`: the events
 * whose title, place or document text (`previews`, by entry id) has every
 * word typed (`matchesText`: case and accents ignored), or null without text.
 * The ids go to the local SQL query, so paging counts only the matches.
 */
export const pastTextCondition = (
  rows: readonly PastText[],
  previews: ReadonlyMap<string, string>,
  q: string,
): EntryCondition | null => {
  if (textTokens(q).length === 0) return null;
  const ids = pastTextMatches(rows, previews, q).map((r) => r.id);
  return { sql: "timeline_entry.id IN (SELECT value FROM json_each(?))", params: [JSON.stringify(ids)] };
};

/** The rows whose title, place or document text has every word of `q`; all of them without text. */
const pastTextMatches = <R extends PastText>(
  rows: readonly R[],
  previews: ReadonlyMap<string, string>,
  q: string,
) => {
  const tokens = textTokens(q);
  return tokens.length === 0
    ? rows
    : rows.filter((r) => matchesText(tokens, r.title, r.place, previews.get(r.id)));
};

/**
 * The events the Past tab lists for `q` at `now`, every page and author: the
 * matching rows that `entryTiming` calls past (one in progress, or all day
 * today, is Upcoming's, as `pastSections` leaves it).
 */
const pastListed = (
  rows: readonly PastTextRow[],
  previews: ReadonlyMap<string, string>,
  q: string,
  now: Date,
) =>
  pastTextMatches(rows, previews, q).filter((r) => {
    const times = toEntryTimes(r);
    return times !== null && entryTiming({ id: r.id, ...times }, now) === "past";
  });

/** Who logged a row, as `?author=` writes them (lower-cased). */
const authorOf = (row: PastTextRow) => row.created_by?.toLowerCase() ?? "";

/** How many events the Past tab lists for `q` at `now` by any of `authors` (lower-cased ids; none: everyone). */
export const pastTextCount = (
  rows: readonly PastTextRow[],
  previews: ReadonlyMap<string, string>,
  q: string,
  now: Date,
  authors: readonly string[],
) =>
  pastListed(rows, previews, q, now).filter((r) => !authors.length || authors.includes(authorOf(r))).length;

/** Who logged the events `pastTextCount` counts for everyone: the people the author filter offers. */
export const pastAuthors = (
  rows: readonly PastTextRow[],
  previews: ReadonlyMap<string, string>,
  q: string,
  now: Date,
) => new Set(pastListed(rows, previews, q, now).map(authorOf));

/** A rescheduled event's new one: its id and start (local text). */
export type RescheduledTargetRow = DeviceRow<typeof timelineEntries, "id" | "occurred_at">;

/**
 * The group's events that others were rescheduled to (not deleted), for
 * "Rescheduled to …": the new event may be outside the list's window (a
 * past event rescheduled to next week), so it's looked up on its own.
 */
export const rescheduledTargetsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, occurred_at FROM timeline_entry
        WHERE group_id = ? AND deleted_at IS NULL
          AND id IN (SELECT rescheduled_to FROM timeline_entry WHERE group_id = ? AND rescheduled_to IS NOT NULL)`,
  params: [groupId, groupId],
});
