import type { Tx } from "../db";

import { eq } from "drizzle-orm";
import { dbMayFail } from "../db";
import { passkeySchema } from "../db/schema";
import { isError } from "../errors";

/**
 * Whether the account has a passkey: a staff role is given only to one that
 * does, since /admin asks for it and staff may sign in with nothing else.
 */
export const accountHasPasskey = async (tx: Tx, userId: string) => {
  const rows = await dbMayFail(
    () =>
      tx
        .select({ id: passkeySchema.id })
        .from(passkeySchema)
        .where(eq(passkeySchema.userId, userId))
        .limit(1),
    "accountAdmin:query",
  );
  return isError(rows) ? rows : rows.length > 0;
};
