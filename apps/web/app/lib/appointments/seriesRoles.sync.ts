import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";

import { isPastVisit, readRole, rolesForEntry } from "@caretook/data/domain";
import { entryNeedId, seriesRoleId } from "@caretook/data/schema";
import { and, eq, inArray } from "drizzle-orm";
import { refuse } from "../core/api";
import { appointmentSeriesRoles, careGroupMembers, timelineEntryNeeds } from "../sync/schema";
import {
  canWrite,
  forbidden,
  missing,
  nowTimestamp,
  readRows,
  toTimelineEntry,
} from "../timeline/timeline.sync";

// A repeating event's roles on every visit, on this device
// (`appointment_series_role`): a row with no member is a role needed on every
// visit, a member's row their standing claim. New visits copy them on the
// server (the fill), so the device writes the series' row and, in the same
// local transaction, the role's need on each upcoming visit it already has.
// Uploads go in the transaction's order; the server checks each again
// (seriesRoleService). Loaded with the entry page, never the app's first load.

export type SeriesRoleRow = DeviceRow<typeof appointmentSeriesRoles>;
type NeedRow = DeviceRow<typeof timelineEntryNeeds>;

/** A series' roles: its needs and its standing claims, oldest first. */
export const seriesRolesQuery = (seriesId: string): LocalQuery => ({
  sql: `SELECT * FROM appointment_series_role WHERE series_id = ? AND role IS NOT NULL
        ORDER BY created_at, id`,
  params: [seriesId],
});

/**
 * What one every-visit write did, for its Undo (`undoEveryVisit`): the rows
 * it added and the rows it removed.
 */
export type EveryVisitChange = {
  groupId: string;
  added: { seriesRoles: SeriesRoleRow[]; needs: NeedRow[] };
  removed: { seriesRoles: SeriesRoleRow[]; needs: NeedRow[] };
};

export type EveryVisitResult = { ok: true; change: EveryVisitChange } | Extract<ActionResult, { ok: false }>;

/** Whether `role` can be needed on every visit: one of an event's built-in roles (the server's rule). */
export const everyVisitRole = (role: EntryRole) =>
  rolesForEntry({ kind: "event", details: null }).some((one) => one === role);

const wrongRole = refuse("That role can't be needed on every visit");
const notRepeating = refuse("This isn't a repeating visit");

/** The live visit, its series and group, checked for a writer and the role; or the refusal. */
const visitFor = async (db: SyncDb, visitId: string, role: EntryRole) => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [visitId],
  });
  const visit = row && toTimelineEntry(row);
  if (!visit) return missing as Extract<ActionResult, { ok: false }>;
  if (!(await canWrite(db, visit.groupId))) return forbidden as Extract<ActionResult, { ok: false }>;
  if (visit.kind !== "event" || !visit.seriesId) return notRepeating;
  if (!everyVisitRole(role)) return wrongRole;
  return { ok: true as const, groupId: visit.groupId, seriesId: visit.seriesId };
};

/**
 * The visits of a series that take its roles as the server's fill decides it:
 * live, not cancelled, not detached, and not started (`isPastVisit`).
 */
const upcomingVisits = async (db: SyncDb, seriesId: string, now: Date) => {
  const rows = await readRows<EntryRow>(db, {
    sql: `SELECT * FROM timeline_entry WHERE series_id = ? AND kind = 'event' AND deleted_at IS NULL
            AND cancelled_at IS NULL AND COALESCE(series_detached, 0) = 0
          ORDER BY series_day, id`,
    params: [seriesId],
  });
  return rows
    .map(toTimelineEntry)
    .filter((visit) => !!visit)
    .filter(
      (visit) => !isPastVisit({ occurredAt: visit.occurredAt, allDay: !!visit.allDay }, visit.timeZone, now),
    )
    .map((visit) => visit.id);
};

/** The needs on `visitIds` that read as `role` on an event (a With need is Going's). */
const needsAs = async (db: SyncDb, visitIds: readonly string[], role: EntryRole) =>
  visitIds.length
    ? (
        await readRows<NeedRow>(db, {
          sql: `SELECT * FROM timeline_entry_need WHERE entry_id IN (${visitIds.map(() => "?").join(", ")}) ORDER BY id`,
          params: [...visitIds],
        })
      ).filter((need) => need.role && readRole("event", need.role as EntryRole) === role)
    : [];

