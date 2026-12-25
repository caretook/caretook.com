import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "../core/api";
import type { NewPersonRow } from "../providers/assignees.sync";
import type { Computed } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { TimelineEntry } from "../core/rpc";
import type { DeviceRow } from "../sync/schema";
import type { EntryRow, LocalQuery, MemberRow } from "../timeline/timeline.sync";
import type { StandingHolder } from "./standingHolder";

import { isPastVisit, readRole, rolesForEntry } from "@caretook/data/domain";
import { entryNeedId, seriesHolderRoleId, seriesRoleId } from "@caretook/data/schema";
import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { refuse } from "../core/api";
import { contactOf, contactSql, isLivePerson, linkedMemberIn } from "../providers/heldContact.sync";
import {
  appointmentSeriesRoles,
  careGroupMembers,
  providers,
  timelineEntryMembers,
  timelineEntryNeeds,
} from "../sync/schema";
import { claimIn, isOpenIn } from "../timeline/entryClaims.sync";
import { undoFillIn } from "../timeline/entryMembers.sync";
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
import { nameOfHolder } from "./standingHolder";

// A repeating event's roles on every visit, on this device
// (`appointment_series_role`): a row naming no one is a role needed on every
// visit, a member's or a saved person's row their standing claim. New visits copy them on the
// server (the fill), so the device writes the series' row and, in the same
// local transaction, the role's need on each upcoming visit it already has.
// Uploads go in the transaction's order; the server checks each again
// (seriesRoleService). Loaded with the entry page, never the app's first load.

/** A series' role; `contact` (`contactSql`) only as `seriesRolesQuery` reads it. */
export type SeriesRoleRow = DeviceRow<typeof appointmentSeriesRoles> & { contact?: string | null };
type NeedRow = DeviceRow<typeof timelineEntryNeeds>;
/** A visit's row of someone's standing claim. */
type ClaimRow = DeviceRow<typeof timelineEntryMembers>;

/** A series' roles: its needs and its standing claims, oldest first. */
export const seriesRolesQuery = (seriesId: string): LocalQuery => ({
  sql: `SELECT r.*, ${contactSql("r")} FROM appointment_series_role r
        WHERE r.series_id = ? AND r.role IS NOT NULL ORDER BY r.created_at, r.id`,
  params: [seriesId],
});

/**
 * Who a write is about, by id: a member (`contactId` beside it: the linked
 * saved person the role was given to), or a saved person.
 */
type Who = { userId: string; contactId?: string } | { contactId: string };
/** Someone with every id of theirs: a member can have several saved people linked to them. */
type Whole = { userId?: string; contactIds: readonly string[] };

const idsOf = (who: Who | Whole): Whole => {
  if ("contactIds" in who) return who;
  const { userId, contactId } = who as { userId?: string; contactId?: string };
  return { userId: userId?.toLowerCase(), contactIds: contactId ? [contactId] : [] };
};

/** Whether two are the same member or saved person: by either id, as a member and the saved person linked to them are one. */
export const isSameHolder = (a: Who | Whole, b: Who | Whole) => {
  const [one, other] = [idsOf(a), idsOf(b)];
  return (
    (!!one.userId && one.userId === other.userId) ||
    one.contactIds.some((id) => other.contactIds.includes(id))
  );
};

/** `who` with every id of theirs: a saved person's member, and every saved person linked to that member. */
const wholeOf = async (db: SyncDb, groupId: string, who: Who): Promise<Whole> => {
  const given = idsOf(who);
  const userId = given.userId ?? (await linkedMemberIn(db.drizzle, given.contactIds[0] ?? null));
  if (!userId) return given;
  const linked = await db.drizzle
    .select({ id: providers.id })
    .from(providers)
    .where(
      and(eq(providers.groupId, groupId), eq(providers.memberUserId, userId), isNull(providers.deletedAt)),
    )
    .orderBy(providers.createdAt, providers.id);
  return { userId, contactIds: [...new Set([...given.contactIds, ...linked.map((c) => c.id)])] };
};

type Named = { user_id: string | null; contact_id: string | null };
/** Whether a series' row is the need, naming no one. */
export const isSeriesNeed = (row: Named) => !row.user_id && !row.contact_id;
/** Who a row names, whether or not they're still there; null for a need. */
const namedBy = ({ user_id, contact_id }: Named): Who | null => {
  if (user_id) return { userId: user_id.toLowerCase() };
  return contact_id ? { contactId: contact_id } : null;
};
/** The columns naming `who`. */
const columnsOf = (who: Who): Named =>
  "userId" in who ? { user_id: who.userId, contact_id: null } : { user_id: null, contact_id: who.contactId };

