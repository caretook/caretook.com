import type { NewCareGroupInput } from "@caretook/data";

import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  accessCodeRedemptionSchema,
  accessCodeSchema,
  accessCodeService,
  accountSchema,
  appSettingModel,
  appSettingSchema,
  appSettingService,
  careGroupInviteSchema,
  careGroupInviteService,
  careGroupMemberSchema,
  emailKey,
  getDb,
  isError,
  notificationOutboxSchema,
  sessionSchema,
  SYSTEM_USER,
  userSchema,
  userService,
  verificationSchema,
  withTransaction,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createGroup, createUser, ok, system } from "../../data/test/fixtures";
import { createAuth, createAuthLimits, getAuth, getAuthUser, signUpWithTicket } from ".";
import { recordSignIn } from "./lastSignIn";

// Each test makes its own user and group, so tests never depend on each other.

const PASSWORD = "correct horse battery staple";

/** A user who can sign in with email + password, owning a fresh group. */
const createLogin = async ({ verified = true }: { verified?: boolean } = {}) => {
  const login = await createUser("auth");
  if (verified) {
    await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, login.user.id));
  }
  await getDb()
    .insert(accountSchema)
    .values({
      userId: login.user.id,
      providerId: "credential",
      accountId: login.user.id,
      password: await hashPassword(PASSWORD),
    });
  const { group } = await createGroup(login);
  return { ...login, email: login.user.email, group };
};

const signIn = (email: string, password = PASSWORD) =>
  getAuth().api.signInEmail({ body: { email, password }, asResponse: true });

/** The request headers a browser would send after `res` (its cookies). */
const cookieHeaders = (res: Response) =>
  new Headers({
    cookie: res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });

describe("signing in", () => {
  it("resolves a cookie session to the AuthUser services expect", async () => {
    const login = await createLogin();
    const res = await signIn(login.email);
    expect(res.status).toBe(200);

    expect(await getAuthUser(cookieHeaders(res))).toEqual({
      id: login.user.id,
      roleNames: ["member"],
      groupRoles: { [login.group.id]: "owner" },
      twoFactorEnabled: false,
      hasPasskey: false,
      passkeySignIn: false,
      sessionId: expect.any(String) as unknown,
    });
  });

  it("reads two-factor live from the account, even for a session already in use", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    const setTwoFactor = (twoFactorEnabled: boolean) =>
      getDb().update(userSchema).set({ twoFactorEnabled }).where(eq(userSchema.id, login.user.id));

    await setTwoFactor(true);
    expect(await getAuthUser(headers)).toEqual({
      id: login.user.id,
      roleNames: ["member"],
      groupRoles: { [login.group.id]: "owner" },
      twoFactorEnabled: true,
      hasPasskey: false,
      passkeySignIn: false,
      sessionId: expect.any(String) as unknown,
    });

    await setTwoFactor(false);
    expect(await getAuthUser(headers)).toMatchObject({ twoFactorEnabled: false });
  });

  it("accepts a bearer token, for the native app", async () => {
    const login = await createLogin();
    const res = await signIn(login.email);
    const token = res.headers.get("set-auth-token");
    expect(token).toBeTruthy();

    const authUser = await getAuthUser(new Headers({ authorization: `Bearer ${token}` }));
    expect(authUser).toMatchObject({ id: login.user.id });
  });

  it("refuses the raw stored token as a bearer: only the signed one works (B-330)", async () => {
    const login = await createLogin();
    const res = await signIn(login.email);
    const signed = res.headers.get("set-auth-token");
    const { token: raw } = (await res.json()) as { token: string };
    // The body's token is the session table's own column.
    const stored = await getDb().select().from(sessionSchema).where(eq(sessionSchema.token, raw));
    expect(stored).toHaveLength(1);
    expect(signed).not.toBe(raw);

    expect(await getAuthUser(new Headers({ authorization: `Bearer ${raw}` }))).toBeNull();
    expect(await getAuthUser(new Headers({ authorization: `Bearer ${raw}` }), { live: true })).toBeNull();
    expect(await getAuthUser(new Headers({ authorization: `Bearer ${signed}` }))).toMatchObject({
      id: login.user.id,
    });
  });

  it("rejects a wrong password and unknown emails alike", async () => {
    const login = await createLogin();
    const wrong = await signIn(login.email, "not the password at all");
    const unknown = await signIn("nobody@example.com");
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
  });

  it("returns null without a valid session", async () => {
    expect(await getAuthUser(new Headers())).toBeNull();
    expect(await getAuthUser(new Headers({ authorization: "Bearer forged" }))).toBeNull();
    expect(await getAuthUser(new Headers({ cookie: "better-auth.session_token=forged" }))).toBeNull();
  });

  it("ends the session on sign-out", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    await getAuth().api.signOut({ headers });
    // The session row is gone, so the old cookies (kept past sign-out; the
    // browser drops them) sign no one in, cookie cache or not (B-339).
    expect(await getAuthUser(headers, { live: true })).toBeNull();
    expect(await getAuthUser(headers)).toBeNull();
  });

  // B-3124: "last sign-in" outlasts signing out, which deletes the session.
  it("records the account's last sign-in, which signing out leaves", async () => {
    const login = await createLogin();
    const account = async () =>
      (
        await getDb()
          .select({ lastSignInAt: userSchema.lastSignInAt, updatedAt: userSchema.updatedAt })
          .from(userSchema)
          .where(eq(userSchema.id, login.user.id))
      )[0];
    const before = await account();
    expect(before?.lastSignInAt).toBeNull();
    const headers = cookieHeaders(await signIn(login.email));
    const [session] = await getDb()
      .select({ createdAt: sessionSchema.createdAt })
      .from(sessionSchema)
      .where(eq(sessionSchema.userId, login.user.id));
    const signedIn = await account();
    expect(new Date(signedIn?.lastSignInAt ?? 0).getTime()).toBe(session?.createdAt.getTime());
    // Nothing about the profile changed.
    expect(signedIn?.updatedAt).toBe(before?.updatedAt);

    await getAuth().api.signOut({ headers });
    expect(await account()).toEqual(signedIn);
  });

  it("keeps the later sign-in when an earlier one is recorded last", async () => {
    const login = await createLogin();
    const later = new Date("2042-05-10T12:00:00.000Z");
    await recordSignIn(login.user.id, later);
    await recordSignIn(login.user.id, new Date("2042-05-10T11:59:59.000Z"));
    const [row] = await getDb()
      .select({ lastSignInAt: userSchema.lastSignInAt })
      .from(userSchema)
      .where(eq(userSchema.id, login.user.id));
    expect(new Date(row?.lastSignInAt ?? 0).getTime()).toBe(later.getTime());
  });
});

