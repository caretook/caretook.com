import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountSchema, getDb, notificationOutboxSchema, sessionSchema, userSchema } from "@caretook/data";
import { setBackgroundRunner } from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { createAuth, createAuthLimits, getAuth } from ".";

// Better Auth calls that name their user (`x-caretook-user`), over HTTP as a
// browser sends them: one still showing someone never acts on the account
// signed in since. Each test makes its own accounts.

const PASSWORD = "correct horse battery staple";
const ORIGIN = "http://localhost:5173";

// The emails are queued in the background: collected, so a test can wait for them.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const unique = () => randomUUID().replaceAll("-", "").slice(0, 12);

/** A verified account, and a way to sign in to it: each sign-in's cookies, bearer token and session. */
const createAccount = async () => {
  const { user } = await createUser("named-user");
  const email = `named-user-${unique()}@example.com`;
  await getDb().update(userSchema).set({ email, emailVerified: true }).where(eq(userSchema.id, user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    });
  const signIn = async () => {
    const res = await getAuth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    return {
      cookie: res.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; "),
      bearer: res.headers.get("set-auth-token") ?? "",
      token,
    };
  };
  return { id: user.id, email, signIn };
};

type Call = { cookie?: string; bearer?: string; named?: string; body?: object; auth?: typeof getAuth };

const call = async (path: string, { cookie, bearer, named, body, auth = getAuth }: Call) => {
  const res = await auth().handler(
    new Request(`${process.env.BETTER_AUTH_URL ?? ORIGIN}/api/auth${path}`, {
      method: path === "/list-sessions" ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
        origin: process.env.BETTER_AUTH_URL ?? ORIGIN,
        ...(cookie ? { cookie } : {}),
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        ...(named ? { "x-caretook-user": named } : {}),
      },
      ...(path === "/list-sessions" ? {} : { body: JSON.stringify(body ?? {}) }),
    }),
  );
  return { status: res.status, body: await res.text(), cookies: res.headers.getSetCookie() };
};

const sessionsOf = async (userId: string) =>
  (await getDb().select().from(sessionSchema).where(eq(sessionSchema.userId, userId))).map((s) => s.token);

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return getDb().select().from(notificationOutboxSchema).where(eq(notificationOutboxSchema.recipient, to));
};

const endSession = (token: string) => getDb().delete(sessionSchema).where(eq(sessionSchema.token, token));

describe("a call that names someone else than its session's user", () => {
  it("changes no email", async () => {
    const [shown, now] = [await createAccount(), await createAccount()];
    const { cookie } = await now.signIn();
    const body = { newEmail: `new-${unique()}@example.com` };

    const refused = await call("/change-email", { cookie, named: shown.id, body });

    expect(refused.status).toBe(401);
    expect(await mailTo(now.email)).toEqual([]);
  });

  it("lists no sessions, and ends none", async () => {
    const [shown, now] = [await createAccount(), await createAccount()];
    const { cookie, token } = await now.signIn();
    const other = await now.signIn();
    const stale = { cookie, named: shown.id };

    const answers = [
      await call("/list-sessions", stale),
      await call("/revoke-session", { ...stale, body: { token: other.token } }),
      await call("/revoke-other-sessions", stale),
      await call("/sign-out", stale),
    ];

    expect(answers.map((a) => a.status)).toEqual([401, 401, 401, 401]);
    expect(answers[0]?.body).not.toContain(other.token);
    // Their cookies stay too.
    expect(answers.flatMap((a) => a.cookies)).toEqual([]);
    expect((await sessionsOf(now.id)).sort()).toEqual([token, other.token].sort());
  });

  it("tries no two-factor code: the answer isn't a code's", async () => {
    const [shown, now] = [await createAccount(), await createAccount()];
    const { cookie } = await now.signIn();
    const code = { code: "246810" };
    const refused = await call("/two-factor/verify-totp", { cookie, named: shown.id, body: code });
    const theirs = await call("/two-factor/verify-totp", { cookie, named: now.id, body: code });
    expect(refused).toMatchObject({ status: 401, body: expect.stringContaining("UNAUTHORIZED") as string });
    expect(theirs.body).not.toContain("UNAUTHORIZED");
  });

  it("is refused under a bearer session too", async () => {
    const [shown, now] = [await createAccount(), await createAccount()];
    const { bearer, token } = await now.signIn();
    expect(bearer).not.toBe("");
    expect((await call("/sign-out", { bearer, named: shown.id })).status).toBe(401);
    expect(await sessionsOf(now.id)).toEqual([token]);
    expect((await call("/sign-out", { bearer, named: now.id })).status).toBe(200);
    expect(await sessionsOf(now.id)).toEqual([]);
  });

  it("counts toward the session's limit", async () => {
    const [shown, now] = [await createAccount(), await createAccount()];
    const { cookie } = await now.signIn();
    const limited = createAuth({ limits: createAuthLimits({ enabled: true, limits: { session: 1 } }) });
    const stale = { cookie, named: shown.id, auth: () => limited };
    expect((await call("/list-sessions", stale)).status).toBe(401);
    expect((await call("/list-sessions", stale)).status).toBe(429);
  });
});

