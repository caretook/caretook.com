import type { RecordTag, Tx } from "../../db";

import { recordTagSchema } from "../../db/schema";
import * as baseModel from "../base";

export const schemaName = "recordTagSchema";

export const dbToModel = (row: RecordTag) => row;

// Links are created and removed, never changed. Write through
// recordTagService, which checks the tag, the record and the tagging rule.
export const { create, get, getById, list, remove } = baseModel.getFunctions({ schemaName, dbToModel });

/** Of `ids`, those `userId` made, locked until `tx` ends (`lockMadeBy`). */
export const lockMine = (ids: readonly string[], userId: string, tx: Tx) =>
  baseModel.lockMadeBy(recordTagSchema, ids, userId, tx);
