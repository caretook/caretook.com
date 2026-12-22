import type { AppError, AuthUser, StaffCapability } from "@caretook/data";
import type { IpLimitName, IpLimits, UserLimitName, UserLimits } from "./rateLimit";

import { appSettingService, countServerError, isError, logError, newError, staffCan } from "@caretook/data";
import { owesCaretookTerms } from "@caretook/auth";
import { staffPasskeyNeed, twoFactorRequirement } from "@caretook/data/domain";
import { inBackground } from "@caretook/notifications";
import { ORPCError, os } from "@orpc/server";
import { toORPCError, unwrap } from "./errors";
import { processIpLimitsOf, processUserLimitsOf } from "./rateLimit";

/**
 * The mount point's session lookup. `live` reads the session row itself,
 * bypassing Better Auth's 3-minute session cookie cache (docs/domain/auth.md).
 */
export type AuthUserLookup = (opts: { live: boolean }) => Promise<AuthUser | null | AppError>;

/** A request's lazy AuthUser: resolved on first use, once per mode (`lazyAuthUser`). */
export type LazyAuthUser = {
  (opts?: { live?: boolean }): Promise<AuthUser | null | AppError>;
  /** What's been resolved so far, without looking anything up (for logs). */
  resolved: () => AuthUser | null | undefined;
};

/**
 * Memoise `lookup` for one request (B-140). Public procedures don't call
 * it (but five through `optionalAuthUser`: `invite.preview` for a used-up link;
 * `invite.decline` and `invite.undoDecline` naming whom the page was shown to
 * (`forUser`) or that it was shown to nobody (`forNobody`); and
 * `invite.signUp` and `accessCode.signUp` with `forNobody`); authed ones
 * resolve it once, staff ones once with `live`. A live answer also stands for a cached one.
 */
export const lazyAuthUser = (lookup: AuthUserLookup): LazyAuthUser => {
  let cached: Promise<AuthUser | null | AppError> | undefined;
  let live: Promise<AuthUser | null | AppError> | undefined;
  let settled: AuthUser | null | undefined;
  const remember = (answer: AuthUser | null | AppError) => {
    if (!isError(answer)) settled = answer;
    return answer;
  };
  const get = (opts: { live?: boolean } = {}) => {
    if (opts.live) return (live ??= lookup({ live: true }).then(remember));
    return live ?? (cached ??= lookup({ live: false }).then(remember));
  };
  return Object.assign(get, { resolved: () => settled });
};

/**
 * Per-request context; procedures never read requests. Either `authUser`
 * is given (in-process callers and tests), or the mount point passes
 * `getAuthUser`, which authed and staff procedures resolve in their
 * middleware; public procedures don't look up a session (but `optionalAuthUser`).
 *   - `clientIp`: the caller's address as the mount point trusts it, for
 *     per-IP limits (every `/rpc` call, the public forms, a link's sign-up);
 *     never stored.
 *   - `userLimits`, `ipLimits`: the per-user and per-IP limits
 *     (rateLimit.ts); a test passes its own, everyone else gets the process's.
 *   - `resHeaders`: the response's headers (`/rpc`'s ResponseHeadersPlugin),
 *     where a 429's `retry-after` goes.
 *   - `requestHeaders`: the caller's request headers (their session's
 *     cookie), only for the procedures that act through the sign-in server
 *     as the caller (`admin.app.*`'s client changes). A mount point passing
 *     them adds `requestHeadersOnlyWhereRead`, so no other procedure gets them.
 */
export type ApiContext = {
  authUser?: AuthUser | null;
  getAuthUser?: LazyAuthUser;
  clientIp?: string | null;
  userLimits?: UserLimits;
  ipLimits?: IpLimits;
  resHeaders?: Headers;
  requestHeaders?: Headers;
};

/** The procedures that read `requestHeaders`: everything under this path. */
const READS_REQUEST_HEADERS = ["admin", "app"];

/**
 * A client interceptor (`RPCHandler`'s `clientInterceptors`,
 * `createRouterClient`'s `interceptors`) that drops `requestHeaders` from
 * every procedure's context but those under `READS_REQUEST_HEADERS`: the
 * context is per request, so the path is the one place to narrow it.
 */
export const requestHeadersOnlyWhereRead = <
  O extends { context: ApiContext; path: readonly string[]; next: (options?: O) => unknown },
>(
  options: O,
): ReturnType<O["next"]> => {
  const reads = READS_REQUEST_HEADERS.every((key, i) => options.path[i] === key);
  if (reads || !options.context.requestHeaders) return options.next() as ReturnType<O["next"]>;
  const { requestHeaders: _dropped, ...context } = options.context;
  return options.next({ ...options, context }) as ReturnType<O["next"]>;
};