describe("the name never grants", () => {
  it("is nobody's access without a session, or with one that ended (the cookie's cached copy aside)", async () => {
    const shown = await createAccount();
    const { cookie, token } = await shown.signIn();
    const body = { code: "246810" };
    expect((await call("/list-sessions", { named: shown.id })).status).toBe(401);
    expect((await call("/two-factor/verify-totp", { named: shown.id, body })).body).toContain("UNAUTHORIZED");
    await endSession(token);
    expect((await call("/list-sessions", { cookie, named: shown.id })).status).toBe(401);
    const change = { newEmail: `new-${unique()}@example.com` };
    expect((await call("/change-email", { cookie, named: shown.id, body: change })).status).toBe(401);
    expect(await mailTo(shown.email)).toEqual([]);
  });

  it("a sign-out with no session left still clears the cookies", async () => {
    const shown = await createAccount();
    const { cookie, token } = await shown.signIn();
    await endSession(token);
    const done = await call("/sign-out", { cookie, named: shown.id });
    expect(done.status).toBe(200);
    expect(done.cookies.some((c) => c.includes("session_token=;"))).toBe(true);
  });
});

describe("the session's own user, named or not", () => {
  it.each(["named", "unnamed"])(
    "%s: lists, ends others, asks for an email change and signs out",
    async (how) => {
      const account = await createAccount();
      const { cookie, token } = await account.signIn();
      const other = await account.signIn();
      const own = { cookie, ...(how === "named" ? { named: account.id } : {}) };

      expect((await call("/list-sessions", own)).body).toContain(other.token);
      const body = { newEmail: `new-${unique()}@example.com` };
      expect((await call("/change-email", { ...own, body })).status).toBe(200);
      expect(await mailTo(account.email)).toHaveLength(1);
      expect((await call("/revoke-session", { ...own, body: { token: other.token } })).status).toBe(200);
      expect(await sessionsOf(account.id)).toEqual([token]);
      await account.signIn();
      expect((await call("/revoke-other-sessions", own)).status).toBe(200);
      expect(await sessionsOf(account.id)).toEqual([token]);
      expect((await call("/sign-out", own)).status).toBe(200);
      expect(await sessionsOf(account.id)).toEqual([]);
    },
  );
});

describe("a call naming nobody", () => {
  const NOBODY = "nobody";
  const signIn = (email: string, how: Omit<Call, "body"> = {}) =>
    call("/sign-in/email", { named: NOBODY, ...how, body: { email, password: PASSWORD } });

  it.each(["cookie", "bearer"] as const)(
    "a sign-in under a %s session is refused and replaces nothing",
    async (by) => {
      const [made, now] = [await createAccount(), await createAccount()];
      const session = await now.signIn();
      const refused = await signIn(made.email, { [by]: session[by] });
      expect(refused).toMatchObject({ status: 401, cookies: [] });
      // Not a wrong password's answer: the page tells the two apart.
      expect(JSON.parse(refused.body)).toMatchObject({ code: "UNAUTHORIZED" });
      expect(await sessionsOf(made.id)).toEqual([]);
      expect(await sessionsOf(now.id)).toEqual([session.token]);
    },
  );

  it("is refused under the account's own session too", async () => {
    const account = await createAccount();
    const { cookie, token } = await account.signIn();
    expect((await signIn(account.email, { cookie })).status).toBe(401);
    expect(await sessionsOf(account.id)).toEqual([token]);
  });

  it("with no session, signs in", async () => {
    const account = await createAccount();
    expect((await signIn(account.email)).status).toBe(200);
    expect(await sessionsOf(account.id)).toHaveLength(1);
  });

  it.each(["revoked", "expired"] as const)(
    "with a %s session's cookie, its cached copy included, signs in",
    async (how) => {
      const [made, before] = [await createAccount(), await createAccount()];
      const { cookie, token } = await before.signIn();
      expect(cookie).toContain("session_data=");
      if (how === "revoked") await endSession(token);
      else
        await getDb()
          .update(sessionSchema)
          .set({ expiresAt: new Date(Date.now() - 60_000) })
          .where(eq(sessionSchema.token, token));
      expect((await signIn(made.email, { cookie })).status).toBe(200);
      expect(await sessionsOf(made.id)).toHaveLength(1);
    },
  );

  it("grants nothing: a wrong password stays wrong, and no session is no session", async () => {
    const account = await createAccount();
    const wrong = await call("/sign-in/email", {
      named: NOBODY,
      body: { email: account.email, password: "not the password at all" },
    });
    expect(JSON.parse(wrong.body)).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
    expect((await call("/list-sessions", { named: NOBODY })).status).toBe(401);
    const { cookie, token } = await account.signIn();
    await endSession(token);
    expect((await call("/list-sessions", { named: NOBODY, cookie })).status).toBe(401);
  });

  it("a sign-out is refused under a session, and with none clears the cookies", async () => {
    const account = await createAccount();
    const { cookie, token } = await account.signIn();
    expect(await call("/sign-out", { cookie, named: NOBODY })).toMatchObject({ status: 401, cookies: [] });
    expect(await sessionsOf(account.id)).toEqual([token]);
    await endSession(token);
    const done = await call("/sign-out", { cookie, named: NOBODY });
    expect(done.status).toBe(200);
    expect(done.cookies.some((c) => c.includes("session_token=;"))).toBe(true);
  });
});
