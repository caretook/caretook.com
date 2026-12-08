import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { TimelineEntry } from "../core/rpc";
import type { DeviceRow } from "../sync/schema";
import type { EntryRow, LocalQuery, MemberRow } from "../timeline/timeline.sync";

import { isPastVisit, readRole, rolesForEntry } from "@caretook/data/domain";
import { entryNeedId, seriesRoleId } from "@caretook/data/schema";
import { and, eq, inArray } from "drizzle-orm";
import { refuse } from "../core/api";
import {
  appointmentSeriesRoles,
  careGroupMembers,
  timelineEntryMembers,
  timelineEntryNeeds,
} from "../sync/schema";
import { claimIn } from "../timeline/entryClaims.sync";
import {
  canWrite,
  forbidden,
  groupFor,
  membersQuery,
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
/** A visit's row of this member's own claim. */
type ClaimRow = DeviceRow<typeof timelineEntryMembers>;

/** A series' roles: its needs and its standing claims, oldest first. */
export const seriesRolesQuery = (seriesId: string): LocalQuery => ({
  sql: `SELECT * FROM appointment_series_role WHERE series_id = ? AND role IS NOT NULL
        ORDER BY created_at, id`,
  params: [seriesId],
});

/**
 * What one every-visit write did, for its Undo (`undoEveryVisit`): the rows
 * it added and the rows it removed (`claims`: this member's own on visits).
 */
export type EveryVisitChange = {
  groupId: string;
  added: Rows;
  removed: Rows;
};
type Rows = { seriesRoles: SeriesRoleRow[]; needs: NeedRow[]; claims?: ClaimRow[] };

/** `ended`: the current members whose standing claim an unmark ended, other than this member (Undo takes none back). */
export type EveryVisitResult =
  { ok: true; change: EveryVisitChange; ended?: string[] } | Extract<ActionResult, { ok: false }>;

/** Whether `role` can be needed on every visit: one of an event's built-in roles (the server's rule). */
export const everyVisitRole = (role: EntryRole) =>
  rolesForEntry({ kind: "event", details: null }).some((one) => one === role);

const wrongRole = refuse("That role can't be needed on every visit");
const notRepeating = refuse("This isn't a repeating visit");
const notNeededEvery = refuse("Nobody is needed for this on every visit anymore");

/**
 * Whether this member may hold `rows`' role on every visit (`rows`: the
 * series' rows of that role, as they are now): refused when the series no
 * longer needs it (unless `needing`) or another current member holds it
 * (`holder`, their name, as the server's refusal). A departed member's
 * standing claim fills nothing: the server lets it go.
 */
const mayTake = (
  rows: readonly SeriesRoleRow[],
  members: readonly MemberRow[],
  me: string,
  needing = false,
) => {
  if (!needing && !rows.some((row) => row.user_id === null)) return notNeededEvery;
  const other = rows.find(
    (row) => row.user_id && row.user_id !== me && members.some((m) => m.user_id === row.user_id),
  );
  return other
    ? refuse("Someone else already has this on every visit", [
        { path: "holder", message: members.find((m) => m.user_id === other.user_id)?.name ?? "" },
      ])
    : null;
};

/** The live visit, its series and group, checked for a writer (any member when `writer` is false) and the role; or the refusal. */
const visitFor = async (db: SyncDb, visitId: string, role: EntryRole, writer = true) => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [visitId],
  });
  const visit = row && toTimelineEntry(row);
  if (!visit) return missing as Extract<ActionResult, { ok: false }>;
  if (!(await (writer ? canWrite(db, visit.groupId) : groupFor(db, visit.groupId))))
    return forbidden as Extract<ActionResult, { ok: false }>;
  if (visit.kind !== "event" || !visit.seriesId || visit.seriesDetached) return notRepeating;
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
    );
};
const upcomingIds = async (db: SyncDb, seriesId: string, now: Date) =>
  (await upcomingVisits(db, seriesId, now)).map((visit) => visit.id);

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
  const visits = await upcomingIds(db, seriesId, now);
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
  const needs = await needsAs(db, await upcomingIds(db, seriesId, now), role);
  const me = db.userId.toLowerCase();
  const members = await readRows<MemberRow>(db, membersQuery(groupId));
  const ended = seriesRoles.flatMap((row) => {
    const member = row.user_id && row.user_id !== me && members.find((m) => m.user_id === row.user_id);
    return member ? [member.name ?? ""] : [];
  });
  await writeRows(db, { seriesRoles: [], needs: [] }, { seriesRoles, needs });
  return {
    ok: true,
    change: { groupId, added: { seriesRoles: [], needs: [] }, removed: { seriesRoles, needs } },
    ended,
  };
};

