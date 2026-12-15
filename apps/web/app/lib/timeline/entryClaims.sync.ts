import type { EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";
import type { EntryRow } from "./timeline.sync";

import { ENTRY_MEMBER_CLAIM_METADATA, openRoles } from "@caretook/data/domain";
import { entryMemberId, entryMemberLinkZSchema } from "@caretook/data/schema";
import { and, eq, sql } from "drizzle-orm";
import { invalid, refuse } from "../core/api";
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

/**
 * `claimRole`'s write, in a transaction the caller holds: put this device's
 * user in `role` on `entry` where it's needed and open. Already in it: nothing changes.
 */
export const claimIn = async (
  tx: Pick<SyncDb["drizzle"], "select" | "run">,
  db: SyncDb,
  entry: PeopledEntry & { id: string; groupId: string },
  role: EntryRole,
): Promise<CreateResult> => {
  const { id: entryId, groupId } = entry;
  const userId = db.userId.toLowerCase();
  const members = await tx
    .select({ userId: careGroupMembers.userId })
    .from(careGroupMembers)
    .where(eq(careGroupMembers.groupId, groupId));
  const memberIds = new Set(members.flatMap((m) => m.userId ?? []));
  if (!memberIds.has(userId)) return forbidden as Refusal;
  const { id: linkId, role: linkRole, userId: linkUser, name } = timelineEntryMembers;
  const links = await tx
    .select({ id: linkId, role: linkRole, userId: linkUser, name })
    .from(timelineEntryMembers)
    .where(eq(timelineEntryMembers.entryId, entryId));
  const mine = links.find((l) => l.role === role && l.userId === userId);
  if (mine) return { ok: true, id: mine.id };
  const marked = await tx
    .select({ role: timelineEntryNeeds.role })
    .from(timelineEntryNeeds)
    .where(eq(timelineEntryNeeds.entryId, entryId));
  const needs = marked.map((need) => ({ role: need.role ?? "" }));
  if (!needs.some((need) => need.role === role)) return notNeeded;
  const held = links.map((link) => ({ ...link, role: link.role ?? "" }));
  if (!openRoles(entry, needs, held, memberIds).some((one) => one === role)) return taken;

  const r = entryMemberRow(db, { groupId, entryId, role, userId, name: null, claimed: true });
  // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's flags).
  await tx.run(
    sql`INSERT INTO timeline_entry_member
          (id, group_id, entry_id, role, user_id, name, claimed, created_at, updated_at, created_by, updated_by,
           _metadata)
        VALUES (${r.id}, ${r.groupId}, ${r.entryId}, ${r.role}, ${r.userId}, ${r.name}, ${r.claimed},
          ${r.createdAt}, ${r.updatedAt}, ${r.createdBy}, ${r.updatedBy}, ${ENTRY_MEMBER_CLAIM_METADATA})`,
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
