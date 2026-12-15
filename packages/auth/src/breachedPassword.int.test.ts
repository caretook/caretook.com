import type { Auth } from "./auth";
import type { BreachCheck } from "./breachedPassword";

import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountSchema, getDb, sessionSchema, userSchema } from "@caretook/data";
import { createUser } from "../../data/test/fixtures";
import { createAuth } from "./auth";
import { defaultBreachCheck, isBreached } from "./breachedPassword";

// The breached-password check on `/change-password` and `/reset-password`,
// against Better Auth itself. Each test makes its own account.

const PASSWORD = "correct horse battery staple";
const BREACHED = "a leaked fictional passphrase";
const CLEAN = "a brand new fictional passphrase";

const SHA1 = createHash("sha1").update(BREACHED).digest("hex").toUpperCase();

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const breached: BreachCheck = (password) => Promise.resolve(password === BREACHED);

/** An error that says too much: none of it may be logged. */
const failing: BreachCheck = (password) => Promise.reject(new Error(`${password} ${SHA1}`));

/**
 * Never answers. Time passes the check's 3 s as soon as its timer is set, on
 * fake timers kept to that moment so the database's own are never faked.
 */
const silent: BreachCheck = () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  queueMicrotask(() => {
    vi.advanceTimersByTime(3_000);
    vi.useRealTimers();
  });
  return new Promise(() => {});
};

const LOG_METHODS = ["debug", "error", "info", "log", "warn"] as const;

/** Everything logged from here on, a line per call. */
const logged = () => {
  const lines: string[] = [];
  for (const method of LOG_METHODS) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(args.map((arg) => (arg instanceof Error ? String(arg.stack) : String(arg))).join(" "));
    });
  }
  return lines;
};

const expectOneSafeLine = (lines: string[]) => {
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("breached-password check");
  for (const secret of [BREACHED, SHA1, SHA1.slice(0, 5)]) {
    expect(lines[0]?.toUpperCase()).not.toContain(secret.toUpperCase());
  }
};

const cookieHeaders = (res: Response) =>
  new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