/**
 * One local transaction: `drop` deleted (series rows first, then needs, then
 * claims), then `put` inserted where they're missing, a claim only where its
 * visit (in `visits`) still has the role open (`claimIn`). The claims it made,
 * with the visits whose role someone else holds.
 */
const writeRows = (
  db: SyncDb,
  put: Rows,
  drop: Rows,
  visits: ReadonlyMap<string, TimelineEntry> = new Map(),
) =>
  db.drizzle.transaction(async (tx) => {
    for (const row of drop.seriesRoles)
      await tx.delete(appointmentSeriesRoles).where(eq(appointmentSeriesRoles.id, row.id));
    for (const row of drop.needs)
      await tx.delete(timelineEntryNeeds).where(eq(timelineEntryNeeds.id, row.id));
    const me = db.userId.toLowerCase();
    for (const row of drop.claims ?? [])
      await tx
        .delete(timelineEntryMembers)
        .where(
          and(
            eq(timelineEntryMembers.id, row.id),
            eq(timelineEntryMembers.userId, me),
            eq(timelineEntryMembers.claimed, 1),
          ),
        );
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
    const claimed: string[] = [];
    const held: string[] = [];
    for (const row of put.claims ?? []) {
      const visit = visits.get(row.entry_id ?? "");
      if (!visit || !row.role) continue;
      const res = await claimIn(tx, db, visit, row.role as EntryRole);
      if (res.ok) claimed.push(res.id);
      else held.push(visit.id);
    }
    return { claimed, held };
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
 * other's back), then each visit's need while the visit is live. Putting
 * back their own standing claim is refused, with nothing written, as taking
 * it would be (`mayTake`): another current member has it now, or the series
 * no longer needs the role.
 */
export const undoEveryVisit = async (db: SyncDb, change: EveryVisitChange): Promise<ActionResult> => {
  const { added, removed } = change;
  // A take's or a release's (this member's own rows) is any member's; a need's a writer's.
  const needs = [added, removed].some(
    (rows) => rows.needs.length || rows.seriesRoles.some((row) => row.user_id === null),
  );
  if (!(await (needs ? canWrite(db, change.groupId) : groupFor(db, change.groupId)))) return forbidden;
  const entryIds = [
    ...new Set([...removed.needs, ...(removed.claims ?? [])].map((row) => row.entry_id ?? "")),
  ];
  const live = new Map(
    entryIds.length
      ? (
          await readRows<EntryRow>(db, {
            sql: `SELECT * FROM timeline_entry WHERE deleted_at IS NULL AND id IN (${entryIds.map(() => "?").join(", ")}) ORDER BY id`,
            params: entryIds,
          })
        ).flatMap((row) => {
          const visit = toTimelineEntry(row);
          return visit ? [[visit.id, visit] as const] : [];
        })
      : [],
  );
  const me = db.userId.toLowerCase();
  const put: Rows = {
    seriesRoles: removed.seriesRoles.filter((row) => row.user_id === null || row.user_id === me),
    needs: removed.needs.filter((need) => live.has(need.entry_id ?? "")),
    claims: removed.claims ?? [],
  };
  const standing = put.seriesRoles.find((row) => row.user_id === me);
  if (standing) {
    const rows = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(standing.series_id ?? ""))).filter(
      (row) => row.role === standing.role,
    );
    const members = await readRows<MemberRow>(db, membersQuery(change.groupId));
    const needing = put.seriesRoles.some((row) => row.user_id === null);
    const refused = mayTake(rows, members, me, needing);
    if (refused) return refused;
  }
  // A put-back claim needs its need: the need's row goes up first.
  put.seriesRoles.sort((a, b) => Number(a.user_id !== null) - Number(b.user_id !== null));
  const drop: Rows = {
    // The series' need before the visits', as it was written after them.
    seriesRoles: added.seriesRoles,
    needs: added.needs,
    claims: added.claims ?? [],
  };
  await writeRows(db, put, drop, live);
  return { ok: true };
};

/** What taking a role on every visit did: its change, the visits this member now has it on, and those another holds. */
export type TakeResult =
  | { ok: true; change: EveryVisitChange; taken: number; held: { count: number; names: string[] } }
  | Extract<ActionResult, { ok: false }>;

/**
 * Take `role` on every visit of `visitId`'s series, as this member's own
 * standing claim (any member). Refused when the series doesn't need the role
 * on every visit, or another current member has it (`holder`, their name, as
 * the server's refusal). In one local transaction: the standing claim's row,
 * then a claim (`claimIn`) on each upcoming visit that needs the role and has
 * it open. A visit someone else holds stays theirs: `held` counts them, with
 * who.
 */