/** Who a series' row gives the role: null for a need, a member who left or a person deleted since (they fill nothing). */
const holderOf = (row: SeriesRoleRow, members: readonly MemberRow[]): StandingHolder | null => {
  const who = namedBy(row);
  if (!who) return null;
  if ("userId" in who) return members.some((m) => m.user_id === who.userId) ? who : null;
  const contact = contactOf(row.contact);
  if (contact?.memberId) return { userId: contact.memberId, contactId: who.contactId };
  return contact && { contactId: who.contactId, name: contact.name };
};

/** Who has each role on every visit, by a series' rows. */
export const standingHolders = (
  rows: readonly SeriesRoleRow[],
  members: readonly MemberRow[],
): ReadonlyMap<string, StandingHolder> =>
  new Map(
    rows.flatMap((row) => {
      const holder = holderOf(row, members);
      return holder && row.role ? [[row.role, holder] as const] : [];
    }),
  );

/**
 * What one every-visit write did, for its Undo (`undoEveryVisit`): the rows
 * it added and the rows it removed (`claims`: one person's on visits).
 * `beside`: the visits whose removed claim filled no open role (someone else
 * had it too, or nobody was needed), so a writer's Undo puts it back as it was.
 */
export type EveryVisitChange = {
  groupId: string;
  added: Rows;
  removed: Rows;
  beside?: readonly string[];
};
type Rows = { seriesRoles: SeriesRoleRow[]; needs: NeedRow[]; claims?: ClaimRow[] };
const NO_ROWS: Rows = { seriesRoles: [], needs: [] };

/**
 * `ended`: the current members and saved people whose standing claim an unmark ended, other than this member (Undo takes none back).
 * After a stop, on the series' upcoming visits, those edited alone too (a stop leaves them as they are):
 * `otherRoles`: whoever it took off a role is still on one in another; `stillOn`: on one in that role.
 */
export type EveryVisitResult =
  | { ok: true; change: EveryVisitChange; ended?: string[]; otherRoles?: boolean; stillOn?: boolean }
  | Extract<ActionResult, { ok: false }>;

/** Whether `role` can be needed on every visit: one of an event's built-in roles (the server's rule). */
export const everyVisitRole = (role: EntryRole) =>
  rolesForEntry({ kind: "event", details: null }).some((one) => one === role);

const wrongRole = refuse("That role can't be needed on every visit");
const notRepeating = refuse("This isn't a repeating visit");
const notMember = refuse("That person isn't in this care group");
const notNeededEvery = refuse("Nobody is needed for this on every visit anymore");

/**
 * Whether `who` (a member, or a saved person the caller has checked) may hold `rows`' role on every visit (`rows`: the
 * series' rows of that role, as they are now): refused when the series no
 * longer needs it (unless `needing`) or someone else holds it
 * (`holder`, their name, as the server's refusal). A departed member's
 * standing claim fills nothing: the server lets it go.
 */
const mayTake = (
  rows: readonly SeriesRoleRow[],
  members: readonly MemberRow[],
  who: Whole,
  needing = false,
) => {
  if (who.userId && !members.some((m) => m.user_id === who.userId)) return notMember;
  if (!needing && !rows.some(isSeriesNeed)) return notNeededEvery;
  const other = rows
    .map((row) => holderOf(row, members))
    .find((holder) => holder && !isSameHolder(holder, who));
  return other
    ? refuse("Someone else already has this on every visit", [
        { path: "holder", message: nameOfHolder(other, nameAmong(members)) },
      ])
    : null;
};
/** A member's name by their id. */
const nameAmong = (members: readonly MemberRow[]) => (userId: string | null) =>
  members.find((m) => m.user_id === userId)?.name ?? "";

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
  return { ok: true as const, visit, groupId: visit.groupId, seriesId: visit.seriesId };
};

/**
 * The visits of a series that take its roles as the server's fill decides it:
 * live, not cancelled, not detached, and not started (`isPastVisit`). With
 * `detached`, the ones edited alone instead, which don't take them.
 */
