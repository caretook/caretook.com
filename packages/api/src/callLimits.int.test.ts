import type { AuthUser } from "@caretook/data";
import type { CallEntry } from "./callLimits";
import type { ApiContext } from "./procedures";
import type { IpLimitName, IpLimits, UserLimitName, UserLimits } from "./rateLimit";

import { getAuth } from "@caretook/auth";
import { call, isProcedure, ORPCError } from "@orpc/server";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser } from "../../data/test/fixtures";
import { CALL_LIMITS, LIMITS, surfaceOf } from "./callLimits";
import { lazyAuthUser, publicProcedure } from "./procedures";
import { createIpLimits, createUserLimits, IP_LIMITS, memoryStore, USER_LIMITS } from "./rateLimit";
import { router } from "./router";

// The limits manifest's sweep (B-1011): every
// oRPC procedure and every Better Auth endpoint served is in CALL_LIMITS
// with a limit, nothing there is gone, each procedure counts exactly the
// per-IP and per-user limits listed, and with every limit at zero each
// procedure answers 429. A new call can't ship unlimited.

type Tree = { readonly [key: string]: unknown };

/** Every procedure in `tree`, by its dotted path (as procedureSweep.int.test.ts walks it). */
const proceduresOf = (tree: unknown, path: string[] = []): [string, unknown][] =>
  isProcedure(tree)
    ? [[path.join("."), tree]]
    : Object.entries(tree as Tree).flatMap(([key, value]) => proceduresOf(value, [...path, key]));

type Endpoint = { path?: string; options?: { metadata?: { SERVER_ONLY?: boolean } } };

/** Better Auth's endpoints as its router serves them: not SERVER_ONLY, not in `disabledPaths`; under /api/auth. */
const servedAuthPaths = () => {
  const auth = getAuth();
  const disabled = new Set(auth.options.disabledPaths);
  return (Object.values(auth.api) as Endpoint[])
    .filter((e) => e.path && !e.options?.metadata?.SERVER_ONLY && !disabled.has(e.path))
    .map((e) => `/api/auth${e.path}`);
};

/** What's wrong with `manifest` for one surface: calls missing, without a limit, or listed but gone. */
const problems = (calls: string[], manifest: Record<string, CallEntry>, surface: "rpc" | "auth") => {
  const served = new Set(calls);
  const listed = Object.keys(manifest).filter((call) => surfaceOf(call) === surface);
  return [
    ...calls.filter((call) => !manifest[call]).map((call) => `${call}: not in CALL_LIMITS`),
    ...calls
      .filter((call) => manifest[call] && (manifest[call].limits.length === 0 || manifest[call].unlimited))
      .map((call) => `${call}: no limit`),
    ...listed.filter((call) => !served.has(call)).map((call) => `${call}: listed but not served`),
  ];
};

const rpcPaths = (tree: unknown = router) => proceduresOf(tree).map(([path]) => path);

