import type { AuthUser } from "@caretook/data";

import { isError, RATE_LIMIT_LONGEST_WINDOW_MS, timelineEntryService } from "@caretook/data";
import { setBackgroundRunner } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createGroup, createUser } from "../../data/test/fixtures";
import { handleGoogleCallback, handleGoogleConnect } from "./calendars/googleRoutes";
import { createRpcHandler } from "./handler";
import {
  createIpLimits,
  createRateLimiter,
  createUserLimits,
  IP_LIMITS,
  limitSignedInRoute,
  postgresStore,
  USER_LIMITS,
} from "./rateLimit";
import { clientFor, rejection, sqliteTime } from "./testing";

// The shared limiter on the real `rate_limit_hit`
// table: two limiters stand for two server instances.

const scope = () => `test.${randomUUID().slice(0, 8)}`;

describe("postgresStore", () => {
  it("lets instances sharing the table allow exactly `limit` hits, even at once", async () => {
    const shared = scope();
    const a = createRateLimiter({ limit: 5, windowMs: 60_000, store: postgresStore(shared) });
    const b = createRateLimiter({ limit: 5, windowMs: 60_000, store: postgresStore(shared) });
    const now = Date.now();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).hit("203.0.113.9", now)),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
    // Another key, and another scope with the same key, count on their own.
    expect(await a.hit("203.0.113.10", now)).toBe(true);
    const other = createRateLimiter({ limit: 5, windowMs: 60_000, store: postgresStore(scope()) });
    expect(await other.hit("203.0.113.9", now)).toBe(true);
  });

  it("slides: a hit frees its slot `windowMs` later, and refused hits aren't counted", async () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, store: postgresStore(scope()) });
    const t0 = Date.now();
    expect(await limiter.hit("a", t0)).toBe(true);
    expect(await limiter.hit("a", t0 + 100)).toBe(true);
    expect(await limiter.hit("a", t0 + 200)).toBe(false);
    expect(await limiter.hit("a", t0 + 999)).toBe(false);
    expect(await limiter.hit("a", t0 + 1001)).toBe(true);
    expect(await limiter.hit("a", t0 + 1050)).toBe(false);
    // The per-call limit (a setting read at call time) overrides the limiter's.
    expect(await limiter.hit("a", t0 + 1050, 3)).toBe(true);
    await limiter.reset();
    expect(await limiter.hit("a", t0 + 1050)).toBe(true);
  });

  it("refuses a window longer than the purge keeps rows", () => {
    expect(() =>
      createRateLimiter({
        limit: 1,
        windowMs: RATE_LIMIT_LONGEST_WINDOW_MS + 1,
        store: postgresStore(scope()),
      }),
    ).toThrow();
  });
});

// The per-user limits on signed-in procedures (B-334),
// on as in production, counting in Postgres, on a clock the test moves.

