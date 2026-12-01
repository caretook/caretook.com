import { authClient } from "~/lib/auth/auth-client";
import { unreached } from "~/lib/auth/authMessages";

/**
 * Whose session the server holds now, after it refused a call that named
 * `userId`: still theirs, nobody's, someone else's (they signed in from
 * another tab), or unknown (no answer).
 */
export const whoseSession = async (userId: string): Promise<"theirs" | "nobody" | "another" | "unknown"> => {
  const { data, error } = await authClient
    .getSession({ query: { disableCookieCache: true } })
    .catch(unreached);
  if (data) return data.user.id === userId ? "theirs" : "another";
  return error ? "unknown" : "nobody";
};