const upcomingVisits = async (db: SyncDb, seriesId: string, now: Date, detached = false) => {
  const rows = await readRows<EntryRow>(db, {
    sql: `SELECT * FROM timeline_entry WHERE series_id = ? AND kind = 'event' AND deleted_at IS NULL
            AND cancelled_at IS NULL AND COALESCE(series_detached, 0) = ?
          ORDER BY series_day, id`,
    params: [seriesId, detached ? 1 : 0],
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

/** The needs on `visitIds` that read as `role` on an event (a With need is no role's). */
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

/** The rows that mark `role` needed on a series and on each of `visits`, where they're missing. */
const missingNeeds = async (
  db: SyncDb,
  { groupId, seriesId, role }: { groupId: string; seriesId: string; role: EntryRole },
  visits: readonly string[],
): Promise<Rows> => {
  const id = seriesRoleId(seriesId, role, null);
  const [there] = await readRows<SeriesRoleRow>(db, {
    sql: "SELECT * FROM appointment_series_role WHERE id = ?",
    params: [id],
  });
  const has = new Set((await needsAs(db, visits, role)).map((need) => need.entry_id));
  const audit = audited(db);
  return {
    seriesRoles: there
      ? []
      : [
          {
            id,
            group_id: groupId,
            series_id: seriesId,
            role,
            user_id: null,
            contact_id: null,
            from_series_id: null,
            ...audit,
          },
        ],
    needs: visits
      .filter((entryId) => !has.has(entryId))
      .map((entryId) => ({
        id: entryNeedId(entryId, role),
        group_id: groupId,
        entry_id: entryId,
        role,
        ...audit,
      })),
  };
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
  const added = await missingNeeds(db, { groupId, seriesId, role }, await upcomingIds(db, seriesId, now));
  await writeRows(db, added, NO_ROWS);
  return { ok: true, change: { groupId, added, removed: NO_ROWS } };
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
  seriesRoles.sort((a, b) => Number(isSeriesNeed(b)) - Number(isSeriesNeed(a)));
  const needs = await needsAs(db, await upcomingIds(db, seriesId, now), role);
  const me = db.userId.toLowerCase();
  const members = await readRows<MemberRow>(db, membersQuery(groupId));
  const ended = seriesRoles.flatMap((row) => {
    const holder = row.user_id === me ? null : holderOf(row, members);
    return holder ? [nameOfHolder(holder, nameAmong(members))] : [];
  });
  await writeRows(db, NO_ROWS, { seriesRoles, needs });
  // Undo takes the need back, and this member's own standing claim: never another's.
  const back = seriesRoles.filter((row) => isSeriesNeed(row) || row.user_id === me);
  return {
    ok: true,
    change: { groupId, added: NO_ROWS, removed: { seriesRoles: back, needs } },
    ended,
  };
};

/**
 * One local transaction: `drop` deleted (series rows first, then needs, then
 * claims), then `put` inserted where they're missing: the series' need, the
 * visits' needs, the standing claim, then the claims, each only where its
 * visit (in `visits`) still has the role open (`claimIn`), or on any visit in
 * `always`. `undoing` an earlier put, a claim another writer made too stays
 * theirs (`undoFillIn`). `person`, someone new, is saved before what names them. The claims it made, with the visits whose role someone else holds.
 */
const writeRows = (
  db: SyncDb,
  put: Rows,
  drop: Rows,
  visits: ReadonlyMap<string, TimelineEntry> = new Map(),
  always: ReadonlySet<string> = new Set(),
  { undoing = false, person }: { undoing?: boolean; person?: NewPersonRow } = {},
) =>
  db.drizzle.transaction(async (tx) => {
    if (person) await tx.insert(providers).values(person);
    for (const row of drop.seriesRoles)
      await tx.delete(appointmentSeriesRoles).where(eq(appointmentSeriesRoles.id, row.id));
    for (const row of drop.needs)
      await tx.delete(timelineEntryNeeds).where(eq(timelineEntryNeeds.id, row.id));
    for (const row of drop.claims ?? [])
      if (undoing) await undoFillIn(tx, row.id);
      else
        await tx.delete(timelineEntryMembers).where(
          and(
            eq(timelineEntryMembers.id, row.id),
            // A saved person's row is never `claimed`.
            or(eq(timelineEntryMembers.claimed, 1), isNotNull(timelineEntryMembers.contactId)),
          ),
        );
    const putSeriesRoles = async (rows: readonly SeriesRoleRow[]) => {
      for (const row of rows) {
        const there = await tx
          .select({ id: appointmentSeriesRoles.id })
          .from(appointmentSeriesRoles)
          .where(eq(appointmentSeriesRoles.id, row.id))
          .orderBy(appointmentSeriesRoles.id);
        if (!there.length) await tx.insert(appointmentSeriesRoles).values(seriesRoleValues(row));
      }
    };
    await putSeriesRoles(put.seriesRoles.filter(isSeriesNeed));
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
    // After the need it answers: the server takes a standing claim only on a needed role.
    await putSeriesRoles(put.seriesRoles.filter((row) => !isSeriesNeed(row)));
    const claimed: string[] = [];
    const held: string[] = [];
    for (const row of put.claims ?? []) {
      const visit = visits.get(row.entry_id ?? "");
      const who = namedBy(row);
      if (!visit || !row.role || !who) continue;
      const options = { who, always: always.has(visit.id) };
      const res = await claimIn(tx, db, visit, row.role as EntryRole, options);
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
  contactId: row.contact_id,
  fromSeriesId: row.from_series_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  createdBy: row.created_by,
  updatedBy: row.updated_by,
});

/**
 * Undo an every-visit write, in one local transaction: what it added goes, and
 * what it removed comes back: the series' need first, then each visit's need
 * while the visit is live, then the standing claim and the claims on visits.
 * Putting a standing claim back is refused, with nothing written, as taking
 * it would be (`mayTake`): someone else has it now, the series no longer needs
 * the role, or its member has left or its saved person was deleted. Writers; any member where
 * every row is their own.
 */
export const undoEveryVisit = async (db: SyncDb, change: EveryVisitChange): Promise<ActionResult> => {
  const { added, removed } = change;
  const me = db.userId.toLowerCase();
  // A member's own take or release is theirs to undo; a need, or another member's, a writer's.
  const writers = [added, removed].some(
    (rows) =>
      rows.needs.length > 0 ||
      [...rows.seriesRoles, ...(rows.claims ?? [])].some((row) => row.user_id !== me),
  );
  if (!(await (writers ? canWrite(db, change.groupId) : groupFor(db, change.groupId)))) return forbidden;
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
  const put: Rows = {
    seriesRoles: removed.seriesRoles,
    needs: removed.needs.filter((need) => live.has(need.entry_id ?? "")),
    claims: removed.claims ?? [],
  };
  const standing = put.seriesRoles.find((row) => !isSeriesNeed(row));
  const who = standing && namedBy(standing);
  if (who) {
    if (!("userId" in who) && !(await isLivePerson(db.drizzle, change.groupId, who.contactId)))
      return notMember;
    const rows = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(standing.series_id ?? ""))).filter(
      (row) => row.role === standing.role,
    );
    const members = await readRows<MemberRow>(db, membersQuery(change.groupId));
    const needing = put.seriesRoles.some(isSeriesNeed);
    const refused = mayTake(rows, members, await wholeOf(db, change.groupId, who), needing);
    if (refused) return refused;
  }
  await writeRows(db, put, added, live, new Set(change.beside), { undoing: true });
  return { ok: true };
};

/** What putting someone on every visit did: its change, the visits they now have the role on, and those another holds. */
export type PutResult =
  | { ok: true; change: EveryVisitChange; taken: number; held: { count: number; names: string[] } }
  | Extract<ActionResult, { ok: false }>;

/**
 * Put `person` (this member, unless a writer names another, a saved person or
 * a new one, saved in the same write) on `role` on every visit of `visitId`'s series, as their standing claim. Refused when another
 * person has it (`holder`, their name, as the server's refusal), they
 * aren't in the group, or, for someone who isn't a writer, the series doesn't
 * need the role. In one local transaction: for a writer the need first, on the
 * series and each upcoming visit without it; then the standing claim's row,
 * and a claim (`claimIn`) on each upcoming visit that has the role open. A
 * visit someone else holds stays theirs (`held` counts them, with who), but
 * for `visitId` itself when a writer picked them on it: there they join.
 */
export const putOnEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  person: Who | { newPerson: NewPersonRow } = { userId: db.userId },
  now = new Date(),
): Promise<PutResult> => {
  const newPerson = "newPerson" in person ? person.newPerson : null;
  const who = idOf("newPerson" in person ? { contactId: person.newPerson.id } : person);
  const found = await visitFor(db, visitId, role, !isSameHolder(who, { userId: db.userId }));
  if (!found.ok) return found;
  const { visit: picked, groupId, seriesId } = found;
  const writer = !!(await canWrite(db, groupId));
  const rows = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(seriesId))).filter(
    (row) => row.role === role,
  );
  const members = await readRows<MemberRow>(db, membersQuery(groupId));
  const nameOf = nameAmong(members);
  if (!("userId" in who) && !newPerson && !(await isLivePerson(db.drizzle, groupId, who.contactId)))
    return notMember;
  const whole = await wholeOf(db, groupId, who);
  const refused = mayTake(rows, members, whole, writer);
  if (refused) return refused;
  const id = seriesHolderRoleId(seriesId, role, who);
  const visits = await upcomingVisits(db, seriesId, now);
  const ids = visits.map((visit) => visit.id);
  const { seriesRoles: need, needs } = writer
    ? await missingNeeds(db, { groupId, seriesId, role }, ids)
    : NO_ROWS;
  // Theirs already, by either id: nothing to add.
  const theirs = rows.some((row) => {
    const holder = holderOf(row, members);
    return row.id === id || (!!holder && isSameHolder(holder, whole));
  });
  const seriesRoles: SeriesRoleRow[] = theirs
    ? need
    : [
        ...need,
        {
          id,
          group_id: groupId,
          series_id: seriesId,
          role,
          ...columnsOf(who),
          from_series_id: null,
          ...audited(db),
        },
      ];
  // One claim per visit, in the role the visit's need is stored as, soonest visit first
  // (the needs come back in id order, which says nothing about when a visit is).
  const stored = new Map(
    [...(await needsAs(db, ids, role)), ...needs].map((one) => [one.entry_id, one.role] as const),
  );
  const claims = ids
    .filter((visit) => stored.has(visit))
    .map((visit) => ({ entry_id: visit, role: stored.get(visit), ...columnsOf(who) }) as ClaimRow);
  const byId = new Map(visits.map((visit) => [visit.id, visit] as const));
  // Picked on a visit no longer upcoming: they go on it too, as picking them for it alone would.
  if (writer && !byId.has(picked.id)) {
    byId.set(picked.id, picked);
    claims.unshift({ entry_id: picked.id, role, ...columnsOf(who) } as ClaimRow);
  }
  const all = [...byId.keys()];
  const before = new Set((await claimsOf(db, all, role, who)).map((row) => row.id));
  const { claimed, held } = await writeRows(
    db,
    { seriesRoles, needs, claims },
    NO_ROWS,
    byId,
    new Set(writer ? [picked.id] : []),
    newPerson ? { person: newPerson } : {},
  );
  const made = (await claimsOf(db, all, role, who)).filter(
    (row) => claimed.includes(row.id) && !before.has(row.id),
  );
  const holders = held.length
    ? await readRows<ClaimRow & Computed<{ contact: string | null }>>(db, {
        sql: `SELECT m.*, ${contactSql("m")} FROM timeline_entry_member m
              WHERE m.entry_id IN (${held.map(() => "?").join(", ")}) ORDER BY m.created_at, m.id`,
        params: held,
      })
    : [];
  const names = [
    ...new Set(
      held.flatMap((entryId) => {
        const holder = holders.find(
          (row) => row.entry_id === entryId && row.role && readRole("event", row.role as EntryRole) === role,
        );
        return holder ? [holderText(holder, nameOf)] : [];
      }),
    ),
  ];
  return {
    ok: true,
    change: { groupId, added: { seriesRoles, needs, claims: made }, removed: NO_ROWS },
    taken: new Set(claimed).size,
    held: { count: held.length, names },
  };
};

