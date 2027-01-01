import { accountSchema, getDb, passkeySchema, userSchema } from "@caretook/data";
import { and, eq, exists, isNotNull, sql } from "drizzle-orm";
import { staffPasskeyOnly } from "./staffPasskeyOnly";

/** What decides how an account may sign in. */
export type SignInFacts = {
  disabled: boolean;
  hasPasskey: boolean;
  twoFactorEnabled: boolean;
  /** Once it has a passkey, nothing else signs it in (passkeyOnly.ts). */
  passkeyOnly: boolean;
  /** The account has a password of its own (one made by an invitation or the demo may not). */
  hasPassword: boolean;
};

/**
 * The account's sign-in facts in one query, by address (any case) or id;
 * null when there's no such account. Read at each sign-in and never stored,
 * so taking the last passkey off, or turning two-factor on, counts at once.
 * Unscoped: only the auth package calls it.
 */
export const signInFacts = async (
  account: { email: string } | { id: string },
): Promise<SignInFacts | null> => {
  const db = getDb();
  // Built subqueries, not raw `sql` with columns: in a select from one table
  // Drizzle drops the table's name from those, and `user.id` would read as the
  // inner table's own id.
  const passkeys = db
    .select({ id: passkeySchema.id })
    .from(passkeySchema)
    .where(eq(passkeySchema.userId, userSchema.id));
  const passwords = db
    .select({ id: accountSchema.id })
    .from(accountSchema)
    .where(
      and(
        eq(accountSchema.userId, userSchema.id),
        eq(accountSchema.providerId, "credential"),
        isNotNull(accountSchema.password),
      ),
    );
  const [row] = await db
    .select({
      disabledAt: userSchema.disabledAt,
      role: userSchema.role,
      twoFactorEnabled: userSchema.twoFactorEnabled,
      hasPasskey: sql<boolean>`${exists(passkeys)}`,
      hasPassword: sql<boolean>`${exists(passwords)}`,
    })
    .from(userSchema)
    .where(
      "id" in account
        ? eq(userSchema.id, account.id)
        : eq(sql`lower(${userSchema.email})`, account.email.trim().toLowerCase()),
    )
    .limit(1);
  if (!row) return null;
  return {
    disabled: Boolean(row.disabledAt),
    hasPasskey: row.hasPasskey,
    twoFactorEnabled: Boolean(row.twoFactorEnabled),
    passkeyOnly: staffPasskeyOnly([row.role]),
    hasPassword: row.hasPassword,
  };
};
