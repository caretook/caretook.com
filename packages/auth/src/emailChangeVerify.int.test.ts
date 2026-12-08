import { randomUUID } from "node:crypto";
import { hashPassword, signJWT } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accountSchema, getDb, notificationOutboxSchema, sessionSchema, userSchema } from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { createAuth, getAuth } from ".";

// An address change's two links, every request through the handler as a
// browser sends it: a link for an address taken meanwhile, or for an account
// disabled meanwhile, reads as expired, and confirming isn't a sign-in. Each
// test makes its own accounts.

const ORIGIN = "http://localhost:5173";
const PASSWORD = "correct horse battery staple";
const EXPIRED = { status: 401, body: { code: "TOKEN_EXPIRED", message: "Token expired" } };

// The emails are queued in the background: collected, so a test can wait for them.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const settle = async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
};

const queuedTo = async (to: string) => {
  await settle();
  const rows = await getDb()
    .select({ name: notificationOutboxSchema.name })
    .from(notificationOutboxSchema)
    .where(eq(notificationOutboxSchema.recipient, to));
  return rows.map((row) => row.name);
};

const linkToken = async (to: string, name: string) => {
  await settle();
  const mail = sharedMemorySender().sent.find((m) => m.to === to && m.name === name);
  const link = mail?.text.match(/https?:\/\/\S+\/verify-email\?\S+/)?.[0];
  if (!link) throw new Error(`No ${name} link sent`);
  return new URL(link).searchParams.get("token") ?? "";
};

const unique = () => randomUUID().replaceAll("-", "").slice(0, 12);

/** A verified account with a password, at `email`. */
const createAccount = async (email = `confirm-${unique()}@example.com`) => {
  const { user } = await createUser("confirm-email");
  await getDb().update(userSchema).set({ email, emailVerified: true }).where(eq(userSchema.id, user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await hashPassword(PASSWORD),
    });
  return { id: user.id, email };
};

/** The cookies a response leaves on a device that had `cookies`. */
const cookiesAfter = (res: Response, cookies: ReadonlyMap<string, string> = new Map()) => {
  const next = new Map(cookies);
  for (const line of res.headers.getSetCookie()) {
    const pair = line.split(";")[0] ?? "";
    const name = pair.slice(0, pair.indexOf("="));
    const value = pair.slice(pair.indexOf("=") + 1);
    if (!value || /;\s*max-age=0/i.test(line)) next.delete(name);
    else next.set(name, value);
  }
  return next;
};

