import type { SheetChoiceRow, Tx } from "../../db";

import { sql } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "sheetChoiceSchema";

export const dbToModel = (row: SheetChoiceRow) => row;

// Write through sheetChoiceService.
export const { create, get, getById, list, remove, update } = baseModel.getFunctions({
  schemaName,
  dbToModel,
});

/** Waits for any other save of the group's choice, its first one too, when there is no row to lock. */
export const lockForGroup = async (groupId: string, tx: Tx) => {
  const locked = await dbMayFail(
    () =>
      tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`sheet_choice:${groupId.toLowerCase()}`}, 0))`,
      ),
    "baseModel:update",
    { schemaName },
  );
  return isError(locked) ? locked : null;
};