describe("accounts", () => {
  it("refuses sign-up (accounts come from seeds this iteration)", async () => {
    const res = await getAuth().api.signUpEmail({
      body: { email: `new-${crypto.randomUUID()}@example.com`, password: PASSWORD, name: "New" },
      asResponse: true,
    });
    expect(res.ok).toBe(false);
  });

  it("never lets a request change the user's role", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));

    await getAuth()
      .api.updateUser({ headers, body: { name: "Renamed", role: "admin" } as never })
      .catch(() => undefined);

    const user = ok(await userService.getWholeById(system, login.user.id));
    expect(user?.role).toBe("member");
  });

  it("issues a short-lived JWT for the user", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    const { token } = await getAuth().api.getToken({ headers });

    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as {
      sub: string;
      role: string;
      exp: number;
      iat: number;
    };
    expect(payload).toMatchObject({ sub: login.user.id, role: "member" });
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });

  it("deleting a user removes their sessions and accounts", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    // The user owns a group; leaving it ownerless is an open question (AGENTS.md).
    const res = await userService.remove(system, { filter: { id: { type: "eq", value: login.user.id } } });
    expect(isError(res)).toBe(false);
    expect(await getAuthUser(headers)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Account emails
// ---------------------------------------------------------------------------

// Auth emails are queued in the background; collect that work so a test can
// wait for it instead of sleeping.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const settle = async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
};

/** Mail the memory sender delivered to `to`, oldest first (after the background work). */
const mailTo = async (to: string) => {
  await settle();
  return sharedMemorySender().sent.filter((m) => m.to === to);
};

/** The one message `name` sent to `to`. */
const lastMail = async (to: string, name: string) => {
  const mail = (await mailTo(to)).filter((m) => m.name === name);
  expect(mail).toHaveLength(1);
  return mail[0]!;
};

const linkIn = (text: string, path: string) => {
  const match = text.match(new RegExp(`https?://[^\\s]+${path.replaceAll("/", "\\/")}\\?[^\\s]+`));
  if (!match) throw new Error(`No ${path} link in: ${text}`);
  return new URL(match[0]);
};

const api = () => getAuth().api;

const userCount = async (email: string) =>
  (
    await getDb()
      .select()
      .from(userSchema)
      .where(eq(sql`lower(${userSchema.email})`, email.toLowerCase()))
  ).length;

const unknownEmail = () => `nobody-${crypto.randomUUID().slice(0, 8)}@example.com`;

describe("email verification", () => {
  it("refuses an unverified account's password sign-in and emails a link that verifies it", async () => {
    const login = await createLogin({ verified: false });
    const res = await signIn(login.email);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code?: string }).code).toBe("EMAIL_NOT_VERIFIED");

    const mail = await lastMail(login.email, "verifyEmail");
    const link = linkIn(mail.text, "/verify-email");
    expect(link.origin).toBe(process.env.APP_URL ?? "http://localhost:5173");
    // The outbox doesn't keep the link once it's sent.
    const [row] = await getDb()
      .select()
      .from(notificationOutboxSchema)
      .where(eq(notificationOutboxSchema.recipient, login.email));
    expect(row?.text).not.toContain(link.searchParams.get("token"));

    const verified = await api().verifyEmail({
      query: { token: link.searchParams.get("token") ?? "" },
      asResponse: true,
    });
    expect(verified.status).toBe(200);
    // It signs the user in, and the password works from now on.
    expect(await getAuthUser(cookieHeaders(verified))).toMatchObject({ id: login.user.id });
    const [user] = await getDb()
      .select({ lastSignInAt: userSchema.lastSignInAt })
      .from(userSchema)
      .where(eq(userSchema.id, login.user.id));
    expect(user?.lastSignInAt).not.toBeNull();
    expect((await signIn(login.email)).status).toBe(200);
  });

  it("answers a resend the same way for unknown, verified and unverified addresses", async () => {
    const unverified = await createLogin({ verified: false });
    const verified = await createLogin();
    const unknown = unknownEmail();
    for (const email of [unverified.email, verified.email, unknown]) {
      const res = await api().sendVerificationEmail({ body: { email }, asResponse: true });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: true });
    }
    expect((await mailTo(unverified.email)).map((m) => m.name)).toEqual(["verifyEmail"]);
    expect(await mailTo(verified.email)).toEqual([]);
    expect(await mailTo(unknown)).toEqual([]);
  });

  it("sends every resend, even two in one second (the token's iat is in seconds)", async () => {
    const login = await createLogin({ verified: false });
    for (let i = 0; i < 2; i++) {
      await api().sendVerificationEmail({ body: { email: login.email }, asResponse: true });
    }
    expect((await mailTo(login.email)).map((m) => m.name)).toEqual(["verifyEmail", "verifyEmail"]);
  });
});

