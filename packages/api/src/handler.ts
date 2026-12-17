import type { AuthUserLookup } from "./procedures";
import type { IpLimits, UserLimits } from "./rateLimit";

import { RPCHandler } from "@orpc/server/fetch";
import { CORSPlugin, ResponseHeadersPlugin, SimpleCsrfProtectionHandlerPlugin } from "@orpc/server/plugins";
import { isError } from "@caretook/data";
import { lazyAuthUser, requestHeadersOnlyWhereRead } from "./procedures";
import { router } from "./router";

export type RpcHandlerOptions = {
  /** Path the handler is mounted at, e.g. "/rpc". */
  prefix: `/${string}`;
  /** Cross-origin callers allowed with credentials (Capacitor's WebView, etc.). */
  allowedOrigins?: readonly string[];
  /** The per-user limits, for a test (otherwise the process's, procedures.ts). */
  userLimits?: UserLimits;
  /** The per-IP limits, for a test (otherwise the process's, procedures.ts). */
  ipLimits?: IpLimits;
};

/** The user a call is for (apps/web `lib/core/rpc.ts` sends it). */
const USER_HEADER = "x-caretook-user";

/**
 * The mount point's lookup, checked against the user a call names: anyone
 * else's session counts as none, so a tab still showing one person never
 * reads or writes as whoever has signed in since. The name only refuses and
 * never grants; a call without one is its session's.
 */
const lookupNamed =
  (named: string | null, lookup: AuthUserLookup): AuthUserLookup =>
  async (opts) => {
    const caller = await lookup(opts);
    return named === null || !caller || isError(caller) || caller.id === named ? caller : null;
  };

/**
 * An HTTP handler for the router, independent of any framework. The caller
 * passes its session lookup, which runs only when a procedure needs the
 * caller (B-140: public procedures never look up a session), at most once
 * per mode per request; the handler never reads cookies.
 *
 * - CSRF: every call must carry `x-csrf-token: orpc` (the client link adds
 *   it). A cross-site form or <img> can't set custom headers, and setting
 *   one cross-origin needs a CORS preflight, which only `allowedOrigins` pass.
 * - A call may name its user (`x-caretook-user`): under another's session it's
 *   refused as signed out (`lookupNamed`).
 * - GET is rejected unless a procedure opts in (oRPC's strict GET default).
 * - Every call is limited per client IP, and signed-in ones per user too
 *   (procedures.ts): a 429 with `retry-after`; in production a call with no
 *   client IP is a 400.
 */
export const createRpcHandler = ({
  prefix,
  allowedOrigins = [],
  userLimits,
  ipLimits,
}: RpcHandlerOptions) => {
  const handler = new RPCHandler(router, {
    plugins: [
      new CORSPlugin({
        origin: (origin) => (allowedOrigins.includes(origin) ? origin : null),
        credentials: true,
        allowHeaders: ["content-type", "authorization", "x-csrf-token", USER_HEADER],
      }),
      new SimpleCsrfProtectionHandlerPlugin(),
      // A 429's `retry-after` (procedures.ts's per-user and per-IP limits).
      new ResponseHeadersPlugin(),
    ],
    // `requestHeaders` reach only the procedures that read them.
    clientInterceptors: [requestHeadersOnlyWhereRead],
  });

  /** `clientIp` is the caller's address as the mount point trusts it (only for rate limits; never stored). */
  return async (
    request: Request,
    lookup: AuthUserLookup,
    { clientIp }: { clientIp?: string | null } = {},
  ) => {
    const { matched, response } = await handler.handle(request, {
      prefix,
      context: {
        getAuthUser: lazyAuthUser(lookupNamed(request.headers.get(USER_HEADER), lookup)),
        clientIp,
        requestHeaders: request.headers,
        ...(userLimits ? { userLimits } : {}),
        ...(ipLimits ? { ipLimits } : {}),
      },
    });
    return matched ? response : new Response("Not found", { status: 404 });
  };
};
