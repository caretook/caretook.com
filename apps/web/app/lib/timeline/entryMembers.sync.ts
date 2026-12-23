import type { EntryMemberLink, EntryRole } from "@caretook/data/domain";
import type { EntryMemberLinkInput } from "@caretook/data/schema";
import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { Computed, Loose } from "../sync/deviceRow";
import type { careGroupMembers, DeviceRow } from "../sync/schema";
import type { NewPersonRow } from "../providers/assignees.sync";
import type { EntryFilters, EntryRow, LocalQuery } from "./timeline.sync";

import { entryMemberLinkZSchema, entryPersonId } from "@caretook/data/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { useMemo } from "react";
import { invalid, refuse } from "../core/api";
import { contactOf, contactSql, isLivePerson } from "../providers/heldContact.sync";
import { linkedMemberSql } from "../providers/providerPlaces.sync";
import { useLiveQuery } from "../sync/index";
import { providers, timelineEntryMembers } from "../sync/schema";
import {
  canWrite,
  forbidden,
  historyWindow,
  missing,
  nowTimestamp,
  readRows,
  toTimelineEntry,
} from "./timeline.sync";
import {
  ENTRY_DEFAULT_ROLES,
  ENTRY_MEMBER_UNDO_FILL_METADATA,
  entryMemberRestoreMetadata,
  isDefaultRole,
} from "@caretook/data/domain";
import { fitsEntry } from "./groupRoles.sync";
import { foldName, TRIMMED_NAME } from "./timelineFilterQuery.sync";

// The people on an entry, on this device (`timeline_entry_member`): a member,
// a saved person without an account or a typed name, in a role. Writes queue for upload, where
// entryMemberService checks them again (PUT links, DELETE unlinks). A
// member's or saved person's row id is derived (`entryPersonId`), so two devices
// naming one person offline make one row; a typed name's is random.
//
// Soft-deleting an entry keeps its rows and blanks their typed names, so
// every read here joins live entries and skips blank names, but a blank Gave
// or Measured (`ENTRY_DEFAULT_ROLES`): without its row that role would read as the
// logger's. One live query per list, never one per row.

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export type EntryMemberRow = Loose<
  DeviceRow<
    typeof timelineEntryMembers,
    "id" | "entry_id" | "role" | "user_id" | "name" | "claimed" | "contact_id"
  >,
  "contact_id"
> &
  Computed<{ contact?: string | null }>;

const COLUMNS = `l.id, l.entry_id, l.role, l.user_id, l.name, l.claimed, l.contact_id, ${contactSql("l")}`;
/** A member, a saved person (deleted ones too), a name that isn't blank, or a row that keeps a role from reading as the logger's. */
const NAMED = `(l.user_id IS NOT NULL OR l.contact_id IS NOT NULL OR trim(COALESCE(l.name, '')) != '' OR l.role IN (${ENTRY_DEFAULT_ROLES.map((r) => `'${r}'`).join(", ")}))`;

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

export type EntryContactRow = Computed<{ id: string; name: string | null; type: string | null }>;

