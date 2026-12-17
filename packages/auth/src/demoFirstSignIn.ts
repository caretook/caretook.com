import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "@caretook/data";
import {
  careGroupMemberSchema,
  demoCopyService,
  getDb,
  isError,
  logError,
  userSchema,
  withTransaction,
} from "@caretook/data";
import { isDemoEnv } from "@caretook/data/deployedEnvs";

/** Whether `userId` is a member (not staff) who belongs to no group: one the demo copies for. */
const awaitsCopy = async (db: Pick<Tx, "select">, userId: string) => {
  const [visitor] = await db
    .select({ id: userSchema.id })
    .from(userSchema)
    .where(and(eq(userSchema.id, userId), eq(userSchema.role, "member")));
  if (!visitor) return false;
  const [member] = await db
    .select({ id: careGroupMemberSchema.id })
    .from(careGroupMemberSchema)
    .where(eq(careGroupMemberSchema.userId, userId))
    .limit(1);
  return !member;
};

/**
 * On the demo (`APP_ENV=demo`), a person's first session makes their copies
 * of the template groups (`demoCopyService.copyFor`), when they aren't staff
 * and belong to no group. The copies' keys are made first, outside the
 * transaction (`demoCopyService.copyKeys`: the key service's waits hold no
 * transaction open), and only for someone the copy is for. A lock on the
 * person makes two sessions at once wait for each other, so they make one
 * pair. Never throws: a refusal or a failure is logged and the sign-in goes
 * on; the next session tries again. Elsewhere it does nothing.
 */
export const firstDemoSignIn = async (userId: string): Promise<void> => {
  if (!isDemoEnv(process.env.APP_ENV)) return;
  try {
    if (!(await awaitsCopy(getDb(), userId))) return;
    const keys = await demoCopyService.copyKeys();
    if (isError(keys)) {
      logError("auth: demo copy failed", keys, { actorId: userId });
      return;
    }
    const res = await withTransaction(async (tx) => {
      const key = `demo_first_sign_in:${userId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
      if (!(await awaitsCopy(tx, userId))) return null;
      return demoCopyService.copyFor(tx, { userId, keys });
    });
    if (isError(res)) logError("auth: demo copy failed", res, { actorId: userId });
  } catch (error) {
    logError("auth: demo copy failed", error, { actorId: userId });
  }
};