describe("per-user limits on signed-in procedures", () => {
  // Invite emails are delivered after the response; nothing here reads them.
  beforeAll(() => setBackgroundRunner(() => undefined));
  afterAll(() => setBackgroundRunner(null));

  const clock = () => {
    let t = Date.now();
    return { now: () => t, advance: (ms: number) => (t += ms) };
  };

  const withRoles = (authUser: AuthUser, groupId: string, role: "owner" | "viewer") => ({
    ...authUser,
    groupRoles: { ...authUser.groupRoles, [groupId]: role },
  });

  it("refuses the call past the default with a 429 and retry-after; another user is unaffected", async () => {
    const userLimits = createUserLimits({ enabled: true, limits: { default: { limit: 2 } } });
    const rpc = createRpcHandler({ prefix: "/rpc", userLimits });
    const a = await createUser("limit-a");
    const b = await createUser("limit-b");
    const call = (authUser: AuthUser) =>
      rpc(
        new Request("http://localhost/rpc/me/get", {
          method: "POST",
          headers: { "content-type": "application/json", "x-csrf-token": "orpc" },
          body: JSON.stringify({ json: {} }),
        }),
        () => Promise.resolve(authUser),
      );

    expect((await call(a.ctx.authUser)).status).toBe(200);
    expect((await call(a.ctx.authUser)).status).toBe(200);
    const refused = await call(a.ctx.authUser);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe(String(USER_LIMITS.default.windowMs / 1000));
    expect(await refused.text()).toContain("TOO_MANY_REQUESTS");
    expect((await call(b.ctx.authUser)).status).toBe(200);
  });

  it("gives invite.resend its tighter limit, shared with createEmail", async () => {
    const userLimits = createUserLimits({ enabled: true, limits: { inviteEmail: { limit: 2 } } });
    const owner = await createUser("limit-inviter");
    const { group } = await createGroup(owner);
    const api = clientFor(withRoles(owner.ctx.authUser, group.id, "owner"), undefined, { userLimits });
    const invite = await api.invite.createEmail({
      groupId: group.id,
      email: `limit-${randomUUID().slice(0, 8)}@example.com`,
      role: "viewer",
      attested: true,
    });
    await api.invite.resend({ id: invite.id });
    const refused = await rejection(api.invite.resend({ id: invite.id }));
    expect(refused.code).toBe("TOO_MANY_REQUESTS");
    expect(refused.status).toBe(429);
    expect(refused.data).toMatchObject({ retryAfter: USER_LIMITS.inviteEmail.windowMs / 1000 });
    // Its own count: the default still lets other calls through.
    expect((await api.me.get()).id).toBe(owner.user.id);
  });

  it("limits sync.upload on its own: past it TOO_MANY_REQUESTS, and the change is saved after the wait", async () => {
    const time = clock();
    const userLimits = createUserLimits({
      enabled: true,
      limits: { sync: { limit: 1 }, default: { limit: 1 } },
      now: time.now,
    });
    const owner = await createUser("limit-sync");
    const { group, recipient } = await createGroup(owner);
    const authUser = withRoles(owner.ctx.authUser, group.id, "owner");
    const api = clientFor(authUser, undefined, { userLimits });
    const put = (id: string) => ({
      op: "PUT" as const,
      table: "timeline_entry",
      id,
      data: {
        group_id: group.id,
        recipient_id: recipient.id,
        kind: "note",
        occurred_at: sqliteTime(-60_000),
        time_zone: "America/Los_Angeles",
        title: "Slept well",
        body: null,
        details: null,
      },
    });
    const saved = async (id: string) => {
      const entry = await timelineEntryService.getById({ authUser }, id);
      return !isError(entry) && !!entry;
    };

    // The default's one call doesn't take sync's.
    await api.me.get();
    const first = randomUUID();
    expect((await api.sync.upload({ ops: [put(first)] })).results).toEqual([
      { id: first, status: "applied" },
    ]);

    const second = randomUUID();
    const refused = await rejection(api.sync.upload({ ops: [put(second)] }));
    expect(refused.code).toBe("TOO_MANY_REQUESTS");
    expect(refused.status).toBe(429);
    expect(await saved(second)).toBe(false);

    // The device keeps the change queued and sends it again once the window has passed.
    time.advance(USER_LIMITS.sync.windowMs + 1);
    expect((await api.sync.upload({ ops: [put(second)] })).results).toEqual([
      { id: second, status: "applied" },
    ]);
    expect(await saved(first)).toBe(true);
    expect(await saved(second)).toBe(true);
  });

  it("is off unless turned on (outside production)", async () => {
    const limits = createUserLimits({ enabled: false, limits: { default: { limit: 0 } } });
    expect(await limits.hit("default", randomUUID())).toBeNull();
  });
});

// The per-IP limits on /rpc (B-1011), on as in
// production, counting in Postgres. Each test's addresses are its own
// (2001:db8::/32, the documentation range).

