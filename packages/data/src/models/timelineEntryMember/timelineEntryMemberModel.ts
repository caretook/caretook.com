import type { TimelineEntryMember, Tx } from "../../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { timelineEntrySchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "timelineEntryMemberSchema";

export const dbToModel = (row: TimelineEntryMember) => row;

// People are put on an entry and taken off, never changed. Write through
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
