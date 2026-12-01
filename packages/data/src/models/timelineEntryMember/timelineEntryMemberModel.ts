import type { TimelineEntryMember, Tx } from "../../db";

import { and, eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { timelineEntryMemberSchema, timelineEntrySchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "timelineEntryMemberSchema";

export const dbToModel = (row: TimelineEntryMember) => row;

// People are put on an entry and taken off, never changed (but `restoreName`). Write through
// entryMemberService, which checks the entry, the role and the person.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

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
 * Take the names a delete blanked off an entry: nobody can put them back once
 * the dose is another member's. No permission scope: the caller has checked
 * the actor may log the dose (an Easy helper, too, who changes no one's people).
 */
export const removeBlankNames = async (entryId: string, tx: Tx) => {
  const t = timelineEntryMemberSchema;
  const rows = await dbMayFail(
    () =>
      tx
        .delete(t)
        .where(and(eq(t.entryId, entryId), eq(t.name, "")))
        .returning({ id: t.id }),
    "timelineEntryMemberModel:removeBlankNames",
  );
  return isError(rows) ? rows : { ids: rows.map((r) => r.id) };
};
