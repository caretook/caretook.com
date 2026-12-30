import type { HookContext } from "./twoFactorGate";

import { getDb, passkeySchema, sessionSchema } from "@caretook/data";
import { passwordAloneSignsIn } from "@caretook/data/domain";
import { getSupportEmail, inBackground, notify } from "@caretook/notifications";
import { APIError, isAPIError } from "better-auth/api";
import { and, eq, gte } from "drizzle-orm";
import { noSession, wrongPassword } from "./disabled";
import { keyFor, logFailure } from "./emails";
import { USER_HEADER } from "./namedUser";
import { signInFacts } from "./signInFacts";

/** The passkey plugin's sign-in: the only path that sets a session's passkey flag. */
export const PASSKEY_SIGN_IN_PATH = "/passkey/verify-authentication";

/** The longest name the email takes: past it, notify refuses the data and the notice would be lost. */
const NAME_MAX = 100;

type SessionHookContext = {
  path?: string;
  headers?: Headers;
  context?: { session?: { session: { userId: string; signedInWithPasskey?: unknown } } | null };
} | null;

/**
 * The session hook's part (auth.ts, `session.create.before`): a session made
 * by a passkey sign-in says so, which /admin asks for (staffPasskeyRule.ts).
 * A session that replaces one of the same account's passkey sessions (a
 * password change, turning two-factor on) keeps the flag: the person holding
 * it already signed in with the passkey. Every other session's is false (the
 * column's default; the field is `input: false`, so no request sets it).
 */
export const passkeySessionFlag = (session: { userId: string }, ctx: SessionHookContext) => {
  if (ctx?.path === PASSKEY_SIGN_IN_PATH) return { data: { signedInWithPasskey: true } };
  const current = ctx?.context?.session?.session;
  if (current?.userId === session.userId && current.signedInWithPasskey === true) {
    return { data: { signedInWithPasskey: true } };
  }
  return undefined;
};

/**
 * The session hook's part for a passkey asked of someone already signed in
 * (the ask after another sign-in names them, namedUser.ts): another account's
 * passkey makes no session. The options list the account's own passkeys, but
 * once its last is gone they list none, and the browser offers any.
 */
export const refuseOthersPasskey = (session: { userId: string }, ctx: SessionHookContext) => {
  const named = ctx?.path === PASSKEY_SIGN_IN_PATH && ctx.headers?.get(USER_HEADER);
  if (named && named !== session.userId) throw noSession();
};

/**
 * After a password sign-in: when no code step follows, the session goes again
 * unless the account, as it is now, lets the password sign in alone.
 * `refuseSignIn` (auth.ts) refuses such an account first; this is for one that
 * changed since. Whether a step follows is the two-factor plugin's own test
 * (`newSession`'s user, read with the password); the rest is one read of the
 * account, never a mix of the two, which could allow what no state of it did.
 * The answer is a wrong password's to the last header: the session's cookies, and
 * the `Location` a right one gets with a `callbackURL`, are taken back unsent, since expiring them would say the password was right, and
 * end a session another tab has made meanwhile.
 */