describe("the sign-in email (link and code)", () => {
  const sendSignInEmail = (email: string, callbackURL?: string) =>
    api().signInMagicLink({
      body: { email, ...(callbackURL ? { callbackURL } : {}) },
      headers: new Headers(),
      asResponse: true,
    });
  const signInWithCode = (email: string, otp: string) =>
    api().signInEmailOTP({ body: { email, otp }, asResponse: true });
  /** The code sits on a line of its own in the plain text. */
  const codeIn = (text: string) => text.match(/^\s*(\d{6})\s*$/m)?.[1] ?? "";

  it("sends one email whose link signs an existing user in, once", async () => {
    const login = await createLogin();
    const res = await sendSignInEmail(login.email, "/app");
    expect(await res.json()).toEqual({ status: true });

    const mail = await lastMail(login.email, "signInEmail");
    expect((await mailTo(login.email)).map((m) => m.name)).toEqual(["signInEmail"]);
    expect(codeIn(mail.text)).toMatch(/^\d{6}$/);
    const link = linkIn(mail.text, "/sign-in-link");
    // The app's page, whose button goes on to the endpoint (B-3109).
    expect(link.searchParams.get("next")).toBe("/app");
    const token = link.searchParams.get("token") ?? "";
    const verified = await api().magicLinkVerify({
      query: { token },
      headers: new Headers(),
      asResponse: true,
    });
    expect(await getAuthUser(cookieHeaders(verified))).toMatchObject({ id: login.user.id });

    const again = await api().magicLinkVerify({
      query: { token, callbackURL: "/app", errorCallbackURL: "/sign-in" },
      headers: new Headers(),
      asResponse: true,
    });
    expect(again.headers.get("location")).toContain("error=INVALID_TOKEN");
  });

  it("writes the email in the language of the page that asked for it", async () => {
    const htmlLang = (html: string) => /<html[^>]*\slang="([\w-]+)"/.exec(html)?.[1];
    const askFrom = async (headers: Headers) => {
      const login = await createLogin();
      await api().signInMagicLink({ body: { email: login.email }, headers, asResponse: true });
      return htmlLang((await lastMail(login.email, "signInEmail")).html);
    };
    // The language cookie a Spanish page sets, then a browser that asks for Spanish.
    expect(await askFrom(new Headers({ cookie: "caretook:lang=es" }))).toBe("es");
    expect(await askFrom(new Headers({ "accept-language": "es-MX,es;q=0.9,en;q=0.5" }))).toBe("es");
    expect(await askFrom(new Headers({ "accept-language": "en-US,en;q=0.9" }))).toBe("en");
  });

  it("signs in with the same email's code, and refuses a wrong one", async () => {
    const login = await createLogin();
    await sendSignInEmail(login.email);
    const code = codeIn((await lastMail(login.email, "signInEmail")).text);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = code === "000000" ? "111111" : "000000";
    expect((await signInWithCode(login.email, wrong)).status).toBe(400);
    const res = await signInWithCode(login.email, code);
    expect(res.status).toBe(200);
    expect(await getAuthUser(cookieHeaders(res))).toMatchObject({ id: login.user.id });
  });

  it("stores the code hashed", async () => {
    const login = await createLogin();
    await sendSignInEmail(login.email);
    const code = codeIn((await lastMail(login.email, "signInEmail")).text);
    const rows = await getDb()
      .select()
      .from(verificationSchema)
      .where(eq(verificationSchema.identifier, `sign-in-otp-${login.email.toLowerCase()}`));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.value).not.toContain(code);
  });

  it("refuses an expired code", async () => {
    const login = await createLogin();
    await sendSignInEmail(login.email);
    const code = codeIn((await lastMail(login.email, "signInEmail")).text);
    await getDb()
      .update(verificationSchema)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verificationSchema.identifier, `sign-in-otp-${login.email.toLowerCase()}`));
    expect((await signInWithCode(login.email, code)).status).toBe(400);
  });

  it("says the same for an unknown email, sends nothing and creates no account", async () => {
    const email = unknownEmail();
    const res = await sendSignInEmail(email);
    expect(await res.json()).toEqual({ status: true });
    expect(await mailTo(email)).toEqual([]);
    expect((await signInWithCode(email, "123456")).status).toBe(400);
    expect(await userCount(email)).toBe(0);
  });

  it("verifies an unverified account that signs in with a code", async () => {
    const login = await createLogin({ verified: false });
    await sendSignInEmail(login.email);
    const code = codeIn((await lastMail(login.email, "signInEmail")).text);
    expect((await signInWithCode(login.email, code)).status).toBe(200);
    const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, login.user.id));
    expect(user?.emailVerified).toBe(true);
  });

  it.each(["/email-otp/request-password-reset", "/email-otp/send-verification-otp"])(
    "keeps the plugin's other code endpoints off (%s)",
    async (path) => {
      const res = await getAuth().handler(
        new Request(`http://localhost:5173/api/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:5173" },
          body: JSON.stringify({ email: "x@example.com", type: "sign-in" }),
        }),
      );
      expect(res.status).toBe(404);
    },
  );
});

describe("password reset", () => {
  it("sets a new password through the emailed link, which works once", async () => {
    const login = await createLogin();
    const res = await api().requestPasswordReset({
      body: { email: login.email, redirectTo: "/reset-password" },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    const token =
      linkIn((await lastMail(login.email, "resetPassword")).text, "/reset-password").searchParams.get(
        "token",
      ) ?? "";
    const newPassword = "a brand new passphrase";
    expect((await api().resetPassword({ body: { token, newPassword }, asResponse: true })).status).toBe(200);

    expect((await signIn(login.email)).status).toBe(401);
    expect((await signIn(login.email, newPassword)).status).toBe(200);
    expect(
      (
        await api().resetPassword({
          body: { token, newPassword: "yet another passphrase" },
          asResponse: true,
        })
      ).status,
    ).toBe(400);
  });

  it("says the same for an unknown email and sends nothing", async () => {
    const login = await createLogin();
    const known = await api().requestPasswordReset({ body: { email: login.email }, asResponse: true });
    const email = unknownEmail();
    const unknown = await api().requestPasswordReset({ body: { email }, asResponse: true });
    expect(await unknown.json()).toEqual(await known.json());
    expect(await mailTo(email)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Our limits
// ---------------------------------------------------------------------------

const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;

describe("per-address sign-in limits (limits on)", () => {
  const limited = createAuth({ rateLimitEnabled: true });
  const sendSignInEmail = (email: string) =>
    limited.api.signInMagicLink({ body: { email }, headers: new Headers(), asResponse: true });
  // Through the handler, as a browser sends it (a refusal in a before hook is
  // thrown from a direct API call), each from its own address (Better Auth's
  // per-IP limit is on too).
  const signInWithCode = (email: string, otp: string) =>
    limited.handler(
      new Request("http://localhost:5173/api/auth/sign-in/email-otp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:5173",
          "x-forwarded-for": randomIp(),
        },
        body: JSON.stringify({ email, otp }),
      }),
    );
  const codeIn = (text: string) => text.match(/^\s*(\d{6})\s*$/m)?.[1] ?? "";
  /** The code in the newest sign-in email to `email`. */
  const newestCode = async (email: string) => codeIn((await mailTo(email)).at(-1)?.text ?? "");
  const wrongFor = (code: string) => (code === "000000" ? "111111" : "000000");

  it("answers a sixth sign-in email in an hour as the first, and queues nothing", async () => {
    const login = await createLogin();
    const first = await sendSignInEmail(login.email);
    const firstBody: unknown = await first.json();
    for (let i = 0; i < 4; i++) await sendSignInEmail(login.email);
    expect((await mailTo(login.email)).length).toBe(5);

    // Another spelling of the address is the same address.
    const sixth = await sendSignInEmail(`  ${login.email.toUpperCase()} `);
    expect(sixth.status).toBe(first.status);
    expect(await sixth.json()).toEqual(firstBody);
    expect((await mailTo(login.email)).length).toBe(5);

    // Another address is unaffected.
    const other = await createLogin();
    await sendSignInEmail(other.email);
    expect((await mailTo(other.email)).map((m) => m.name)).toEqual(["signInEmail"]);
  });

  it("refuses the eleventh code try in an hour, across fresh codes, even the right one", async () => {
    const login = await createLogin();
    let code = "";
    let tries = 0;
    while (tries < 10) {
      await sendSignInEmail(login.email);
      code = await newestCode(login.email);
      expect(code).toMatch(/^\d{6}$/);
      // Each code allows three tries; the last email's code keeps one back.
      for (let i = 0; i < 3 && tries < 10; i++, tries++) {
        expect((await signInWithCode(login.email, wrongFor(code))).status).toBe(400);
      }
    }
    const refused = await signInWithCode(login.email, code);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { code?: string }).code).toBe("INVALID_OTP");
    expect(await getAuthUser(cookieHeaders(refused))).toBeNull();

    // Another address is unaffected.
    const other = await createLogin();
    await sendSignInEmail(other.email);
    expect((await signInWithCode(other.email, await newestCode(other.email))).status).toBe(200);
  });
});

describe("per-address reset and verification email limits (limits on, low counts)", () => {
  const limited = createAuth({
    limits: createAuthLimits({ enabled: true, limits: { resetEmail: 2, verificationEmail: 2 } }),
  });
  /** A POST through the handler, as a browser sends it, from its own client IP. */
  const post = (path: string, body: unknown) =>
    limited.handler(
      new Request(`http://localhost:5173/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:5173",
          "x-forwarded-for": randomIp(),
        },
        body: JSON.stringify(body),
      }),
    );
  const names = async (email: string) => (await mailTo(email)).map((m) => m.name);

  it("answers a reset request past the limit as the first, from any IP, and queues nothing", async () => {
    const login = await createLogin();
    const first = await post("/request-password-reset", { email: login.email });
    const firstBody: unknown = await first.json();
    await post("/request-password-reset", { email: login.email });
    expect(await names(login.email)).toEqual(["resetPassword", "resetPassword"]);

    // Another case of the address is the same address (Better Auth refuses spaces itself).
    const third = await post("/request-password-reset", { email: login.email.toUpperCase() });
    expect(third.status).toBe(first.status);
    expect(await third.json()).toEqual(firstBody);
    expect(await names(login.email)).toEqual(["resetPassword", "resetPassword"]);

    // Another address is unaffected.
    const other = await createLogin();
    await post("/request-password-reset", { email: other.email });
    expect(await names(other.email)).toEqual(["resetPassword"]);
  });

  it("answers a verification resend past the limit as the first, and queues nothing", async () => {
    const login = await createLogin({ verified: false });
    const first = await post("/send-verification-email", { email: login.email });
    const firstBody: unknown = await first.json();
    await post("/send-verification-email", { email: login.email });
    expect(await names(login.email)).toEqual(["verifyEmail", "verifyEmail"]);

    const third = await post("/send-verification-email", { email: login.email });
    expect(third.status).toBe(first.status);
    expect(await third.json()).toEqual(firstBody);
    expect(await names(login.email)).toEqual(["verifyEmail", "verifyEmail"]);
  });

  it("counts the resend on an unverified account's password sign-in, and sends none past it", async () => {
    const login = await createLogin({ verified: false });
    const signInUnverified = async () => {
      const res = await post("/sign-in/email", { email: login.email, password: PASSWORD });
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code?: string }).code).toBe("EMAIL_NOT_VERIFIED");
    };
    await signInUnverified();
    await post("/send-verification-email", { email: login.email });
    expect(await names(login.email)).toEqual(["verifyEmail", "verifyEmail"]);

    // Past the limit the sign-in answers as before, and no link goes out.
    await signInUnverified();
    expect(await names(login.email)).toEqual(["verifyEmail", "verifyEmail"]);
  });
});

