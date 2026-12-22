import type { HookContext } from "./twoFactorGate";

import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { and, eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  accountSchema,
  getDb,
  notificationOutboxSchema,
  sessionSchema,
  twoFactorSchema,
  userSchema,
  verificationSchema,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { getAuth } from ".";
import { TWO_FACTOR_HEADER, withAuthCors } from "./host";
import { TWO_FACTOR_ANSWER, twoFactorPlugin, twoFactorStepUrl } from "./twoFactorGate";
import { twoFactorNotice } from "./twoFactorNotice";

// Two-factor sign-in against Better Auth 1.7.25 itself, every request through
// the handler as a browser sends it: enrolment, then each way in (password,
// the email code, the email link, verification's sign-in) asking for the
// authenticator's code, and the same ways in unchanged without it, and the
// email when it's turned on or off. Each test makes its own account.

const ORIGIN = "http://localhost:5173";
const PASSWORD = "correct horse battery staple";
const SESSION_COOKIE = "better-auth.session_token";
const CHALLENGE_COOKIE = `better-auth.${twoFactorPlugin.cookie}`;

// Auth emails are queued in the background; collect that work so a test can
// wait for it instead of sleeping.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const lastMail = async (to: string, name: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  const mail = sharedMemorySender().sent.filter((m) => m.to === to && m.name === name);
  const last = mail.at(-1);
  if (!last) throw new Error(`No ${name} mail to ${to}`);
  return last;
};

const linkIn = (text: string, path: string) => {
  const match = text.match(new RegExp(`https?://[^\\s]+${path.replaceAll("/", "\\/")}\\?[^\\s]+`));
  if (!match) throw new Error(`No ${path} link in: ${text}`);
  return new URL(match[0]);
};

/** A browser's cookies for one device: what the responses set, minus what they expired. */
class Device {
  readonly cookies = new Map<string, string>();

  take(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair = "", ...attributes] = line.split(";").map((part) => part.trim());
      const at = pair.indexOf("=");
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      const expired = attributes.some((a) => a.toLowerCase() === "max-age=0");
      if (expired || !value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return res;
  }

  headers(extra: Record<string, string> = {}) {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    return new Headers({ origin: ORIGIN, ...(cookie ? { cookie } : {}), ...extra });
  }

  async post(path: string, body: unknown) {
    const res = await getAuth().handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers: this.headers({ "content-type": "application/json" }),
        body: JSON.stringify(body),
      }),
    );
    return this.take(res);
  }

  async get(path: string, query: Record<string, string>) {
    const res = await getAuth().handler(
      new Request(`${ORIGIN}/api/auth${path}?${new URLSearchParams(query).toString()}`, {
        headers: this.headers(),
        redirect: "manual",
      }),
    );
    return this.take(res);
  }

  /** Who this device is signed in as, read live. */
  async user() {
    const session = await getAuth().api.getSession({
      headers: this.headers(),
      query: { disableCookieCache: true },
    });
    return session?.user.id ?? null;
  }
}

/** A verified account with a password. */
const createLogin = async () => {
  const login = await createUser("two-factor");
  await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, login.user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: login.user.id,
      providerId: "credential",
      accountId: login.user.id,
      password: await hashPassword(PASSWORD),
    });
  return { id: login.user.id, email: login.user.email };
};

const signIn = (device: Device, email: string, password = PASSWORD) =>
  device.post("/sign-in/email", { email, password });

const sessions = async (userId: string) =>
  (await getDb().select().from(sessionSchema).where(eq(sessionSchema.userId, userId))).length;

const twoFactorOf = async (userId: string) => {
  const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, userId));
  const [row] = await getDb().select().from(twoFactorSchema).where(eq(twoFactorSchema.userId, userId));
  return { enabled: user?.twoFactorEnabled ?? null, verified: row?.verified ?? null };
};

/** RFC 4648 base32 (the otpauth URI's secret) back to the secret Better Auth generated. */
const fromBase32 = (encoded: string) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of encoded.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  }
  const bytes = bits.match(/.{8}/g)?.map((byte) => parseInt(byte, 2)) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes));
};