/** Who a visit's row names, as the member they are, a saved person or a typed name. */
const holderText = (
  row: ClaimRow & { contact: string | null },
  nameOf: (userId: string | null) => string,
) => {
  const contact = contactOf(row.contact);
  const userId = row.user_id ?? contact?.memberId;
  return userId ? nameOf(userId) : (contact?.name ?? row.name ?? "");
};

/** `who`, a member's id as it's stored. */
const idOf = (who: Who): Who => ("userId" in who ? { ...who, userId: who.userId.toLowerCase() } : who);

/** `who`'s rows on `visitIds`, in any role, by any id given: a member's claimed ones, a saved person's any (none is a claim). */
const allClaimsOf = async (db: SyncDb, visitIds: readonly string[], who: Who | Whole) => {
  const { userId, contactIds } = idsOf(who);
  return visitIds.length
    ? await readRows<ClaimRow>(db, {
        sql: `SELECT * FROM timeline_entry_member WHERE ((user_id = ? AND claimed = 1)
                  OR contact_id IN (SELECT value FROM json_each(?)))
                AND entry_id IN (${visitIds.map(() => "?").join(", ")}) ORDER BY id`,
        params: [userId ?? null, JSON.stringify(contactIds), ...visitIds],
      })
    : [];
};

/** Those of them that read as `role`. */
const claimsOf = async (db: SyncDb, visitIds: readonly string[], role: EntryRole, who: Who | Whole) =>
  (await allClaimsOf(db, visitIds, who)).filter(
    (row) => row.role && readRole("event", row.role as EntryRole) === role,
  );