describe("the per-session limit (limits on, low counts)", () => {
  const limited = createAuth({ limits: createAuthLimits({ enabled: true, limits: { session: 3 } }) });
  const listSessions = (headers: Headers) =>
    limited.handler(new Request("http://localhost:5173/api/auth/list-sessions", { headers }));

  it("answers 429 with retry-after past a session's count; the user's other session is unaffected", async () => {
    const login = await createLogin();
    const first = cookieHeaders(await signIn(login.email));
    const second = await signIn(login.email);
    for (let i = 0; i < 3; i++) expect((await listSessions(first)).status).toBe(200);

    const refused = await listSessions(first);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);

    // The same user's other session has its own count, by cookie or bearer.
    expect((await listSessions(cookieHeaders(second))).status).toBe(200);
    const bearer = new Headers({ authorization: `Bearer ${second.headers.get("set-auth-token")}` });
    expect((await listSessions(bearer)).status).toBe(200);
    // The bearer and the cookie are one session: its third request, then a 429.
    expect((await listSessions(bearer)).status).toBe(200);
    expect((await listSessions(cookieHeaders(second))).status).toBe(429);
  });

  it("counts sign-out too, and leaves requests without a session alone", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    for (let i = 0; i < 3; i++) await listSessions(headers);
    headers.set("origin", "http://localhost:5173");
    const signOut = await limited.handler(
      new Request("http://localhost:5173/api/auth/sign-out", { method: "POST", headers }),
    );
    expect(signOut.status).toBe(429);
    for (let i = 0; i < 5; i++) expect((await listSessions(new Headers())).status).toBe(401);
  });
});

describe("Better Auth's /update-user", () => {
  it("is off (404): name and image change only through our procedures", async () => {
    const login = await createLogin();
    const headers = cookieHeaders(await signIn(login.email));
    headers.set("content-type", "application/json");
    headers.set("origin", "http://localhost:5173");
    const res = await getAuth().handler(
      new Request("http://localhost:5173/api/auth/update-user", {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "x".repeat(5000), image: "https://tracker.example.com/p.gif" }),
      }),
    );
    expect(res.status).toBe(404);
    const user = ok(await userService.getWholeById(system, login.user.id));
    expect(user?.name).not.toBe("x".repeat(5000));
  });
});

describe("link sign-up (the ticket path)", () => {
  /** A link to a fresh group, made by its owner. */
  const createLink = async (maxUses?: number) => {
    const owner = await createUser("link-owner");
    const { group } = await createGroup(owner);
    const made = ok(
      await careGroupInviteService.createLink(owner.ctx, {
        groupId: group.id,
        role: "viewer",
        ...(maxUses ? { maxUses } : {}),
      }),
    );
    return { inviteId: made.invite.id, token: made.token };
  };
  const useCount = async (inviteId: string) =>
    (
      await getDb()
        .select({ useCount: careGroupInviteSchema.useCount })
        .from(careGroupInviteSchema)
        .where(eq(careGroupInviteSchema.id, inviteId))
    )[0]?.useCount;
  const signUp = (
    token: string,
    email: string,
    opts: Parameters<typeof signUpWithTicket>[1] = { clientIp: randomIp() },
  ) =>
    signUpWithTicket(
      { ticket: { kind: "invite", token, legal: true }, name: "Link Person", email, password: PASSWORD },
      opts,
    );

  it("answers an address with an account as a new one, and hashes the password for both", async () => {
    const { token } = await createLink();
    const existing = await createLogin();
    const hash = vi.spyOn((await getAuth().$context).password, "hash");
    try {
      const fresh = await signUp(token, unknownEmail());
      const known = await signUp(token, existing.email);
      expect(isError(fresh) || isError(known)).toBe(false);
      const shape = (r: typeof fresh) =>
        isError(r) ? r : { email: typeof r.email, verified: r.emailVerified };
      expect(shape(known)).toEqual(shape(fresh));
      expect(hash).toHaveBeenCalledTimes(2);
    } finally {
      hash.mockRestore();
    }
  });

  it("answers a name Postgres can't store alike for an address with an account and a new one", async () => {
    const answerTo = async (email: string) => {
      const { inviteId, token } = await createLink(1);
      const answer = await signUpWithTicket(
        {
          ticket: { kind: "invite", token, legal: true },
          name: "Link\u0000Person",
          email,
          password: PASSWORD,
        },
        { clientIp: randomIp() },
      );
      return { code: isError(answer) ? answer.code : "ok", uses: await useCount(inviteId) };
    };
    const { email: known } = await createLogin();
    expect(await answerTo(known)).toEqual(await answerTo(unknownEmail()));
  });

  it("refuses past the per-link limit as a used-up link", async () => {
    const { token } = await createLink();
    const limits = createAuthLimits({ enabled: true, limits: { linkSignUpLink: 2 } });
    for (let i = 0; i < 2; i++) {
      expect(isError(await signUp(token, unknownEmail(), { clientIp: randomIp(), limits }))).toBe(false);
    }
    const email = unknownEmail();
    const refused = await signUp(token, email, { clientIp: randomIp(), limits });
    expect(isError(refused) && refused.code).toBe("ticket:invalid");
    expect(await userCount(email)).toBe(0);
  });

  it("refuses past the per-IP limit, on any link", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
    const clientIp = randomIp();
    const first = await createLink();
    expect(isError(await signUp(first.token, unknownEmail(), { clientIp, limits }))).toBe(false);
    const second = await createLink();
    const refused = await signUp(second.token, unknownEmail(), { clientIp, limits });
    expect(isError(refused) && refused.code).toBe("ticket:invalid");
    // Another address is unaffected.
    expect(isError(await signUp(second.token, unknownEmail(), { clientIp: randomIp(), limits }))).toBe(false);
  });

  it("counts a sign-up toward max_uses; at it, sign-up is refused, and the join request adds no use", async () => {
    const { inviteId, token } = await createLink(1);
    const email = unknownEmail();
    const created = await signUp(token, email);
    if (isError(created) || !created.id) throw new Error("sign-up failed");
    expect(await useCount(inviteId)).toBe(1);

    const refused = await signUp(token, unknownEmail());
    expect(isError(refused) && refused.code).toBe("ticket:invalid");

    // The person who signed up still asks to join, and their request adds no use.
    const authUser = { id: created.id, roleNames: ["member" as const] };
    const asked = ok(
      await careGroupInviteService.accept({ authUser }, { token, consent: true, legal: true }),
    );
    expect(asked.status).toBe("requested");
    expect(await useCount(inviteId)).toBe(1);
  });
});

