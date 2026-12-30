import type { HookContext } from "./twoFactorGate";

import { passwordAloneSignsIn } from "@caretook/data/domain";
import { getSupportEmail, inBackground, NOTICE_NAME_MAX, notify } from "@caretook/notifications";
import { isAPIError } from "better-auth/api";
import { noSession, wrongPassword } from "./disabled";
import { keyFor, logFailure } from "./emails";
import { restsOn } from "./guardedWrites";
import { USER_HEADER } from "./namedUser";
import { signInFacts } from "./signInFacts";

/** The passkey plugin's sign-in: the only path that sets a session's passkey flag. */
export const PASSKEY_SIGN_IN_PATH = "/passkey/verify-authentication";

type SessionHookContext = {
  path?: string;
  headers?: Headers;
  body?: unknown;
  context?: {
    session?: { session: { userId: string; token: string; signedInWithPasskey?: unknown } } | null;
  };
} | null;

/** The live session this request replaces with a new one of the same account: a password change, two-factor on or off. */
const replacedSession = (session: { userId: string }, ctx: SessionHookContext) => {
  const replaces = ctx?.path === "/change-password" || ctx?.path?.startsWith("/two-factor/");
  const current = replaces ? ctx?.context?.session?.session : undefined;
  return current?.userId === session.userId ? current : undefined;
};

/**
 * The session hook's part, last: a passkey's session is made only while the
 * account has that passkey, and one that replaces another only while that one
 * is live (guardedWrites.ts), whatever was taken off since the request began.
 */
export const sessionRestsOn = (session: { userId: string }, ctx: SessionHookContext) => {
  const { userId } = session;
  if (ctx?.path === PASSKEY_SIGN_IN_PATH) {
    const { response } = ctx.body as { response: { id: string } };
    return restsOn({ userId, passkey: response.id });
  }
  const replaced = replacedSession(session, ctx);
  restsOn(replaced ? { userId, session: replaced.token } : null);
};

/** Before a new passkey is stored (the plugin's own hook): only while the session that adds it is live. */
export const passkeyRestsOn = (session: { userId: string; token: string } | undefined) =>
  restsOn(session ? { userId: session.userId, session: session.token } : null);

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
  if (replacedSession(session, ctx)?.signedInWithPasskey === true) {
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
  ctx.context.responseHeaders?.delete("set-cookie");
  ctx.context.responseHeaders?.delete("location");
  await ctx.context.internalAdapter.deleteSession(created.session.token);
  ctx.context.setNewSession(null);
  throw wrongPassword();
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
          name: name?.trim().slice(0, NOTICE_NAME_MAX),
          change,
          supportEmail: getSupportEmail(),
          ...(passwordBack ? { passwordBack } : {}),
        },
        idempotencyKey,
      }),
    );
  });
};