/**
 * Stop `person` (this member, unless a writer names another or a saved person) taking `role` on
 * every visit of `visitId`'s series: their standing claim, then their claims
 * on its upcoming visits, in one local transaction. A row a writer put them
 * on with for one visit stays; a saved person's can't be told apart, so it goes.
 * For a writer, a member and every saved person linked to them are one.
 */
export const releaseEveryVisit = async (
  db: SyncDb,
  visitId: string,
  role: EntryRole,
  person: Who = { userId: db.userId },
  now = new Date(),
): Promise<EveryVisitResult> => {
  const who = idOf(person);
  const found = await visitFor(db, visitId, role, !isSameHolder(who, { userId: db.userId }));
  if (!found.ok) return found;
  const { groupId, seriesId } = found;
  const writer = !!(await canWrite(db, groupId));
  // What the saved person linked to them has is a writer's to take off.
  const whole = writer ? await wholeOf(db, groupId, who) : idsOf({ userId: db.userId });
  const seriesRoles = (await readRows<SeriesRoleRow>(db, seriesRolesQuery(seriesId))).filter((row) => {
    const named = namedBy(row);
    return row.role === role && !!named && isSameHolder(named, whole);
  });
  const visits = new Map(
    (await upcomingVisits(db, seriesId, now)).map((visit) => [visit.id, visit] as const),
  );
  const claims = await claimsOf(db, [...visits.keys()], role, whole);
  const removed = { seriesRoles, needs: [], claims };
  await writeRows(db, NO_ROWS, removed);
  // What a claim alone couldn't put back, a writer's Undo does.
  const beside: string[] = [];
  if (writer)
    for (const { entry_id, role: stored } of claims) {
      const visit = visits.get(entry_id ?? "");
      if (visit && !(await isOpenIn(db.drizzle, visit, stored ?? ""))) beside.push(visit.id);
    }
  // What is left: their other roles, and anything on a visit edited alone.
  const alone = (await upcomingVisits(db, seriesId, now, true)).map((visit) => visit.id);
  const left = await allClaimsOf(db, [...visits.keys(), ...alone], whole);
  const inRole = await claimsOf(db, alone, role, whole);
  return {
    ok: true,
    change: { groupId, added: NO_ROWS, removed, beside },
    otherRoles: left.length > inRole.length,
    stillOn: inRole.length > 0,
  };
};

