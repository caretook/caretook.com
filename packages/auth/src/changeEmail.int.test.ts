import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  accountSchema,
  emailSuppressionSchema,
  getDb,
  notificationOutboxSchema,
  SYSTEM_USER,
  userSchema,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { createAuth, createAuthLimits, getAuth } from ".";
import { changeTokenOf } from "./emailChange";
import { addressKey } from "./limits";

// `/change-email`, against Better Auth 1.7.25 itself: the current inbox
// approves, the new one confirms, and no answer says whether an address has
// an account. Each test makes its own accounts.

const PASSWORD = "correct horse battery staple";
const HOUR_SECONDS = 60 * 60;

// The emails are queued in the background: collected, so a test can wait for them.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const settle = async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
};

/** The address-change emails queued to `to`, oldest first. */
const queuedTo = async (to: string) => {
  await settle();
  const rows = await getDb()
    .select({ name: notificationOutboxSchema.name })
    .from(notificationOutboxSchema)
    .where(eq(notificationOutboxSchema.recipient, to));
  return rows.map((row) => row.name).filter((name) => /email/i.test(name));
};

const linkToken = async (to: string, name: string) => {
  await settle();
  const [mail] = sharedMemorySender().sent.filter((m) => m.to === to && m.name === name);
  const link = mail?.text.match(/https?:\/\/\S+\/verify-email\?\S+/)?.[0];
  if (!link) throw new Error(`No ${name} link sent`);
  return new URL(link).searchParams.get("token") ?? "";
};

const unique = () => randomUUID().replaceAll("-", "").slice(0, 12);
const freeEmail = () => `new-${unique()}@example.com`;

/** A verified account with a password, at `email`. */
const createAccount = async (email = `change-email-${unique()}@example.com`) => {
  const { user } = await createUser("change-email");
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

/** An account and its signed-in headers. */
const signedIn = async (email?: string) => {
  const account = await createAccount(email);
  const res = await getAuth().api.signInEmail({
    body: { email: account.email, password: PASSWORD },
    asResponse: true,
  });
  expect(res.status).toBe(200);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]);
  return { ...account, headers: new Headers({ cookie: cookie.join("; ") }) };
};

const changeEmail = async (headers: Headers, newEmail: string, auth = getAuth()) => {
  const res = await auth.api.changeEmail({ headers, body: { newEmail }, asResponse: true });
  return { status: res.status, body: await res.text() };
};

const ACCEPTED = { status: 200, body: JSON.stringify({ status: true }) };

const verify = (token: string, headers?: Headers) =>
  getAuth().api.verifyEmail({ query: { token }, ...(headers ? { headers } : {}), asResponse: true });

const emailOf = async (id: string) =>
  (await getDb().select({ email: userSchema.email }).from(userSchema).where(eq(userSchema.id, id)))[0]?.email;

const disable = (id: string) =>
  getDb().update(userSchema).set({ disabledAt: new Date().toISOString() }).where(eq(userSchema.id, id));

const lifetimeOf = (token: string) => {
  const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as {
    iat: number;
    exp: number;
  };
  return payload.exp - payload.iat;
};

describe("asking for a new address", () => {
  it("emails the current address one approval link, good for an hour, and changes nothing", async () => {
    const a = await signedIn();
    const to = freeEmail();

    expect(await changeEmail(a.headers, to)).toEqual(ACCEPTED);

    expect(await queuedTo(a.email)).toEqual(["approveEmailChange"]);
    expect(await queuedTo(to)).toEqual([]);
    expect(await emailOf(a.id)).toBe(a.email);
    const token = await linkToken(a.email, "approveEmailChange");
    expect(changeTokenOf(token)).toEqual({
      email: a.email,
      updateTo: to,
      requestType: "change-email-confirmation",
      userId: a.id,
    });
    expect(lifetimeOf(token)).toBe(HOUR_SECONDS);
  });

  it("answers the same for another account's address or alias, and queues nothing", async () => {
    const a = await signedIn();
    const exact = await createAccount();
    const name = `robin${unique()}`;
    const aliased = await createAccount(`${name}@gmail.com`);
    const aliases = [`r.obin${name.slice(5)}@gmail.com`, `${name}+care@googlemail.com`];

    for (const taken of [exact.email, exact.email.toUpperCase(), ...aliases]) {
      expect(await changeEmail(a.headers, taken)).toEqual(ACCEPTED);
    }

    expect(await queuedTo(a.email)).toEqual([]);
    for (const to of [exact.email, aliased.email, ...aliases]) expect(await queuedTo(to)).toEqual([]);
  });

  it("lets a member move to their own alias", async () => {
    const name = `sam${unique()}`;
    const a = await signedIn(`${name}@gmail.com`);

    expect(await changeEmail(a.headers, `s.am${name.slice(3)}@gmail.com`)).toEqual(ACCEPTED);

    expect(await queuedTo(a.email)).toEqual(["approveEmailChange"]);
  });

  it("with no session, refuses a taken and a free address alike", async () => {
    const taken = await createAccount();

    const forTaken = await changeEmail(new Headers(), taken.email);
    const forFree = await changeEmail(new Headers(), freeEmail());

    expect(forTaken.status).toBe(401);
    expect(forFree).toEqual(forTaken);
    expect(await queuedTo(taken.email)).toEqual([]);
  });

  it("answers the same for an address too long to send to, and queues nothing", async () => {
    const a = await signedIn();
    const label = "a".repeat(60);
    const long = `robin@${[label, label, label, label, label].join(".")}.example.com`;

    expect(await changeEmail(a.headers, long)).toEqual(ACCEPTED);

    expect(await queuedTo(a.email)).toEqual([]);
  });

  it("past the current address's limit, answers the same and queues nothing", async () => {
    const limited = createAuth({
      limits: createAuthLimits({ enabled: true, limits: { verificationEmail: 1 } }),
    });
    const a = await signedIn();

    expect(await changeEmail(a.headers, freeEmail(), limited)).toEqual(ACCEPTED);
    expect(await queuedTo(a.email)).toEqual(["approveEmailChange"]);
    expect(await changeEmail(a.headers, freeEmail(), limited)).toEqual(ACCEPTED);
    expect(await queuedTo(a.email)).toEqual(["approveEmailChange"]);
  });

  it("sends nothing for an account disabled meanwhile", async () => {
    const a = await signedIn();
    await disable(a.id);

    await changeEmail(a.headers, freeEmail());

    expect(await queuedTo(a.email)).toEqual([]);
  });

  it("answers an unverified account the same, and sends the new address nothing", async () => {
    const a = await signedIn();
    const to = freeEmail();
    // The sender counts each address it's asked to email, before any refusal:
    // a hit on the new one shows Better Auth skipped the approval.
    const asked: string[] = [];
    const auth = createAuth({
      limits: {
        hit: (name, key) => {
          if (name === "verificationEmail") asked.push(key);
          return Promise.resolve(true);
        },
      },
    });
    await getDb().update(userSchema).set({ emailVerified: false }).where(eq(userSchema.id, a.id));

    expect(await changeEmail(a.headers, to, auth)).toEqual(ACCEPTED);

    expect(await queuedTo(to)).toEqual([]);
    expect(await queuedTo(a.email)).toEqual([]);
    expect(asked).toEqual([addressKey(to)]);
    expect(await emailOf(a.id)).toBe(a.email);
  });
});

