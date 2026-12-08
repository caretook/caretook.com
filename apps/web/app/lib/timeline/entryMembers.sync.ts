import type { EntryMemberLink } from "@caretook/data/domain";
import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { Computed } from "../sync/deviceRow";
import type { careGroupMembers, DeviceRow } from "../sync/schema";
import type { EntryFilters, EntryRow, LocalQuery } from "./timeline.sync";

import { entryMemberId, entryMemberLinkZSchema } from "@caretook/data/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { useMemo } from "react";
import { invalid, refuse } from "../core/api";
import { useLiveQuery } from "../sync/index";
import { timelineEntryMembers } from "../sync/schema";
import {
  canWrite,
  forbidden,
  historyWindow,
  missing,
  nowTimestamp,
  readRows,
  toTimelineEntry,
} from "./timeline.sync";
import { ENTRY_DEFAULT_ROLES, ENTRY_MEMBER_UNDO_FILL_METADATA, isDefaultRole } from "@caretook/data/domain";
import { fitsEntry } from "./groupRoles.sync";
import { foldName, TRIMMED_NAME } from "./timelineFilterQuery.sync";

// The people on an entry, on this device (`timeline_entry_member`): a member
// or a typed name, in a role. Writes queue for upload, where
// entryMemberService checks them again (PUT links, DELETE unlinks). A
// member's row id is derived (`entryMemberId`), so two devices naming one
// person offline make one row; a typed name's is random.
//
// Soft-deleting an entry keeps its rows and blanks their typed names, so
// every read here joins live entries and skips blank names, but a blank Gave
// or Measured (`ENTRY_DEFAULT_ROLES`): without its row that role would read as the
// logger's. One live query per list, never one per row.

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export type EntryMemberRow = DeviceRow<
  typeof timelineEntryMembers,
  "id" | "entry_id" | "role" | "user_id" | "name" | "claimed"
>;

const COLUMNS = "l.id, l.entry_id, l.role, l.user_id, l.name, l.claimed";
/** A member, a name that isn't blank, or a row that keeps a role from reading as the logger's. */
const NAMED = `(l.user_id IS NOT NULL OR trim(COALESCE(l.name, '')) != '' OR l.role IN (${ENTRY_DEFAULT_ROLES.map((r) => `'${r}'`).join(", ")}))`;

/** A live entry's people, oldest first. */
export const entryMembersQuery = (entryId: string): LocalQuery => ({
  sql: `SELECT ${COLUMNS} FROM timeline_entry_member l
        JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
        WHERE l.entry_id = ? AND e.deleted_at IS NULL AND ${NAMED}
        ORDER BY l.created_at, l.id`,
  params: [entryId],
});

/** The people on the entries in `window` (a `… FROM timeline_entry WHERE …` tail of live ones), oldest first. */
export const windowMembersQuery = (window: LocalQuery): LocalQuery => ({
  sql: `SELECT ${COLUMNS} FROM timeline_entry_member l
        JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
        WHERE l.entry_id IN (SELECT id ${window.sql}) AND ${NAMED}
        ORDER BY l.created_at, l.id`,
  params: window.params,
});

/**
 * The people on the timeline's loaded entries: `historyQuery`'s window (as
 * `timelineLinksQuery`), so paging, the filters and the clock change it too.
 */
export const timelineMembersQuery = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff: string,
  before?: string | null,
): LocalQuery => {
  const window = historyWindow(groupId, filters, limit, cutoff, before);
  return {
    sql: `SELECT ${COLUMNS} FROM timeline_entry_member l
          WHERE l.entry_id IN (SELECT id ${window.sql}) AND ${NAMED}
          ORDER BY l.entry_id, l.created_at, l.id`,
    params: window.params,
  };
};

/** The people on a round's live doses (`passLogId`), oldest first on each. */
export const roundMembersQuery = (groupId: string, passLogId: string): LocalQuery => ({
  sql: `SELECT ${COLUMNS} FROM timeline_entry_member l
        JOIN timeline_entry e ON e.id = l.entry_id AND e.group_id = l.group_id
        WHERE e.group_id = ? AND e.kind = 'dose' AND json_extract(e.details, '$.passLogId') = ?
          AND e.deleted_at IS NULL AND ${NAMED}
        ORDER BY l.entry_id, l.created_at, l.id`,
  params: [groupId, passLogId],
});

export type TypedNameRow = Computed<{ name: string; first: string }>;