describe("sign-up limits (limits on, low counts)", () => {
  const fresh = () => crypto.randomUUID().slice(0, 8);
  /** A domain of its own per test, so other tests' hits on example.com don't count. */
  const freshDomain = () => `care-${fresh()}.example.com`;
  const addressAt = (domain: string) => `nobody-${fresh()}@${domain}`;
  const group = { recipientName: "Rowan Example", timeZone: "America/Denver" };

  const createLink = async () => {
    const owner = await createUser("limits-owner");
    const { group: made } = await createGroup(owner);
    return ok(await careGroupInviteService.createLink(owner.ctx, { groupId: made.id, role: "viewer" })).token;
  };
  const createEmailInvite = async (email: string) => {
    const owner = await createUser("limits-inviter");
    const { group: made } = await createGroup(owner);
    return ok(
      await careGroupInviteService.createEmail(owner.ctx, {
        groupId: made.id,
        email,
        role: "caretaker",
        attested: true,
      }),
    ).token;
  };
  const createCode = async () => {
    const staff = await createUser("limits-staff", "admin");
    return ok(await accessCodeService.create(staff.ctx, { label: "Limits test", expiresInDays: 7 }));
  };
  const codeUses = async (id: string) =>
    (
      await getDb()
        .select({ useCount: accessCodeSchema.useCount })
        .from(accessCodeSchema)
        .where(eq(accessCodeSchema.id, id))
    )[0]?.useCount;

  type Opts = NonNullable<Parameters<typeof signUpWithTicket>[1]>;
  const byLink = (token: string, email: string, opts: Opts) =>
    signUpWithTicket(
      { ticket: { kind: "invite", token, legal: true }, name: "Limit Person", email, password: PASSWORD },
      opts,
    );
  const byInvite = byLink;
  const byCode = (code: string, email: string, opts: Opts) =>
    signUpWithTicket(
      {
        ticket: { kind: "accessCode", code, group, legal: true },
        name: "Limit Person",
        email,
        password: PASSWORD,
      },
      opts,
    );
  /** The answer's code, and a code's state, or "ok". */
  const answerOf = (r: Awaited<ReturnType<typeof signUpWithTicket>>) =>
    isError(r) ? { code: r.code, meta: r.meta } : "ok";
  const usedUpLink = { code: "ticket:invalid" };
  const usedUpCode = { code: "accessCodeService:unusable", meta: { state: "usedUp" } };

  it("refuses a second sign-up from one IP on any kind of ticket, as a used-up one; another IP passes", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
    const clientIp = randomIp();
    const domain = freshDomain();
    expect(answerOf(await byLink(await createLink(), addressAt(domain), { clientIp, limits }))).toBe("ok");

    const code = await createCode();
    const codeAddress = addressAt(domain);
    expect(answerOf(await byCode(code.code, codeAddress, { clientIp, limits }))).toMatchObject(usedUpCode);
    const invited = addressAt(domain);
    const inviteToken = await createEmailInvite(invited);
    expect(answerOf(await byInvite(inviteToken, invited, { clientIp, limits }))).toMatchObject(usedUpLink);
    expect(await userCount(codeAddress)).toBe(0);
    expect(await userCount(invited)).toBe(0);

    expect(answerOf(await byCode(code.code, codeAddress, { clientIp: randomIp(), limits }))).toBe("ok");
    expect(answerOf(await byInvite(inviteToken, invited, { clientIp: randomIp(), limits }))).toBe("ok");
  });

  it("refuses past the per-domain limit from fresh IPs, but not on a public provider's domain", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpDomain: 2 } });
    const domain = freshDomain();
    const token = await createLink();
    for (let i = 0; i < 2; i++) {
      expect(answerOf(await byLink(token, addressAt(domain), { clientIp: randomIp(), limits }))).toBe("ok");
    }
    const refused = addressAt(domain);
    expect(answerOf(await byLink(token, refused, { clientIp: randomIp(), limits }))).toMatchObject(
      usedUpLink,
    );
    const code = await createCode();
    expect(
      answerOf(await byCode(code.code, addressAt(domain), { clientIp: randomIp(), limits })),
    ).toMatchObject(usedUpCode);
    expect(await userCount(refused)).toBe(0);

    // gmail.com is in PUBLIC_MAIL_DOMAINS: many people's addresses.
    for (let i = 0; i < 3; i++) {
      const gmail = `jordan.lee.${fresh()}@gmail.com`;
      expect(answerOf(await byLink(token, gmail, { clientIp: randomIp(), limits }))).toBe("ok");
    }
  });

  it("counts an address with an account as it counts a new one", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
    const token = await createLink();
    const existing = await createLogin();

    const first = randomIp();
    expect(await byLink(token, existing.email, { clientIp: first, limits })).toMatchObject({ id: null });
    expect(answerOf(await byLink(token, unknownEmail(), { clientIp: first, limits }))).toMatchObject(
      usedUpLink,
    );

    const second = randomIp();
    expect(answerOf(await byLink(token, unknownEmail(), { clientIp: second, limits }))).toBe("ok");
    expect(answerOf(await byLink(token, existing.email, { clientIp: second, limits }))).toMatchObject(
      usedUpLink,
    );
  });

  it("creates nothing and uses nothing for a refused access-code sign-up", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
    const clientIp = randomIp();
    const code = await createCode();
    expect(answerOf(await byCode(code.code, addressAt(freshDomain()), { clientIp, limits }))).toBe("ok");
    expect(await codeUses(code.id)).toBe(1);

    const refused = addressAt(freshDomain());
    expect(answerOf(await byCode(code.code, refused, { clientIp, limits }))).toMatchObject(usedUpCode);
    expect(await userCount(refused)).toBe(0);
    expect(await codeUses(code.id)).toBe(1);
  });
});

