import type { AuthUser, RateLimiter, RateLimitStore } from "@caretook/data";

import { clientIpKey, clientIpOf } from "@caretook/auth";
import { createRateLimiter, postgresStore } from "@caretook/data";

// Our limiter (`createRateLimiter` and its stores) lives in @caretook/data,
// so @caretook/auth's limits share it; the API's limiters import it from here.
export type { RateLimiter, RateLimitStore } from "@caretook/data";
export { createRateLimiter, defaultStore, memoryStore, postgresStore } from "@caretook/data";

// ---------------------------------------------------------------------------
// Per-user limits on signed-in procedures (B-334)
// ---------------------------------------------------------------------------

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * Each signed-in procedure counts against one of these, per user (procedures.ts):
 *   - `default`: every procedure without its own. Screens read the local
 *     database, so a person makes a few calls a minute; 300 (5 a second for
 *     a whole minute) is far past any screen and the browser suite, and still
 *     stops a script hammering the API.
 *   - `sync`: `sync.upload`, apart from the default so a long queue never
 *     blocks other calls. After a 400 the device resends a batch one op per
 *     request (up to 100 calls at once), so 600 leaves room for several of
 *     those a minute on top of normal uploads (up to 100 ops each).
 *   - `inviteEmail`: `invite.createEmail` and `invite.resend` together, each
 *     an email to someone else, and the apps' API's group invites
 *     (`inviteToGroup`, apps/v1/invites.ts; counted once the invite passes
 *     its checks): 30 an hour.
 *   - `joinAsk`: `invite.accept` (with a link it emails the group's owners
 *     and admins): 30 an hour.
 *   - `export`: `account.export` and `careGroup.export` together, which read
 *     everything a person can see in every group or in one: 10 an hour,
 *     plenty for a retry.
 *   - `problemReport`: `problemReports.send`, which emails the team: 10 an
 *     hour, a ceiling nobody meets by hand (a waiting report just waits).
 *   - `deleteAccount`: `account.delete`, which locks the account, its groups
 *     and their members: 10 an hour, plenty for a mistyped email or a retry.
 *   - `demoWaitlist`: `demo.joinWaitlist`, which posts the caller's address to
 *     caretook.com's waitlist: 5 an hour, room for a retry after a failure.
 * Past one, the call is a 429 (`TOO_MANY_REQUESTS`) with `retry-after` (the
 * window, in seconds). The device's uploader sets aside only 400s, so a 429
 * keeps the change queued and PowerSync retries it. On only in production
 * (check builds included) unless a test turns them on.
 */
export const USER_LIMITS = {
  default: { limit: 300, windowMs: MINUTE_MS },
  sync: { limit: 600, windowMs: MINUTE_MS },
  inviteEmail: { limit: 30, windowMs: HOUR_MS },
  joinAsk: { limit: 30, windowMs: HOUR_MS },
  export: { limit: 10, windowMs: HOUR_MS },
  deleteAccount: { limit: 10, windowMs: HOUR_MS },
  problemReport: { limit: 10, windowMs: HOUR_MS },
  demoWaitlist: { limit: 5, windowMs: HOUR_MS },
} as const;

export type UserLimitName = keyof typeof USER_LIMITS;

export type UserLimits = {
  /** Count a call on `name` by `userId`: null when allowed, else the seconds to wait (always null when off). */
  hit: (name: UserLimitName, userId: string) => Promise<number | null>;
};

/**
 * The per-user limits, on (`enabled`) or off; on, they count in Postgres,
 * scope `user.<name>`, so every instance shares one count. `limits` changes
 * some for a test, `now` is the clock, `store` makes a limit's store from
 * its scope (a test's in memory).
 */
export const createUserLimits = ({
  enabled = process.env.NODE_ENV === "production",
  limits = {},
  now = Date.now,
  store = postgresStore,
}: {
  enabled?: boolean;
  limits?: Partial<Record<UserLimitName, { limit: number; windowMs?: number }>>;
  now?: () => number;
  store?: (scope: string) => RateLimitStore;
} = {}): UserLimits => {
  if (!enabled) return { hit: () => Promise.resolve(null) };
  const entries = (Object.keys(USER_LIMITS) as UserLimitName[]).map((name) => {
    const windowMs = limits[name]?.windowMs ?? USER_LIMITS[name].windowMs;
    const limiter: RateLimiter = createRateLimiter({
      limit: limits[name]?.limit ?? USER_LIMITS[name].limit,
      windowMs,
      store: store(`user.${name}`),
    });
    return [name, { limiter, retryAfter: Math.ceil(windowMs / 1000) }] as const;
  });
  const byName = Object.fromEntries(entries) as Record<
    UserLimitName,
    { limiter: RateLimiter; retryAfter: number }
  >;
  return {
    hit: async (name, userId) => {
      const { limiter, retryAfter } = byName[name];
      return (await limiter.hit(userId, now())) ? null : retryAfter;
    },
  };
};

// ---------------------------------------------------------------------------
// Per-IP limits on /rpc (B-1011)
// ---------------------------------------------------------------------------