const codeFor = async (secret: string) => (await getAuth().api.generateTOTP({ body: { secret } })).code;

/** A code that isn't `code`. */
const not = (code: string) => (code === "000000" ? "111111" : "000000");

/** A signed-in account that has turned two-factor on: its TOTP secret and backup codes. */
const enrolled = async () => {
  const login = await createLogin();
  const device = new Device();
  expect((await signIn(device, login.email)).status).toBe(200);
  const res = await device.post("/two-factor/enable", { password: PASSWORD });
  expect(res.status).toBe(200);
  const { totpURI, backupCodes } = (await res.json()) as { totpURI: string; backupCodes: string[] };
  const secret = fromBase32(new URL(totpURI).searchParams.get("secret") ?? "");
  expect((await device.post("/two-factor/verify-totp", { code: await codeFor(secret) })).status).toBe(200);
  expect(await twoFactorOf(login.id)).toEqual({ enabled: true, verified: true });
  return { ...login, secret, backupCodes, totpURI };
};

/** Finishes a challenge on `device` with the authenticator's code: a new session. */
const finish = async (device: Device, account: { id: string; secret: string }) => {
  const before = await sessions(account.id);
  const res = await device.post("/two-factor/verify-totp", { code: await codeFor(account.secret) });
  expect(res.status).toBe(200);
  expect(await sessions(account.id)).toBe(before + 1);
  expect(await device.user()).toBe(account.id);
};

/** The sign-in email's code and link, for `email`. */
const signInEmail = async (email: string, callbackURL: string) => {
  expect((await new Device().post("/sign-in/magic-link", { email, callbackURL })).status).toBe(200);
  const { text } = await lastMail(email, "signInEmail");
  return {
    code: text.match(/^\s*(\d{6})\s*$/m)?.[1] ?? "",
    token: linkIn(text, "/sign-in-link").searchParams.get("token") ?? "",
  };
};

/** Verification's sign-in token for `email`, its account unverified again first. */
const verificationToken = async (userId: string, email: string) => {
  await getDb().update(userSchema).set({ emailVerified: false }).where(eq(userSchema.id, userId));
  expect((await new Device().post("/send-verification-email", { email })).status).toBe(200);
  return linkIn((await lastMail(email, "verifyEmail")).text, "/verify-email").searchParams.get("token") ?? "";
};

describe("turning two-factor on", () => {
  it("needs the right password, and isn't on until a code verifies; a wrong code leaves it off", async () => {
    const login = await createLogin();
    const device = new Device();
    expect((await signIn(device, login.email)).status).toBe(200);

    expect((await device.post("/two-factor/enable", { password: "not the password at all" })).status).toBe(
      400,
    );
    expect(await twoFactorOf(login.id)).toEqual({ enabled: false, verified: null });

    const res = await device.post("/two-factor/enable", { password: PASSWORD });
    expect(res.status).toBe(200);
    const { totpURI, backupCodes } = (await res.json()) as { totpURI: string; backupCodes: string[] };
    const uri = new URL(totpURI);
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.searchParams.get("issuer")).toBe("Caretook");
    expect(backupCodes).toHaveLength(10);
    expect(await twoFactorOf(login.id)).toEqual({ enabled: false, verified: false });

    const code = await codeFor(fromBase32(uri.searchParams.get("secret") ?? ""));
    expect((await device.post("/two-factor/verify-totp", { code: not(code) })).status).toBe(401);
    expect(await twoFactorOf(login.id)).toEqual({ enabled: false, verified: false });

    expect((await device.post("/two-factor/verify-totp", { code })).status).toBe(200);
    expect(await twoFactorOf(login.id)).toEqual({ enabled: true, verified: true });
    // Better Auth replaced the session; the device is still signed in.
    expect(await device.user()).toBe(login.id);
  });
});