describe("CALL_LIMITS", () => {
  let staff: AuthUser;
  beforeAll(async () => {
    staff = (await createUser("call-limits", "admin")).ctx.authUser;
  });

  /** A `/rpc` call's context: a session lookup that finds `staff` (an admin passes every staff check). */
  const rpcContext = (limits: { ipLimits: IpLimits; userLimits: UserLimits }): ApiContext => ({
    getAuthUser: lazyAuthUser(() => Promise.resolve(staff)),
    clientIp: "2001:db8::6",
    ...limits,
  });

  /** "ok" or the ORPCError code; no input on purpose (the limits come before validation). */
  const answerOf = (procedure: unknown, context: ApiContext) =>
    call(procedure as never, undefined, { context }).then(
      () => "ok",
      (e: unknown) => (e instanceof ORPCError ? String(e.code) : `threw ${String(e)}`),
    );

  it("lists every oRPC procedure with a limit, and none that's gone", () => {
    expect(rpcPaths().length).toBeGreaterThanOrEqual(91);
    expect(problems(rpcPaths(), CALL_LIMITS, "rpc")).toEqual([]);
  });

  it("lists every Better Auth endpoint served with a limit, and none that's gone", () => {
    const paths = servedAuthPaths();
    expect(paths).toEqual(expect.arrayContaining(["/api/auth/sign-in/email", "/api/auth/oauth2/register"]));
    expect(paths).not.toContain("/api/auth/update-user");
    expect(paths).not.toContain("/api/auth/connector/verify-token");
    expect(problems(paths, CALL_LIMITS, "auth")).toEqual([]);
  });

  it("gives every other HTTP route a limit or the reason it has none", () => {
    const silent = Object.entries(CALL_LIMITS)
      .filter(([call, entry]) => surfaceOf(call) === "http" && entry.limits.length === 0 && !entry.unlimited)
      .map(([call]) => call);
    expect(silent).toEqual([]);
  });

  it("uses every limit it defines", () => {
    const used = new Set(Object.values(CALL_LIMITS).flatMap((entry) => entry.limits));
    expect(Object.keys(LIMITS).filter((name) => !used.has(name as never))).toEqual([]);
  });

  it("names the per-IP and per-user limits each procedure counts", async () => {
    const wrong: string[] = [];
    for (const [path, procedure] of proceduresOf(router)) {
      const counted: string[] = [];
      // Every IP count passes, every user count refuses, so a signed-in call stops at its user limit.
      await answerOf(
        procedure,
        rpcContext({
          ipLimits: {
            hit: (name: IpLimitName) => {
              counted.push(`ip.${name}`);
              return Promise.resolve(null);
            },
          },
          userLimits: {
            hit: (name: UserLimitName) => {
              counted.push(`user.${name}`);
              return Promise.resolve(60);
            },
          },
        }),
      );
      const listed = (CALL_LIMITS[path]?.limits ?? []).filter((name) => /^(ip|user)\./.test(name));
      if (counted.join() !== listed.join())
        wrong.push(`${path}: counts ${counted.join()}, lists ${listed.join()}`);
    }
    expect(wrong).toEqual([]);
  });

  /** Every per-IP or per-user limit at zero, on as in production. */
  const zero = <N extends string>(names: readonly N[]) =>
    Object.fromEntries(names.map((name) => [name, { limit: 0 }])) as Record<N, { limit: number }>;

  // The sweeps count in memory: what they check is each procedure's wiring to
  // its limits, and a Postgres count per procedure (one transaction each, a
  // hundred and more in a row) ran past the test's timeout on a loaded
  // machine. rateLimit.int.test.ts covers the limits counting in Postgres.
  const inMemory = () => memoryStore();

  it("answers 429 from every procedure with every limit at zero", async () => {
    const context = rpcContext({
      ipLimits: createIpLimits({
        enabled: true,
        limits: zero(Object.keys(IP_LIMITS) as IpLimitName[]),
        store: inMemory,
      }),
      userLimits: createUserLimits({
        enabled: true,
        limits: zero(Object.keys(USER_LIMITS) as UserLimitName[]),
        store: inMemory,
      }),
    });
    const open: string[] = [];
    for (const [path, procedure] of proceduresOf(router)) {
      const answer = await answerOf(procedure, context);
      if (answer !== "TOO_MANY_REQUESTS") open.push(`${path}: ${answer}`);
    }
    expect(open).toEqual([]);
  });

  it("answers 429 from every signed-in procedure with only the per-user limits at zero", async () => {
    const context = rpcContext({
      ipLimits: createIpLimits({ enabled: false }),
      userLimits: createUserLimits({
        enabled: true,
        limits: zero(Object.keys(USER_LIMITS) as UserLimitName[]),
        store: inMemory,
      }),
    });
    const open: string[] = [];
    for (const [path, procedure] of proceduresOf(router)) {
      if (!CALL_LIMITS[path]?.limits.some((name) => name.startsWith("user."))) continue;
      const answer = await answerOf(procedure, context);
      if (answer !== "TOO_MANY_REQUESTS") open.push(`${path}: ${answer}`);
    }
    expect(open).toEqual([]);
  });

  it("catches a procedure added without an entry, and an entry removed or gone", () => {
    const standIn = {
      ...router,
      careGroup: { ...router.careGroup, standIn: publicProcedure.handler(() => "open") },
    };
    expect(problems(rpcPaths(standIn), CALL_LIMITS, "rpc")).toEqual([
      "careGroup.standIn: not in CALL_LIMITS",
    ]);

    const { "me.get": _removed, ...withoutMeGet } = CALL_LIMITS;
    expect(problems(rpcPaths(), withoutMeGet, "rpc")).toEqual(["me.get: not in CALL_LIMITS"]);

    const stale = { ...CALL_LIMITS, "me.gone": CALL_LIMITS["me.get"]! };
    expect(problems(rpcPaths(), stale, "rpc")).toEqual(["me.gone: listed but not served"]);

    const unlimited = { ...CALL_LIMITS, "me.get": { kind: "signed-in", limits: [] } as CallEntry };
    expect(problems(rpcPaths(), unlimited, "rpc")).toEqual(["me.get: no limit"]);
  });
});