/** An account with a password, signed in on two devices and holding a reset token. */
const setUp = async (auth: Auth) => {
  const { user } = await createUser("breached-password");
  await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    });
  const signIn = async (password: string) =>
    auth.api.signInEmail({ body: { email: user.email, password }, asResponse: true });
  const caller = cookieHeaders(await signIn(PASSWORD));
  await signIn(PASSWORD);

  const token = randomUUID();
  const { internalAdapter } = await auth.$context;
  await internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: user.id,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  // Over HTTP: called in process, Better Auth throws a before hook's refusal
  // rather than answering with it.
  const post = (path: string, body: object, headers = new Headers()) => {
    headers.set("content-type", "application/json");
    return auth.handler(
      new Request(`http://localhost:5173/api/auth${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
  };
  const ways = {
    change: (newPassword: string) =>
      post("/change-password", { currentPassword: PASSWORD, newPassword }, new Headers(caller)),
    reset: (newPassword: string) => post("/reset-password", { newPassword, token }),
  };
  return {
    ...ways,
    signInStatus: async (password: string) => (await signIn(password)).status,
    sessions: async () =>
      (
        await getDb()
          .select({ token: sessionSchema.token })
          .from(sessionSchema)
          .where(eq(sessionSchema.userId, user.id))
      )
        .map((row) => row.token)
        .sort(),
    passwordHash: async () =>
      (await getDb().select().from(accountSchema).where(eq(accountSchema.userId, user.id)))[0]?.password,
  };
};

describe.each(["change", "reset"] as const)("a password %s", (way) => {
  it("refuses a breached password and changes nothing; another one then works", async () => {
    const account = await setUp(createAuth({ breachCheck: breached }));
    const before = { sessions: await account.sessions(), hash: await account.passwordHash() };
    expect(before.sessions).toHaveLength(2);

    const lines = logged();
    const res = await account[way](BREACHED);
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ code: "PASSWORD_COMPROMISED" });
    expect(text).not.toContain(BREACHED);
    expect(lines).toEqual([]);
    vi.restoreAllMocks();

    expect(await account.sessions()).toEqual(before.sessions);
    expect(await account.passwordHash()).toBe(before.hash);

    // The caller's session or the reset token still works.
    expect((await account[way](CLEAN)).status).toBe(200);
    const left = await account.sessions();
    expect(left).toHaveLength(way === "change" ? 1 : 0);
    for (const token of before.sessions) expect(left).not.toContain(token);
    expect(await account.signInStatus(CLEAN)).toBe(200);
    expect(await account.signInStatus(PASSWORD)).toBe(401);
  }, 20_000);

  it.each([
    ["throws", failing],
    ["never answers", silent],
  ])(
    "allows the password when the check %s, with one log line",
    async (_, check) => {
      const account = await setUp(createAuth({ breachCheck: check }));
      const lines = logged();
      expect((await account[way](BREACHED)).status).toBe(200);
      expectOneSafeLine(lines);
      vi.restoreAllMocks();
      expect(await account.signInStatus(BREACHED)).toBe(200);
    },
    20_000,
  );

  it.each([
    ["too short", "elevenchars", "PASSWORD_TOO_SHORT"],
    ["too long", "x".repeat(129), "PASSWORD_TOO_LONG"],
  ])(
    "never checks a password that is %s",
    async (_, password, code) => {
      const check = vi.fn<BreachCheck>(() => Promise.resolve(true));
      const account = await setUp(createAuth({ breachCheck: check }));
      logged();
      const res = await account[way](password);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code });
      expect(check).not.toHaveBeenCalled();
    },
    20_000,
  );

  it("checks a password of exactly 12 characters", async () => {
    const check = vi.fn<BreachCheck>(() => Promise.resolve(true));
    const account = await setUp(createAuth({ breachCheck: check }));
    expect((await account[way]("twelve chars")).status).toBe(400);
    expect(check).toHaveBeenCalledExactlyOnceWith("twelve chars");
  }, 20_000);
});

describe("other paths", () => {
  it("never checks a sign-in", async () => {
    const check = vi.fn<BreachCheck>(() => Promise.resolve(true));
    const account = await setUp(createAuth({ breachCheck: check }));
    expect(await account.signInStatus(PASSWORD)).toBe(200);
    expect(check).not.toHaveBeenCalled();
  }, 20_000);
});

describe("isBreached", () => {
  it.each([true, false])("gives the check's answer (%s) and clears its timer", async (answer) => {
    vi.useFakeTimers();
    const lines = logged();
    expect(await isBreached(() => Promise.resolve(answer), BREACHED)).toBe(answer);
    expect(vi.getTimerCount()).toBe(0);
    expect(lines).toEqual([]);
  });

  it("clears its timer when the check fails, and survives one that throws at once", async () => {
    vi.useFakeTimers();
    const lines = logged();
    expect(await isBreached(failing, BREACHED)).toBe(false);
    expectOneSafeLine(lines);
    const throwing: BreachCheck = (password) => {
      throw new Error(password);
    };
    expect(await isBreached(throwing, BREACHED)).toBe(false);
    expectOneSafeLine(lines.slice(1));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits 3 s and no more; a late failure is dropped", async () => {
    vi.useFakeTimers();
    const lines = logged();
    let fail: (error: Error) => void = () => {};
    const late: BreachCheck = () => new Promise((_, reject) => (fail = reject));
    const settled = vi.fn();
    const result = isBreached(late, BREACHED).then(settled);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await result;
    expect(settled).toHaveBeenCalledWith(false);
    // Vitest fails the run on an unhandled rejection.
    fail(new Error(BREACHED));
    await vi.advanceTimersByTimeAsync(0);
    expectOneSafeLine(lines);
  });
});

describe("defaultBreachCheck", () => {
  const PRODUCTION = { NODE_ENV: "production", APP_URL: "https://app.example.com" };
  const CHECK_BUILD = { NODE_ENV: "production", VITE_CHECK_BUILD: "1", APP_URL: "http://localhost:6673" };
  const stubFetch = (answer: () => Promise<Response>) => {
    const fetchMock = vi.fn<(url: unknown, init?: unknown) => Promise<Response>>(answer);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it.each([
    ["under this run's own environment", undefined],
    ["with NODE_ENV=test", { NODE_ENV: "test" }],
    ["with NODE_ENV=development", { NODE_ENV: "development" }],
    ["in a check build", CHECK_BUILD],
  ])("never calls the network %s", async (_, env) => {
    const fetchMock = stubFetch(() => Promise.resolve(new Response(`${SHA1.slice(5)}:7`)));
    expect(await defaultBreachCheck(env as NodeJS.ProcessEnv | undefined)(BREACHED)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks Have I Been Pwned in production, sending only the hash's first five characters", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(new Response(`${SHA1.slice(5)}:7`)));
    const check = defaultBreachCheck(PRODUCTION);
    expect(await isBreached(check, BREACHED)).toBe(true);
    expect(await isBreached(check, CLEAN)).toBe(false);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      `https://api.pwnedpasswords.com/range/${SHA1.slice(0, 5)}`,
    );
    expect(JSON.stringify(fetchMock.mock.calls[0])).not.toContain(SHA1.slice(5));
  });

  it.each([
    ["can't be reached", () => Promise.reject(new TypeError(`fetch failed ${SHA1}`))],
    ["answers with an error", () => Promise.resolve(new Response("down", { status: 503 }))],
    ["answers nonsense", () => Promise.resolve(new Response(`${SHA1.slice(5)}:many`))],
  ])("allows the password when the service %s", async (_, answer) => {
    stubFetch(answer);
    const lines = logged();
    expect(await isBreached(defaultBreachCheck(PRODUCTION), BREACHED)).toBe(false);
    expectOneSafeLine(lines);
  });
});
