import type { Router } from "@caretook/api";
import type { InferRouterOutputs, RouterClient } from "@orpc/server";

import { createORPCClient, onError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { SimpleCsrfProtectionLinkPlugin } from "@orpc/client/plugins";
import { noteError } from "../app-shell/recentErrors";
import { sessionChanged } from "../auth/sessionEpoch";
import { tokenStore } from "../native/tokenStore";
import { isNetworkError } from "../sync/networkError";

/**
 * `forUser`: whose call this is. The cookie may already be someone else's (they
 * signed in from another tab), and only the server can tell at the moment it
 * answers: it refuses the call as signed out when its session isn't
 * this user's. For what's kept per user on the device: a change sent later, an
 * answer cached.
 */
export type RpcContext = { forUser?: string };

// The typed API client for /app routes (call it from clientLoader and
// clientAction). Types come from the router; no server code is bundled.
const link = new RPCLink<RpcContext>({
  // A function, so it's read in the browser (same origin on the web).
  url: () => `${import.meta.env.VITE_API_ORIGIN || window.location.origin}/rpc`,
  // Checked by packages/api's handler.ts, which allows it across origins.
  headers: ({ context }) => (context.forUser === undefined ? {} : { "x-caretook-user": context.forUser }),
  // Sends the session cookie, and in the native app its bearer token (lib/native/tokenStore).
  fetch: async (request, init, { context }) => {
    for (const [name, value] of Object.entries(await tokenStore.header())) request.headers.set(name, value);
    const response = await fetch(request, { ...init, credentials: "include" });
    // The session may be someone else's: the next check asks the server. On this page's
    // old answer, a load sent to sign-in would be sent back, refused and sent there again.
    if (response.status === 401 && context.forUser !== undefined) sessionChanged();
    return response;
  },
  // Each failed call, for the next problem report's details. Not one that never
  // reached the server: offline, every navigation has one, and they would push
  // out the codes that say something (the details say "offline" themselves).
  interceptors: [
    onError((error) => {
      if (!isNetworkError(error)) noteError(error);
    }),
  ],
  plugins: [new SimpleCsrfProtectionLinkPlugin()],
});

export const rpc: RouterClient<Router, RpcContext> = createORPCClient(link);

export type ApiOutputs = InferRouterOutputs<Router>;
export type TimelineEntry = ApiOutputs["timeline"]["list"]["data"][number];
export type GroupMember = ApiOutputs["careGroup"]["members"][number];
export type MyGroup = ApiOutputs["careGroup"]["listMine"][number];
export type LatestVital = ApiOutputs["timeline"]["latestVitals"][number];
