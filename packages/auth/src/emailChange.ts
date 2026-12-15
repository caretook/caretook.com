import { emailKey, emailSuppressionService, getDb, isError, logError, userSchema } from "@caretook/data";
import { signJWT, verifyJWT } from "better-auth/crypto";
import { and, eq, ne } from "drizzle-orm";
import type { GenericEndpointContext } from "better-auth";
import type { HookContext } from "./twoFactorGate";

import { isDisabledUser } from "./disabled";

// Changing an account's address (Better Auth's `changeEmail`): the current
// inbox approves, then the new one confirms, and only the second changes it.
// Both links are `/verify-email` tokens, told apart by `requestType`.

/** The current inbox's approval; it sends the new address its link. */
export const CHANGE_APPROVAL = "change-email-confirmation";
/** The new inbox's confirmation; it changes the address. */
export const CHANGE_CONFIRMATION = "change-email-verification";

export type ChangeToken = { email: string; updateTo: string; requestType: string | null; userId: string };

/**
 * What an address change's `/verify-email` token says, or null when it isn't
 * one. Decoded, not verified: for routing only (Better Auth verifies it).
 */
export const changeTokenOf = (token: string): ChangeToken | null => {
  try {
    const payload: unknown = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    if (!payload || typeof payload !== "object") return null;
    const { email, updateTo, requestType, userId } = payload as Record<string, unknown>;
    if (typeof email !== "string" || typeof updateTo !== "string" || typeof userId !== "string") return null;
    return { email, updateTo, requestType: typeof requestType === "string" ? requestType : null, userId };
  } catch {
    return null;
  }
};

/**
 * Whether an account other than `userId` has the inbox `address` delivers to,
 * whatever alias of it signed up.
 */
export const isInboxOfAnother = async (address: string, userId: string) => {
  const [row] = await getDb()
    .select({ id: userSchema.id })
    .from(userSchema)
    .where(and(eq(userSchema.emailKey, emailKey(address)), ne(userSchema.id, userId)))
    .limit(1);
  return Boolean(row);
};

/**
 * Before `/verify-email`: the query to go on with when either of an address
 * change's links is for an inbox another account now has, or for an account
 * disabled since. Its token is swapped for an expired one, so Better Auth
 * itself gives the answer an expired link gets (it checks the `callbackURL`
 * first, then redirects to it). The token's signature is checked before
 * anything is looked up: otherwise a made-up token would be told apart by
 * whether its address has an account.
 */
export const refuseTakenAddress = async ({ path, query, context: { secret } }: HookContext) => {
  if (path !== "/verify-email") return null;
  const token: unknown = (query as { token?: unknown } | undefined)?.token;
  if (typeof token !== "string") return null;
  const change = changeTokenOf(token);
  if (!change || !(await verifyJWT(token, secret))) return null;
  const refused =
    (await isDisabledUser(change.userId)) || (await isInboxOfAnother(change.updateTo, change.userId));
  return refused ? { ...query, token: await signJWT({ email: change.email }, secret, -60) } : null;
};

/**
 * After an account's row is updated (auth.ts's `user.update.after` hook): when
 * that was an address change's confirmation, the old address's cleared
 * suppressions are blanked, as deleting the account would have done. The old
 * address is only in the link's token, which Better Auth verified before it
 * updated the row. The change has committed, so a failure is only logged.
 */
export const blankOldAddress = async (user: { id: string } | null, ctx: GenericEndpointContext | null) => {
  if (!user || ctx?.path !== "/verify-email") return;
  const token: unknown = (ctx.query as { token?: unknown } | undefined)?.token;
  const change = typeof token === "string" ? changeTokenOf(token) : null;
  if (change?.requestType !== CHANGE_CONFIRMATION) return;
  const blanked = await emailSuppressionService.blankCleared(change.email);
  if (isError(blanked))
    logError("auth: couldn't blank the old address's suppressions", blanked, { actorId: user.id });
};
