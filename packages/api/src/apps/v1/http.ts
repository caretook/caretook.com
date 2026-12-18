import type { ERRORS, ValidateToken } from "@caretook/data";
import type { RateLimiter, UserLimits } from "../../rateLimit";
import type { AppEndpoint } from "./endpoints";

import { APP_API_SCOPE, clientIpKey } from "@caretook/auth";
import { appCallerService, isError, logError } from "@caretook/data";
import { createRateLimiter, defaultStore, processUserLimitsOf } from "../../rateLimit";
import { APP_API_BASE, APP_ENDPOINTS, pathParams } from "./endpoints";
import { APP_API_IP_LIMIT, APP_API_RATE_LIMIT } from "./limits";
import { UserLimitReached } from "./table";

// The apps' API over HTTP (/api/v1): server to server, a person's bearer
// token, JSON both ways, no cookies and no CORS. Each request, in order:
//
//   1. the address's limit (APP_API_IP_LIMIT), before anything is read, so
//      no one causes database work past it; in production a request
//      without a client IP is a 400;
//   2. the route: an unknown path is a 404, a known one with another
//      method a 405 with `Allow`;
//   3. the token (`appCallerService.verify`; `public` rows skip it): none
//      or a refused one is a 401 with `WWW-Authenticate: Bearer`;
//   4. the person-and-app limit (APP_API_RATE_LIMIT); past either limit a
//      429 with Retry-After;
//   5. the scope: a row that needs `app_groups` on a token without it is a
//      403 `insufficientScope`;
//   6. the input: path ids must be UUIDs (else 404), the body JSON (else
//      400) matching the row's schema (else 400 naming the field);
//   7. the handler; its error through APP_API_ERRORS (an unmapped one is a
//      logged 500 that tells nothing). A row's own per-person count
//      (`userLimit`, shared with Caretook's own calls) is counted by its
//      handler once the call passes its checks; past it a 429 with
//      Retry-After;
//   8. the output, through the row's schema (unknown fields dropped; a
//      mismatch is a logged 500).
//
// Our internal error codes never leave: the API's codes are its own and
// stable. Logs hold codes, the endpoint (`procedure`) and the actor, never
// bodies or values.

export { APP_API_IP_LIMIT, APP_API_RATE_LIMIT } from "./limits";

/** The API's error codes, with their status and message. */
export const APP_API_CODES = {
  badRequest: { status: 400, message: "The request is malformed or its input is invalid" },
  unauthorized: { status: 401, message: "The access token is missing, invalid, expired or revoked" },
  insufficientScope: { status: 403, message: `The token lacks the ${APP_API_SCOPE} scope` },
  managersOnly: { status: 403, message: "Only the group's owners and admins can do this" },
  twoFactorRequired: { status: 403, message: "The person must turn on two-factor sign-in in Caretook first" },
  notFound: { status: 404, message: "Not found" },
  methodNotAllowed: { status: 405, message: "Method not allowed" },
  invitesUnavailable: { status: 403, message: "Caretook isn't sending invites right now: try again later" },
  managedInCaretook: { status: 409, message: "Owners' and admins' roles are changed in Caretook" },
  alreadyInvited: { status: 409, message: "That address already has an invite to this group waiting" },
  alreadyHasRole: { status: 409, message: "That person already has this role or a higher one here" },
  alreadyInCaretookGroup: {
    status: 409,
    message: "That person is already in the group in Caretook: change their role there",
  },
  appInviteLimit: { status: 409, message: "This app has sent as many invites as it can today" },
  groupLimitReached: {
    status: 409,
    message: "The person has started as many care groups as their plan allows",
  },
  tooManyRequests: { status: 429, message: "Too many requests: wait and try again" },
  internal: { status: 500, message: "Something went wrong" },
} as const;

export type AppApiCode = keyof typeof APP_API_CODES;

type ErrorCode = keyof typeof ERRORS;

/** Our error codes a handler may return, as the API's. Anything else is a logged 500. */
export const APP_API_ERRORS: Partial<Record<ErrorCode, AppApiCode>> = {
  "appCallerService:invalidToken": "unauthorized",
  "appGroupService:invalid": "badRequest",
  "appGroupService:notFound": "notFound",
  "appGroupService:managersOnly": "managersOnly",
  "appGroupService:managedInCaretook": "managedInCaretook",
  "groupLimitService:atLimit": "groupLimitReached",
  "twoFactor:required": "twoFactorRequired",
  "appInviteService:invalid": "badRequest",
  "appInviteService:notAttested": "badRequest",
  "appInviteService:notFound": "notFound",
  "appInviteService:alreadyInvited": "alreadyInvited",
  "appInviteService:hasRole": "alreadyHasRole",
  "appInviteService:inCaretook": "alreadyInCaretookGroup",
  "appInviteService:dailyLimit": "appInviteLimit",
  "settings:signupClosed": "invitesUnavailable",
};

export type AppApiHandlerOptions = {
  /** Validates an access token for the API resource through the OAuth plugin (`validateAppToken()`). */
  validate: ValidateToken;
  /** Our public origin, for the description's addresses. */
  origin: string;
  endpoints?: readonly AppEndpoint[];
  /** Per person and app. */
  limiter?: RateLimiter;
  /** Per client IP, before the token is read. */
  ipLimiter?: RateLimiter;
  /** The per-person counts a row's `userLimit` names (Caretook's own, by default). */
  userLimits?: UserLimits;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

const failure = (code: AppApiCode, headers: Record<string, string> = {}, field?: string) =>
  json(
    { error: { code, message: APP_API_CODES[code].message, ...(field ? { field } : {}) } },
    APP_API_CODES[code].status,
    headers,
  );

/** The bearer token in `Authorization`, if there's exactly one. */
const bearerToken = (request: Request) => {
  const match = /^Bearer\s+([^\s,]+)\s*$/i.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
};

/** The ids in `path` when it fits `template`'s segments, else null. */
const matchPath = (template: string, path: string) => {
  const want = template.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of want.entries()) {
    const name = /^\{([A-Za-z]+)\}$/.exec(part)?.[1];
    if (name) {
      if (!got[i]) return null;
      params[name] = decodeURIComponent(got[i]);
    } else if (part !== got[i]) return null;
  }
  return params;
};

