import type { TimelineEntryEvent, Tx } from "../../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { timelineEntryEventSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "timelineEntryEventSchema";

export const dbToModel = (row: TimelineEntryEvent) => row;

// Links are created and removed, never changed. Write through
// entryEventService, which checks the entry, the event and their kinds.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

/** Many links in one INSERT (an assistant's entries on their events). */
export const createMany = baseModel.createMany({ schemaName, dbToModel });

/**
 * Take off a deleted dose, as it is logged again, the events the deleted one
 * belonged to: it keeps its id, so they would come back with it. No
 * permission scope: the caller has checked the actor may log the dose (an Easy
 * helper, too, who links nothing).
 */
export const removeForRelog = async (entryId: string, tx: Tx) => {
  const t = timelineEntryEventSchema;
  const rows = await dbMayFail(
    () => tx.delete(t).where(eq(t.entryId, entryId)).returning({ id: t.id }),
    "timelineEntryEventModel:removeForRelog",
  );
  return isError(rows) ? rows : { ids: rows.map((r) => r.id) };
};
