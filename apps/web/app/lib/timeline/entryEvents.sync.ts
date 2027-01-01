import type { ActionResult } from "../core/api";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, noteDocuments, timelineEntries } from "../sync/schema";
import type { EntryCondition, EntryRow, LocalQuery } from "./timeline.sync";

import { canLinkToEvent, entryEventId, EVENT_LINK_KINDS } from "@caretook/data/schema";
import { eq } from "drizzle-orm";
import { refuse } from "../core/api";
import { timelineEntryEvents } from "../sync/schema";
import { canWrite, forbidden, missing, nowTimestamp, readIn, readRows } from "./timeline.sync";
import { toLocalTimestamp } from "./timestamps.sync";

// Which events an entry (a vital, dose, symptom, note or lab results) belongs
// to, on this device: the entry ↔ event links (`timeline_entry_event`), many
// to many. Both ends are timeline entries: here `x` is the entry and `ev` the
// event, and a pair is always given in that order. Writes queue for upload,
// where entryEventService checks them again (PUT links, DELETE unlinks). A
// link's id comes from its pair (`entryEventId`), so two devices linking one
// pair offline make one row.
//
// Soft-deleting an entry or an event keeps its link rows; every read here
// joins live rows only, so an Undo of the delete brings the links back.
// One live query per list, never one per row.

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** An event's live linked entries, oldest first. */
export const eventEntriesQuery = (eventId: string): LocalQuery => ({
  sql: `SELECT x.* FROM timeline_entry_event l
        JOIN timeline_entry x ON x.id = l.entry_id AND x.group_id = l.group_id
        WHERE l.event_id = ? AND x.deleted_at IS NULL
        ORDER BY x.occurred_at, x.id`,
  params: [eventId],
});

/** The documents of an event's live linked notes and lab results, as `NoteDocRow`s (their preview text: `previewText`). */
export const eventEntryDocumentsQuery = (eventId: string): LocalQuery => ({
  sql: `SELECT d.id, d.snapshot, d.text,
               (SELECT json_group_array(u.data) FROM note_update u WHERE u.document_id = d.id) AS updates
        FROM timeline_entry_event l
        JOIN timeline_entry x ON x.id = l.entry_id AND x.group_id = l.group_id
        JOIN note_document d ON d.id = x.id
        WHERE l.event_id = ? AND x.deleted_at IS NULL
        ORDER BY d.id`,
  params: [eventId],
});