describe("signing in with two-factor on", () => {
  it("asks after the password, with no session until the code", async () => {
    const account = await enrolled();
    const before = await sessions(account.id);
    const device = new Device();
    const res = await signIn(device, account.email);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(TWO_FACTOR_ANSWER);
    expect(res.headers.get("set-auth-token")).toBeNull();
    expect(await sessions(account.id)).toBe(before);
    expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(await device.user()).toBeNull();

    // A wrong code doesn't finish it.
    const code = await codeFor(account.secret);
    expect((await device.post("/two-factor/verify-totp", { code: not(code) })).status).toBe(401);
    expect(await sessions(account.id)).toBe(before);
    await finish(device, account);
  });

  it("makes the plugin's challenge with the names the gate uses (its adapter)", async () => {
    const account = await enrolled();
    const res = await signIn(new Device(), account.email);
    const cookie = res.headers.getSetCookie().find((line) => line.startsWith(`${CHALLENGE_COOKIE}=`));
    expect(cookie?.toLowerCase()).toContain(`max-age=${twoFactorPlugin.maxAgeSeconds}`);

    const [challenge, ...others] = await getDb()
      .select()
      .from(verificationSchema)
      .where(and(eq(verificationSchema.value, account.id), like(verificationSchema.identifier, "2fa-%")));
    expect(others).toEqual([]);
    const key = challenge?.identifier ?? "";
    expect(key).toMatch(/^2fa-[\w-]{20}$/);
    expect(twoFactorPlugin.newChallengeKey()).toMatch(/^2fa-[\w-]{20}$/);
    const attempts = await getDb()
      .select()
      .from(verificationSchema)
      .where(eq(verificationSchema.identifier, twoFactorPlugin.attemptsKey(key)));
    expect(attempts.map((row) => row.value)).toEqual(["0"]);
    // The cookie names the challenge (signed: `<key>.<signature>`).
    expect(decodeURIComponent(cookie?.split(";")[0]?.split("=").slice(1).join("=") ?? "")).toMatch(
      new RegExp(`^${key}\\.`),
    );
  });

  it("asks after the email code: no session, cookie or bearer token until the authenticator's", async () => {
    const account = await enrolled();
    const before = await sessions(account.id);
    const { code } = await signInEmail(account.email, "/app");
    const device = new Device();
    const res = await device.post("/sign-in/email-otp", { email: account.email, otp: code });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(TWO_FACTOR_ANSWER);
    expect(res.headers.get("set-auth-token")).toBeNull();
    expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(device.cookies.has(`${SESSION_COOKIE.replace("session_token", "session_data")}`)).toBe(false);
    expect(device.cookies.has(CHALLENGE_COOKIE)).toBe(true);
    expect(await sessions(account.id)).toBe(before);
    await finish(device, account);
  });

  it("finishes in the native app, which keeps no cookies: the challenge rides a header both ways", async () => {
    const account = await enrolled();
    const { code } = await signInEmail(account.email, "/app");
    // The app's calls go through the same wrapper as /api/auth's (here for this
    // origin; on a deploy, the app's origins) and carry no cookie of their own.
    const handle = withAuthCors(
      (req) => getAuth().handler(req),
      () => [ORIGIN],
    );
    const post = (path: string, body: unknown, extra: Record<string, string> = {}) =>
      handle(
        new Request(`${ORIGIN}/api/auth${path}`, {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/json", ...extra },
          body: JSON.stringify(body),
        }),
      );
    const asked = await post("/sign-in/email-otp", { email: account.email, otp: code });
    expect(await asked.json()).toEqual(TWO_FACTOR_ANSWER);
    const challenge = asked.headers.get(TWO_FACTOR_HEADER);
    expect(challenge).toMatch(new RegExp(`^${CHALLENGE_COOKIE}=.+`));

    const totp = { code: await codeFor(account.secret) };
    expect((await post("/two-factor/verify-totp", totp)).status).toBe(401);
    const done = await post("/two-factor/verify-totp", totp, { [TWO_FACTOR_HEADER]: challenge ?? "" });
    expect(done.status).toBe(200);
    const token = done.headers.get("set-auth-token");
    expect(token).toBeTruthy();
    expect(done.headers.get(TWO_FACTOR_HEADER)).toBe(`${CHALLENGE_COOKIE}=`);
    const session = await getAuth().api.getSession({
      headers: new Headers({ authorization: `Bearer ${token}` }),
    });
    expect(session?.user.id).toBe(account.id);
  });

  it("sends the email link to the code step, then on to where it was going", async () => {
    const account = await enrolled();
    const before = await sessions(account.id);
    const { token } = await signInEmail(account.email, "/app/groups");
    const device = new Device();
    const res = await device.get("/magic-link/verify", { token, callbackURL: "/app/groups" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(twoFactorStepUrl("/app/groups"));
    expect(res.headers.get("location")).toBe("/sign-in?step=two-factor&redirectTo=%2Fapp%2Fgroups");
    // Another origin's address is never carried.
    expect(twoFactorStepUrl("//elsewhere.example.com/app")).toBe("/sign-in?step=two-factor");
    expect(twoFactorStepUrl("https://elsewhere.example.com/app")).toBe("/sign-in?step=two-factor");
    expect(res.headers.get("set-auth-token")).toBeNull();
    expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(await sessions(account.id)).toBe(before);
    await finish(device, account);
  });

  it("sends verification's sign-in to the code step too", async () => {
    const account = await enrolled();
    const token = await verificationToken(account.id, account.email);
    const before = await sessions(account.id);
    const device = new Device();
    const res = await device.get("/verify-email", { token, callbackURL: "/app" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(twoFactorStepUrl("/app"));
    // Home is left out, as the web app's own link to the step does.
    expect(res.headers.get("location")).toBe("/sign-in?step=two-factor");
    expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
    expect(await sessions(account.id)).toBe(before);
    // The address is verified all the same.
    const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, account.id));
    expect(user?.emailVerified).toBe(true);
    await finish(device, account);
  });

  it("finishes with a backup code once, and refuses it the second time", async () => {
    const account = await enrolled();
    const [backup = ""] = account.backupCodes;

    const first = new Device();
    await signIn(first, account.email);
    expect((await first.post("/two-factor/verify-backup-code", { code: backup })).status).toBe(200);
    expect(await first.user()).toBe(account.id);

    const second = new Device();
    await signIn(second, account.email);
    expect((await second.post("/two-factor/verify-backup-code", { code: backup })).status).toBe(401);
    expect(await second.user()).toBeNull();
  });

  it.each(["/two-factor/verify-totp", "/two-factor/verify-backup-code"])(
    "never trusts the device, even when asked to (%s)",
    async (path) => {
      const account = await enrolled();
      const device = new Device();
      expect(await (await signIn(device, account.email)).json()).toEqual(TWO_FACTOR_ANSWER);
      const code = path.endsWith("totp") ? await codeFor(account.secret) : account.backupCodes[0];
      const res = await device.post(path, { code, trustDevice: true });
      expect(res.status).toBe(200);
      expect(await device.user()).toBe(account.id);

      expect.soft([...device.cookies.keys()].filter((name) => name.includes("trust_device"))).toEqual([]);
      const trusted = await getDb()
        .select()
        .from(verificationSchema)
        .where(
          and(
            eq(verificationSchema.value, account.id),
            like(verificationSchema.identifier, "trust-device-%"),
          ),
        );
      expect.soft(trusted).toEqual([]);

      // The same client's next password sign-in still asks.
      const before = await sessions(account.id);
      const again = await signIn(device, account.email);
      expect(await again.json()).toEqual(TWO_FACTOR_ANSWER);
      expect(await sessions(account.id)).toBe(before);
      expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
      expect(await device.user()).toBeNull();
    },
  );
});

describe("signing in without two-factor", () => {
  it("signs in with a password as before", async () => {
    const login = await createLogin();
    const device = new Device();
    const res = await signIn(device, login.email);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-auth-token")).toBeTruthy();
    expect(device.cookies.has(CHALLENGE_COOKIE)).toBe(false);
    expect(await device.user()).toBe(login.id);
  });

  it("signs in with the email code as before", async () => {
    const login = await createLogin();
    const { code } = await signInEmail(login.email, "/app");
    const device = new Device();
    const res = await device.post("/sign-in/email-otp", { email: login.email, otp: code });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBeUndefined();
    expect(res.headers.get("set-auth-token")).toBeTruthy();
    expect(await device.user()).toBe(login.id);
  });

  it("signs in with the email link as before", async () => {
    const login = await createLogin();
    const { token } = await signInEmail(login.email, "/app");
    const device = new Device();
    const res = await device.get("/magic-link/verify", { token, callbackURL: "/app" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/app`);
    expect(await device.user()).toBe(login.id);
  });

  it("signs in on verification as before", async () => {
    const login = await createLogin();
    const token = await verificationToken(login.id, login.email);
    const device = new Device();
    const res = await device.get("/verify-email", { token, callbackURL: "/app" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/app");
    expect(await device.user()).toBe(login.id);
  });
});

describe("the email second factor", () => {
  it.each(["/two-factor/send-otp", "/two-factor/verify-otp"])("is not served (%s)", async (path) => {
    expect((await new Device().post(path, { code: "123456" })).status).toBe(404);
  });
});

describe("the email when two-factor changes", () => {
  /** The notices queued to `to`, oldest first, as the change each subject names. */
  const notices = async (to: string) => {
    while (pending.length) await Promise.allSettled(pending.splice(0));
    const rows = await getDb()
      .select()
      .from(notificationOutboxSchema)
      .where(
        and(
          eq(notificationOutboxSchema.recipient, to),
          eq(notificationOutboxSchema.name, "twoFactorChanged"),
        ),
      )
      .orderBy(notificationOutboxSchema.createdAt);
    return rows.map(({ subject }) => subject.match(/\b(on|off)\b/)?.[1]);
  };

  const signedIn = async () => {
    const login = await createLogin();
    const device = new Device();
    expect((await signIn(device, login.email)).status).toBe(200);
    return { ...login, device };
  };

  /** Starts setup on `device`: the secret the codes come from, and the backup codes. */
  const startSetup = async (device: Device) => {
    const res = await device.post("/two-factor/enable", { password: PASSWORD });
    expect(res.status).toBe(200);
    const { totpURI, backupCodes } = (await res.json()) as { totpURI: string; backupCodes: string[] };
    return { secret: fromBase32(new URL(totpURI).searchParams.get("secret") ?? ""), backupCodes };
  };

  const verify = async (device: Device, secret: string) =>
    (await device.post("/two-factor/verify-totp", { code: await codeFor(secret) })).status;

  const turnOff = async (device: Device, password = PASSWORD) =>
    (await device.post("/two-factor/disable", { password })).status;

  /** An account with two-factor on, still signed in; its one notice so far is `on`. */
  const turnedOn = async () => {
    const account = await signedIn();
    const { secret, backupCodes } = await startSetup(account.device);
    expect(await verify(account.device, secret)).toBe(200);
    expect(await notices(account.email)).toEqual(["on"]);
    return { ...account, secret, backupCodes };
  };

  /** Moves the account's sessions past Better Auth's refresh age, and says when they now expire. */
  const age = async (userId: string) => {
    const day = 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + 5 * day);
    await getDb()
      .update(sessionSchema)
      .set({ expiresAt, updatedAt: new Date(Date.now() - 2 * day) })
      .where(eq(sessionSchema.userId, userId));
    return expiresAt;
  };

  const expiryOf = async (userId: string) => {
    const rows = await getDb().select().from(sessionSchema).where(eq(sessionSchema.userId, userId));
    expect(rows).toHaveLength(1);
    return rows[0]?.expiresAt.getTime() ?? 0;
  };

  /** A context as `/two-factor/verify-totp` leaves it when setup is confirmed. */
  const confirmed = (user: { id: string; email: string; name?: string | null }, returned: unknown = {}) => {
    const with2fa = (twoFactorEnabled: boolean) => ({
      session: { id: randomUUID() },
      user: { name: "Robin Example", ...user, twoFactorEnabled },
    });
    return {
      path: "/two-factor/verify-totp",
      context: { session: with2fa(false), newSession: with2fa(true), returned },
    } as unknown as HookContext;
  };

  it("sends one when a code confirms setup, not at its start or for a wrong password or code", async () => {
    const { device, email } = await signedIn();
    expect((await device.post("/two-factor/enable", { password: "not the password at all" })).status).toBe(
      400,
    );
    const { secret } = await startSetup(device);
    expect(await notices(email)).toEqual([]);
    const wrong = not(await codeFor(secret));
    expect((await device.post("/two-factor/verify-totp", { code: wrong })).status).toBe(401);
    expect(await notices(email)).toEqual([]);

    expect(await verify(device, secret)).toBe(200);
    expect(await notices(email)).toEqual(["on"]);
  });

  it("sends one when it's turned off, none when it already was, and another when it's on again", async () => {
    const { device, email } = await turnedOn();
    expect(await turnOff(device, "not the password at all")).toBe(400);
    expect(await notices(email)).toEqual(["on"]);

    expect(await turnOff(device)).toBe(200);
    expect(await notices(email)).toEqual(["on", "off"]);
    expect(await turnOff(device)).toBe(200);
    expect(await notices(email)).toEqual(["on", "off"]);

    const { secret } = await startSetup(device);
    expect(await verify(device, secret)).toBe(200);
    expect(await notices(email)).toEqual(["on", "off", "on"]);
  });

  it("sends none for a sign-in, by the authenticator's code or a backup code", async () => {
    const account = await turnedOn();
    const first = new Device();
    await signIn(first, account.email);
    await finish(first, account);

    const second = new Device();
    await signIn(second, account.email);
    const [code = ""] = account.backupCodes;
    expect((await second.post("/two-factor/verify-backup-code", { code })).status).toBe(200);
    expect(await second.user()).toBe(account.id);
    expect(await notices(account.email)).toEqual(["on"]);
  });

  it("sends none for a code typed while signed in with it on, in a fresh session or a refreshed one", async () => {
    const { device, email, id, secret } = await turnedOn();
    expect(await verify(device, secret)).toBe(200);
    expect(await notices(email)).toEqual(["on"]);

    const aged = await age(id);
    expect(await verify(device, secret)).toBe(200);
    // The request did refresh the session: the case the ids tell apart.
    expect(await expiryOf(id)).toBeGreaterThan(aged.getTime());
    expect(await notices(email)).toEqual(["on"]);
  });

  it("sends none for a wrong password that refreshed the session", async () => {
    const { device, email, id } = await turnedOn();
    const aged = await age(id);
    expect(await turnOff(device, "not the password at all")).toBe(400);
    expect(await expiryOf(id)).toBeGreaterThan(aged.getTime());
    expect(await notices(email)).toEqual(["on"]);
  });

  it("sends the off from a device whose cached session says it was never on", async () => {
    const { device, email } = await signedIn();
    const other = new Device();
    expect((await signIn(other, email)).status).toBe(200);
    const { secret } = await startSetup(device);
    expect(await verify(device, secret)).toBe(200);

    const cached = await getAuth().api.getSession({ headers: other.headers() });
    expect(cached?.user.twoFactorEnabled).toBe(false);
    expect(await turnOff(other)).toBe(200);
    expect(await notices(email)).toEqual(["on", "off"]);
  });

  it("sends none to a disabled account", async () => {
    const login = await createLogin();
    const set = (disabledAt: string | null) =>
      getDb().update(userSchema).set({ disabledAt }).where(eq(userSchema.id, login.id));
    await set(new Date().toISOString());
    twoFactorNotice(confirmed(login));
    expect(await notices(login.email)).toEqual([]);

    // The same context does send for the account enabled.
    await set(null);
    twoFactorNotice(confirmed(login));
    expect(await notices(login.email)).toEqual(["on"]);
  });

  it("sends none for a refused answer", async () => {
    const login = await createLogin();
    twoFactorNotice(confirmed(login, new APIError("UNAUTHORIZED")));
    expect(await notices(login.email)).toEqual([]);
  });

  it.each([
    ["longer than the email takes", `  ${"Robin ".repeat(30)}`],
    ["missing", null],
  ])("still sends when the account's name is %s", async (_, name) => {
    const login = await createLogin();
    twoFactorNotice(confirmed({ ...login, name }));
    expect(await notices(login.email)).toEqual(["on"]);
  });

  it("reads the context before the work runs in the background", async () => {
    const login = await createLogin();
    const ctx = confirmed(login);
    twoFactorNotice(ctx);
    ctx.context.newSession = null;
    expect(await notices(login.email)).toEqual(["on"]);
  });
});
