import type { PlainAuthMessage } from "./authMessages";

import { authClient } from "./auth-client";
import { needsSecondFactor, requestFailureKey, unreached } from "./authMessages";
import { FOR_NOBODY } from "./forNobody";
import { sessionChanged } from "./sessionEpoch";

/**
 * What using an emailed sign-in link came to:
 * - `signedIn`: there is a session.
 * - `twoFactor`: the authenticator's code comes next.
 * - `expired`: the link is used, expired or refused.
 * - `signedInAlready`: someone has a session here, and the link is still unused.
 * - `error`: the request failed, and why.
 */
export type LinkSignIn =
  "signedIn" | "twoFactor" | "expired" | "signedInAlready" | { error: PlainAuthMessage };

/**
 * Use an emailed sign-in link's one-time token, in the app (the website's page
 * sends a form instead). Asked for nobody, so the server refuses it under any
 * live session before it uses the link. Without a `callbackURL` a sign-in and
 * a two-factor challenge answer JSON; a link that can't be used still answers
 * a redirect, which isn't followed.
 */
export const signInWithLink = async (token: string): Promise<LinkSignIn> => {
  if (!token) return "expired";
  // An unfollowed redirect has status 0, as a request that never got there does.
  let redirected = false;
  const { data, error } = await authClient.magicLink
    .verify({
      query: { token },
      fetchOptions: {
        ...FOR_NOBODY,
        redirect: "manual",
        onResponse: ({ response }) => {
          redirected = response.type === "opaqueredirect";
        },
      },
    })
    .catch(unreached);
  if (redirected) return "expired";
  if (error?.status === 401) return "signedInAlready";
  if (error) return { error: requestFailureKey(error) ?? "failed" };
  if (needsSecondFactor(data)) return "twoFactor";
  sessionChanged();
  return "signedIn";
};
