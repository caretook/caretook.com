import { getDb, logError, userSchema } from "@caretook/data";
import { eq, sql } from "drizzle-orm";

/**
 * Records `at` as the account's last sign-in (B-3124), as each session is
 * made (auth.ts's session hook; a password's in `passwordGate`, a confirmed
 * address's in `passkeyOnlyGate`), so the date outlasts signing out and the
 * session sweep. Only the column: the row's `updated_at` stays, as nothing
 * about the profile changed. A two-factor sign-in counts at its first step:
 * the gate swaps that session for a challenge (twoFactorGate.ts). Never
 * throws: a failure is logged and the sign-in goes on.
 */
export const recordSignIn = async (userId: string, at: Date): Promise<void> => {
  try {
    await getDb()
      .update(userSchema)
      // Two sign-ins at once keep the later, whichever writes last.
      .set({
        lastSignInAt: sql`greatest(${userSchema.lastSignInAt}, ${at.toISOString()}::timestamptz)`,
        updatedAt: sql`${userSchema.updatedAt}`,
      })
      .where(eq(userSchema.id, userId));
  } catch (error) {
    logError("auth: last sign-in not recorded", error, { actorId: userId });
  }
};