const headersOf = (cookies: ReadonlyMap<string, string>) =>
  new Headers({
    origin: ORIGIN,
    ...(cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
  });

const signedIn = async (email?: string) => {
  const account = await createAccount(email);
  const res = await getAuth().api.signInEmail({
    body: { email: account.email, password: PASSWORD },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  return { ...account, cookies: cookiesAfter(res) };
};

const verify = (query: Record<string, string>, cookies?: ReadonlyMap<string, string>, auth = getAuth()) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth/verify-email?${new URLSearchParams(query).toString()}`, {
      headers: headersOf(cookies ?? new Map()),
      redirect: "manual",
    }),
  );

const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as unknown });

/** A member who asked to move to `to`: the current inbox's link. */
const asked = async (to: string, email?: string) => {
  const a = await signedIn(email);
  await getAuth().api.changeEmail({ headers: headersOf(a.cookies), body: { newEmail: to } });
  return { ...a, approval: await linkToken(a.email, "approveEmailChange") };
};

/** The same, approved: the new inbox's link too. */
const approved = async (to: string, email?: string) => {
  const a = await asked(to, email);
  expect((await verify({ token: a.approval }, a.cookies)).status).toBe(200);
  return { ...a, confirmation: await linkToken(to, "confirmNewEmail") };
};

const emailOf = async (id: string) =>
  (await getDb().select({ email: userSchema.email }).from(userSchema).where(eq(userSchema.id, id)))[0]?.email;

const disable = (id: string) =>
  getDb().update(userSchema).set({ disabledAt: new Date().toISOString() }).where(eq(userSchema.id, id));

/** A free address, and the two ways another account can take its inbox. */
const inbox = () => {
  const name = `robin${unique()}`;
  const to = `${name}@gmail.com`;
  return { to, exactly: to, "by alias": `p.${name.slice(1)}+care@googlemail.com` };
};
const WAYS = ["exactly", "by alias"] as const;

describe("a link for an address taken meanwhile", () => {
  it.each(WAYS)("confirming one taken %s reads as expired and changes nothing", async (way) => {
    const { to, ...taken } = inbox();
    const a = await approved(to);
    const holder = await createAccount(taken[way]);

    expect(await answer(await verify({ token: a.confirmation }, a.cookies))).toEqual(EXPIRED);
    expect(await answer(await verify({ token: a.confirmation }))).toEqual(EXPIRED);

    expect(await emailOf(a.id)).toBe(a.email);
    expect(await emailOf(holder.id)).toBe(taken[way]);
  });

  it.each(WAYS)("approving one taken %s reads as expired and queues nothing", async (way) => {
    const { to, ...taken } = inbox();
    const a = await asked(to);
    await createAccount(taken[way]);

    expect(await answer(await verify({ token: a.approval }, a.cookies))).toEqual(EXPIRED);

    expect(await queuedTo(to)).toEqual([]);
  });

  it("goes back to the callbackURL with the error, only one we trust", async () => {
    const { to } = inbox();
    const a = await approved(to);
    await createAccount(to);
    const auth = createAuth({ originCheck: true });

    const res = await verify({ token: a.confirmation, callbackURL: "/app?from=mail" }, a.cookies, auth);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/app?from=mail&error=TOKEN_EXPIRED");

    const away = await verify(
      { token: a.confirmation, callbackURL: "https://elsewhere.example.com" },
      a.cookies,
      auth,
    );
    expect(away.status).toBe(403);
    expect(await emailOf(a.id)).toBe(a.email);
  });

  it("lets a member confirm their own alias", async () => {
    const { to, "by alias": alias } = inbox();
    const a = await approved(alias, to);

    expect((await verify({ token: a.confirmation }, a.cookies)).status).toBe(200);

    expect(await emailOf(a.id)).toBe(alias);
  });

  it("a token we didn't sign is invalid, whether or not its address has an account", async () => {
    const a = await createAccount();
    const taken = await createAccount();
    const answers = [];
    for (const updateTo of [taken.email, `free-${unique()}@example.com`]) {
      const payload = { email: a.email, updateTo, requestType: "change-email-verification", userId: a.id };
      answers.push(await answer(await verify({ token: await signJWT(payload, "not our secret") })));
    }

    expect(answers[0]).toMatchObject({ status: 401, body: { code: "INVALID_TOKEN" } });
    expect(answers[1]).toEqual(answers[0]);
  });
});

describe("a link for an account disabled meanwhile", () => {
  it("reads as expired, approving or confirming, and changes nothing", async () => {
    const { to } = inbox();
    const a = await approved(to);
    await disable(a.id);

    for (const token of [a.approval, a.confirmation]) {
      expect(await answer(await verify({ token }))).toEqual(EXPIRED);
      expect(await answer(await verify({ token }, a.cookies))).toEqual(EXPIRED);
    }

    expect(await emailOf(a.id)).toBe(a.email);
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
  });
});

describe("confirming with two-factor on", () => {
  const withTwoFactor = async (to: string) => {
    const a = await approved(to);
    await getDb().update(userSchema).set({ twoFactorEnabled: true }).where(eq(userSchema.id, a.id));
    return a;
  };

  const sessionOf = (cookies: ReadonlyMap<string, string>, disableCookieCache: boolean) =>
    getAuth().api.getSession({ headers: headersOf(cookies), query: { disableCookieCache } });

  const sessionIds = async (userId: string) =>
    (
      await getDb()
        .select({ id: sessionSchema.id })
        .from(sessionSchema)
        .where(eq(sessionSchema.userId, userId))
        .orderBy(sessionSchema.id)
    ).map((row) => row.id);

  // With the cookie cache's copy (as a browser has it) and without (read from the table).
  it.each([true, false])(
    "keeps the same session, with the new address on it (cached: %s)",
    async (cached) => {
      const { to } = inbox();
      const a = await withTwoFactor(to);
      const cookies = new Map([...a.cookies].filter(([name]) => cached || !name.includes("session_data")));
      expect(cookies.size).toBe(cached ? a.cookies.size : a.cookies.size - 1);
      const before = await sessionOf(cookies, true);
      expect(before?.user.email).toBe(a.email);

      const res = await verify({ token: a.confirmation }, cookies);
      const after = cookiesAfter(res, cookies);

      expect(await answer(res)).toMatchObject({
        status: 200,
        body: { status: true, user: { id: a.id, email: to } },
      });
      for (const disableCookieCache of [true, false]) {
        const session = await sessionOf(after, disableCookieCache);
        expect(session?.session.id).toBe(before?.session.id);
        expect(session?.user.email).toBe(to);
      }
      expect(await sessionIds(a.id)).toEqual([before?.session.id]);
    },
  );

  it("with no session, answers the new address and signs nobody in", async () => {
    const { to } = inbox();
    const a = await withTwoFactor(to);
    const before = await sessionIds(a.id);

    const res = await verify({ token: a.confirmation });

    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await answer(res)).toMatchObject({
      status: 200,
      body: { status: true, user: { id: a.id, email: to } },
    });
    expect(await sessionIds(a.id)).toEqual(before);
  });
});
