import type { Tx, UserContact } from "../../db";

import { eq, sql } from "drizzle-orm";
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
 * Hold `userId`'s contact details until the transaction ends, before their
 * first save too, when there's no row to lock. A save takes this before it
 * writes the row: a join holds it while it waits for the row.
 */
export const lockForUser = async (userId: string, tx: Tx) => {
  const res = await dbMayFail(
    () =>
      tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`user_contact:${userId.toLowerCase()}`}, 0))`,
      ),
    "userContactModel:holdForUser",
  );
  return isError(res) ? res : null;
};

/**
 * `userId`'s contact details, held until the transaction ends
 * (`lockForUser`), so what's worked out from them (a membership made
 * meanwhile included) can't miss a save: read the memberships after this.
 * Unscoped: for the share projection only, never for a caller.
 */
export const holdForUser = async (userId: string, tx: Tx) => {
  const locked = await lockForUser(userId, tx);
  if (locked) return locked;
  const res = await dbMayFail(
    () => tx.select().from(userContactSchema).where(eq(userContactSchema.userId, userId)).for("share"),
    "userContactModel:holdForUser",
  );
  if (isError(res)) return res;
  return res[0] ?? null;
};