const audited = (db: SyncDb) => {
  const at = nowTimestamp();
  return { created_at: at, updated_at: at, created_by: db.userId, updated_by: db.userId };
};

/**
 * Mark `role` needed on every visit of `visitId`'s series (writers; an
 * event's built-in roles only): the series' row, then the role's need on each
 * upcoming visit that hasn't it, in one local transaction. What was there
 * already stays as it is.
 */
export const needEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  now = new Date(),
): Promise<EveryVisitResult> => {
  const found = await visitFor(db, visitId, role);
  if (!found.ok) return found;
  const { groupId, seriesId } = found;
  const id = seriesRoleId(seriesId, role, null);
  const [there] = await readRows<SeriesRoleRow>(db, {
    sql: "SELECT * FROM appointment_series_role WHERE id = ?",
    params: [id],
  });
  const visits = await upcomingVisits(db, seriesId, now);
  const has = new Set((await needsAs(db, visits, role)).map((need) => need.entry_id));
  const audit = audited(db);
  const seriesRoles: SeriesRoleRow[] = there
    ? []
    : [{ id, group_id: groupId, series_id: seriesId, role, user_id: null, from_series_id: null, ...audit }];
  const needs: NeedRow[] = visits
    .filter((entryId) => !has.has(entryId))
    .map((entryId) => ({
      id: entryNeedId(entryId, role),
      group_id: groupId,
      entry_id: entryId,
      role,
      ...audit,
    }));
  await writeRows(db, { seriesRoles, needs }, { seriesRoles: [], needs: [] });
  return {
    ok: true,
    change: { groupId, added: { seriesRoles, needs }, removed: { seriesRoles: [], needs: [] } },
  };
};

/**
 * Unmark `role` on every visit of `visitId`'s series (writers): the series'
 * need and that role's standing claim (as the server's unmark removes it),
 * then the role's need on each upcoming visit, in one local transaction.
 * Whoever is on a visit stays.
 */
export const unneedEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  now = new Date(),
): Promise<EveryVisitResult> => {
  const found = await visitFor(db, visitId, role);
  if (!found.ok) return found;
  const { groupId, seriesId } = found;
  const seriesRoles = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(seriesId))).filter(
    (row) => row.role === role,
  );
  // The need first: its upload unmarks (and ends the claim) before the claim's own DELETE.
  seriesRoles.sort((a, b) => Number(a.user_id !== null) - Number(b.user_id !== null));
  const needs = await needsAs(db, await upcomingVisits(db, seriesId, now), role);
  await writeRows(db, { seriesRoles: [], needs: [] }, { seriesRoles, needs });
  return {
    ok: true,
    change: { groupId, added: { seriesRoles: [], needs: [] }, removed: { seriesRoles, needs } },
  };
};

type Rows = EveryVisitChange["added"];

/** One local transaction: `drop` deleted (series rows first), then `put` inserted where they're missing. */
const writeRows = (db: SyncDb, put: Rows, drop: Rows) =>
  db.drizzle.transaction(async (tx) => {
    for (const row of drop.seriesRoles)
      await tx.delete(appointmentSeriesRoles).where(eq(appointmentSeriesRoles.id, row.id));
    for (const row of drop.needs)
      await tx.delete(timelineEntryNeeds).where(eq(timelineEntryNeeds.id, row.id));
    for (const row of put.seriesRoles) {
      const there = await tx
        .select({ id: appointmentSeriesRoles.id })
        .from(appointmentSeriesRoles)
        .where(eq(appointmentSeriesRoles.id, row.id))
        .orderBy(appointmentSeriesRoles.id);
      if (!there.length) await tx.insert(appointmentSeriesRoles).values(seriesRoleValues(row));
    }
    const ids = put.needs.map((row) => row.id);
    const there = new Set(
      ids.length
        ? (
            await tx
              .select({ id: timelineEntryNeeds.id })
              .from(timelineEntryNeeds)
              .where(inArray(timelineEntryNeeds.id, ids))
              .orderBy(timelineEntryNeeds.id)
          ).map((row) => row.id)
        : [],
    );
    for (const row of put.needs)
      if (!there.has(row.id))
        await tx.insert(timelineEntryNeeds).values({
          id: row.id,
          groupId: row.group_id,
          entryId: row.entry_id,
          role: row.role,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          createdBy: row.created_by,
          updatedBy: row.updated_by,
        });
  });