/** The live events an entry belongs to, soonest first. */
export const entryEventsQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT ev.* FROM timeline_entry_event l
        JOIN timeline_entry ev ON ev.id = l.event_id AND ev.group_id = l.group_id
        WHERE l.entry_id = ? AND ev.deleted_at IS NULL
        ORDER BY ev.occurred_at, ev.id`,
  params: [entryId],
});

/** How many choices a picker lists at most: the closest in time. */
export const LINKABLE_NEAR_LIMIT = 20;

/** A choice in either picker: the entry, with its document's text (a note's or lab results'). */
export type LinkableRow = EntryRow & DeviceRow<typeof noteDocuments, "text">;

/** A time as the pickers measure from it: an all-day entry stands at its day's middle, not at midnight. */
const standsAt = (row: string) =>
  `(julianday(${row}.occurred_at) + CASE WHEN ${row}.all_day = 1 THEN 0.5 ELSE 0 END)`;

/** What a picker's time is measured from, and whether entries with a contact stand before the others. */
type Near = { at: string; allDay?: boolean; contactsFirst?: boolean };

/** Live entries of `kinds` with no link to `otherId`, the closest to it in time first. */
const nearQuery = (
  ends: { offered: "entry_id" | "event_id"; other: "entry_id" | "event_id"; otherId: string },
  kinds: readonly string[],
  groupId: string,
  { at, allDay, contactsFirst }: Near,
  match?: EntryCondition | null,
): LocalQuery => ({
  sql: `SELECT e.*, d.text FROM timeline_entry e
        LEFT JOIN note_document d ON d.id = e.id
        WHERE e.group_id = ? AND e.kind IN (SELECT value FROM json_each(?)) AND e.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM timeline_entry_event l WHERE l.${ends.offered} = e.id AND l.${ends.other} = ?)
          ${match ? `AND ${match.sql}` : ""}
        ORDER BY ${contactsFirst ? "EXISTS (SELECT 1 FROM timeline_entry_provider p WHERE p.entry_id = e.id) DESC, " : ""}abs(${standsAt("e")} - (julianday(?) + ?)), e.id
        LIMIT ${LINKABLE_NEAR_LIMIT}`,
  params: [
    groupId,
    JSON.stringify(kinds),
    ends.otherId,
    ...(match?.params ?? []),
    toLocalTimestamp(at),
    allDay ? 0.5 : 0,
  ],
});

/**
 * What can still be linked to an event: live entries of `EVENT_LINK_KINDS`
 * not linked to it yet, the closest in time to `near` first. `match` narrows
 * them to a search's (`entryMatchCondition("e.id", …)`).
 */
export const linkableEntriesNearQuery = (
  groupId: string,
  eventId: string,
  near: { at: string; allDay?: boolean },
  match?: EntryCondition | null,
) =>
  nearQuery(
    { offered: "entry_id", other: "event_id", otherId: eventId },
    EVENT_LINK_KINDS,
    groupId,
    near,
    match,
  );

/** The live events, past or ahead, an entry isn't linked to yet, the closest in time to `near` first. */
export const linkableEventsNearQuery = (
  groupId: string,
  entryId: string,
  near: Near,
  match?: EntryCondition | null,
) => nearQuery({ offered: "event_id", other: "entry_id", otherId: entryId }, ["event"], groupId, near, match);

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const eventMissing = refuse("That event is gone. It may have been deleted.");
const wrongKind = refuse(
  "Only vitals, doses, symptoms, notes, lab results and paperwork can be linked to an event",
);

type EndRow = Filled<DeviceRow<typeof timelineEntries, "group_id" | "kind">, "kind">;

const liveEnd = async (db: SyncDb, id: string) => {
  const [row] = await readRows<EndRow>(db, {
    sql: "SELECT group_id, kind FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  return row;
};

/** The row a link inserts (also for writers that link inside their own transaction). */
export const entryEventRow = (db: SyncDb, groupId: string, entryId: string, eventId: string) => {
  const now = nowTimestamp();
  return {
    id: entryEventId(entryId, eventId),
    groupId,
    entryId,
    eventId,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/**
 * Link an entry to an event (writers). Both must be live, in one group, the
 * event an event and the entry one of `EVENT_LINK_KINDS`. Idempotent: linking
 * a pair that's already linked changes nothing.
 */
export const linkToEvent = async (db: SyncDb, entryId: string, eventId: string): Promise<ActionResult> => {
  const entry = await liveEnd(db, entryId);
  if (!entry?.group_id) return missing;
  const event = await liveEnd(db, eventId);
  if (event?.group_id !== entry.group_id) return eventMissing;
  if (!canLinkToEvent(entry.kind) || event.kind !== "event") return wrongKind;
  if (!(await canWrite(db, entry.group_id))) return forbidden;

  const row = entryEventRow(db, entry.group_id, entryId, eventId);
  // Looked up inside the write: two taps in a row make one row.
  await db.drizzle.transaction(async (tx) => {
    const [linked] = await readIn<DeviceRow<typeof timelineEntryEvents, "id">>(tx, {
      sql: "SELECT id FROM timeline_entry_event WHERE id = ?",
      params: [row.id],
    });
    if (!linked) await tx.insert(timelineEntryEvents).values(row);
  });
  return { ok: true };
};

/**
 * Remove a link (writers; a hard delete, so it uploads as a DELETE); the
 * entry and the event stay. Unlinking what isn't linked is fine.
 */
export const unlinkFromEvent = async (
  db: SyncDb,
  entryId: string,
  eventId: string,
): Promise<ActionResult> => {
  const id = entryEventId(entryId, eventId);
  const [link] = await readRows<DeviceRow<typeof timelineEntryEvents, "group_id">>(db, {
    sql: "SELECT group_id FROM timeline_entry_event WHERE id = ?",
    params: [id],
  });
  if (!link) return { ok: true };
  if (!link.group_id || !(await canWrite(db, link.group_id))) return forbidden;
  await db.drizzle.delete(timelineEntryEvents).where(eq(timelineEntryEvents.id, id));
  return { ok: true };
};