/**
 * The typed names (no account) on the group's live entries: names that
 * differ only in ASCII letter case or outer white space are one (SQLite's `lower`),
 * each as it was first typed (SQLite takes a bare column from `min`'s row);
 * A to Z. `useGroupTypedNames` folds the rest as the Involved filter does.
 */
export const groupTypedNamesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT ${TRIMMED_NAME} AS name, min(m.created_at) AS first FROM timeline_entry_member m
        JOIN timeline_entry e ON e.id = m.entry_id AND e.group_id = m.group_id
        WHERE m.group_id = ? AND m.user_id IS NULL AND coalesce(${TRIMMED_NAME}, '') != ''
          AND e.deleted_at IS NULL
        GROUP BY lower(${TRIMMED_NAME})
        ORDER BY lower(${TRIMMED_NAME})`,
  params: [groupId],
});

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_NAMES: TypedNameRow[] = [];

/**
 * The group's typed names, live (`groupTypedNamesQuery`): the Involved
 * filter's choices beside the members, each once as `foldName` folds it
 * (non-ASCII letter case too), as it was first typed.
 */
export function useGroupTypedNames(groupId: string): string[] {
  const query = groupTypedNamesQuery(groupId);
  const rows = useLiveQuery<TypedNameRow>(query.sql, query.params, NO_NAMES);
  return useMemo(() => {
    const once = new Map<string, TypedNameRow>();
    for (const row of rows) {
      const seen = once.get(foldName(row.name));
      if (!seen || row.first < seen.first) once.set(foldName(row.name), row);
    }
    return [...once.values()].map((r) => r.name);
  }, [rows]);
}

/** A row as `peopleOf` reads it, and whether the member took the role themselves. */
export const toEntryMemberLink = (row: EntryMemberRow): EntryMemberLink & { claimed: boolean } => ({
  id: row.id,
  role: row.role ?? "",
  userId: row.user_id,
  name: row.name,
  claimed: row.claimed === 1,
});

/** The row of a link, as `restoreMember` takes it. */
export const fromEntryMemberLink = (
  entryId: string,
  { id, role, userId, name, claimed }: ReturnType<typeof toEntryMemberLink>,
): EntryMemberRow => ({ id, entry_id: entryId, role, user_id: userId, name, claimed: claimed ? 1 : 0 });

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const wrongRole = refuse("That role doesn't fit this kind of entry");
const notMember = refuse("That person isn't in this care group");

const isMember = async (db: SyncDb, groupId: string, userId: string) => {
  const rows = await readRows<DeviceRow<typeof careGroupMembers, "id">>(db, {
    sql: "SELECT id FROM care_group_member WHERE group_id = ? AND user_id = ? LIMIT 1",
    params: [groupId, userId],
  });
  return rows.length > 0;
};

const folded = (name: string | null) => (name ?? "").trim().toLowerCase();

/** A new row, as it's stored: a member's id is the derived one, a typed name's random. */
export const entryMemberRow = (
  db: SyncDb,
  link: {
    groupId: string;
    entryId: string;
    role: EntryRole;
    userId: string | null;
    name: string | null;
    /** A member's only: they took the role themselves. */
    claimed?: boolean;
  },
) => {
  const now = nowTimestamp();
  return {
    id: link.userId ? entryMemberId(link.entryId, link.role, link.userId) : crypto.randomUUID(),
    ...link,
    claimed: link.claimed ? 1 : 0,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/** `linkMember`'s answer: the row's id, and whether it made the row. */
export type LinkResult = { ok: true; id: string; created: boolean } | Refusal;

/**
 * Put someone on an entry, in a role (writers). The entry must be live, the
 * role one that fits it (`fitsEntry`: a group's own on a note or an event),
 * and a member currently in the group. Idempotent: a
 * member, or a typed name in any case, already there in that role changes
 * nothing. Returns the row's id, and whether this made it (`created`): an
 * Undo takes away only a row it made, not one another device put in first.
 */
export const linkMember = async (
  db: SyncDb,
  entryId: string,
  role: EntryRole,
  person: { userId: string } | { name: string },
): Promise<LinkResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  const entry = row && toTimelineEntry(row);
  if (!entry) return missing as Refusal;
  const { groupId } = entry;
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;

  const parsed = entryMemberLinkZSchema.safeParse({ groupId, entryId, role, ...person });
  if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
  const userId = parsed.data.userId?.toLowerCase() ?? null;
  const name = parsed.data.name ?? null;

  const there = await readRows<EntryMemberRow>(db, {
    sql: `SELECT ${COLUMNS} FROM timeline_entry_member l WHERE l.entry_id = ? AND l.role = ? ORDER BY l.created_at, l.id`,
    params: [entryId, role],
  });
  const same = there.find((l) =>
    userId ? l.user_id === userId : !l.user_id && folded(l.name) === folded(name),
  );
  if (same) return { ok: true, id: same.id, created: false };

  if (!(await fitsEntry(db.drizzle, entry, role))) return wrongRole;
  if (userId && !(await isMember(db, groupId, userId))) return notMember;

  const added = entryMemberRow(db, { groupId, entryId, role, userId, name });
  await db.drizzle.insert(timelineEntryMembers).values(added);
  return { ok: true, id: added.id, created: true };
};

/**
 * Take someone off an entry (writers): every row of theirs (a person's
 * `linkIds`: a name typed on two devices has two), in one hard delete, so
 * each uploads as a DELETE. Rows already gone are fine.
 */
export const unlinkMember = async (db: SyncDb, linkIds: readonly string[]): Promise<ActionResult> => {
  const rows = await readRows<DeviceRow<typeof timelineEntryMembers, "id" | "group_id">>(db, {
    sql: "SELECT id, group_id FROM timeline_entry_member WHERE id IN (SELECT value FROM json_each(?))",
    params: [JSON.stringify(linkIds)],
  });
  if (!rows.length) return { ok: true };
  for (const groupId of new Set(rows.map((r) => r.group_id)))
    if (!groupId || !(await canWrite(db, groupId))) return forbidden;
  await db.drizzle.delete(timelineEntryMembers).where(
    inArray(
      timelineEntryMembers.id,
      rows.map((r) => r.id),
    ),
  );
  return { ok: true };
};

/** `unlinkOwnMember`'s answer: `kept` when the row was another user's, and is left in. */
export type UndoFillResult = { ok: true; kept?: true } | Refusal;

/**
 * Undo of a fill (writers): takes out the row `id` only while it is still
 * this user's (`created_by`). A member's row id is derived (`entryMemberId`),
 * so two devices filling the same member offline both make it, and once
 * synced it is one row, the first upload's: another user's is left in
 * (`kept`), and nothing went wrong. A row already gone is fine too. The
 * delete uploads flagged (`ENTRY_MEMBER_UNDO_FILL_METADATA`), so the server
 * leaves the row when another user's fill reached it first.
 */
export const unlinkOwnMember = async (db: SyncDb, id: string): Promise<UndoFillResult> => {
  const [row] = await readRows<DeviceRow<typeof timelineEntryMembers, "created_by" | "group_id">>(db, {
    sql: "SELECT created_by, group_id FROM timeline_entry_member WHERE id = ?",
    params: [id],
  });
  if (!row) return { ok: true };
  if (row.created_by !== db.userId) return { ok: true, kept: true };
  if (!row.group_id || !(await canWrite(db, row.group_id))) return forbidden as Refusal;
  // `_deleted` and `_metadata` are PowerSync's, outside the Drizzle table: a delete with its flag.
  await db.drizzle.run(
    sql`UPDATE timeline_entry_member SET _deleted = TRUE, _metadata = ${ENTRY_MEMBER_UNDO_FILL_METADATA} WHERE id = ${id}`,
  );
  return { ok: true };
};

/** The live entry, if this device's user may change who's on it. */
const writableEntry = async (db: SyncDb, entryId: string) => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  const entry = row && toTimelineEntry(row);
  if (!entry) return missing as Refusal;
  return (await canWrite(db, entry.groupId)) ? entry : (forbidden as Refusal);
};

type MemberDb = Pick<SyncDb["drizzle"], "select">;

/** Who holds a role on an entry, read inside the write that depends on it. */
const holders = (tx: MemberDb, entryId: string, role: EntryRole) =>
  tx
    .select({
      id: timelineEntryMembers.id,
      userId: timelineEntryMembers.userId,
      name: timelineEntryMembers.name,
    })
    .from(timelineEntryMembers)
    .where(and(eq(timelineEntryMembers.entryId, entryId), eq(timelineEntryMembers.role, role)));

/**
 * Make someone the only one in a role on several entries (writers; a round's
 * Gave): on each, everyone else in it is taken off and they are put in.
 * Everything is checked first, as `linkMember` checks it, and one refusal
 * writes nothing; then it's one transaction, so no one is ever lost halfway.
 * Entries the role doesn't fit (a dose not given) are skipped; none fitting is
 * refused. Already the only one: nothing changes. Returns the rows' ids.
 */
export const replaceMembers = async (
  db: SyncDb,
  entryIds: readonly string[],
  role: EntryRole,
  person: { userId: string } | { name: string },
): Promise<{ ok: true; ids: string[] } | Refusal> => {
  const checked: { entry: { id: string; groupId: string }; userId: string | null; name: string | null }[] =
    [];
  for (const entryId of entryIds) {
    const entry = await writableEntry(db, entryId);
    if ("ok" in entry) return entry;
    const { groupId } = entry;
    const parsed = entryMemberLinkZSchema.safeParse({ groupId, entryId, role, ...person });
    if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
    if (!(await fitsEntry(db.drizzle, entry, role))) continue;
    const userId = parsed.data.userId?.toLowerCase() ?? null;
    if (userId && !(await isMember(db, groupId, userId))) return notMember;
    checked.push({ entry: { id: entryId, groupId }, userId, name: parsed.data.name ?? null });
  }
  if (!checked.length) return wrongRole;

  const ids = await db.drizzle.transaction(async (tx) => {
    const made: string[] = [];
    for (const { entry, userId, name } of checked) {
      const there = await holders(tx, entry.id, role);
      const same = there.find((l) =>
        userId ? l.userId === userId : !l.userId && folded(l.name) === folded(name),
      );
      const others = there.filter((l) => l !== same).map((l) => l.id);
      if (others.length)
        await tx.delete(timelineEntryMembers).where(inArray(timelineEntryMembers.id, others));
      const row = entryMemberRow(db, { groupId: entry.groupId, entryId: entry.id, role, userId, name });
      if (!same) await tx.insert(timelineEntryMembers).values(row);
      made.push((same ?? row).id);
    }
    return made;
  });
  return { ok: true, ids };
};

/** Make someone the only one in a role on one entry (`replaceMembers`). Returns the row's id. */
export const replaceMember = async (
  db: SyncDb,
  entryId: string,
  role: EntryRole,
  person: { userId: string } | { name: string },
): Promise<CreateResult> => {
  const res = await replaceMembers(db, [entryId], role, person);
  return res.ok ? { ok: true, id: res.ids[0] ?? "" } : res;
};

/**
 * A row as Undo puts it back: a note's older row in a role a note no longer
 * takes (Phone support, a group's own), which reads as With there, comes back
 * as With, a member's under With's derived id, as the server stores a link.
 * Any other row is as it was. A new link in such a role stays refused.
 */
const asRestored = <Link extends { id: string; role: string; userId: string | null }>(
  entry: { id: string; kind: string },
  link: Link,
): Link => {
  if (entry.kind !== "note" || link.role === "with") return link;
  const id = link.userId ? entryMemberId(entry.id, "with", link.userId.toLowerCase()) : link.id;
  return { ...link, id, role: "with" };
};

/**
 * Put back someone just taken off (`unlinkMember`'s Undo; writers): every row
 * of theirs, under its own id and as claimed as it was, in one transaction
 * (a note's older role as With: `asRestored`). Rows already back are left
 * alone, and so is a Gave or Measured someone else was given meanwhile. A
 * former member or a blank name can't come back (the server would refuse it).
 */
export const restoreMember = async (
  db: SyncDb,
  entryId: string,
  rows: readonly EntryMemberRow[],
): Promise<ActionResult> => {
  const entry = await writableEntry(db, entryId);
  if ("ok" in entry) return entry;
  const { groupId } = entry;
  const links: (EntryMemberLink & { role: EntryRole; claimed: number })[] = [];
  for (const { id, role, userId, name, claimed } of rows.map((row) =>
    asRestored(entry, toEntryMemberLink(row)),
  )) {
    const parsed = entryMemberLinkZSchema.safeParse({ id, groupId, entryId, role, userId, name });
    if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
    if (!(await fitsEntry(db.drizzle, entry, parsed.data.role))) return wrongRole;
    if (userId && !(await isMember(db, groupId, userId))) return notMember;
    links.push({ id, role: parsed.data.role, userId, name, claimed: claimed ? 1 : 0 });
  }
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  await db.drizzle.transaction(async (tx) => {
    for (const link of links) {
      const there = await holders(tx, entryId, link.role);
      if (there.some((l) => l.id === link.id)) continue;
      const taken = there.some((l) => !links.some((own) => own.id === l.id));
      if (taken && isDefaultRole(link.role)) continue;
      await tx.insert(timelineEntryMembers).values({ ...link, groupId, entryId, ...audit });
    }
  });
  return { ok: true };
};
