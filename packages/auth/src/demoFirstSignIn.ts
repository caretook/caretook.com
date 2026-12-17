import { and, eq, sql } from "drizzle-orm";
import {
  careGroupMemberSchema,
  demoCopyService,
  isError,
  logError,
  userSchema,
  withTransaction,
} from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";

/**
 * On the demo (`APP_ENV=demo`), a person's first session makes their copies
 * of the template groups (`demoCopyService.copyFor`), when they aren't staff
 * and belong to no group. A lock on the person makes two sessions at once
 * wait for each other, so they make one pair. Never throws: a refusal or a
 * failure is logged and the sign-in goes on; the next session tries again.
 * Elsewhere it does nothing.
 */
export const firstDemoSignIn = async (userId: string): Promise<void> => {
  if (!isDemoEnv(process.env.APP_ENV)) return;
  try {
    const res = await withTransaction(async (tx) => {
      const key = `demo_first_sign_in:${userId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
      const [visitor] = await tx
        .select({ id: userSchema.id })
        .from(userSchema)
        .where(and(eq(userSchema.id, userId), eq(userSchema.role, "member")));
      if (!visitor) return null;
      const [member] = await tx
        .select({ id: careGroupMemberSchema.id })
        .from(careGroupMemberSchema)
        .where(eq(careGroupMemberSchema.userId, userId))
        .limit(1);
      if (member) return null;
      return demoCopyService.copyFor(tx, { userId });
    });
    if (isError(res)) logError("auth: demo copy failed", res, { actorId: userId });
  } catch (error) {
    logError("auth: demo copy failed", error, { actorId: userId });
  }
};