/** A dotted path for a Zod issue's path (`recipient.name`; the body itself: `body`). */
const fieldOf = (path: readonly PropertyKey[]) => (path.length ? path.map(String).join(".") : "body");

export const createAppApiHandler = ({
  validate,
  origin,
  endpoints = APP_ENDPOINTS,
  limiter = createRateLimiter({ ...APP_API_RATE_LIMIT, store: defaultStore("app-api") }),
  ipLimiter = createRateLimiter({ ...APP_API_IP_LIMIT, store: defaultStore("app-api-ip") }),
  userLimits,
}: AppApiHandlerOptions) => {
  const tooMany = (windowMs: number) =>
    failure("tooManyRequests", { "retry-after": String(Math.ceil(windowMs / 1000)) });
  const unauthorized = (given: boolean) =>
    failure("unauthorized", {
      "www-authenticate": given
        ? 'Bearer realm="Caretook API", error="invalid_token"'
        : 'Bearer realm="Caretook API"',
    });

  /** `clientIp` is the caller's address as the mount point trusts it (only for the limit; never stored). */
  return async (request: Request, { clientIp }: { clientIp?: string | null } = {}): Promise<Response> => {
    const ipKey = clientIpKey(clientIp, "api/v1");
    if (ipKey === null) return failure("badRequest");
    if (!(await ipLimiter.hit(ipKey))) return tooMany(APP_API_IP_LIMIT.windowMs);

    const pathname = new URL(request.url).pathname;
    const path = pathname.startsWith(`${APP_API_BASE}/`) ? pathname.slice(APP_API_BASE.length) : null;
    let matched: { endpoint: AppEndpoint; params: Record<string, string> } | null = null;
    const allowed = new Set<string>();
    if (path !== null) {
      for (const endpoint of endpoints) {
        let params: Record<string, string> | null;
        try {
          params = matchPath(endpoint.path, path);
        } catch {
          // A malformed %-escape: no row matches it.
          params = null;
        }
        if (!params) continue;
        allowed.add(endpoint.method);
        if (endpoint.method === request.method && !matched) matched = { endpoint, params };
      }
    }
    if (!matched) {
      return allowed.size
        ? failure("methodNotAllowed", { allow: [...allowed].join(", ") })
        : failure("notFound");
    }
    const { endpoint, params } = matched;
    const procedure = `api.${endpoint.id}`;

    let caller = null;
    if (endpoint.access !== "public") {
      const token = bearerToken(request);
      if (!token) return unauthorized(false);
      const verified = await appCallerService.verify(token, validate);
      if (isError(verified)) {
        if (verified.code === "appCallerService:invalidToken") return unauthorized(true);
        logError("api: verify failed", verified, { procedure });
        return failure("internal");
      }
      caller = verified;
      if (!(await limiter.hit(`${verified.app.id}:${verified.authUser.id}`))) {
        return tooMany(APP_API_RATE_LIMIT.windowMs);
      }
      if (endpoint.access === APP_API_SCOPE && !verified.scopes.includes(APP_API_SCOPE)) {
        return failure("insufficientScope", {
          "www-authenticate": `Bearer realm="Caretook API", error="insufficient_scope", scope="${APP_API_SCOPE}"`,
        });
      }
    }
    const fields = { procedure, actorId: caller?.authUser.id ?? null };

    if (pathParams(endpoint.path).some((name) => !UUID.test(params[name] ?? ""))) return failure("notFound");

    let input: unknown = undefined;
    if (endpoint.input) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return failure("badRequest", {}, "body");
      }
      const parsed = endpoint.input.safeParse(body);
      if (!parsed.success) return failure("badRequest", {}, fieldOf(parsed.error.issues[0]?.path ?? []));
      input = parsed.data;
    }

    const countUserLimit = async () => {
      if (!endpoint.userLimit || !caller) return null;
      const wait = await (userLimits ?? processUserLimitsOf()).hit(endpoint.userLimit, caller.authUser.id);
      return wait === null ? null : new UserLimitReached(wait);
    };

    let result: unknown;
    try {
      result = await endpoint.handler(input, { caller, params, endpoints, origin, countUserLimit });
    } catch (error) {
      logError("api: endpoint failed", error, fields);
      return failure("internal");
    }
    if (result instanceof UserLimitReached) {
      return failure("tooManyRequests", { "retry-after": String(result.retryAfter) });
    }
    if (isError(result)) {
      const appError = result;
      const code = APP_API_ERRORS[appError.code];
      if (!code || code === "internal") {
        logError("api: unmapped error", appError, fields);
        return failure("internal");
      }
      if (code === "unauthorized") return unauthorized(true);
      const issue = (appError.meta as { issues?: { path?: PropertyKey[] }[] } | undefined)?.issues?.[0];
      return failure(code, {}, code === "badRequest" && issue ? fieldOf(issue.path ?? []) : undefined);
    }

    const headers = { "cache-control": endpoint.cacheControl ?? "no-store" };
    if (!endpoint.output) return new Response(null, { status: endpoint.status, headers });
    const output = endpoint.output.safeParse(result);
    if (!output.success) {
      logError("api: output mismatch", output.error, fields);
      return failure("internal");
    }
    return json(output.data, endpoint.status, headers);
  };
};
