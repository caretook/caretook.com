import type { HookContext } from "./twoFactorGate";

import { noSession } from "./disabled";

/** The user a call is for, as on /rpc (packages/api handler.ts; the web app's `lib/auth/forUser.ts` sends it here). */
const USER_HEADER = "x-caretook-user";

/** Whose live session the headers carry (cookie or bearer), or null; a failed read throws. */
export type LiveUser = (headers: Headers) => Promise<{ id: string } | null>;

/**
 * Before every endpoint: a request naming its user is refused as signed out
 * under anyone else's session, or none, so a tab still showing one person
 * never acts on whoever has signed in since. The name only refuses, never
 * grants; a request without one is its session's. Signing out with no session
 * left goes on: there's nobody's to end, and it clears the cookies. Only
 * requests from outside (the live read below is a call of our own).
 */
export const refuseOtherUser = async ({ path, request, headers }: HookContext, liveUser: LiveUser) => {
  const named = request && headers?.get(USER_HEADER);
  if (!headers || typeof named !== "string") return;
  const caller = await liveUser(headers);
  if (caller ? caller.id !== named : path !== "/sign-out") throw noSession();
};