export const takeEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  now = new Date(),
): Promise<TakeResult> => {
  const found = await visitFor(db, visitId, role, false);
  if (!found.ok) return found;
  const { groupId, seriesId } = found;
  const me = db.userId.toLowerCase();
  const rows = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(seriesId))).filter(
    (row) => row.role === role,
  );
  const members = await readRows<MemberRow>(db, membersQuery(groupId));
  const nameOf = (userId: string | null) => members.find((m) => m.user_id === userId)?.name ?? "";
  const refused = mayTake(rows, members, me);
  if (refused) return refused;
  const id = seriesRoleId(seriesId, role, me);
  const visits = await upcomingVisits(db, seriesId, now);
  const byId = new Map(visits.map((visit) => [visit.id, visit] as const));
  const audit = audited(db);
  const seriesRoles: SeriesRoleRow[] = rows.some((row) => row.id === id)
    ? []
    : [{ id, group_id: groupId, series_id: seriesId, role, user_id: me, from_series_id: null, ...audit }];
  // One claim per visit, in the role the visit's need is stored as, soonest visit first
  // (the needs come back in id order, which says nothing about when a visit is).
  const order = new Map(visits.map((visit, at) => [visit.id, at] as const));
  const claims = (await needsAs(db, [...byId.keys()], role))
    .sort((a, b) => (order.get(a.entry_id ?? "") ?? 0) - (order.get(b.entry_id ?? "") ?? 0))
    .map((need) => ({ entry_id: need.entry_id, role: need.role }) as ClaimRow);
  const before = await claimsOf(db, [...byId.keys()], role);
  const { claimed, held } = await writeRows(
    db,
    { seriesRoles, needs: [], claims },
    { seriesRoles: [], needs: [] },
    byId,
  );
  const had = new Set(before.map((row) => row.id));
  const made = (await claimsOf(db, [...byId.keys()], role)).filter(
    (row) => claimed.includes(row.id) && !had.has(row.id),
  );
  const holders = held.length
    ? await readRows<ClaimRow>(db, {
        sql: `SELECT * FROM timeline_entry_member WHERE entry_id IN (${held.map(() => "?").join(", ")})
              ORDER BY created_at, id`,
        params: held,
      })
    : [];
  const names = [
    ...new Set(
      held.flatMap((entryId) => {
        const holder = holders.find(
          (row) => row.entry_id === entryId && row.role && readRole("event", row.role as EntryRole) === role,
        );
        return holder ? [holder.user_id ? nameOf(holder.user_id) : (holder.name ?? "")] : [];
      }),
    ),
  ];
  return {
    ok: true,
    change: {
      groupId,
      added: { seriesRoles, needs: [], claims: made },
      removed: { seriesRoles: [], needs: [] },
    },
    taken: new Set(claimed).size,
    held: { count: held.length, names },
  };
};

/** This member's own claimed rows on `visitIds` that read as `role`. */
const claimsOf = async (db: SyncDb, visitIds: readonly string[], role: EntryRole) =>
  visitIds.length
    ? (
        await readRows<ClaimRow>(db, {
          sql: `SELECT * FROM timeline_entry_member WHERE user_id = ? AND claimed = 1
                  AND entry_id IN (${visitIds.map(() => "?").join(", ")}) ORDER BY id`,
          params: [db.userId.toLowerCase(), ...visitIds],
        })
      ).filter((row) => row.role && readRole("event", row.role as EntryRole) === role)
    : [];

/**
 * Stop taking `role` on every visit of `visitId`'s series: this member's
 * standing claim, then their own claims on its upcoming visits, in one local
 * transaction. A row a writer put them on with stays.
 */
export const releaseEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  now = new Date(),
): Promise<EveryVisitResult> => {
  const found = await visitFor(db, visitId, role, false);
  if (!found.ok) return found;
  const { groupId, seriesId } = found;
  const id = seriesRoleId(seriesId, role, db.userId.toLowerCase());
  const seriesRoles = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(seriesId))).filter(
    (row) => row.id === id,
  );
  const claims = await claimsOf(db, await upcomingIds(db, seriesId, now), role);
  const removed = { seriesRoles, needs: [], claims };
  await writeRows(db, { seriesRoles: [], needs: [] }, removed);
  return { ok: true, change: { groupId, added: { seriesRoles: [], needs: [] }, removed } };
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
  // A standing claim goes along only while its member is still in the group
  // (the server skips a departed member's copy, which a stale device may send).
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
