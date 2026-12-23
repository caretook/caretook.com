import type { TimelineEntryMember, TimelineEntryMemberInsert, Tx } from "../../db";
import type { HeldMember } from "../careGroupMember/types";

import { and, eq, exists, isNotNull, or, sql } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { careGroupMemberSchema, timelineEntryMemberSchema, timelineEntrySchema } from "../../db/schema";
import { isError, newError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "timelineEntryMemberSchema";

export const dbToModel = (row: TimelineEntryMember) => row;

// People are put on an entry and taken off, never changed (but `restoreName`
// and `setFillers`). Write through
// entryMemberService, which checks the entry, the role and the person.
const base = baseModel.getFunctions({ schemaName, dbToModel });
export const { get, getById, list, remove } = base;

type CreateArgs = Parameters<typeof base.create>[0];

/**
 * Put a person on an entry: a member only as a `HeldMember` (their membership
 * held in `tx` and there when read), or null for a saved person or a typed name.
 */
export const create = (
  args: Omit<CreateArgs, "data"> & {
    data: Omit<CreateArgs["data"], "userId"> & { userId: HeldMember | null };
  },
) => base.create(args);

/**
 * Lock an entry `FOR SHARE` for the rest of `tx`, so a name can't be added
 * while the entry is deleted: a delete committed first is seen here, and one
 * that starts later waits, then blanks what was added. Whether the entry is
 * live. No permission scope: the caller has checked the actor sees it.
 */
export const lockEntry = async (entryId: string, tx: Tx) => {
  const t = timelineEntrySchema;
  const rows = await dbMayFail(
    () => tx.select({ deletedAt: t.deletedAt }).from(t).where(eq(t.id, entryId)).for("share"),
    "timelineEntryMemberModel:lockEntry",
  );
  if (isError(rows)) return rows;
  return rows[0]?.deletedAt === null;
};

/**
 * Lock an entry `FOR NO KEY UPDATE` for the rest of `tx`, so one claim at a
 * time decides, and none while a person is being linked or a need marked
 * (`lockEntry`). A claim's first lock: upgrading from a share lock would
 * deadlock two claims. Whether the entry is live. No permission scope: the
 * caller has checked the actor sees it.
 */
export const lockEntryForClaim = async (entryId: string, tx: Tx) => {
  const t = timelineEntrySchema;
  const rows = await dbMayFail(
    () => tx.select({ deletedAt: t.deletedAt }).from(t).where(eq(t.id, entryId)).for("no key update"),
    "timelineEntryMemberModel:lockEntry",
  );
  if (isError(rows)) return rows;
  return rows[0]?.deletedAt === null;
};

/**
 * Put the actor on an entry, as their own claim. No permission scope: the
 * caller has held their membership (`HeldMember`) and checked, under
 * `lockEntryForClaim`, that the role is open.
 */
export const claimRow = async (
  data: Required<Pick<TimelineEntryMemberInsert, "id" | "groupId" | "entryId" | "role">>,
  actorId: HeldMember,
  tx: Tx,
) => {
  const rows = await dbMayFail(
    () =>
      tx
        .insert(timelineEntryMemberSchema)
        .values({ ...data, userId: actorId, claimed: true, createdBy: actorId, updatedBy: actorId })
        .returning(),
    "timelineEntryMemberModel:claimRow",
  );
  if (isError(rows)) return rows;
  return rows[0] ? dbToModel(rows[0]) : newError({ code: "timelineEntryMemberModel:claimRow" });
};

/**
 * Take the actor off an entry: only a row that names them, that they claimed,
 * in a group they're still in. The whole rule is in the SQL; no ids when
 * there was nothing of theirs to remove.
 */
export const removeOwnClaim = async (id: string, actorId: string, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const m = careGroupMemberSchema;
  const membership = tx
    .select({ one: sql`1` })
    .from(m)
    .where(and(eq(m.groupId, t.groupId), eq(m.userId, actorId)));
  const rows = await dbMayFail(
    () =>
      tx
        .delete(t)
        .where(and(eq(t.id, id), eq(t.userId, actorId), eq(t.claimed, true), exists(membership)))
        .returning({ id: t.id }),
    "timelineEntryMemberModel:removeOwnClaim",
  );
  return isError(rows) ? rows : { ids: rows.map((r) => r.id) };
};

/**
 * Put back a typed name a delete blanked. Only onto a blank one; null when
 * there was nothing to write. No permission scope: the caller has checked the
 * actor may change the entry.
 */
export const restoreName = async (id: string, name: string, actorId: string, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .update(t)
        .set({ name, updatedBy: actorId })
        .where(and(eq(t.id, id), eq(t.name, "")))
        .returning({ id: t.id }),
    "timelineEntryMemberModel:restoreName",
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/**
 * A row, locked `FOR UPDATE` for the rest of `tx`, or null. No permission
 * scope: the caller has checked the actor may change who's on its entry.
 */
export const lockRow = async (id: string, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const rows = await dbMayFail(
    () => tx.select().from(t).where(eq(t.id, id)).for("update"),
    "timelineEntryMemberModel:lockRow",
  );
  return isError(rows) ? rows : rows[0] ? dbToModel(rows[0]) : null;
};

/**
 * Record who filled a member's or saved person's row (`createdBy`) and who filled it too
 * (`updatedBy`: the creator when nobody else did, the system user when several
 * others did): a later fill of the same member, and an Undo of one. A row
 * several others filled stays on through every Undo, until a writer takes it
 * off; its `createdBy` is the system user too once the creator undid theirs.
 * No permission scope: the caller has checked the actor may change who's on
 * its entry.
 */
export const setFillers = async (id: string, fillers: { createdBy: string; updatedBy: string }, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const rows = await dbMayFail(
    () => tx.update(t).set(fillers).where(eq(t.id, id)).returning(),
    "timelineEntryMemberModel:setFillers",
  );
  return isError(rows) ? rows : rows[0] ? dbToModel(rows[0]) : null;
};

/**
 * Take off a deleted dose, as it is logged again, what was the deleted one's
 * alone: the names its delete blanked (nobody can put them back once the dose
 * is the uploader's), and the members and saved people recorded as having given it (it is
 * the uploader's, unless they name someone). Those in its other roles stay. No
 * permission scope: the caller has checked the actor may log the dose (an Easy
 * helper, too, who changes no one's people).
 */
export const removeForRelog = async (entryId: string, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .delete(t)
        .where(
          and(
            eq(t.entryId, entryId),
            or(eq(t.name, ""), and(eq(t.role, "gave"), or(isNotNull(t.userId), isNotNull(t.contactId)))),
          ),
        )
        .returning({ id: t.id }),
    "timelineEntryMemberModel:removeForRelog",
  );
  return isError(rows) ? rows : { ids: rows.map((r) => r.id) };
};