describe("a sign-up's input Postgres can't store", () => {
  const NAME = "Robin Example";
  const GROUP = { recipientName: "Rowan Example", timeZone: "America/Denver" };
  const NUL = "\u0000";
  type Kind = "link" | "email invite" | "code";
  type Input = { name?: string; group?: NewCareGroupInput; email: string; password?: string };

  /** A ticket of `kind`, what signs up with it, and how often it has been used. */
  const ticketOf = async (kind: Kind, invited = "") => {
    const maker = await createUser("storable", kind === "code" ? "admin" : "member");
    const signUp =
      (make: (group: NewCareGroupInput) => Parameters<typeof signUpWithTicket>[0]["ticket"]) =>
      ({ name = NAME, group = GROUP, email, password = PASSWORD }: Input, limits?: Limits) =>
        signUpWithTicket(
          { ticket: make(group), name, email, password },
          { clientIp: limits?.ip ?? randomIp(), ...(limits ? { limits: limits.limits } : {}) },
        );
    if (kind === "code") {
      const { id, code } = ok(
        await accessCodeService.create(maker.ctx, { label: "Storable", expiresInDays: 7 }),
      );
      return {
        signUp: signUp((group) => ({ kind: "accessCode", code, group, legal: true })),
        uses: async () =>
          (await getDb().select().from(accessCodeSchema).where(eq(accessCodeSchema.id, id)))[0]?.useCount,
      };
    }
    const { group } = await createGroup(maker);
    const { invite, token } = ok(
      kind === "link"
        ? await careGroupInviteService.createLink(maker.ctx, { groupId: group.id, role: "viewer" })
        : await careGroupInviteService.createEmail(maker.ctx, {
            groupId: group.id,
            email: invited,
            role: "caretaker",
            attested: true,
          }),
    );
    return {
      signUp: signUp(() => ({ kind: "invite", token, legal: true })),
      uses: async () =>
        (await getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.id, invite.id)))[0]
          ?.useCount,
    };
  };
  type Limits = { ip: string; limits: ReturnType<typeof createAuthLimits> };

  /** Accounts with `email`'s inbox (an alias's tag doesn't change it). */
  const accountCount = async (email: string) =>
    (
      await getDb()
        .select()
        .from(userSchema)
        .where(eq(userSchema.emailKey, emailKey(email)))
    ).length;

  /** Everything a sign-up at `email` could leave: the answer, the ticket's uses, accounts gained, mail. */
  const outcome = async (kind: Kind, email: string, input: (email: string) => Input) => {
    const ticket = await ticketOf(kind, email);
    const before = await accountCount(email);
    const hash = vi.spyOn((await getAuth().$context).password, "hash");
    try {
      const limits = {
        ip: randomIp(),
        limits: createAuthLimits({ enabled: true, limits: { signUpIp: 1, signUpDomain: 1000 } }),
      };
      const answer = await ticket.signUp(input(email), limits);
      const result = {
        answer: isError(answer) ? { code: answer.code, meta: answer.meta } : "ok",
        hashed: hash.mock.calls.length,
        uses: await ticket.uses(),
        gained: (await accountCount(email)) - before,
        mail: (await mailTo(email)).map((m) => m.name),
      };
      // It spent nothing of the IP's one sign-up (example.com is every test's domain, so its limit is high).
      const next = await (await ticketOf("link")).signUp({ email: unknownEmail() }, limits);
      return { ...result, next: isError(next) ? next.code : "ok" };
    } finally {
      hash.mockRestore();
    }
  };

  const refusedWith = (path: string) => ({
    answer: {
      code: "accessCodeService:invalid",
      meta: { issues: [expect.objectContaining({ path }) as unknown] },
    },
    hashed: 0,
    uses: 0,
    gained: 0,
    mail: [],
    next: "ok",
  });

  const tagged = (email: string, tag: string) => email.replace("@", `+${tag}@`);
  // Random, so it doesn't compress under the longest key a btree index holds.
  const longTag = () => Array.from({ length: 200 }, () => crypto.randomUUID()).join("");
  const anyKind: [string, string, (email: string) => Input][] = [
    ["a NUL in the name", "name", (email) => ({ email, name: `Robin${NUL}Example` })],
    ["a NUL in the address", "email", (email) => ({ email: tagged(email, NUL) })],
    ["an address too long to index", "email", (email) => ({ email: tagged(email, longTag()) })],
    ["an address that isn't one", "email", (email) => ({ email: tagged(email, "\u0130 \ud800") })],
  ];
  const groupFields: typeof anyKind = (
    ["recipientName", "preferredName", "groupName", "timeZone"] as const
  ).map((field) => [
    `a NUL in the group's ${field}`,
    `group.${field}`,
    (email) => ({ email, group: { ...GROUP, [field]: `UTC${NUL}` } }),
  ]);
  const cases = [
    ...anyKind.map((c) => ["link", ...c] as const),
    ...[...anyKind, ...groupFields].map((c) => ["code", ...c] as const),
  ];

  it.each(cases)(
    "%s: refuses %s for an address with an account as for a new one, and spends nothing",
    async (kind, _what, path, input) => {
      const { email: known } = await createLogin();
      const forKnown = await outcome(kind, known, input);
      const forNew = await outcome(kind, unknownEmail(), input);
      expect(forKnown).toEqual(forNew);
      expect(forNew).toEqual(refusedWith(path));
    },
  );

  it("email invite: refuses a NUL in the name for an address with an account as for a new one", async () => {
    const input = (email: string) => ({ email, name: `Robin${NUL}Example` });
    const { email: known } = await createLogin();
    const forKnown = await outcome("email invite", known, input);
    expect(forKnown).toEqual(await outcome("email invite", unknownEmail(), input));
    expect(forKnown).toEqual(refusedWith("name"));
  });

  it("answers a bad ticket, a wrong address and a weak password first, as with valid input", async () => {
    const code = async (answer: ReturnType<typeof signUpWithTicket>) => {
      const result = await answer;
      return isError(result) ? result.code : "ok";
    };
    const bad = { email: unknownEmail(), name: NUL, password: "short" };
    for (const kind of ["link", "code"] as const) {
      expect(await code((await ticketOf(kind)).signUp(bad))).toBe("ticket:weakPassword");
    }
    const invite = await ticketOf("email invite", unknownEmail());
    expect(await code(invite.signUp(bad))).toBe("ticket:emailMismatch");
    const unknown = { kind: "invite", token: "x".repeat(43), legal: true } as const;
    expect(await code(signUpWithTicket({ ...bad, ticket: unknown }))).toBe("ticket:invalid");
  });

  // The last ends in half an emoji, which Postgres stores as U+FFFD.
  it.each([
    "\u6797\u7f8e\u7389",
    "\u0645\u0631\u064a\u0645",
    "Robin \u{1F469}\u200D\u{1F4BB}",
    "Robin \ud83d",
  ])("signs up as %j by link and by code, group fields included", async (name) => {
    for (const kind of ["link", "code"] as const) {
      const email = unknownEmail();
      const ticket = await ticketOf(kind);
      const group = { recipientName: name, preferredName: name, groupName: name, timeZone: "Asia/Taipei" };
      ok(await ticket.signUp({ email, name, group }));
      const [row] = await getDb().select().from(userSchema).where(eq(userSchema.email, email));
      expect(row?.name).toBe(Buffer.from(name).toString());
      expect(await ticket.uses()).toBe(1);
    }
  });
});

describe("sign-up by inbox", () => {
  /** `address` with a `+tag` added to its local part: another alias of the same inbox. */
  const aliasOf = (address: string, tag = "care") => address.replace("@", `+${tag}@`);
  /** Accounts whose inbox is `address`'s, whatever alias each signed up with. */
  const inboxCount = async (address: string) =>
    (
      await getDb()
        .select()
        .from(userSchema)
        .where(eq(userSchema.emailKey, emailKey(address)))
    ).length;
  const createLink = async () => {
    const owner = await createUser("inbox-owner");
    const { group } = await createGroup(owner);
    return ok(await careGroupInviteService.createLink(owner.ctx, { groupId: group.id, role: "viewer" }))
      .token;
  };
  const linkSignUp = (token: string, email: string) =>
    signUpWithTicket(
      { ticket: { kind: "invite", token, legal: true }, name: "Inbox Person", email, password: PASSWORD },
      { clientIp: randomIp() },
    );

  it("answers an alias of an account's address through a link as a new account, and creates nothing", async () => {
    const token = await createLink();
    const existing = await createLogin();
    const alias = aliasOf(existing.email);
    const fresh = await linkSignUp(token, unknownEmail());
    const known = await linkSignUp(token, alias);
    if (isError(fresh) || isError(known)) throw new Error("sign-up failed");
    expect(known).toEqual({ id: null, email: alias, emailVerified: false });
    expect(fresh.emailVerified).toBe(known.emailVerified);
    expect(await userCount(alias)).toBe(0);
    expect(await inboxCount(existing.email)).toBe(1);
  });

  it("answers an alias through an access code as a new account: nothing created or used, and the account's owner is emailed", async () => {
    const staff = await createUser("inbox-staff", "admin");
    const code = ok(await accessCodeService.create(staff.ctx, { label: "Inbox test", expiresInDays: 7 }));
    const existing = await createUser("inbox-code");
    const alias = aliasOf(existing.user.email);
    const answer = await signUpWithTicket({
      ticket: {
        kind: "accessCode",
        code: code.code,
        group: { recipientName: "Rowan Example", timeZone: "America/Denver" },
        legal: true,
      },
      name: "Inbox Person",
      email: alias,
      password: PASSWORD,
    });
    expect(answer).toEqual({ id: null, email: alias, emailVerified: false });
    expect(await userCount(alias)).toBe(0);
    expect(await inboxCount(alias)).toBe(1);
    const memberships = await getDb()
      .select()
      .from(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.userId, existing.user.id));
    expect(memberships).toEqual([]);
    const [row] = await getDb()
      .select({ useCount: accessCodeSchema.useCount })
      .from(accessCodeSchema)
      .where(eq(accessCodeSchema.id, code.id));
    expect(row?.useCount).toBe(0);
    await lastMail(existing.user.email, "accessCodeExistingAccount");
  });

  it("refuses an email invite to an alias of an account's address as an existing account, which then accepts it", async () => {
    const owner = await createUser("inbox-inviter");
    const { group } = await createGroup(owner);
    const existing = await createLogin();
    const alias = aliasOf(existing.email);
    const { token } = ok(
      await careGroupInviteService.createEmail(owner.ctx, {
        groupId: group.id,
        email: alias,
        role: "caretaker",
        attested: true,
      }),
    );
    const refused = await signUpWithTicket({
      ticket: { kind: "invite", token, legal: true },
      name: "Inbox Person",
      email: alias,
      password: PASSWORD,
    });
    expect(isError(refused) && refused.code).toBe("ticket:accountExists");
    expect(await userCount(alias)).toBe(0);

    const authUser = { id: existing.user.id, roleNames: ["member" as const] };
    const accepted = ok(
      await careGroupInviteService.accept({ authUser }, { token, consent: true, legal: true }),
    );
    expect(accepted).toMatchObject({ status: "joined", groupId: group.id, role: "caretaker" });
  });

  it("makes one account for two link sign-ups at once with two aliases of one new inbox", async () => {
    const token = await createLink();
    const local = `jordan.lee.${crypto.randomUUID().slice(0, 8)}`;
    const dotted = `${local}@gmail.com`;
    const tagged = `${local.replaceAll(".", "")}+caretook@googlemail.com`;
    const answers = await Promise.all([linkSignUp(token, dotted), linkSignUp(token, tagged)]);
    expect(answers.some((a) => isError(a))).toBe(false);
    expect(await inboxCount(dotted)).toBe(1);
    expect(answers.filter((a) => !isError(a) && a.id !== null)).toHaveLength(1);
  });
});