describe("approving and confirming", () => {
  it("emails the new address one link good for an hour, and only that one changes the address", async () => {
    const a = await signedIn();
    const to = freeEmail();
    await changeEmail(a.headers, to);

    const approved = await verify(await linkToken(a.email, "approveEmailChange"), a.headers);
    expect(approved.status).toBe(200);
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
    expect(await emailOf(a.id)).toBe(a.email);

    const token = await linkToken(to, "confirmNewEmail");
    expect(lifetimeOf(token)).toBe(HOUR_SECONDS);
    const confirmed = await verify(token, a.headers);
    expect(confirmed.status).toBe(200);
    expect(await emailOf(a.id)).toBe(to);
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
  });

  it("confirming, not approving, blanks the old address's cleared suppressions and nothing else", async () => {
    const a = await signedIn();
    const to = freeEmail();
    const cleared = { clearedAt: "2026-11-21T12:00:00.000Z", clearedBy: randomUUID(), clearReason: "Fixed" };
    const row = (address: string, set: Partial<typeof cleared> = {}) => ({
      address,
      reason: "bounce" as const,
      eventId: `msg_${randomUUID()}`,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
      ...set,
    });
    const made = await getDb()
      .insert(emailSuppressionSchema)
      .values([row(a.email, cleared), row(a.email), row(to, cleared), row(freeEmail(), cleared)])
      .returning();
    const ids = made.map(({ id }) => id);
    const rows = async () => {
      const found = await getDb()
        .select()
        .from(emailSuppressionSchema)
        .where(inArray(emailSuppressionSchema.id, ids));
      return ids.map((id) => found.find((r) => r.id === id));
    };

    await changeEmail(a.headers, to);
    await verify(await linkToken(a.email, "approveEmailChange"), a.headers);
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
    expect(await rows()).toEqual(made);

    await verify(await linkToken(to, "confirmNewEmail"), a.headers);
    expect(await emailOf(a.id)).toBe(to);
    const [old, ...others] = made;
    expect(await rows()).toEqual([
      { ...old, address: "", clearReason: null, updatedAt: expect.any(String) as string },
      ...others,
    ]);
  });

  it("an approval past the new address's limit emails it nothing", async () => {
    const limited = createAuth({
      limits: createAuthLimits({ enabled: true, limits: { verificationEmail: 1 } }),
    });
    const a = await signedIn();
    const to = freeEmail();
    await changeEmail(a.headers, to);
    const token = await linkToken(a.email, "approveEmailChange");

    await limited.api.verifyEmail({ query: { token } });
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
    await limited.api.verifyEmail({ query: { token } });
    expect(await queuedTo(to)).toEqual(["confirmNewEmail"]);
  });

  it("an account disabled since it asked sends the new address nothing", async () => {
    const a = await signedIn();
    const to = freeEmail();
    await changeEmail(a.headers, to);
    const token = await linkToken(a.email, "approveEmailChange");
    await disable(a.id);

    await verify(token);

    expect(await queuedTo(to)).toEqual([]);
  });
});

describe("changeTokenOf", () => {
  const tokenOf = (payload: unknown) =>
    `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;

  it("is null for anything but an address change's token", () => {
    for (const token of ["", "not-a-token", "a.b.c", tokenOf(null), tokenOf("text")]) {
      expect(changeTokenOf(token)).toBeNull();
    }
    expect(changeTokenOf(tokenOf({ email: "robin@example.com", userId: "1" }))).toBeNull();
  });
});