/** The caller, as `authedProcedure` and `staffProcedure` resolve it (a lookup error is a 500). */
const resolveAuthUser = async (context: ApiContext, live: boolean) =>
  context.authUser !== undefined
    ? context.authUser
    : context.getAuthUser
      ? unwrap(await context.getAuthUser({ live }))
      : null;

/**
 * The caller if signed in, else null, for a public procedure whose answer
 * differs by who asks (`invite.preview`, `invite.decline`, `invite.undoDecline`,
 * `invite.signUp`, `accessCode.signUp`). Call it only when needed.
 */
export const optionalAuthUser = (context: ApiContext) => resolveAuthUser(context, false);

/** A UUID, any case: what a path or input id must look like before a lookup. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The input's `groupId`, when it's an id (input isn't validated yet here). */
const groupIdOf = (input: unknown) => {
  const id = (input as { groupId?: unknown } | null | undefined)?.groupId;
  return typeof id === "string" && UUID.test(id) ? id : undefined;
};

/** A server failure: an ORPCError of 500 or more, or anything thrown that isn't one. */
const isServerFailure = (error: unknown) => !(error instanceof ORPCError) || error.status >= 500;

/**
 * Logs every server failure once, through `logError`: the AppError's code
 * (or the thrown error's class), the procedure, the actor and the group.
 * Never the input, the message or `meta` (security review S-8). 4xx errors
 * are the caller's and aren't logged. Each logged failure is also counted
 * (`countServerError`, for the health check), after the answer: with the
 * database down, the count waits out a connect timeout of its own. It never
 * throws, and the runner keeps the server alive until it's written.
 */
export const logFailures = os.$context<ApiContext>().middleware(async ({ context, path, next }, input) => {
  try {
    return await next();
  } catch (error) {
    if (isServerFailure(error)) {
      const appError = error instanceof ORPCError && isError(error.cause) ? error.cause : error;
      logError("rpc: procedure failed", appError, {
        procedure: path.join("."),
        actorId: (context.authUser ?? context.getAuthUser?.resolved())?.id,
        groupId: groupIdOf(input),
      });
      inBackground(() => countServerError());
    }
    throw error;
  }
});

/** What every procedure builds on: only `logFailures`, no limit (each kind adds its own `perIp`). */
const baseProcedure = os.$context<ApiContext>().use(logFailures);

/** A 429 with `retry-after` (the per-user and per-IP limits). */
const tooMany = (context: ApiContext, wait: number) => {
  context.resHeaders?.set("retry-after", String(wait));
  return new ORPCError("TOO_MANY_REQUESTS", {
    message: "Too many requests. Wait a little and try again.",
    data: { code: "rateLimit:tooMany", retryAfter: wait },
  });
};

/**
 * Counts a `/rpc` call against the caller's IP on `name` (rateLimit.ts's
 * IP_LIMITS, keyed through `clientIpKey`); past it, a 429 with
 * `retry-after`. In-process callers (`authUser` given) never count. In
 * production a call with no client IP is a 400 (logged).
 */
const perIp = (name: IpLimitName) =>
  os.$context<ApiContext>().middleware(async ({ context, path, next }) => {
    if (context.authUser !== undefined) return next();
    const limits = context.ipLimits ?? processIpLimitsOf();
    const wait = await limits.hit(name, context.clientIp, `rpc.${path.join(".")}`);
    if (wait === "noClientIp") throw new ORPCError("BAD_REQUEST");
    if (wait !== null) throw tooMany(context, wait);
    return next();
  });

/** Open to anyone, within the per-IP public limit. */
export const publicProcedure = baseProcedure.use(perIp("public"));

/**
 * The start of every signed-in and staff procedure: within the per-IP
 * ceiling, never the public limit, so signed-in calls don't use it up.
 */
const signedInBase = baseProcedure.use(perIp("signedInCeiling"));

/**
 * Counts the call against the caller's `name` limit (rateLimit.ts's
 * USER_LIMITS); past it, a 429 with `retry-after`, never a 400: the
 * device's uploader sets aside only bad requests, so a limited upload stays
 * queued and is retried.
 */
const perUser = (name: UserLimitName) =>
  os.$context<ApiContext & { authUser: AuthUser }>().middleware(async ({ context, next }) => {
    const limits = context.userLimits ?? processUserLimitsOf();
    const wait = await limits.hit(name, context.authUser.id);
    if (wait !== null) throw tooMany(context, wait);
    return next();
  });

/** A signed-in user (`context.authUser` is non-null inside), not yet limited. */
const signedIn = signedInBase.use(async ({ context, next }) => {
  const authUser = await resolveAuthUser(context, false);
  if (!authUser) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { authUser } });
});

