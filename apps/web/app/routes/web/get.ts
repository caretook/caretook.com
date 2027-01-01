import type { Listed } from "~/lib/app-shell/storeLinks";

import { redirect } from "react-router";

import { GET_PATH, LISTED, storeFor, storeUrl } from "~/lib/app-shell/storeLinks";

export { GET_PATH };

// /get (web only): the one address for "get the app", which a computer shows
// as a code for the phone. A phone goes to the app's page in its own store;
// anything else, and a phone whose store has no page of ours yet, to the site's
// home. Never cached, since the answer is the device's, and nothing is recorded.

/** Where a request with this user agent is sent, by what the stores have. */
export const getTarget = (userAgent: string | null, listed: Listed = LISTED): string => {
  const store = storeFor({ userAgent: userAgent ?? "" }, true);
  return (store && storeUrl(store, listed)) ?? "/";
};

export const loader = ({ request }: { request: Request }) =>
  redirect(getTarget(request.headers.get("user-agent")), {
    headers: { "Cache-Control": "no-store", Vary: "User-Agent" },
  });
