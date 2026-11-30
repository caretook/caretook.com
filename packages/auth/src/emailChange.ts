import { emailKey, getDb, userSchema } from "@caretook/data";
import { and, eq, ne } from "drizzle-orm";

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