describe("an invite sign-up's account and password", () => {
  afterEach(() => vi.restoreAllMocks());

  const NAME = "Robin Example";
  /** Every statement on a connection goes through `around`, in a transaction or not. */
  const onQuery = async (around: (sql: string, run: () => unknown, args: unknown[]) => unknown) => {
    const client = await getDb().$client.connect();
    const proto = Object.getPrototypeOf(client) as { query: (...args: unknown[]) => unknown };
    client.release();
    const real = proto.query;
    vi.spyOn(proto, "query").mockImplementation(function (this: unknown, ...args: unknown[]) {
      const [config] = args;
      const text = typeof config === "string" ? config : (config as { text: string }).text;
      return around(text, () => real.apply(this, args), args);
    });
  };

  /** The next credential write fails as `error`; later ones run. */
  const failNextCredential = async (error: Error) => {
    const failed: string[] = [];
    await onQuery((text, run, args) => {
      if (failed.length || !text.startsWith('insert into "account"')) return run();
      failed.push(text);
      const callback = args.at(-1);
      if (typeof callback !== "function") return Promise.reject(error);
      process.nextTick(callback, error);
    });
    return failed;
  };

  /** Two account inserts wait for each other, so both sign-ups are past the lookup. */
  const meetAtInsert = async () => {
    let arrived = 0;
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    await onQuery((text, run) => {
      if (!text.startsWith('insert into "user"')) return run();
      if (++arrived === 2) open();
      return gate.then(run);
    });
    return () => arrived;
  };

  const emailInvite = async (email: string) => {
    const owner = await createUser("atomic-owner");
    const { group } = await createGroup(owner);
    const invite = { groupId: group.id, email, role: "caretaker", attested: true } as const;
    return ok(await careGroupInviteService.createEmail(owner.ctx, invite)).token;
  };
  const linkInvite = async () => {
    const owner = await createUser("atomic-owner");
    const { group } = await createGroup(owner);
    return ok(await careGroupInviteService.createLink(owner.ctx, { groupId: group.id, role: "viewer" }))
      .token;
  };
  const signUp = (token: string, email: string) =>
    signUpWithTicket(
      { ticket: { kind: "invite", token, legal: true }, name: ` ${NAME} `, email, password: PASSWORD },
      { clientIp: randomIp() },
    );
  const accounts = async (email: string) =>
    getDb()
      .select({ user: userSchema, account: accountSchema })
      .from(userSchema)
      .leftJoin(accountSchema, eq(accountSchema.userId, userSchema.id))
      .where(eq(userSchema.emailKey, emailKey(email)));

  const failures = [
    ["a lost connection", () => new Error("connection lost")],
    [
      "another unique key",
      () =>
        Object.assign(new Error("duplicate key"), {
          code: "23505",
          constraint: "account_provider_account_unique",
        }),
    ],
  ] as const;
  const cases = (["email invite", "link"] as const).flatMap((kind) =>
    failures.map(([what, error]) => ({ kind, what, error })),
  );

  it.each(cases)(
    "$kind: a failed password write ($what) leaves no account, and a second try signs up",
    async ({ kind, error }) => {
      const email = unknownEmail();
      const byEmail = kind === "email invite";
      const token = byEmail ? await emailInvite(email) : await linkInvite();
      const failed = await failNextCredential(error());

      const answer = await signUp(token, email.toUpperCase());
      expect(failed).toHaveLength(1);
      expect(isError(answer) && answer.code).toBe("db:transaction");
      expect(await accounts(email)).toEqual([]);

      const again = ok(await signUp(token, email.toUpperCase()));
      expect(again).toEqual({ id: expect.any(String) as string, email, emailVerified: byEmail });
      const rows = await accounts(email);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.user).toMatchObject({
        id: again.id,
        email,
        name: NAME,
        emailVerified: byEmail,
        role: "member",
        twoFactorEnabled: false,
        createdBy: SYSTEM_USER.id,
        updatedBy: SYSTEM_USER.id,
      });
      expect(rows[0]!.account).toMatchObject({ providerId: "credential", accountId: again.id });

      if (!byEmail) {
        // Unconfirmed: the password is right, and sign-in waits for the emailed link.
        expect((await signIn(email)).status).toBe(403);
        await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.email, email));
      }
      expect((await signIn(email)).status).toBe(200);
    },
  );

  it.each(["email invite", "link"] as const)(
    "%s: a failure that isn't the unique email key is an error, even if the inbox has an account by then",
    async (kind) => {
      const email = unknownEmail();
      const token = kind === "email invite" ? await emailInvite(email) : await linkInvite();
      let failed = 0;
      await onQuery(async (text, run) => {
        if (failed || !text.startsWith('insert into "user"')) return run();
        failed++;
        await getDb()
          .insert(userSchema)
          .values({ email, createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id });
        throw new Error("connection lost");
      });
      const answer = await signUp(token, email);
      expect(failed).toBe(1);
      expect(isError(answer) && answer.code).toBe("baseModel:create");
    },
  );

  it.each(["email invite", "link"] as const)(
    "%s: two sign-ups at once with one address make one account with a password",
    async (kind) => {
      const byEmail = kind === "email invite";
      const email = unknownEmail();
      const tokens = byEmail
        ? [await emailInvite(email), await emailInvite(email)]
        : [await linkInvite(), await linkInvite()];
      const arrived = await meetAtInsert();
      const answers = await Promise.all(tokens.map((token) => signUp(token, email)));
      expect(arrived()).toBe(2);

      const made = answers.filter((a) => !isError(a) && a.id !== null);
      const other = answers.filter((a) => isError(a) || a.id === null);
      expect([made.length, other.length]).toEqual([1, 1]);
      if (byEmail) expect(other[0]).toMatchObject({ code: "ticket:accountExists" });
      else expect(other[0]).toEqual({ id: null, email, emailVerified: false });

      const rows = await accounts(email);
      expect(rows.map((row) => row.account?.providerId)).toEqual(["credential"]);
      expect((await signIn(email)).status).toBe(byEmail ? 200 : 403);
    },
  );

  it("link: two sign-ups at once with two aliases make one account with a password", async () => {
    const token = await linkInvite();
    const email = unknownEmail();
    const alias = email.replace("@", "+care@");
    const arrived = await meetAtInsert();
    const answers = (await Promise.all([signUp(token, email), signUp(token, alias)])).map(ok);
    expect(arrived()).toBe(2);
    expect(answers.map((a) => a.email)).toEqual([email, alias]);
    expect(answers.filter((a) => a.id === null)).toHaveLength(1);
    expect((await accounts(email)).map((row) => row.account?.providerId)).toEqual(["credential"]);
  });

  describe("through an access code", () => {
    const group = { recipientName: "Rowan Example", timeZone: "America/Denver" };
    const createCode = async ({ maxUses }: { maxUses?: number } = {}) => {
      const staff = await createUser("atomic-staff", "admin");
      const input = { label: "Atomic test", expiresInDays: 7, maxUses };
      return { staff, ...ok(await accessCodeService.create(staff.ctx, input)) };
    };
    const codeSignUp = (code: string, email: string, ownGroup: NewCareGroupInput = group) =>
      signUpWithTicket(
        {
          ticket: { kind: "accessCode", code, group: ownGroup, legal: true },
          name: NAME,
          email,
          password: PASSWORD,
        },
        { clientIp: randomIp() },
      );
    const usesOf = async (codeId: string) => {
      const [row] = await getDb().select().from(accessCodeSchema).where(eq(accessCodeSchema.id, codeId));
      const redemptions = await getDb()
        .select()
        .from(accessCodeRedemptionSchema)
        .where(eq(accessCodeRedemptionSchema.codeId, codeId));
      return { useCount: row?.useCount, redemptions: redemptions.length };
    };
    /** One account with a password, for the inbox, and the groups it's in. */
    const expectOne = async (email: string) => {
      const rows = await accounts(email);
      expect(rows.map((row) => row.account?.providerId)).toEqual(["credential"]);
      const { user } = rows[0]!;
      const members = await getDb()
        .select()
        .from(careGroupMemberSchema)
        .where(eq(careGroupMemberSchema.userId, user.id));
      expect(members.map((m) => m.role)).toEqual(["owner"]);
      return user;
    };
    const mailedOwner = async (to: string) =>
      (await mailTo(to)).filter((m) => m.name === "accessCodeExistingAccount").length;
    /** The next account insert waits for `work`, so its sign-up is past the lookup and loses to it. */
    const beforeNextInsert = async (work: () => Promise<unknown>) => {
      let ran = 0;
      await onQuery(async (text, run) => {
        if (ran || !text.startsWith('insert into "user"')) return run();
        ran++;
        await work();
        return run();
      });
      return () => ran;
    };
    const LOOKUP = /^select .*from "user" .*"email_key" = /s;

    it.each([
      ["one address", (email: string) => email],
      ["two aliases", (email: string) => email.replace("@", "+care@")],
    ])("two sign-ups at once with %s make one account, group and use", async (_, aliasOf) => {
      const code = await createCode();
      const email = unknownEmail();
      const alias = aliasOf(email);
      const arrived = await meetAtInsert();
      const answers = (await Promise.all([codeSignUp(code.code, email), codeSignUp(code.code, alias)])).map(
        ok,
      );
      expect(arrived()).toBe(2);

      expect(answers.map((a) => a.email)).toEqual([email, alias]);
      const losers = answers.filter((a) => a.id === null);
      expect(losers).toEqual([{ id: null, email: losers[0]?.email, emailVerified: false }]);
      const user = await expectOne(email);
      expect(await usesOf(code.id)).toEqual({ useCount: 1, redemptions: 1 });
      expect(await mailedOwner(user.email)).toBe(1);
    });

    /** Access-code sign-up's switch, as staff would set it. */
    const switchCodes = async (on: boolean) => {
      const key = "signup.accessCodes";
      await getDb().delete(appSettingSchema).where(eq(appSettingSchema.key, key));
      if (!on) ok(await withTransaction((tx) => appSettingModel.put(tx, key, false, null)));
      appSettingService.clearSettingsCache();
    };
    afterEach(() => switchCodes(true));

    type Code = Awaited<ReturnType<typeof createCode>>;
    const set = (code: Code, values: Partial<typeof accessCodeSchema.$inferInsert>) =>
      getDb().update(accessCodeSchema).set(values).where(eq(accessCodeSchema.id, code.id));
    const nothing = () => Promise.resolve();
    const unusable = (state: string) => ({ code: "accessCodeService:unusable", meta: { state } });
    it.each<{
      what: string;
      maxUses?: number;
      after: (code: Code) => Promise<unknown>;
      typed?: string;
      ownGroup?: NewCareGroupInput;
      refusal: object;
    }>([
      { what: "a code the winner used up", maxUses: 1, after: nothing, refusal: unusable("usedUp") },
      {
        what: "a code revoked by then",
        after: (code) => accessCodeService.revoke(code.staff.ctx, code.id),
        refusal: unusable("revoked"),
      },
      {
        what: "a code expired by then",
        after: (code) => set(code, { expiresAt: new Date(Date.now() - 1000).toISOString() }),
        refusal: unusable("expired"),
      },
      {
        what: "an unknown code",
        after: nothing,
        typed: "CARE-0000-0000",
        refusal: { code: "accessCodeService:notFound" },
      },
      {
        what: "sign-up by code switched off by then",
        after: () => switchCodes(false),
        refusal: { code: "settings:signupClosed" },
      },
      {
        what: "a refused group",
        after: nothing,
        ownGroup: { ...group, recipientName: "" },
        refusal: { code: "accessCodeService:invalid" },
      },
    ])(
      "the losing sign-up is refused as an address with an account is: $what",
      async ({ maxUses, after, typed, ownGroup, refusal }) => {
        const code = await createCode({ maxUses });
        const email = unknownEmail();
        const ran = await beforeNextInsert(async () => {
          ok(await codeSignUp(code.code, email));
          await after(code);
        });
        const lost = await codeSignUp(typed ?? code.code, email, ownGroup);
        expect(ran()).toBe(1);
        expect(lost).toMatchObject(refusal);

        const known = await codeSignUp(typed ?? code.code, email, ownGroup);
        if (!isError(lost) || !isError(known)) throw new Error("not refused");
        expect({ code: lost.code, meta: lost.meta }).toEqual({ code: known.code, meta: known.meta });
        await expectOne(email);
        expect(await usesOf(code.id)).toEqual({ useCount: 1, redemptions: 1 });
        expect(await mailedOwner(email)).toBe(0);
      },
    );

    it.each([
      ["account", 'insert into "user"', "baseModel:create"],
      ["password", 'insert into "account"', "db:transaction"],
    ])(
      "a failed %s write is its own error, with no lookup or email, even if the inbox has an account by then",
      async (_, write, error) => {
        const code = await createCode();
        const email = unknownEmail();
        let failed = 0;
        let taken = 0;
        let lookups = 0;
        await onQuery(async (text, run) => {
          if (LOOKUP.test(text)) lookups++;
          if (!failed && text.startsWith(write)) {
            failed++;
            throw new Error("connection lost");
          }
          const res = await run();
          // Once the failed sign-up holds nothing, someone else's account.
          if (failed && !taken && text === "rollback") {
            taken++;
            await getDb()
              .insert(userSchema)
              .values({ email, createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id });
          }
          return res;
        });
        const answer = await codeSignUp(code.code, email);
        expect({ failed, taken, lookups }).toEqual({ failed: 1, taken: 1, lookups: 1 });
        expect(isError(answer) && answer.code).toBe(error);
        expect(await usesOf(code.id)).toEqual({ useCount: 0, redemptions: 0 });
        expect(await mailedOwner(email)).toBe(0);
      },
    );
  });
});
