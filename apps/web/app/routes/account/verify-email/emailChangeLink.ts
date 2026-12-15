import { authClient } from "~/lib/auth/auth-client";
import { requestFailure, unreached } from "~/lib/auth/authMessages";
import { cachedSessionUser, updateSessionUser } from "~/lib/auth/session";

// The links an email change sends: `?change=` on /verify-email.

export type Change = "approve" | "confirm";

/** `?change=`: which of an email change's links this is; null for a plain verification. */
export const parseChange = (value: string | null): Change | null =>
  value === "approve" || value === "confirm" ? value : null;

/** Whether this browser is signed in as `userId`; with no answer, whether it last was. */
const signedInAs = async (userId: string) => {
  const { data, error } = await authClient
    .getSession({ query: { disableCookieCache: true } })
    .catch(unreached);
  return (error ? cachedSessionUser()?.id : data?.user.id) === userId;
};

/** The account a confirm's answer names. Better Auth's types leave it out of the answer. */
const changedUser = (data: unknown): { id: string; email: string } | null => {
  const user = (data as { user?: { id?: unknown; email?: unknown } | null } | null)?.user;
  return typeof user?.id === "string" && typeof user.email === "string"
    ? { id: user.id, email: user.email }
    : null;
};

/** Checks an email change's link, which the server acts on at once. */
export const checkChange = async (change: Change, token: string) => {
  const { data, error } = await authClient.verifyEmail({ query: { token } }).catch(unreached);
  // Offline or rate-limited, the link wasn't checked: it still works.
  const failure = requestFailure(error);
  if (failure) return { state: "changeUnchecked" as const, failure };
  if (error) return { state: "changeExpired" as const };
  if (change === "approve") return { state: "approved" as const };
  // Only a confirm's answer names the account, with its new address: without
  // one, some other link was opened here and no address changed.
  const user = changedUser(data);
  if (!user) return { state: "changeExpired" as const };
  // Another account's cached user (someone else's device) is left alone.
  if (cachedSessionUser()?.id === user.id) updateSessionUser({ email: user.email });
  return { state: "changed" as const, email: user.email, signedIn: await signedInAs(user.id) };
};

export type ChangeResult = Awaited<ReturnType<typeof checkChange>>;