/** Requires a signed-in user (`context.authUser` is non-null inside), within the per-user default limit. */
export const authedProcedure = signedIn.use(perUser("default"));

/**
 * A signed-in procedure under its own per-user limit instead of the
 * default: `sync.upload`, the ones that email other people, the two exports,
 * `account.delete` and `problemReports.send`.
 */
export const limitedProcedure = (name: Exclude<UserLimitName, "default">) => signedIn.use(perUser(name));

/** `authUser` as the manager of a group they may not have yet (only for the two-factor rule). */
const asManagerOf = (authUser: AuthUser): AuthUser => ({ ...authUser, groupRoles: { new: "owner" } });

/**
 * Whether `authUser`'s manager or staff work waits for two-factor sign-in:
 * the date staff set has come and it's off. `asManager` asks as if they
 * managed a group (starting one, when they may manage nothing yet). A
 * settings read that fails refuses nothing (`getSettings`).
 */
export const needsTwoFactor = async (
  authUser: AuthUser,
  { asManager = false }: { asManager?: boolean } = {},
) => {
  const requiredFrom = await appSettingService.getSetting("security.twoFactorRequiredFrom");
  const who = asManager ? asManagerOf(authUser) : authUser;
  return twoFactorRequirement(who, requiredFrom, new Date()) === "required";
};

/** Throws `twoFactor:required` (a 403) when `needsTwoFactor`. */
export const ensureTwoFactor = async (authUser: AuthUser, opts: { asManager?: boolean } = {}) => {
  if (await needsTwoFactor(authUser, opts)) throw toORPCError(newError({ code: "twoFactor:required" }));
};

/**
 * What /admin asks of `authUser`'s session (staffPasskeyRule.ts): nothing, a
 * passkey added in Account settings, or signing in again with one. In force
 * from landing, with no date (a2839). /admin's door asks it too.
 */
export const staffPasskeyNeedFor = (authUser: AuthUser) => staffPasskeyNeed(authUser);

/** Throws `passkey:required` (a 403) unless `staffPasskeyNeedFor` asks nothing. */
export const ensureStaffPasskey = (authUser: AuthUser) => {
  if (staffPasskeyNeedFor(authUser) !== "none") throw toORPCError(newError({ code: "passkey:required" }));
};

/**
 * Throws `legal:required` (a 403) while `authUser` owes Caretook's terms: an
 * account made through an app's invite that hasn't agreed to them yet
 * (`owesCaretookTerms`). A failed read throws as a server error.
 */
export const ensureTerms = async (authUser: AuthUser) => {
  if (await owesCaretookTerms(authUser.id, toORPCError))
    throw toORPCError(newError({ code: "legal:required" }));
};

/** Refuses a caller whose two-factor sign-in is required and off. */
const twoFactorOn = os
  .$context<ApiContext & { authUser: AuthUser }>()
  .middleware(async ({ context, next }) => {
    await ensureTwoFactor(context.authUser);
    return next();
  });

/**
 * What a group's owners and admins do to manage it: an `authedProcedure`
 * that refuses a manager whose two-factor sign-in is required and off (after
 * the per-user limit). The role itself is still the service's to check.
 */
export const managerProcedure = authedProcedure.use(twoFactorOn);

/** A `managerProcedure` under its own per-user limit instead of the default. */
export const limitedManagerProcedure = (name: Exclude<UserLimitName, "default">) =>
  limitedProcedure(name).use(twoFactorOn);

/**
 * Caretook staff with `capability` (db/schema/staffRules.ts: admin and
 * support, each with their own powers). Group roles count for nothing here:
 * a group's owner is refused like anyone else (a 403), and so is support on
 * an admin-only capability. The session is read live, never from the
 * cookie cache (B-140), so a revoked staff session is refused at once.
 * Once two-factor sign-in is required, staff without it are refused
 * (`twoFactor:required`), and so are staff whose session wasn't signed in
 * with a passkey (`passkey:required`, B-3116); anyone without the capability
 * still gets the plain 403.
 * Within the per-IP ceiling and the per-user default limit, like every
 * signed-in procedure.
 */
export const staffProcedure = (capability: StaffCapability) =>
  signedInBase
    .use(async ({ context, next }) => {
      const authUser = await resolveAuthUser(context, true);
      if (!authUser) throw new ORPCError("UNAUTHORIZED");
      if (!staffCan(authUser.roleNames, capability)) throw new ORPCError("FORBIDDEN");
      await ensureTwoFactor(authUser);
      ensureStaffPasskey(authUser);
      return next({ context: { authUser } });
    })
    .use(perUser("default"));
