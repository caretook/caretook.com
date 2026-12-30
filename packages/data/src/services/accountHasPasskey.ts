import type { Tx } from "../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../db";
import { passkeySchema } from "../db/schema";
import { isError } from "../errors";

/**
 * Whether the account has a passkey: a staff role is given only to one that
 * does, since /admin asks for it and staff may sign in with nothing else.
 * That passkey is held (`FOR KEY SHARE`, which its removal waits for and a
 * sign-in with it doesn't) until the grant is committed. Lock the account's row first, as
 * `passkeyRecoveryService` does, or the two can deadlock.
 */
export const accountHasPasskey = async (tx: Tx, userId: string) => {
  const rows = await dbMayFail(
    () =>
      tx
        .select({ id: passkeySchema.id })
        .from(passkeySchema)
        .where(eq(passkeySchema.userId, userId))
        .limit(1)
        .for("key share"),
    "accountAdmin:query",
  );
  return isError(rows) ? rows : rows.length > 0;
};
