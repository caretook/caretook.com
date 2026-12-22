import type { HookContext } from "./twoFactorGate";

import { noSession } from "./disabled";

/** The user a call is for, as on /rpc (packages/api handler.ts; the web app's `lib/auth/forUser.ts` sends it here). */
export const USER_HEADER = "x-caretook-user";

/**
 * The name of no one: the page was shown signed out. Never a user's id, which
 * is a UUID (the `user` table's key is Postgres's `uuid`, which can't hold it).
 */
const NOBODY = "nobody";

/** Whose live session the headers carry (cookie or bearer), or null; a failed read throws. */
export type LiveUser = (headers: Headers) => Promise<{ id: string } | null>;

/**
 * Before every endpoint: a request naming its user is refused as signed out
 * under anyone else's session, or none, so a tab still showing one person
 * never acts on whoever has signed in since. The name only refuses, never
 * grants; a request without one is its session's. Signing out with no session
 * left goes on: there's nobody's to end, and it clears the cookies. One naming
 * `nobody` is refused under any session and goes on with none (the live read:
 * a cookie whose session ended is nobody's). Its cached copy must not act
 * either: with one, only a sign-in or sign-out goes on. Only requests from
 * outside (the live read below is a call of our own).
 */
export const refuseOtherUser = async (ctx: HookContext, liveUser: LiveUser) => {
  const { path, request, headers } = ctx;
  const named = request && headers?.get(USER_HEADER);
  if (!headers || typeof named !== "string") return;
  const caller = await liveUser(headers);
  if (named === NOBODY) {
    const cached = headers.get("cookie")?.includes(ctx.context.authCookies.sessionData.name);
    if (caller || (cached && !path.startsWith("/sign-in/") && path !== "/sign-out")) throw noSession();
    return;
  }
  if (caller ? caller.id !== named : path !== "/sign-out") throw noSession();
};
