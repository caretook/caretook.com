import type { EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { EntryRow } from "./timeline.sync";

import {
  ENTRY_MEMBER_CLAIM_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
  accountOf,
  openRoles,
  readRole,
} from "@caretook/data/domain";
import { entryMemberId, entryMemberLinkZSchema } from "@caretook/data/schema";
import { and, eq, sql } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
import { contactOf, contactSql, isLivePerson, linkedMemberIn } from "../providers/heldContact.sync";
import { careGroupMembers, timelineEntryMembers, timelineEntryNeeds } from "../sync/schema";
import { entryMemberRow } from "./entryMembers.sync";
import { forbidden, missing, readRows, toTimelineEntry } from "./timeline.sync";

// Taking an open role on an event yourself, and giving it back, on this
// device: any member may, writer or not. A claim is a `timeline_entry_member`
// row with `claimed` set, flagged for the upload
// (`ENTRY_MEMBER_CLAIM_METADATA`), where entryMemberService checks it again:
// the first claim to reach the server wins.

const notNeeded = refuse("Nobody is needed for this anymore");
const taken = refuse("Someone else already has this");

/**
 * Put this device's user on an event, in a role it needs and nobody fills
 * (`openRoles`), in one local write. Already in it: nothing changes. Returns
 * the row's id.
 */
export const claimRole = async (db: SyncDb, entryId: string, role: EntryRole): Promise<CreateResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [entryId],
  });
  const entry = row && toTimelineEntry(row);
  if (!entry) return missing as Refusal;
  const parsed = entryMemberLinkZSchema.safeParse({
    groupId: entry.groupId,
    entryId,
    role,
    userId: db.userId.toLowerCase(),
  });
  if (!parsed.success) return invalid("The person on the entry is invalid", parsed.error);

  // What decides is read in the write, so two quick taps make one row.
  return db.drizzle.transaction((tx) => claimIn(tx, db, entry, role));
};

type Tx = Pick<SyncDb["drizzle"], "select" | "run">;
type ClaimEntry = PeopledEntry & { id: string; groupId: string };

/** An entry's links and needs, and its group's members, as they are in `tx`. */
const peopleIn = async (tx: Tx, { id: entryId, groupId }: ClaimEntry) => {
  const members = await tx
    .select({ userId: careGroupMembers.userId })
    .from(careGroupMembers)
    .where(eq(careGroupMembers.groupId, groupId));
  const { id: linkId, role: linkRole, userId: linkUser, contactId, name } = timelineEntryMembers;
  const links = await tx
    .select({
      id: linkId,
      role: linkRole,
      userId: linkUser,
      contactId,
      name,
      contact: sql<string | null>`${sql.raw(contactSql("timeline_entry_member"))}`,
    })
    .from(timelineEntryMembers)
    .where(eq(timelineEntryMembers.entryId, entryId));
  const marked = await tx
    .select({ role: timelineEntryNeeds.role })
    .from(timelineEntryNeeds)
    .where(eq(timelineEntryNeeds.entryId, entryId));
  return {
    memberIds: new Set(members.flatMap((m) => m.userId ?? [])),
    links: links.map((link) => ({ ...link, role: link.role ?? "", contact: contactOf(link.contact) })),
    needs: marked.map((need) => ({ role: need.role ?? "" })),
  };
};

/** Whether `role` (as a need is stored) is needed on `entry` and nobody fills it, as it is in `tx`. */
export const isOpenIn = async (tx: Tx, entry: ClaimEntry, role: string) => {
  const { memberIds, links, needs } = await peopleIn(tx, entry);
  return openRoles(entry, needs, links, memberIds).some((one) => one === role);
};

/**
 * `claimRole`'s write, in a transaction the caller holds: put `who` (this
 * device's user, unless a writer names another member or a saved person) in `role` on `entry`
 * where it's needed and open. Already in it, or in one that reads the same:
 * nothing changes. `always`, a
 * writer's, puts them there whoever else has it, needed or not. A member's row is
 * `claimed`, so they can give it back themselves. In an open role this user's
 * own row goes up as a claim, and anyone else's as a fill, which the server
 * drops once someone else has the role; a row in one that isn't open is a
 * plain link.
 */
export const claimIn = async (
  tx: Tx,
  db: SyncDb,
  entry: ClaimEntry,
  role: EntryRole,
  {
    who = { userId: db.userId.toLowerCase() },
    always = false,
  }: { who?: { userId: string } | { contactId: string }; always?: boolean } = {},
): Promise<CreateResult> => {
  const { userId = null, contactId = null } = who as { userId?: string; contactId?: string };
  const { id: entryId, groupId } = entry;
  const { memberIds, links, needs } = await peopleIn(tx, entry);
  if (userId ? !memberIds.has(userId) : !(contactId && (await isLivePerson(tx, groupId, contactId))))
    return forbidden as Refusal;
  const as = (stored: string) => readRole(entry.kind, stored as EntryRole);
  // Theirs by either id: a member's own, and that of the saved person linked to them.
  const account = userId ?? (await linkedMemberIn(tx, contactId));
  const theirs = links.find(
    (l) =>
      as(l.role) === as(role) &&
      (account ? accountOf(l) === account : !!contactId && l.contactId === contactId),
  );
  if (theirs) return { ok: true, id: theirs.id };
  const isOpen = openRoles(entry, needs, links, memberIds).some((one) => one === role);
  if (!isOpen && !always) return needs.some((need) => need.role === role) ? taken : notNeeded;

  const r = entryMemberRow(db, {
    groupId,
    entryId,
    role,
    userId,
    contactId,
    name: null,
    claimed: !!userId,
  });
  const own = userId === db.userId.toLowerCase();
  const flag = !isOpen ? null : own ? ENTRY_MEMBER_CLAIM_METADATA : ENTRY_MEMBER_FILL_METADATA;
  // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
  await tx.run(
    sql`INSERT INTO timeline_entry_member
          (id, group_id, entry_id, role, user_id, contact_id, name, claimed, created_at, updated_at, created_by, updated_by,
           _metadata)
        VALUES (${r.id}, ${r.groupId}, ${r.entryId}, ${r.role}, ${r.userId}, ${r.contactId}, ${r.name}, ${r.claimed},
          ${r.createdAt}, ${r.updatedAt}, ${r.createdBy}, ${r.updatedBy}, ${flag})`,
  );
  return { ok: true, id: r.id };
};

/**
 * Take this device's user off a role they claimed (a plain delete, which the
 * server takes from any member for their own claimed row). One already gone is
 * fine; a role they were given, not claimed, is refused.
 */
export const releaseRole = async (db: SyncDb, entryId: string, role: EntryRole): Promise<ActionResult> => {
  const id = entryMemberId(entryId, role, db.userId.toLowerCase());
  const own = and(eq(timelineEntryMembers.id, id), eq(timelineEntryMembers.userId, db.userId.toLowerCase()));
  const [row] = await db.drizzle
    .select({ claimed: timelineEntryMembers.claimed })
    .from(timelineEntryMembers)
    .where(own);
  if (!row) return { ok: true };
  if (row.claimed !== 1) return forbidden;
  await db.drizzle.delete(timelineEntryMembers).where(and(own, eq(timelineEntryMembers.claimed, 1)));
  return { ok: true };
};
