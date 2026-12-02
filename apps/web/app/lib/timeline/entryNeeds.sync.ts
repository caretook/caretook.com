import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { Filled } from "../sync/deviceRow";
import type { DeviceRow } from "../sync/schema";
import type { EntryRow, LocalQuery } from "./timeline.sync";

import { entryNeedId, entryNeedZSchema } from "@caretook/data/schema";
import { eq } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
import { fitsEntry } from "./groupRoles.sync";
import { timelineEntryNeeds } from "../sync/schema";
import { canWrite, forbidden, missing, nowTimestamp, readRows, toTimelineEntry } from "./timeline.sync";

// The roles an event needs someone in, on this device (`timeline_entry_need`).
// Writes queue for upload, where entryNeedService checks them again (PUT
// marks, DELETE unmarks). A row's id is derived (`entryNeedId`), so two
// devices marking one role offline make one row. Whether a need is still open
// is `openRoles`'s answer, never stored.

export type EntryNeedRow = Filled<DeviceRow<typeof timelineEntryNeeds, "id" | "role">, "role">;

/** A live entry's needs, oldest first (`openRoles` reads them). */
export const needsQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT n.id, n.role FROM timeline_entry_need n
        JOIN timeline_entry e ON e.id = n.entry_id AND e.group_id = n.group_id
        WHERE n.entry_id = ? AND e.deleted_at IS NULL AND n.role IS NOT NULL
        ORDER BY n.created_at, n.id`,
  params: [entryId],
});

/** A need, with the entry it's on. */
export type WindowNeedRow = EntryNeedRow & DeviceRow<typeof timelineEntryNeeds, "entry_id">;

/** The needs of the entries in `window` (a `… FROM timeline_entry WHERE …` tail of live ones), oldest first. */
export const windowNeedsQuery = (window: LocalQuery): LocalQuery => ({
  sql: `SELECT n.id, n.role, n.entry_id FROM timeline_entry_need n
        JOIN timeline_entry e ON e.id = n.entry_id AND e.group_id = n.group_id
        WHERE n.entry_id IN (SELECT id ${window.sql}) AND n.role IS NOT NULL
        ORDER BY n.created_at, n.id`,
  params: window.params,
});

const wrongRole = refuse("That role can't be needed on this kind of entry");

/**
 * Mark a role as needed on an event (writers). The event must be live and the
 * role one that fits it (`fitsEntry`: a built-in of an event's, or one of the
 * group's own). Idempotent: one already marked changes nothing.
 * Returns the row's id.
 */
export const addNeed = async (db: SyncDb, entryId: string, role: EntryRole): Promise<CreateResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  const entry = row && toTimelineEntry(row);
  if (!entry) return missing as Refusal;
  const { groupId } = entry;
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;

  const parsed = entryNeedZSchema.safeParse({ groupId, entryId, role });
  if (!parsed.success) return invalid("The need on the event is invalid", parsed.error);
  if (entry.kind !== "event" || !(await fitsEntry(db.drizzle, entry, role))) return wrongRole;

  const id = entryNeedId(entryId, role);
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  // Read and written together, so two quick taps make one row.
  await db.drizzle.transaction(async (tx) => {
    const there = await tx
      .select({ id: timelineEntryNeeds.id })
      .from(timelineEntryNeeds)
      .where(eq(timelineEntryNeeds.id, id));
    if (!there.length) await tx.insert(timelineEntryNeeds).values({ id, groupId, entryId, role, ...audit });
  });
  return { ok: true, id };
};

/** Unmark a need (writers; a hard delete, so it uploads as a DELETE). One already gone is fine. */
export const removeNeed = async (db: SyncDb, entryId: string, role: EntryRole): Promise<ActionResult> => {
  const id = entryNeedId(entryId, role);
  const [need] = await readRows<DeviceRow<typeof timelineEntryNeeds, "group_id">>(db, {
    sql: "SELECT group_id FROM timeline_entry_need WHERE id = ?",
    params: [id],
  });
  if (!need) return { ok: true };
  if (!need.group_id || !(await canWrite(db, need.group_id))) return forbidden;
  await db.drizzle.delete(timelineEntryNeeds).where(eq(timelineEntryNeeds.id, id));
  return { ok: true };
};