const seriesRoleValues = (row: SeriesRoleRow) => ({
  id: row.id,
  groupId: row.group_id,
  seriesId: row.series_id,
  role: row.role,
  userId: row.user_id,
  fromSeriesId: row.from_series_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdBy: row.created_by,
  updatedBy: row.updated_by,
});

/**
 * Undo an every-visit write (writers), in one local transaction: what it
 * added goes, and what it removed comes back: the series' need first, a
 * standing claim only when it was this member's own (the server takes no
 * other's back), then each visit's need while the visit is live.
 */
export const undoEveryVisit = async (db: SyncDb, change: EveryVisitChange): Promise<ActionResult> => {
  if (!(await canWrite(db, change.groupId))) return forbidden;
  const { removed } = change;
  const entryIds = [...new Set(removed.needs.map((need) => need.entry_id ?? ""))];
  const live = new Set(
    entryIds.length
      ? (
          await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
            sql: `SELECT id FROM timeline_entry WHERE deleted_at IS NULL AND id IN (${entryIds.map(() => "?").join(", ")}) ORDER BY id`,
            params: entryIds,
          })
        ).map((row) => row.id)
      : [],
  );
  const put: Rows = {
    seriesRoles: removed.seriesRoles.filter((row) => row.user_id === null || row.user_id === db.userId),
    needs: removed.needs.filter((need) => live.has(need.entry_id ?? "")),
  };
  // A put-back claim needs its need: the need's row goes up first.
  put.seriesRoles.sort((a, b) => Number(a.user_id !== null) - Number(b.user_id !== null));
  const drop: Rows = {
    // The series' need before the visits', as it was written after them.
    seriesRoles: change.added.seriesRoles,
    needs: change.added.needs,
  };
  await writeRows(db, put, drop);
  return { ok: true };
};

/**
 * Copy a series' roles onto the series a split ("This and later") made, in
 * the split's transaction, right after the new series and before its visits:
 * the needs, and each standing claim with `from_series_id`, which is how the
 * server accepts another member's claim (it checks the old series holds
 * them). The server fills the new visits from these.
 */
export const copySeriesRoles = async (
  tx: Pick<SyncDb["drizzle"], "select" | "insert">,
  fromSeriesId: string,
  toSeriesId: string,
  audit: { createdAt: string; updatedAt: string; createdBy: string; updatedBy: string },
) => {
  const rows = await tx
    .select()
    .from(appointmentSeriesRoles)
    .where(eq(appointmentSeriesRoles.seriesId, fromSeriesId))
    .orderBy(appointmentSeriesRoles.createdAt, appointmentSeriesRoles.id);
  // A standing claim goes along only while its member is still in the group:
  // the server refuses a departed member's copy, and with it the whole split.
  const groupId = rows.find((r) => r.groupId)?.groupId;
  const members = groupId
    ? await tx
        .select({ userId: careGroupMembers.userId })
        .from(careGroupMembers)
        .where(
          and(
            eq(careGroupMembers.groupId, groupId),
            inArray(
              careGroupMembers.userId,
              rows.flatMap((r) => (r.userId ? [r.userId] : [])),
            ),
          ),
        )
        .orderBy(careGroupMembers.id)
    : [];
  const current = new Set(members.map((m) => m.userId));
  // Needs first: a copied claim is accepted only where the role is needed.
  const ordered = [
    ...rows.filter((r) => r.userId === null),
    ...rows.filter((r) => r.userId !== null && current.has(r.userId)),
  ];
  for (const row of ordered) {
    if (!row.role || !row.groupId) continue;
    const role = row.role as EntryRole;
    await tx.insert(appointmentSeriesRoles).values({
      id: seriesRoleId(toSeriesId, role, row.userId),
      groupId: row.groupId,
      seriesId: toSeriesId,
      role,
      userId: row.userId,
      fromSeriesId: row.userId === null ? null : fromSeriesId,
      ...audit,
    });
  }
};
