import type { Tx } from "../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../db";
import { sessionSchema } from "../db/schema";
import { isError } from "../errors";
import { revokeAllForUser } from "./connectorGrantService";

/**
 * Ends every session of the account and every assistant's connection, inside
 * `tx`. The assistants go here too: a raw delete skips Better Auth's hooks
 * (B-329). Returns how many of each there were.
 */
export const signOutEverywhere = async (tx: Tx, userId: string) => {
  const removed = await dbMayFail(
    () =>
      tx.delete(sessionSchema).where(eq(sessionSchema.userId, userId)).returning({ id: sessionSchema.id }),
    "accountAdmin:query",
  );
  if (isError(removed)) return removed;
  const disconnected = await revokeAllForUser(userId, tx);
  if (isError(disconnected)) return disconnected;
  return { sessions: removed.length, assistants: disconnected.count };
};