/** A role row a split copied to its new series: a need (no one), or a standing claim. */
export type CopiedRole = { id: string; role: EntryRole; userId: string | null; contactId: string | null };

/**
 * Copy a series' roles onto the series a split ("This and later") made, in
 * the split's transaction, right after the new series and before its visits:
 * the needs, and each standing claim with `from_series_id`, which is how the
 * server accepts another member's claim (it checks the old series holds
 * them). The server fills the new visits from these. Returns the rows it wrote.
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
  // A standing claim goes along only while its member is still in the group, or its
  // saved person there (the server skips the others' copy, which a stale device may send).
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
  const people = await tx
    .select({ id: providers.id })
    .from(providers)
    .where(
      and(
        isNull(providers.deletedAt),
        inArray(
          providers.id,
          rows.flatMap((r) => (r.contactId ? [r.contactId] : [])),
        ),
      ),
    )
    .orderBy(providers.id);
  const current = new Set([...members.map((m) => m.userId), ...people.map((p) => p.id)]);
  const holder = (r: (typeof rows)[number]) => r.userId ?? r.contactId;
  // Needs first: a copied claim is accepted only where the role is needed.
  const ordered = [...rows.filter((r) => !holder(r)), ...rows.filter((r) => current.has(holder(r)))];
  const copied: CopiedRole[] = [];
  for (const row of ordered) {
    if (!row.role || !row.groupId) continue;
    const role = row.role as EntryRole;
    const copy = {
      id: seriesHolderRoleId(toSeriesId, role, row),
      role,
      userId: row.userId,
      contactId: row.contactId,
    };
    copied.push(copy);
    await tx.insert(appointmentSeriesRoles).values({
      ...copy,
      groupId: row.groupId,
      seriesId: toSeriesId,
      fromSeriesId: holder(row) ? fromSeriesId : null,
      ...audit,
    });
  }
  return copied;
};