export const passwordGate = async (ctx: HookContext) => {
  const created = ctx.path === "/sign-in/email" ? ctx.context.newSession : null;
  if (!created || (created.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled) return;
  const facts = await signInFacts({ id: created.user.id });
  if (facts && passwordAloneSignsIn(facts)) return;
  await takeBack(ctx, created.session.token);
  throw wrongPassword();
};

/** Undoes the session this request just made, with every header that would tell of it. */
const takeBack = async (ctx: HookContext, token: string) => {
  ctx.context.responseHeaders?.delete("set-cookie");
  ctx.context.responseHeaders?.delete("location");
  await ctx.context.internalAdapter.deleteSession(token);
  ctx.context.setNewSession(null);
};

/**
 * After a passkey sign-in: the session goes again when its passkey went
 * meanwhile. The plugin reads the passkey first and makes the session last, so
 * a removal in between (`removePasskeys` in @caretook/data, which ends the
 * sessions too) would leave a new one behind. Looked at after the session is
 * stored: that waits for a removal holding the account's row, and a later
 * removal ends it. The answer is an unknown passkey's.
 */
export const passkeyGate = async (ctx: HookContext) => {
  const created = ctx.path === PASSKEY_SIGN_IN_PATH ? ctx.context.newSession : null;
  if (!created) return;
  const { response } = ctx.body as { response: { id: string } };
  const [passkey] = await getDb()
    .select({ id: passkeySchema.id })
    .from(passkeySchema)
    .where(and(eq(passkeySchema.credentialID, response.id), eq(passkeySchema.userId, created.user.id)))
    .limit(1);
  if (passkey) return;
  await takeBack(ctx, created.session.token);
  throw APIError.from("UNAUTHORIZED", { code: "PASSKEY_NOT_FOUND", message: "Passkey not found" });
};

/**
 * After a passkey is added: it goes again when the session that added it ended
 * meanwhile (signed out everywhere, the account disabled), as the plugin looks
 * at the session first and stores the passkey last. With it goes any session a
 * passkey made since: this one's, used at once. The passkey first, so a
 * sign-in still under way finds it gone (`passkeyGate`).
 */
export const registrationGate = async (ctx: HookContext) => {
  const added = isAPIError(ctx.context.returned) ? null : changeOf(ctx);
  const session = ctx.context.session?.session;
  if (added?.change !== "added" || !session) return;
  const db = getDb();
  const [live] = await db
    .select({ id: sessionSchema.id })
    .from(sessionSchema)
    .where(eq(sessionSchema.token, session.token))
    .limit(1);
  if (live) return;
  const [gone] = await db
    .delete(passkeySchema)
    .where(and(eq(passkeySchema.id, added.passkeyId), eq(passkeySchema.userId, session.userId)))
    .returning({ createdAt: passkeySchema.createdAt });
  if (gone?.createdAt) {
    await db
      .delete(sessionSchema)
      .where(
        and(
          eq(sessionSchema.userId, session.userId),
          eq(sessionSchema.signedInWithPasskey, true),
          gte(sessionSchema.createdAt, gone.createdAt),
        ),
      );
  }
  throw noSession();
};

/**
 * Adding a passkey never makes a session, whatever the request sent: the
 * plugin's `createSession` would mint one outside the session hook's care
 * for the flag. Set, not removed: Better Auth merges a hook's body over the
 * sent one, so a removed field would come back.
 */
export const refuseRegistrationSession = (path: string, body: unknown) =>
  path === "/passkey/verify-registration" && body && typeof body === "object"
    ? { ...body, createSession: false }
    : null;

/** Which way this request just changed the account's passkeys, and the passkey's id; or null. */
const changeOf = (ctx: HookContext): { change: "added" | "removed"; passkeyId: string } | null => {
  if (ctx.path === "/passkey/verify-registration") {
    const returned = ctx.context.returned as { id?: unknown } | null | undefined;
    return typeof returned?.id === "string" ? { change: "added", passkeyId: returned.id } : null;
  }
  if (ctx.path === "/passkey/delete-passkey") {
    const id = (ctx.body as { id?: unknown } | undefined)?.id;
    return typeof id === "string" ? { change: "removed", passkeyId: id } : null;
  }
  return null;
};

/**
 * After every endpoint (auth.ts's after hook): when the account's owner has
 * just added or removed a passkey, its address hears of it, in the
 * background, unless the account is disabled. Never changes the answer: a
 * failure is logged. Everything is read off the context first: it's mutable,
 * and the work runs after the answer. Keyed on the change and the passkey's
 * id: each passkey is added once and removed once, so a retry never repeats it.
 */
export const passkeyNotice = (ctx: HookContext) => {
  if (isAPIError(ctx.context.returned)) return;
  const session = ctx.context.session;
  const found = changeOf(ctx);
  if (!session || !found) return;
  const { change, passkeyId } = found;
  // The column is nullable, though Better Auth types it as a string.
  const { id, email, name }: { id: string; email: string; name: string | null } = session.user;
  const idempotencyKey = keyFor("passkeyChanged", `${change}:${passkeyId}`);
  inBackground(async () => {
    const facts = await signInFacts({ id });
    if (!facts || facts.disabled) return;
    // The password signs in again by itself: no passkey left, no two-factor, and there is one.
    const passwordBack = change === "removed" && facts.hasPassword && passwordAloneSignsIn(facts);
    logFailure("passkeyChanged")(
      await notify("passkeyChanged", {
        to: email,
        data: {
          name: name?.trim().slice(0, NAME_MAX),
          change,
          supportEmail: getSupportEmail(),
          ...(passwordBack ? { passwordBack } : {}),
        },
        idempotencyKey,
      }),
    );
  });
};
