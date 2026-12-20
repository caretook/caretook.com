import type { Tx, UserContact } from "../../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../../db";
import { userContactSchema } from "../../db/schema";
import { isError } from "../../errors";
import * as baseModel from "../base";

export const schemaName = "userContactSchema";

export const dbToModel = (row: UserContact) => row;

export const { create, get, getById, list, remove, update, upsert } = baseModel.getFunctions({
  schemaName,
  dbToModel,
});

/**
 * `userId`'s contact details, held `FOR SHARE` until the transaction ends, so
 * what's worked out from them (a membership made meanwhile included) can't
 * miss a save. Unscoped: for the share projection only, never for a caller.
 */
export const holdForUser = async (userId: string, tx: Tx) => {
  const res = await dbMayFail(
    () => tx.select().from(userContactSchema).where(eq(userContactSchema.userId, userId)).for("share"),
    "userContactModel:holdForUser",
  );
  if (isError(res)) return res;
  return res[0] ?? null;
};