describe("per-IP limits on /rpc", () => {
  const ip = () => `2001:db8::${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}`;

  const rpcCall = (
    rpc: ReturnType<typeof createRpcHandler>,
    path: string,
    { authUser = null, clientIp }: { authUser?: AuthUser | null; clientIp?: string | null },
  ) =>
    rpc(
      new Request(`http://localhost/rpc/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": "orpc" },
        body: JSON.stringify({ json: {} }),
      }),
      () => Promise.resolve(authUser),
      { clientIp },
    );

  it("refuses a public procedure past its per-IP count with a 429 and retry-after; another IP is unaffected", async () => {
    const ipLimits = createIpLimits({ enabled: true, limits: { public: { limit: 2 } } });
    const rpc = createRpcHandler({ prefix: "/rpc", ipLimits });
    const [a, b] = [ip(), ip()];

    expect((await rpcCall(rpc, "public/announcement", { clientIp: a })).status).toBe(200);
    expect((await rpcCall(rpc, "public/announcement", { clientIp: a })).status).toBe(200);
    const refused = await rpcCall(rpc, "public/announcement", { clientIp: a });
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe(String(IP_LIMITS.public.windowMs / 1000));
    expect(await refused.text()).toContain("TOO_MANY_REQUESTS");
    expect((await rpcCall(rpc, "public/announcement", { clientIp: b })).status).toBe(200);
  });

  it("caps signed-in calls per IP even for a user under their own limit", async () => {
    const userLimits = createUserLimits({ enabled: true });
    const ipLimits = createIpLimits({ enabled: true, limits: { signedInCeiling: { limit: 2 } } });
    const rpc = createRpcHandler({ prefix: "/rpc", userLimits, ipLimits });
    const { ctx } = await createUser("ip-ceiling");
    const [a, b] = [ip(), ip()];

    expect((await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: a })).status).toBe(200);
    expect((await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: a })).status).toBe(200);
    const refused = await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: a });
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe(String(IP_LIMITS.signedInCeiling.windowMs / 1000));
    // The same user from another address is under both limits.
    expect((await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: b })).status).toBe(200);
  });

  it("never counts signed-in calls against the public limit", async () => {
    const ipLimits = createIpLimits({ enabled: true, limits: { public: { limit: 1 } } });
    const rpc = createRpcHandler({ prefix: "/rpc", ipLimits });
    const { ctx } = await createUser("ip-public");
    const a = ip();

    const statuses: number[] = [];
    for (let batch = 0; batch < 10; batch++) {
      const answers = await Promise.all(
        Array.from({ length: 20 }, () => rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: a })),
      );
      statuses.push(...answers.map((r) => r.status));
    }
    expect(statuses).toHaveLength(200);
    expect(statuses.filter((status) => status !== 200)).toEqual([]);
    // The public count is untouched: its one call still goes through.
    expect((await rpcCall(rpc, "public/announcement", { clientIp: a })).status).toBe(200);
    expect((await rpcCall(rpc, "public/announcement", { clientIp: a })).status).toBe(429);
  });

  it("counts a staff call against the signed-in ceiling", async () => {
    const ipLimits = createIpLimits({ enabled: true, limits: { signedInCeiling: { limit: 1 } } });
    const rpc = createRpcHandler({ prefix: "/rpc", ipLimits });
    const staff = await createUser("ip-staff", "admin");
    const a = ip();

    expect(
      (await rpcCall(rpc, "admin/settings/list", { authUser: staff.ctx.authUser, clientIp: a })).status,
    ).toBe(200);
    expect(
      (await rpcCall(rpc, "admin/settings/list", { authUser: staff.ctx.authUser, clientIp: a })).status,
    ).toBe(429);
    expect((await rpcCall(rpc, "me/get", { authUser: staff.ctx.authUser, clientIp: a })).status).toBe(429);
  });

  it("never counts an in-process call (authUser given)", async () => {
    const ipLimits = createIpLimits({
      enabled: true,
      limits: { public: { limit: 0 }, signedInCeiling: { limit: 0 } },
    });
    const { user, ctx } = await createUser("ip-in-process");
    const a = ip();

    expect((await clientFor(ctx.authUser, a, { ipLimits }).me.get()).id).toBe(user.id);
    await clientFor(ctx.authUser, a, { ipLimits }).public.announcement();
    await clientFor(null, a, { ipLimits }).public.announcement();
  });

  it("answers 400 to a call with no client IP in production", async () => {
    const ipLimits = createIpLimits({ enabled: true, env: { NODE_ENV: "production" } });
    const rpc = createRpcHandler({ prefix: "/rpc", ipLimits });
    const { ctx } = await createUser("ip-missing");

    expect((await rpcCall(rpc, "public/announcement", { clientIp: null })).status).toBe(400);
    expect((await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: "  " })).status).toBe(400);
    // With an address, the same calls go through.
    expect((await rpcCall(rpc, "public/announcement", { clientIp: ip() })).status).toBe(200);
    expect((await rpcCall(rpc, "me/get", { authUser: ctx.authUser, clientIp: ip() })).status).toBe(200);
  });

  it("is off unless turned on (outside production)", async () => {
    const ipLimits = createIpLimits({ enabled: false, limits: { public: { limit: 0 } } });
    expect(await ipLimits.hit("public", null, "rpc.public.announcement")).toBeNull();
  });
});

// Signed-in web routes outside /rpc (the Google connect and callback): per
// IP before the state or session is read, then per user. Addresses in
// 2001:db8::/32, the documentation range.

describe("signed-in web routes", () => {
  const ip = () => `2001:db8::${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}`;
  const APP = "http://localhost:5173";
  const request = (path: string, clientIp?: string) =>
    new Request(`${APP}${path}`, { headers: clientIp ? { "x-forwarded-for": clientIp } : {} });

  it("passes under the per-IP ceiling and answers 429 with retry-after past it; another IP is unaffected", async () => {
    const ipLimits = createIpLimits({ enabled: true, limits: { signedInCeiling: { limit: 2 } } });
    const [a, b] = [ip(), ip()];
    const hit = (clientIp: string) =>
      limitSignedInRoute(request("/api/google/connect", clientIp), "/x", { ipLimits });

    expect(await hit(a)).toBeNull();
    expect(await hit(a)).toBeNull();
    const refused = await hit(a);
    expect(refused?.status).toBe(429);
    expect(refused?.headers.get("retry-after")).toBe(String(IP_LIMITS.signedInCeiling.windowMs / 1000));
    expect(await hit(b)).toBeNull();
  });

  it("passes under the per-user default and answers 429 with retry-after past it; another user is unaffected", async () => {
    const userLimits = createUserLimits({ enabled: true, limits: { default: { limit: 2 } } });
    const ipLimits = createIpLimits({ enabled: true, limits: { signedInCeiling: { limit: 0 } } });
    const [a, b] = [{ id: randomUUID() }, { id: randomUUID() }];
    const hit = (authUser: { id: string }) =>
      limitSignedInRoute(request("/api/google/connect", ip()), "/x", { authUser, ipLimits, userLimits });

    // Given the user, only the per-user count runs (the IP one, at 0, would refuse).
    expect(await hit(a)).toBeNull();
    expect(await hit(a)).toBeNull();
    const refused = await hit(a);
    expect(refused?.status).toBe(429);
    expect(refused?.headers.get("retry-after")).toBe(String(USER_LIMITS.default.windowMs / 1000));
    expect(await hit(b)).toBeNull();
  });

  it("answers 400 to a request with no client IP in production", async () => {
    const ipLimits = createIpLimits({ enabled: true, env: { NODE_ENV: "production" } });
    expect((await limitSignedInRoute(request("/api/google/connect"), "/x", { ipLimits }))?.status).toBe(400);
    expect(await limitSignedInRoute(request("/api/google/connect", ip()), "/x", { ipLimits })).toBeNull();
  });

  it("refuses the Google routes past the IP limit before any session read", async () => {
    const ipLimits = createIpLimits({ enabled: true, limits: { signedInCeiling: { limit: 0 } } });
    const getAuthUser = vi.fn(() => Promise.resolve(null));
    const clientIp = ip();

    const connect = await handleGoogleConnect(
      request(`/api/google/connect?groupId=${randomUUID()}`, clientIp),
      { getAuthUser, ipLimits },
    );
    expect(connect.status).toBe(429);
    expect(connect.headers.get("retry-after")).toBe(String(IP_LIMITS.signedInCeiling.windowMs / 1000));
    const callback = await handleGoogleCallback(
      request(`/api/google/callback?code=fake-code&state=${randomUUID()}`, clientIp),
      { getAuthUser, ipLimits },
    );
    expect(callback.status).toBe(429);
    expect(getAuthUser).not.toHaveBeenCalled();
  });

  it("refuses the Google routes past the user limit", async () => {
    const ipLimits = createIpLimits({ enabled: true });
    const { ctx } = await createUser("google-limit");
    const deps = {
      getAuthUser: () => Promise.resolve(ctx.authUser),
      ipLimits,
      userLimits: createUserLimits({ enabled: true, limits: { default: { limit: 1 } } }),
    };
    const connect = () =>
      handleGoogleConnect(request(`/api/google/connect?groupId=${randomUUID()}`, ip()), deps);

    // The first goes through to the connect (whatever it answers), the next is refused.
    expect((await connect()).status).not.toBe(429);
    const refused = await connect();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe(String(USER_LIMITS.default.windowMs / 1000));

    // Another user: the per-user count is shared in Postgres across limiters.
    const other = await createUser("google-limit-callback");
    const callbackDeps = { ...deps, getAuthUser: () => Promise.resolve(other.ctx.authUser) };
    const callback = () =>
      handleGoogleCallback(
        request(`/api/google/callback?code=fake-code&state=${randomUUID()}`, ip()),
        callbackDeps,
      );
    // An unknown state: back to the app, then refused.
    expect((await callback()).status).toBe(302);
    expect((await callback()).status).toBe(429);
  });
});
