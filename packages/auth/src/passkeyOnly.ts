import type { SignInFacts } from "./signInFacts";
import type { HookContext } from "./twoFactorGate";

import { waysIn } from "@caretook/data/domain";
import { wrongPassword } from "./disabled";
import { recordSignIn } from "./lastSignIn";
import { signInFacts } from "./signInFacts";
import { endNewSession } from "./twoFactorGate";

// Caretook staff (admins and support) sign in with a passkey and nothing else
// once they have one, while `ADMIN_PASSKEY_ONLY=1`: a stolen password, inbox
// or authenticator never opens a staff account. Off when unset. A person who
// lost their passkey needs `pnpm admin:remove-passkeys` (ops/runbook.md).
//
// Each way in is refused where it starts, with the answer anyone else gets
// (B-67): the password and the code in auth.ts's `refuseSignIn`, the emailed
// link in emails.ts. What had begun before the rule applied is refused here.

/** A confirmed address's way in, which `passkeyOnlyGate` weighs and records. */
export const VERIFY_EMAIL_PATH = "/verify-email";

type SessionHookContext = {
  path?: string;
  query?: unknown;
  redirect?: (url: string) => Error;
  context?: { baseURL?: string; session?: { session: { userId: string } } | null };
} | null;

/** The link's own answer once it has expired: back to where it says errors go. */
const expiredLink = (ctx: NonNullable<SessionHookContext>) => {
  const { errorCallbackURL, callbackURL } = (ctx.query ?? {}) as Record<string, string | undefined>;
  const url = new URL(errorCallbackURL || callbackURL || "/", ctx.context?.baseURL);
  url.searchParams.set("error", "INVALID_TOKEN");
  return ctx.redirect?.(url.toString()) ?? wrongPassword();
};

/**
 * The session hook's part (auth.ts, `session.create.before`), the backstop for
 * every path: where only a passkey signs in, no other session is made. Let
 * through: a passkey's (`passkey`), one that replaces the same account's live
 * session (a password change, two-factor turned on or off), and
 * `/verify-email`'s, which `passkeyOnlyGate` ends once the address is confirmed.
 */
export const refuseWithoutPasskey = (
  session: { userId: string },
  ctx: SessionHookContext,
  facts: SignInFacts | null,
  passkey: boolean,
) => {
  if (!facts || waysIn(facts).emailed || passkey) return;
  if (ctx?.context?.session?.session.userId === session.userId) return;
  if (ctx?.path === VERIFY_EMAIL_PATH) return;
  throw ctx?.path === "/magic-link/verify" ? expiredLink(ctx) : wrongPassword();
};

/**
 * After `/verify-email` confirmed an address and signed its account in: where
 * only a passkey signs in, the session goes again and the answer stays, so the
 * page says the address is confirmed and to sign in. A session that stays is
 * the account's last sign-in.
 */
export const passkeyOnlyGate = async (ctx: HookContext) => {
  const created = ctx.path === VERIFY_EMAIL_PATH ? ctx.context.newSession : null;
  if (!created || created.session.id === ctx.context.session?.session.id) return;
  const facts = await signInFacts({ id: created.user.id });
  if (facts && !waysIn(facts).emailed) return endNewSession(ctx, created.session.token);
  await recordSignIn(created.user.id, created.session.createdAt);
};