/** The saved people on the group's live entries, A to Z, but those deleted since or linked to a member (they show as the member). */
export const groupEntryContactsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT p.id, p.name, p.type FROM provider p
        WHERE p.group_id = ? AND p.deleted_at IS NULL AND ${linkedMemberSql("p")} IS NULL AND p.id IN (
          SELECT m.contact_id FROM timeline_entry_member m
          JOIN timeline_entry e ON e.id = m.entry_id AND e.group_id = m.group_id
          WHERE m.group_id = ? AND m.contact_id IS NOT NULL AND e.deleted_at IS NULL)
        ORDER BY p.name COLLATE NOCASE, p.id`,
  params: [groupId, groupId],
});

const NO_CONTACTS: EntryContactRow[] = [];

/** The saved people on the group's entries, live (`groupEntryContactsQuery`): the Involved filter's choices too. */
export function useGroupEntryContacts(groupId: string) {
  const query = groupEntryContactsQuery(groupId);
  const rows = useLiveQuery<EntryContactRow>(query.sql, query.params, NO_CONTACTS);
  return useMemo(
    () => rows.map(({ id, name, type }) => ({ id, name: name ?? "", type: type ?? "" })),
    [rows],
  );
}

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
        WHERE m.group_id = ? AND m.user_id IS NULL AND m.contact_id IS NULL AND coalesce(${TRIMMED_NAME}, '') != ''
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
  contactId: row.contact_id ?? null,
  contact: contactOf(row.contact),
  claimed: row.claimed === 1,
});

/** The row of a link, as `restoreMember` takes it. */
export const fromEntryMemberLink = (
  entryId: string,
  { id, role, userId, name, contactId, claimed }: ReturnType<typeof toEntryMemberLink>,
): EntryMemberRow => ({
  id,
  entry_id: entryId,
  role,
  user_id: userId,
  name,
  contact_id: contactId,
  claimed: claimed ? 1 : 0,
});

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

/** Someone to put on an entry: a member, a saved person, one to save in the same write, or a typed name. */
export type EntryPick =
  { userId: string } | { contactId: string } | { newPerson: NewPersonRow } | { name: string };

/** Who a pick is, as a row's columns name them. */
type Picked = { userId: string | null; contactId: string | null; name: string | null };

const newPersonOf = (pick: EntryPick) => ("newPerson" in pick ? pick.newPerson : null);
const linkFields = (pick: EntryPick) => {
  if ("userId" in pick) return { userId: pick.userId };
  if ("newPerson" in pick) return { contactId: pick.newPerson.id };
  return "contactId" in pick ? { contactId: pick.contactId } : { name: pick.name };
};
const pickedOf = (link: Partial<Picked> | EntryMemberLinkInput): Picked => ({
  userId: link.userId?.toLowerCase() ?? null,
  contactId: link.contactId ?? null,
  name: link.name ?? null,
});

const folded = (name: string | null) => (name ?? "").trim().toLowerCase();

/** Whether a row names the person picked: a typed name in any case. */
const isSame = (row: Picked, { userId, contactId, name }: Picked) => {
  if (userId) return row.userId === userId;
  if (contactId) return row.contactId === contactId;
  return !row.userId && !row.contactId && folded(row.name) === folded(name);
};

/** A member must be in the group, a saved person a live person of it (`isLivePerson`). */
const personRefusal = async (db: SyncDb, groupId: string, { userId, contactId }: Picked) => {
  const inGroup =
    (!userId || (await isMember(db, groupId, userId))) &&
    (!contactId || (await isLivePerson(db.drizzle, groupId, contactId)));
  return inGroup ? null : notMember;
};

/** A new row, as it's stored: a member's or saved person's id is the derived one, a typed name's random. */
export const entryMemberRow = (
  db: SyncDb,
  link: {
    groupId: string;
    entryId: string;
    role: EntryRole;
    userId: string | null;
    contactId: string | null;
    name: string | null;
    /** A member's only: they took the role themselves. */
    claimed?: boolean;
  },
) => {
  const now = nowTimestamp();
  return {
    id: entryPersonId(link.entryId, link.role, link) ?? crypto.randomUUID(),
    ...link,
    claimed: link.claimed ? 1 : 0,
    createdAt: now,
    updatedAt: now,
    createdBy: db.userId,
    updatedBy: db.userId,
  };
};

/** Insert a row with its upload's flag, or none, in a transaction the caller holds. */
export const insertFlagged = (
  tx: Pick<SyncDb["drizzle"], "run">,
  r: ReturnType<typeof entryMemberRow>,
  flag: string | null,
) =>
  // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
  tx.run(
    sql`INSERT INTO timeline_entry_member
          (id, group_id, entry_id, role, user_id, contact_id, name, claimed, created_at, updated_at, created_by, updated_by,
           _metadata)
        VALUES (${r.id}, ${r.groupId}, ${r.entryId}, ${r.role}, ${r.userId}, ${r.contactId}, ${r.name}, ${r.claimed},
          ${r.createdAt}, ${r.updatedAt}, ${r.createdBy}, ${r.updatedBy}, ${flag})`,
  );

/** `linkMember`'s answer: the row's id, and whether it made the row. */
export type LinkResult = { ok: true; id: string; created: boolean } | Refusal;

/**
 * Put someone on an entry, in a role (writers). The entry must be live, the
 * role one that fits it (`fitsEntry`: a group's own on a note or an event),
 * and the person one who may be put there (`personRefusal`). A new person is
 * saved in the same write, before their row. Idempotent: someone (a typed
 * name in any case) already there in that role changes
 * nothing. Returns the row's id, and whether this made it (`created`): an
 * Undo takes away only a row it made, not one another device put in first.
 */
export const linkMember = async (
  db: SyncDb,
  entryId: string,
  role: EntryRole,
  person: EntryPick,
): Promise<LinkResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  const entry = row && toTimelineEntry(row);
  if (!entry) return missing as Refusal;
  const { groupId } = entry;
  if (!(await canWrite(db, groupId))) return forbidden as Refusal;

  const parsed = entryMemberLinkZSchema.safeParse({ groupId, entryId, role, ...linkFields(person) });
  if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
  const picked = pickedOf(parsed.data);

  const there = await readRows<EntryMemberRow>(db, {
    sql: `SELECT ${COLUMNS} FROM timeline_entry_member l WHERE l.entry_id = ? AND l.role = ? ORDER BY l.created_at, l.id`,
    params: [entryId, role],
  });
  const same = there.find((l) => isSame(toEntryMemberLink(l), picked));
  if (same) return { ok: true, id: same.id, created: false };

  if (!(await fitsEntry(db.drizzle, entry, role))) return wrongRole;
  const newPerson = newPersonOf(person);
  const refused = newPerson ? null : await personRefusal(db, groupId, picked);
  if (refused) return refused;

  const added = entryMemberRow(db, { groupId, entryId, role, ...picked });
  await db.drizzle.transaction(async (tx) => {
    if (newPerson) await tx.insert(providers).values(newPerson);
    await tx.insert(timelineEntryMembers).values(added);
  });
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

/**
 * Undo of a fill (writers): takes out the row `id`, its delete uploaded
 * flagged (`ENTRY_MEMBER_UNDO_FILL_METADATA`). A member's or saved person's row id is derived
 * (`entryPersonId`), so two devices filling the same one offline both make
 * it, and once synced it is one row, whoever's upload came first. The device
 * can't tell whose fills the server still holds, so it always uploads, and the
 * server leaves the row while another user's fill holds it (sync brings it
 * back). A row already gone is fine.
 */
export const unlinkOwnMember = async (db: SyncDb, id: string): Promise<ActionResult> => {
  const [row] = await readRows<DeviceRow<typeof timelineEntryMembers, "group_id">>(db, {
    sql: "SELECT group_id FROM timeline_entry_member WHERE id = ?",
    params: [id],
  });
  if (!row) return { ok: true };
  if (!row.group_id || !(await canWrite(db, row.group_id))) return forbidden;
  await undoFillIn(db.drizzle, id);
  return { ok: true };
};

/** `unlinkOwnMember`'s write, in a transaction the caller holds: a delete with its flag. */
export const undoFillIn = (tx: Pick<SyncDb["drizzle"], "run">, id: string) =>
  // `_deleted` and `_metadata` are PowerSync's, outside the Drizzle table.
  tx.run(
    sql`UPDATE timeline_entry_member SET _deleted = TRUE, _metadata = ${ENTRY_MEMBER_UNDO_FILL_METADATA} WHERE id = ${id}`,
  );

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
      contactId: timelineEntryMembers.contactId,
      name: timelineEntryMembers.name,
      claimed: timelineEntryMembers.claimed,
    })
    .from(timelineEntryMembers)
    .where(and(eq(timelineEntryMembers.entryId, entryId), eq(timelineEntryMembers.role, role)));

type ReplaceResult = { ok: true; ids: string[]; replaced: EntryMemberRow[] } | Refusal;

/**
 * Make someone the only one in a role on several entries (writers; a round's
 * Gave): on each, everyone else in it is taken off and they are put in.
 * Everything is checked first, as `linkMember` checks it, and one refusal
 * writes nothing; then it's one transaction, so no one is ever lost halfway.
 * Entries the role doesn't fit (a dose not given) are skipped; none fitting is
 * refused. Already the only one: nothing changes. A new person is saved in
 * the same transaction, first. Returns the rows' ids, and the rows taken off
 * (`replaced`), for an Undo to put back.
 */
export const replaceMembers = async (
  db: SyncDb,
  entryIds: readonly string[],
  role: EntryRole,
  person: EntryPick,
): Promise<ReplaceResult> => {
  const checked: { entry: { id: string; groupId: string }; picked: Picked }[] = [];
  const newPerson = newPersonOf(person);
  for (const entryId of entryIds) {
    const entry = await writableEntry(db, entryId);
    if ("ok" in entry) return entry;
    const { groupId } = entry;
    const parsed = entryMemberLinkZSchema.safeParse({ groupId, entryId, role, ...linkFields(person) });
    if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
    if (!(await fitsEntry(db.drizzle, entry, role))) continue;
    const picked = pickedOf(parsed.data);
    const refused = newPerson ? null : await personRefusal(db, groupId, picked);
    if (refused) return refused;
    checked.push({ entry: { id: entryId, groupId }, picked });
  }
  if (!checked.length) return wrongRole;

  const replaced: EntryMemberRow[] = [];
  const ids = await db.drizzle.transaction(async (tx) => {
    const made: string[] = [];
    if (newPerson) await tx.insert(providers).values(newPerson);
    for (const { entry, picked } of checked) {
      const there = await holders(tx, entry.id, role);
      const same = there.find((l) => isSame(l, picked));
      const others = there.filter((l) => l !== same);
      if (others.length)
        await tx.delete(timelineEntryMembers).where(
          inArray(
            timelineEntryMembers.id,
            others.map((l) => l.id),
          ),
        );
      replaced.push(
        ...others.map(({ id, userId, contactId, name, claimed }) => ({
          id,
          entry_id: entry.id,
          role,
          user_id: userId,
          contact_id: contactId,
          name,
          claimed,
        })),
      );
      const row = entryMemberRow(db, { groupId: entry.groupId, entryId: entry.id, role, ...picked });
      if (!same) await tx.insert(timelineEntryMembers).values(row);
      made.push((same ?? row).id);
    }
    return made;
  });
  return { ok: true, ids, replaced };
};

/** Make someone the only one in a role on one entry (`replaceMembers`): the row's id, and the rows taken off. */
export const replaceMember = async (
  db: SyncDb,
  entryId: string,
  role: EntryRole,
  person: EntryPick,
): Promise<{ ok: true; id: string; replaced: EntryMemberRow[] } | Refusal> => {
  const res = await replaceMembers(db, [entryId], role, person);
  return res.ok ? { ok: true, id: res.ids[0] ?? "", replaced: res.replaced } : res;
};

/**
 * A row as Undo puts it back: a note's older row in a role a note no longer
 * takes (Phone support, a group's own), which reads as With there, comes back
 * as With, a member's or saved person's under With's derived id, as the server stores a link.
 * Any other row is as it was. A new link in such a role stays refused.
 */
const asRestored = <Link extends { id: string; role: string } & Omit<Picked, "name">>(
  entry: { id: string; kind: string },
  link: Link,
): Link => {
  if (entry.kind !== "note" || link.role === "with") return link;
  const id = entryPersonId(entry.id, "with", link) ?? link.id;
  return { ...link, id, role: "with" };
};

/**
 * Put back someone just taken off (`unlinkMember`'s Undo; writers): every row
 * of theirs, under its own id and as claimed as it was, in one transaction
 * (a note's older role as With: `asRestored`). Rows already back are left
 * alone, and so is a Gave or Measured someone else was given meanwhile, here
 * or, by the upload's flag (`entryMemberRestoreMetadata`), on the server. A
 * former member, a deleted saved person or a blank name can't come back (the server would refuse it).
 */
export const restoreMember = async (
  db: SyncDb,
  entryId: string,
  rows: readonly EntryMemberRow[],
): Promise<ActionResult> => {
  const entry = await writableEntry(db, entryId);
  if ("ok" in entry) return entry;
  const { groupId } = entry;
  const links: (Picked & { id: string; role: EntryRole; claimed: number })[] = [];
  for (const { id, role, userId, contactId, name, claimed } of rows.map((row) =>
    asRestored(entry, toEntryMemberLink(row)),
  )) {
    const parsed = entryMemberLinkZSchema.safeParse({ id, groupId, entryId, role, userId, contactId, name });
    if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);
    if (!(await fitsEntry(db.drizzle, entry, parsed.data.role))) return wrongRole;
    const refused = await personRefusal(db, groupId, { userId, contactId, name });
    if (refused) return refused;
    links.push({ id, role: parsed.data.role, userId, contactId, name, claimed: claimed ? 1 : 0 });
  }
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  await db.drizzle.transaction(async (tx) => {
    for (const link of links) {
      const there = await holders(tx, entryId, link.role);
      if (there.some((l) => l.id === link.id)) continue;
      const taken = there.some((l) => !links.some((own) => own.id === l.id));
      if (taken && isDefaultRole(link.role)) continue;
      const first = links.find(({ role }) => role === link.role)?.id ?? link.id;
      const flag = isDefaultRole(link.role) ? entryMemberRestoreMetadata(first) : null;
      await insertFlagged(tx, { ...link, groupId, entryId, ...audit }, flag);
    }
  });
  return { ok: true };
};