/**
 * Each `/rpc` call counts against one of these, per client IP (procedures.ts),
 * before any per-user limit:
 *   - `public`: every public procedure (the forms, invites and access codes
 *     by token or code, the banner): 120 a minute, far past one person
 *     following a link and short of a script walking tokens.
 *   - `signedInCeiling`: every signed-in and staff procedure, apart from
 *     `public` so signed-in calls never use up the public count. A ceiling
 *     for many people behind one address (a household, an office NAT): 6,000
 *     a minute is 20 people at their whole per-user default.
 * In-process callers (`authUser` given) never count. Past one, a 429 with
 * `retry-after`, like the per-user limits. On only in production unless a
 * test turns them on.
 */
export const IP_LIMITS = {
  public: { limit: 120, windowMs: MINUTE_MS },
  signedInCeiling: { limit: 6_000, windowMs: MINUTE_MS },
} as const;

export type IpLimitName = keyof typeof IP_LIMITS;

export type IpLimits = {
  /**
   * Count a call to `caller` (an /rpc procedure as `rpc.<path>`, or a web
   * route's path; named in the log) on `name` from `clientIp` (keyed through
   * `clientIpKey`): null when allowed (always when off), else the seconds to
   * wait, or `"noClientIp"` when production has no address to key on (a 400).
   */
  hit: (
    name: IpLimitName,
    clientIp: string | null | undefined,
    caller: string,
  ) => Promise<number | "noClientIp" | null>;
};

/**
 * The per-IP limits, on (`enabled`) or off; on, they count in Postgres,
 * scope `ip.<name>`, so every instance shares one count. `limits` changes
 * some for a test, `now` is the clock, `env` decides (through `clientIpKey`)
 * whether a missing address is refused (production) or pooled (elsewhere),
 * `store` makes a limit's store from its scope (a test's in memory).
 */
export const createIpLimits = ({
  enabled = process.env.NODE_ENV === "production",
  limits = {},
  now = Date.now,
  env = process.env,
  store = postgresStore,
}: {
  enabled?: boolean;
  limits?: Partial<Record<IpLimitName, { limit: number; windowMs?: number }>>;
  now?: () => number;
  env?: Record<string, string | undefined>;
  store?: (scope: string) => RateLimitStore;
} = {}): IpLimits => {
  if (!enabled) return { hit: () => Promise.resolve(null) };
  const entries = (Object.keys(IP_LIMITS) as IpLimitName[]).map((name) => {
    const windowMs = limits[name]?.windowMs ?? IP_LIMITS[name].windowMs;
    const limiter: RateLimiter = createRateLimiter({
      limit: limits[name]?.limit ?? IP_LIMITS[name].limit,
      windowMs,
      store: store(`ip.${name}`),
    });
    return [name, { limiter, retryAfter: Math.ceil(windowMs / 1000) }] as const;
  });
  const byName = Object.fromEntries(entries) as Record<
    IpLimitName,
    { limiter: RateLimiter; retryAfter: number }
  >;
  return {
    hit: async (name, clientIp, caller) => {
      const key = clientIpKey(clientIp, caller, env);
      if (key === null) return "noClientIp";
      const { limiter, retryAfter } = byName[name];
      return (await limiter.hit(key, now())) ? null : retryAfter;
    },
  };
};

// ---------------------------------------------------------------------------
// Signed-in web routes
// ---------------------------------------------------------------------------

let processUserLimits: UserLimits | undefined;
let processIpLimits: IpLimits | undefined;

/** The process's per-user limits, made on first use. */
export const processUserLimitsOf = () => (processUserLimits ??= createUserLimits());
/** The process's per-IP limits, made on first use. */
export const processIpLimitsOf = () => (processIpLimits ??= createIpLimits());

const tooManyResponse = (wait: number) =>
  new Response("Too many requests. Wait a little and try again.", {
    status: 429,
    headers: { "retry-after": String(wait), "cache-control": "no-store", "content-type": "text/plain" },
  });

/**
 * Counts a request to a signed-in web route (one outside /rpc, such as
 * `/api/google/connect`) as a signed-in call: with no `authUser`, on
 * `ip.signedInCeiling` for the request's client IP (`clientIpOf`); given
 * one, on `user.default`. A route calls it first without the user (before
 * any state or session read) and again once the session is read. Null when
 * allowed; else the Response to answer with: a 429 with `retry-after`, or in
 * production a 400 when the request has no client IP. Uses the process's
 * limits unless given.
 */
export const limitSignedInRoute = async (
  request: Request,
  route: string,
  {
    authUser,
    ipLimits,
    userLimits,
  }: { authUser?: Pick<AuthUser, "id"> | null; ipLimits?: IpLimits; userLimits?: UserLimits } = {},
): Promise<Response | null> => {
  if (authUser) {
    const wait = await (userLimits ?? processUserLimitsOf()).hit("default", authUser.id);
    return wait === null ? null : tooManyResponse(wait);
  }
  const wait = await (ipLimits ?? processIpLimitsOf()).hit(
    "signedInCeiling",
    clientIpOf(request.headers),
    route,
  );
  if (wait === "noClientIp")
    return new Response(null, { status: 400, headers: { "cache-control": "no-store" } });
  return wait === null ? null : tooManyResponse(wait);
};
