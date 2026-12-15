import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  accountSchema,
  careGroupService,
  connectorGrantService,
  getDb,
  oauthClientSchema,
  sessionSchema,
  userSchema,
} from "@caretook/data";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { getAuth } from ".";

// `/change-password`, against Better Auth 1.7.25 itself: it always ends
// every other session (whatever `revokeOtherSessions` the request sent) and
// every assistant's connection, and the caller carries on in a new session.
// Each test makes its own account.

const PASSWORD = "correct horse battery staple";
const NEW_PASSWORD = "a brand new fictional passphrase";
const REDIRECT = "https://assistant.example.com/oauth/callback";

/** The request headers a browser would send after `res` (its cookies). */
const cookieHeaders = (res: Response) =>
  new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

const signIn = (email: string, password = PASSWORD) =>
  getAuth().api.signInEmail({ body: { email, password }, asResponse: true });

const signedIn = async (email: string) => {
  const res = await signIn(email);
  expect(res.status).toBe(200);
  return cookieHeaders(res);
};

/** The session's token, read live (never the cookie cache); null once it's gone. */
const liveToken = async (headers: Headers) =>
  (await getAuth().api.getSession({ headers, query: { disableCookieCache: true } }))?.session.token ?? null;

const sessionRow = async (token: string) =>
  (await getDb().select().from(sessionSchema).where(eq(sessionSchema.token, token)))[0] ?? null;

/**
 * A verified account with a password, signed in on two devices, whose
 * assistant is connected to its group.
 */
const setUp = async () => {
  const login = await createUser("change-password");
  await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, login.user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: login.user.id,
      providerId: "credential",
      accountId: login.user.id,
      password: await hashPassword(PASSWORD),
    });
  const { group } = await createGroup(login);
  ok(
    await careGroupService.update(login.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const clientId = `client-${randomUUID()}`;
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Assistant",
      redirectUris: [REDIRECT],
      tokenEndpointAuthMethod: "none",
      scopes: ["group:read", "group:write", "offline_access"],
    });
  ok(
    await connectorGrantService.grant(login.ctx, {
      clientId,
      groupId: group.id,
      scope: "read",
      redirectUri: REDIRECT,
    }),
  );

  const email = login.user.email;
  const caller = await signedIn(email);
  const other = await signedIn(email);
  const callerToken = await liveToken(caller);
  const otherToken = await liveToken(other);
  if (!callerToken || !otherToken) throw new Error("Fixture failed: no sessions");
  return { ...login, email, caller, other, callerToken, otherToken };
};

const grants = async (ctx: Awaited<ReturnType<typeof setUp>>["ctx"]) =>
  ok(await connectorGrantService.listMine(ctx)).length;

const changePassword = (headers: Headers, currentPassword: string) =>
  getAuth().api.changePassword({
    headers,
    body: { currentPassword, newPassword: NEW_PASSWORD, revokeOtherSessions: false },
    asResponse: true,
  });

describe("changing the password", () => {
  it("ends every other session and assistant, even when asked not to; the caller goes on in a new session", async () => {
    const a = await setUp();
    expect(await grants(a.ctx)).toBe(1);

    const res = await changePassword(a.caller, PASSWORD);
    expect(res.status).toBe(200);

    // The other device's row is gone, and a live read refuses it.
    expect(await sessionRow(a.otherToken)).toBeNull();
    expect(await liveToken(a.other)).toBeNull();
    // The caller's old session went too: Better Auth replaced it.
    expect(await sessionRow(a.callerToken)).toBeNull();

    expect(await grants(a.ctx)).toBe(0);

    const next = cookieHeaders(res);
    const nextToken = await liveToken(next);
    expect(nextToken).toBeTruthy();
    expect(nextToken).not.toBe(a.callerToken);
    expect(((await res.json()) as { token: string | null }).token).toBe(nextToken);

    expect((await signIn(a.email, NEW_PASSWORD)).status).toBe(200);
    expect((await signIn(a.email, PASSWORD)).status).toBe(401);
  }, 20_000);

  it("with a wrong current password changes nothing", async () => {
    const a = await setUp();

    const res = await changePassword(a.caller, "not the fictional password");
    expect(res.status).toBe(400);

    expect(await sessionRow(a.callerToken)).not.toBeNull();
    expect(await sessionRow(a.otherToken)).not.toBeNull();
    expect(await liveToken(a.caller)).toBe(a.callerToken);
    expect(await liveToken(a.other)).toBe(a.otherToken);
    expect(await grants(a.ctx)).toBe(1);

    expect((await signIn(a.email, PASSWORD)).status).toBe(200);
    expect((await signIn(a.email, NEW_PASSWORD)).status).toBe(401);
  }, 20_000);
});
