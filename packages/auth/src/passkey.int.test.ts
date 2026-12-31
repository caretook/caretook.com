import type * as notifications from "@caretook/notifications";

import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  accountSchema,
  databaseEnvironmentSchema,
  getDb,
  notificationOutboxSchema,
  passkeySchema,
  sessionSchema,
  twoFactorSchema,
  userSchema,
  verificationSchema,
} from "@caretook/data";
import { staffPasskeyNeed } from "@caretook/data/domain";
import { emails } from "@caretook/data/i18n";
import {
  notify,
  removeStaffPasskeys,
  setBackgroundRunner,
  sharedMemorySender,
} from "@caretook/notifications";
import { fromBase32 } from "../../data/test/base32";
import { createUser, givePasskeys } from "../../data/test/fixtures";
import { getAuth, getAuthUser } from ".";

// The real one, watched: a test reads what an email was told, not its words.
vi.mock("@caretook/notifications", async (original) => {
  const real = await original<typeof notifications>();
  return { ...real, notify: vi.fn(real.notify) };
});

// Passkeys against Better Auth's own plugin (@better-auth/passkey 1.7.25),
// every request through the handler as a browser sends it. A software
// authenticator (a P-256 key from node:crypto, signing as a platform
// authenticator would, user verified) stands in for the device. Each test
// makes its own account.

const ORIGIN = process.env.BETTER_AUTH_URL ?? "http://localhost:5173";
const RP_ID = new URL(ORIGIN).hostname;
const PASSWORD = "correct horse battery staple";
const SESSION_COOKIE = "better-auth.session_token";

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));
const settle = async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
};

// ---------------------------------------------------------------------------
// A software authenticator
// ---------------------------------------------------------------------------

const b64url = (bytes: Uint8Array | Buffer) => Buffer.from(bytes).toString("base64url");
const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest();

/** CBOR (RFC 8949), only what WebAuthn's structures need: ints, bytes, text and maps. */
const cbor = (value: unknown): Buffer => {
  const head = (major: number, n: number) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
    const b = Buffer.alloc(3);
    b[0] = (major << 5) | 25;
    b.writeUInt16BE(n, 1);
    return b;
  };
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string")
    return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (value instanceof Uint8Array) return Buffer.concat([head(2, value.length), Buffer.from(value)]);
  if (value instanceof Map) {
    const parts = [...value].flatMap(([k, v]) => [cbor(k), cbor(v)]);
    return Buffer.concat([head(5, value.size), ...parts]);
  }
  throw new Error(`cbor: ${typeof value}`);
};

// Flags: user present, user verified, attested credential data.
const UP = 0x01;
const UV = 0x04;
const AT = 0x40;

/** A platform authenticator holding one discoverable passkey. */
class Authenticator {
  readonly keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  readonly credentialId = randomBytes(16);
  userHandle = "";
  counter = 0;

  constructor(readonly verified = true) {}

  private flags(extra = 0) {
    return UP | (this.verified ? UV : 0) | extra;
  }

  private counterBytes() {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(this.counter);
    return b;
  }

  /** The browser's answer to `navigator.credentials.create` for these options. */
  create(options: { challenge: string; user: { id: string } }, origin = ORIGIN) {
    this.userHandle = options.user.id;
    const jwk = this.keys.publicKey.export({ format: "jwk" });
    const cose = cbor(
      new Map<number, unknown>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x ?? "", "base64url")],
        [-3, Buffer.from(jwk.y ?? "", "base64url")],
      ]),
    );
    const idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(this.credentialId.length);
    const authData = Buffer.concat([
      sha256(RP_ID),
      Buffer.from([this.flags(AT)]),
      this.counterBytes(),
      Buffer.alloc(16),
      idLength,
      this.credentialId,
      cose,
    ]);
    const attestationObject = cbor(
      new Map<string, unknown>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", authData],
      ]),
    );
    const clientData = JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin });
    return {
      id: b64url(this.credentialId),
      rawId: b64url(this.credentialId),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        clientDataJSON: b64url(Buffer.from(clientData)),
        attestationObject: b64url(attestationObject),
        transports: ["internal"],
      },
    };
  }

  /** The browser's answer to `navigator.credentials.get` for these options. */
  get(options: { challenge: string }) {
    this.counter += 1;
    const authData = Buffer.concat([sha256(RP_ID), Buffer.from([this.flags()]), this.counterBytes()]);
    const clientData = Buffer.from(
      JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin: ORIGIN }),
    );
    const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), this.keys.privateKey);
    return {
      id: b64url(this.credentialId),
      rawId: b64url(this.credentialId),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: {
        clientDataJSON: b64url(clientData),
        authenticatorData: b64url(authData),
        signature: b64url(signature),
        userHandle: this.userHandle,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// A browser
// ---------------------------------------------------------------------------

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

  async post(path: string, body: unknown, extra: Record<string, string> = {}) {
    const res = await getAuth().handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers: this.headers({ "content-type": "application/json", ...extra }),
        body: JSON.stringify(body),
      }),
    );
    return this.take(res);
  }

  async get(path: string) {
    const res = await getAuth().handler(
      new Request(`${ORIGIN}/api/auth${path}`, { headers: this.headers(), redirect: "manual" }),
    );
    return this.take(res);
  }

  /** This device's live session, or null. */
  async session() {
    return getAuth().api.getSession({ headers: this.headers(), query: { disableCookieCache: true } });
  }
}

/** A verified account with a password, signed in on a new device. */
const signedIn = async () => {
  const login = await createUser("passkey");
  await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, login.user.id));
  await getDb()
    .insert(accountSchema)
    .values({
      userId: login.user.id,
      providerId: "credential",
      accountId: login.user.id,
      password: await hashPassword(PASSWORD),
    });
  const device = new Device();
  expect((await device.post("/sign-in/email", { email: login.user.email, password: PASSWORD })).status).toBe(
    200,
  );
  return { id: login.user.id, email: login.user.email, device };
};

/** Adds a passkey from `device` (signed in): the plugin's two steps. */
const register = async (device: Device, authenticator: Authenticator, extra: object = {}) => {
  const options = await device.get("/passkey/generate-register-options");
  if (options.status !== 200) return options;
  const response = authenticator.create(
    (await options.json()) as { challenge: string; user: { id: string } },
  );
  return device.post("/passkey/verify-registration", { response, ...extra });
};

/** Signs in with the passkey on `device`, from the email box (no address sent). */
const passkeySignIn = async (device: Device, authenticator: Authenticator) => {
  const options = await device.get("/passkey/generate-authenticate-options");
  expect(options.status).toBe(200);
  const response = authenticator.get((await options.json()) as { challenge: string });
  return device.post("/passkey/verify-authentication", { response });
};

/** The recovery command's wait before each later look, skipped. */
const noWait = () => Promise.resolve();

const passkeysOf = async (userId: string) =>
  getDb().select().from(passkeySchema).where(eq(passkeySchema.userId, userId));

const flagOf = async (device: Device) => {
  const token = (await device.session())?.session.token;
  if (!token) return null;
  const [row] = await getDb()
    .select({ flag: sessionSchema.signedInWithPasskey })
    .from(sessionSchema)
    .where(eq(sessionSchema.token, token));
  return row?.flag ?? null;
};

// ---------------------------------------------------------------------------

describe("adding a passkey", () => {
  it("needs a session", async () => {
    expect((await new Device().get("/passkey/generate-register-options")).status).toBe(401);
    expect((await new Device().post("/passkey/verify-registration", { response: {} })).status).toBe(401);
  });

  it("stores a discoverable, verified passkey for the signed-in account and lists it", async () => {
    const { id, device } = await signedIn();
    const options = await device.get("/passkey/generate-register-options");
    const json = (await options.json()) as {
      rp: { name: string; id: string };
      authenticatorSelection: { residentKey: string; userVerification: string };
    };
    expect(json.rp).toEqual({ name: "Caretook", id: RP_ID });
    expect(json.authenticatorSelection).toMatchObject({
      residentKey: "required",
      userVerification: "required",
    });

    expect((await register(device, new Authenticator())).status).toBe(200);
    expect(await passkeysOf(id)).toHaveLength(1);
    const list = await device.get("/passkey/list-user-passkeys");
    expect(((await list.json()) as unknown[]).length).toBe(1);
  });

  it("refuses an authenticator that didn't verify the user", async () => {
    const { id, device } = await signedIn();
    expect((await register(device, new Authenticator(false))).status).toBe(400);
    expect(await passkeysOf(id)).toEqual([]);
  });

  it("never makes a session, whatever the request asks", async () => {
    const { id, device } = await signedIn();
    const before = await getDb().$count(sessionSchema, eq(sessionSchema.userId, id));
    const res = await register(device, new Authenticator(), { createSession: true });
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty("session");
    expect(await getDb().$count(sessionSchema, eq(sessionSchema.userId, id))).toBe(before);
  });
});

describe("signing in with a passkey", () => {
  it("asked of someone signed in, takes their passkey and nobody else's", async () => {
    const [asked, other] = [await signedIn(), await signedIn()];
    const [theirs, others] = [new Authenticator(), new Authenticator()];
    expect((await register(asked.device, theirs)).status).toBe(200);
    expect((await register(other.device, others)).status).toBe(200);
    const signInAs = async (authenticator: Authenticator) => {
      const options = await asked.device.get("/passkey/generate-authenticate-options");
      const response = authenticator.get((await options.json()) as { challenge: string });
      return asked.device.post(
        "/passkey/verify-authentication",
        { response },
        { "x-caretook-user": asked.id },
      );
    };
    const before = await getDb().$count(sessionSchema, eq(sessionSchema.userId, other.id));
    const refused = await signInAs(others);
    expect(refused.status).toBe(401);
    expect(refused.headers.getSetCookie().join()).not.toContain(SESSION_COOKIE);
    expect(await getDb().$count(sessionSchema, eq(sessionSchema.userId, other.id))).toBe(before);
    expect((await asked.device.session())?.user.id).toBe(asked.id);
    expect((await signInAs(theirs)).status).toBe(200);
    expect(await flagOf(asked.device)).toBe(true);
    // Signed out meanwhile: theirs no more either.
    expect((await asked.device.post("/sign-out", {})).status).toBe(200);
    expect((await signInAs(theirs)).status).toBe(401);
    expect(await asked.device.session()).toBeNull();
  });

  it("signs in with no address, and says so on the session; a password session doesn't", async () => {
    const { id, device } = await signedIn();
    expect(await flagOf(device)).toBe(false);
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);

    const phone = new Device();
    const res = await passkeySignIn(phone, authenticator);
    expect(res.status).toBe(200);
    expect(phone.cookies.has(SESSION_COOKIE)).toBe(true);
    expect((await phone.session())?.user.id).toBe(id);
    expect(await flagOf(phone)).toBe(true);
  });

  it("counts as two-factor: a session, never a challenge, while a password still gets one", async () => {
    const { id, email, device } = await signedIn();
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    await getDb().update(userSchema).set({ twoFactorEnabled: true }).where(eq(userSchema.id, id));

    const laptop = new Device();
    const password = await laptop.post("/sign-in/email", { email, password: PASSWORD });
    // Two-factor is on (the flag the gates read; no app enrolled here).
    expect(await password.json()).toMatchObject({ twoFactorRedirect: true });
    expect(await laptop.session()).toBeNull();

    const phone = new Device();
    const res = await passkeySignIn(phone, authenticator);
    expect(res.status).toBe(200);
    expect(await res.json()).not.toHaveProperty("twoFactorRedirect");
    expect((await phone.session())?.user.id).toBe(id);
    expect(await flagOf(phone)).toBe(true);
  });

  it("refuses a disabled account", async () => {
    const { id, device } = await signedIn();
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    await getDb()
      .update(userSchema)
      .set({ disabledAt: "2026-01-01T12:00:00.000Z" })
      .where(eq(userSchema.id, id));

    const phone = new Device();
    const res = await passkeySignIn(phone, authenticator);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await phone.session()).toBeNull();
  });

  it("refuses a passkey the account no longer has", async () => {
    const { device } = await signedIn();
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    const [row] = await getDb()
      .select()
      .from(passkeySchema)
      .where(eq(passkeySchema.credentialID, b64url(authenticator.credentialId)));
    expect((await device.post("/passkey/delete-passkey", { id: row?.id })).status).toBe(200);

    const phone = new Device();
    expect((await passkeySignIn(phone, authenticator)).status).toBe(401);
    expect(await phone.session()).toBeNull();
  });

  it("keeps the flag on a session that replaces a passkey session (a password change)", async () => {
    const { device } = await signedIn();
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    const phone = new Device();
    expect((await passkeySignIn(phone, authenticator)).status).toBe(200);
    const changed = await phone.post("/change-password", {
      currentPassword: PASSWORD,
      newPassword: "another correct horse staple",
    });
    expect(changed.status).toBe(200);
    expect(await flagOf(phone)).toBe(true);
  });
});

describe("the password of an account with a passkey", () => {
  /** An account with a passkey, and the same without one, both with `PASSWORD`. */
  const pair = async () => {
    const owner = await signedIn();
    const other = await signedIn();
    expect((await register(owner.device, new Authenticator())).status).toBe(200);
    await settle();
    return { owner, other };
  };

  /** Everything a password sign-in answers. */
  const answer = async (email: string, password: string, extra: object = {}) =>
    read(await new Device().post("/sign-in/email", { email, password, ...extra }));
  const read = async (res: Response) => {
    const headers: [string, string][] = [];
    res.headers.forEach((value, name) => headers.push([name, value]));
    return { status: res.status, headers, body: (await res.json()) as unknown };
  };

  const stateOf = async (userId: string, email: string) => {
    await settle();
    const [user] = await getDb()
      .select({ lastSignInAt: userSchema.lastSignInAt })
      .from(userSchema)
      .where(eq(userSchema.id, userId));
    return {
      lastSignInAt: user?.lastSignInAt,
      sessions: await getDb().$count(sessionSchema, eq(sessionSchema.userId, userId)),
      mails: sharedMemorySender().sent.filter((mail) => mail.to === email).length,
    };
  };

  const setUser = (id: string, set: Partial<typeof userSchema.$inferInsert>) =>
    getDb().update(userSchema).set(set).where(eq(userSchema.id, id));

  it.each([true, false])(
    "the right one is a wrong one's answer, and does nothing (confirmed: %s)",
    async (emailVerified) => {
      const { owner, other } = await pair();
      await setUser(owner.id, { emailVerified });
      const before = await stateOf(owner.id, owner.email);

      const { password } = await getAuth().$context;
      const verify = vi.spyOn(password, "verify");
      const right = await answer(owner.email, PASSWORD);
      // Compared once, as a wrong password is: the answer takes as long.
      expect(verify).toHaveBeenCalledTimes(1);
      verify.mockRestore();

      expect(right.status).toBe(401);
      expect(right).toEqual(await answer(other.email, "not the password at all"));
      const names = right.headers.map(([name]) => name);
      expect(names).not.toContain("set-cookie");
      expect(names).not.toContain("set-auth-token");
      expect(await stateOf(owner.id, owner.email)).toEqual(before);
    },
  );

  it("one refused because a passkey came while it was checked is no last sign-in (B-4788)", async () => {
    const owner = await signedIn();
    const { password } = await getAuth().$context;
    const check = password.verify.bind(password);
    const before = await stateOf(owner.id, owner.email);
    const verify = vi.spyOn(password, "verify").mockImplementationOnce(async (input) => {
      const right = await check(input);
      await givePasskeys(owner.id);
      return right;
    });
    try {
      expect((await answer(owner.email, PASSWORD)).status).toBe(401);
    } finally {
      verify.mockRestore();
    }
    expect(await stateOf(owner.id, owner.email)).toEqual(before);
  });

  it("a malformed address or too long a password is answered as on any account", async () => {
    const { owner, other } = await pair();
    const long = "x".repeat(200);
    expect(await answer(owner.email, long)).toEqual(await answer(other.email, long));
    // Our lookup trims the address; Better Auth refuses it as sent.
    expect(await answer(` ${owner.email}`, PASSWORD)).toEqual(await answer(` ${other.email}`, PASSWORD));
  });

  it("the emailed code and link still sign in", async () => {
    const { owner } = await pair();
    const mailed = async () => {
      await new Device().post("/sign-in/magic-link", { email: owner.email });
      await settle();
      const mail = sharedMemorySender()
        .sent.filter((m) => m.to === owner.email && m.name === "signInEmail")
        .at(-1);
      if (!mail) throw new Error("no sign-in email");
      return mail.text;
    };
    const byCode = new Device();
    const otp = (await mailed()).match(/\b(\d{6})\b/)?.[1];
    expect((await byCode.post("/sign-in/email-otp", { email: owner.email, otp })).status).toBe(200);
    expect((await byCode.session())?.user.id).toBe(owner.id);

    const byLink = new Device();
    const token = (await mailed()).match(/[?&]token=([^&\s]+)/)?.[1];
    await byLink.get(`/magic-link/verify?token=${token}&callbackURL=/app`);
    expect((await byLink.session())?.user.id).toBe(owner.id);
  });

  it("works again once the last passkey is off, not while one is left", async () => {
    const { owner } = await pair();
    expect((await register(owner.device, new Authenticator())).status).toBe(200);
    const [first, second] = await passkeysOf(owner.id);
    expect((await owner.device.post("/passkey/delete-passkey", { id: first?.id })).status).toBe(200);
    expect((await answer(owner.email, PASSWORD)).status).toBe(401);
    expect((await owner.device.post("/passkey/delete-passkey", { id: second?.id })).status).toBe(200);
    expect((await answer(owner.email, PASSWORD)).status).toBe(200);
  });

  it("works again, as the emailed code does, once staff take a lost one off, and its owner is told", async () => {
    const { owner, other } = await pair();
    await getDb().update(userSchema).set({ role: "admin" }).where(eq(userSchema.id, owner.id));
    const res = await removeStaffPasskeys({ email: owner.email, reason: "Lost phone" }, process.env, noWait);
    expect(res).toMatchObject({ passkeys: 1, mailed: true });
    expect(await owner.device.session()).toBeNull();
    expect(await other.device.session()).not.toBeNull();

    const rows = await getDb()
      .select({ subject: notificationOutboxSchema.subject })
      .from(notificationOutboxSchema)
      .where(eq(notificationOutboxSchema.recipient, owner.email));
    const told = emails.text.passkeyChanged.staffRemoved.subject;
    expect(rows.filter(({ subject }) => subject === told)).toHaveLength(1);

    const byCode = new Device();
    await byCode.post("/sign-in/magic-link", { email: owner.email });
    await settle();
    const mail = sharedMemorySender()
      .sent.filter((m) => m.to === owner.email && m.name === "signInEmail")
      .at(-1);
    const otp = mail?.text.match(/\b(\d{6})\b/)?.[1];
    expect((await byCode.post("/sign-in/email-otp", { email: owner.email, otp })).status).toBe(200);
    expect((await byCode.session())?.user.id).toBe(owner.id);
    const byPassword = new Device();
    await byPassword.post("/sign-in/email", { email: owner.email, password: PASSWORD });
    expect((await byPassword.session())?.user.id).toBe(owner.id);
  });

  it("is given back on the demo with no email promised, since the demo wouldn't send it", async () => {
    const { owner } = await pair();
    await getDb().update(userSchema).set({ role: "support" }).where(eq(userSchema.id, owner.id));
    const marks = await getDb().select().from(databaseEnvironmentSchema);
    await getDb().delete(databaseEnvironmentSchema);
    try {
      const env = {
        APP_ENV: "demo",
        APP_URL: "https://demo.caretook.com",
        SUPPORT_EMAIL: "help@caretook.example",
      };
      const noSupport = { ...env, SUPPORT_EMAIL: "" };
      expect(
        await removeStaffPasskeys({ email: owner.email, reason: "Lost phone" }, noSupport),
      ).toMatchObject({ code: "passkeyRecovery:noSupportEmail" });
      expect(await passkeysOf(owner.id)).toHaveLength(1);
      const res = await removeStaffPasskeys({ email: owner.email, reason: "Lost phone" }, env, noWait);
      expect(res).toMatchObject({ passkeys: 1, mailed: false });
    } finally {
      if (marks.length) await getDb().insert(databaseEnvironmentSchema).values(marks);
    }
  });

  it.each([
    { then: "stays off", again: false, passkeyGone: false },
    { then: "is on again before the answer", again: true, passkeyGone: false },
    { then: "is on again, the last passkey gone", again: true, passkeyGone: true },
  ])(
    "is a wrong one's answer when two-factor goes off mid sign-in and $then",
    async ({ again, passkeyGone }) => {
      const { id, email, device } = await signedIn();
      expect((await register(device, new Authenticator())).status).toBe(200);
      const twoFactor = (on: boolean) =>
        getDb().update(userSchema).set({ twoFactorEnabled: on }).where(eq(userSchema.id, id));
      await twoFactor(true);
      // Off between our look at the account and Better Auth's, which then asks for no code.
      const { internalAdapter } = await getAuth().$context;
      const find = internalAdapter.findUserByEmail.bind(internalAdapter);
      const spy = vi.spyOn(internalAdapter, "findUserByEmail").mockImplementationOnce(async (...args) => {
        await twoFactor(false);
        const found = await find(...args);
        if (again) await twoFactor(true);
        if (passkeyGone) await getDb().delete(passkeySchema).where(eq(passkeySchema.userId, id));
        return found;
      });
      const before = await getDb().$count(sessionSchema, eq(sessionSchema.userId, id));
      const laptop = new Device();
      // With somewhere to go, which a right password's answer names in a header.
      const to = { callbackURL: "/app" };
      const res = await laptop.post("/sign-in/email", { email, password: PASSWORD, ...to });
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
      // The whole answer: no cookie set or expired, no token, nowhere to go.
      expect(await read(res)).toEqual(await answer(email, "not the password at all", to));
      expect(await laptop.session()).toBeNull();
      expect(await getDb().$count(sessionSchema, eq(sessionSchema.userId, id))).toBe(before);
    },
  );
});

describe("the recovery command's later looks", () => {
  const FAR = new Date("2099-01-01T00:00:00Z");
  /** An admin with a passkey, and the command for their account: `waits` are what happens in each wait. */
  const admin = async () => {
    const { id, email, device } = await signedIn();
    await getDb().update(userSchema).set({ role: "admin" }).where(eq(userSchema.id, id));
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    const recover = (...waits: (() => Promise<unknown>)[]) =>
      removeStaffPasskeys({ email, reason: "Lost phone" }, process.env, async () => {
        await waits.shift()?.();
      });
    return { id, email, authenticator, recover };
  };
  const sessionsOf = (id: string) => getDb().$count(sessionSchema, eq(sessionSchema.userId, id));
  const addSession = (userId: string) =>
    getDb()
      .insert(sessionSchema)
      .values({ userId, token: b64url(randomBytes(24)), expiresAt: FAR, signedInWithPasskey: true });

  /** Holds a request at its write: `reached` once it is there, `release` to let it go on. */
  const gate = () => {
    let arrive = () => {};
    let release = () => {};
    const reached = new Promise<void>((resolve) => (arrive = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const hold = () => {
      arrive();
      return released;
    };
    return { reached, release: () => release(), hold };
  };

  it("take off a sign-in's session under way, then the passkey that session was adding", async () => {
    const { id, authenticator, recover } = await admin();
    const { internalAdapter, adapter } = await getAuth().$context;
    const signIn = gate();
    const createSession = internalAdapter.createSession.bind(internalAdapter);
    vi.spyOn(internalAdapter, "createSession").mockImplementationOnce(async (...args) => {
      await signIn.hold();
      return createSession(...args);
    });
    const adding = gate();
    const create = adapter.create.bind(adapter) as (data: { model: string }) => Promise<unknown>;
    vi.spyOn(adapter, "create").mockImplementation(async (data: { model: string }) => {
      if (data.model === "passkey") await adding.hold();
      return create(data);
    });
    try {
      const thief = new Device();
      const added = new Authenticator();
      const signingIn = passkeySignIn(thief, authenticator);
      await signIn.reached;
      let registering: Promise<Response> | undefined;
      const res = await recover(
        async () => {
          signIn.release();
          expect((await signingIn).status).toBe(200);
          expect(await thief.session()).not.toBeNull();
          registering = register(thief, added);
          await adding.reached;
        },
        async () => {
          expect(await thief.session()).toBeNull();
          adding.release();
          await registering;
          expect(await passkeysOf(id)).toHaveLength(1);
          expect((await passkeySignIn(thief, added)).status).toBe(200);
        },
      );
      expect(res).toMatchObject({ passkeys: 1, late: { passkeys: 1, sessions: 2, assistants: 0 } });
      expect(await thief.session()).toBeNull();
      expect(await passkeysOf(id)).toEqual([]);
      expect(await sessionsOf(id)).toBe(0);
      expect((await passkeySignIn(new Device(), added)).status).toBe(401);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("stay with the account when its address goes to someone else meanwhile", async () => {
    const { id, email, recover } = await admin();
    const member = await admin();
    const setEmail = (userId: string, to: string) =>
      getDb().update(userSchema).set({ email: to }).where(eq(userSchema.id, userId));
    const res = await recover(async () => {
      await setEmail(id, `moved-${email}`);
      await setEmail(member.id, email);
      await addSession(id);
    });
    expect(res).toMatchObject({ late: { passkeys: 0, sessions: 1 } });
    expect(await sessionsOf(id)).toBe(0);
    expect(await passkeysOf(member.id)).toHaveLength(1);
    expect(await sessionsOf(member.id)).toBe(1);
  });

  it("say to run it again after five that all found something, and that works", async () => {
    const { id, recover } = await admin();
    const more = () => addSession(id);
    expect(await recover(more, more, more, more, more)).toMatchObject({ code: "passkeyRecovery:notClean" });
    // No passkey is left, but such a session is.
    await more();
    expect(await recover()).toMatchObject({ passkeys: 0, sessions: 1 });
    expect(await sessionsOf(id)).toBe(0);
  });

  it("try again after one that fails, and say to run it again when they all do", async () => {
    const { id, recover } = await admin();
    // A database marked as another environment is refused.
    const marks = await getDb().select().from(databaseEnvironmentSchema);
    const unmark = async () => {
      await getDb().delete(databaseEnvironmentSchema);
      if (marks.length) await getDb().insert(databaseEnvironmentSchema).values(marks);
    };
    const failing = async () => {
      await addSession(id);
      await getDb().delete(databaseEnvironmentSchema);
      await getDb().insert(databaseEnvironmentSchema).values({ name: "staging" });
    };
    try {
      expect(await recover(failing, unmark)).toMatchObject({ passkeys: 1, late: { sessions: 1 } });
    } finally {
      await unmark();
    }
    expect(await sessionsOf(id)).toBe(0);
    await addSession(id);
    const gone = () => getDb().delete(userSchema).where(eq(userSchema.id, id));
    expect(await recover(gone)).toMatchObject({ code: "passkeyRecovery:notClean" });
  });
});

describe("staff whom only a passkey signs in (ADMIN_PASSKEY_ONLY)", () => {
  const switchOn = () => vi.stubEnv("ADMIN_PASSKEY_ONLY", "1");
  afterEach(() => vi.unstubAllEnvs());

  /** A `role` account with a password, signed in on `device`, with a passkey unless `passkey: false`. */
  const staff = async (role: "admin" | "support" | "member", { passkey = true } = {}) => {
    const login = await signedIn();
    await getDb().update(userSchema).set({ role }).where(eq(userSchema.id, login.id));
    const authenticator = new Authenticator();
    if (passkey) expect((await register(login.device, authenticator)).status).toBe(200);
    // The passkey's own email, so it isn't taken for a later one.
    await settle();
    return { ...login, authenticator };
  };

  /** "Email me a sign-in link": the page's answer, and the emails it sent. */
  const ask = async (email: string) => {
    const before = sharedMemorySender().sent.length;
    const res = await new Device().post("/sign-in/magic-link", { email });
    await settle();
    const mails = sharedMemorySender()
      .sent.slice(before)
      .filter((m) => m.to === email);
    return { status: res.status, body: (await res.json()) as unknown, mails };
  };
  const linkOf = (text: string) => text.match(/[?&]token=([^&\s]+)/)?.[1];
  const codeOf = (text: string) => text.match(/\b(\d{6})\b/)?.[1];

  const byPassword = async (email: string, password = PASSWORD) => {
    const device = new Device();
    const res = await device.post("/sign-in/email", { email, password });
    return { device, status: res.status, body: (await res.json()) as unknown };
  };
  const byCode = async (email: string, otp: string | undefined) => {
    const device = new Device();
    const res = await device.post("/sign-in/email-otp", { email, otp });
    return { device, status: res.status, body: (await res.json()) as unknown };
  };
  const byLink = async (token: string | undefined) => {
    const device = new Device();
    const to = new URLSearchParams({ callbackURL: "/app", errorCallbackURL: "/sign-in?error=link" });
    const res = await device.get(`/magic-link/verify?token=${token}&${to.toString()}`);
    return { device, status: res.status, location: res.headers.get("location") };
  };

  it.each(["admin", "support"] as const)("%s: every other way in is a stranger's answer", async (role) => {
    const account = await staff(role);
    const { mails } = await ask(account.email);
    const text = mails[0]?.text ?? "";
    expect(codeOf(text)).toBeTruthy();
    switchOn();
    const sessions = () => getDb().$count(sessionSchema, eq(sessionSchema.userId, account.id));
    const before = await sessions();

    // The password, right, with two-factor off and on: a wrong one's.
    const wrong = await byPassword(account.email, "not the password at all");
    for (const twoFactorEnabled of [false, true]) {
      await getDb().update(userSchema).set({ twoFactorEnabled }).where(eq(userSchema.id, account.id));
      const right = await byPassword(account.email);
      expect([right.status, right.body]).toEqual([wrong.status, wrong.body]);
      expect(await right.device.session()).toBeNull();
    }
    await getDb().update(userSchema).set({ twoFactorEnabled: false }).where(eq(userSchema.id, account.id));

    // The code and the link of an email sent before: a wrong code's, and an expired link's.
    const code = codeOf(text);
    const right = await byCode(account.email, code);
    const other = await byCode(account.email, code === "000000" ? "111111" : "000000");
    expect([right.status, right.body]).toEqual([other.status, other.body]);
    // One that can't be read: refused as it is for an address nobody has.
    for (const sent of [{}, { otp: 123456 }, { otp: null }]) {
      const answers = await Promise.all(
        [account.email, "nobody-here@example.com"].map(async (email) => {
          const res = await new Device().post("/sign-in/email-otp", { email, ...sent });
          return [res.status, (await res.json()) as unknown];
        }),
      );
      expect(answers[0]).toEqual(answers[1]);
      expect(answers[0]).toMatchObject([400, { code: "VALIDATION_ERROR" }]);
    }
    // Nor does the code sent before tell, however often it's tried, or once it has expired.
    const nobodys = await byCode("nobody-here@example.com", code);
    const stored = eq(verificationSchema.identifier, `sign-in-otp-${account.email.toLowerCase()}`);
    const [kept] = await getDb().select().from(verificationSchema).where(stored);
    expect(kept).toBeDefined();
    for (let tries = 0; tries < 5; tries += 1) {
      const again = await byCode(account.email, "000000");
      expect([again.status, again.body]).toEqual([nobodys.status, nobodys.body]);
    }
    expect((await getDb().select().from(verificationSchema).where(stored))[0]?.value).toBe(kept?.value);
    await getDb()
      .update(verificationSchema)
      .set({ expiresAt: new Date(0) })
      .where(stored);
    const late = await byCode(account.email, code);
    expect([late.status, late.body]).toEqual([nobodys.status, nobodys.body]);

    const link = await byLink(linkOf(text));
    const expired = await byLink("no-such-token");
    expect([link.status, link.location]).toEqual([expired.status, expired.location]);
    expect(await link.device.session()).toBeNull();
    expect(await sessions()).toBe(before);

    // Asking for a new one: anyone's answer on the page, and an email with neither.
    const asked = await ask(account.email);
    const nobody = await ask("nobody-here@example.com");
    expect([asked.status, asked.body]).toEqual([nobody.status, nobody.body]);
    expect(asked.mails.map((m) => m.name)).toEqual(["passkeyOnlySignIn"]);

    const phone = new Device();
    expect((await passkeySignIn(phone, account.authenticator)).status).toBe(200);
    expect((await phone.session())?.user.id).toBe(account.id);
  });

  it.each(["admin", "support"] as const)("%s: a code step begun before makes no session", async (role) => {
    const account = await staff(role);
    const enabling = await account.device.post("/two-factor/enable", { password: PASSWORD });
    const { backupCodes } = (await enabling.json()) as { backupCodes: string[] };
    await getDb()
      .update(twoFactorSchema)
      .set({ verified: true })
      .where(eq(twoFactorSchema.userId, account.id));
    await getDb().update(userSchema).set({ twoFactorEnabled: true }).where(eq(userSchema.id, account.id));
    const { device, body } = await byPassword(account.email);
    expect(body).toMatchObject({ twoFactorRedirect: true });
    switchOn();
    const res = await device.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
    const wrong = await byPassword(account.email, "not the password at all");
    expect([res.status, await res.json()]).toEqual([wrong.status, wrong.body]);
    expect(await device.session()).toBeNull();
  });

  it.each([
    ["admin", ""],
    ["support", "&callbackURL=/app"],
  ] as const)("%s: confirming an address confirms it and signs nobody in (%s)", async (role, to) => {
    const account = await staff(role);
    await getDb().update(userSchema).set({ emailVerified: false }).where(eq(userSchema.id, account.id));
    await new Device().post("/send-verification-email", { email: account.email });
    await settle();
    const mail = sharedMemorySender()
      .sent.filter((m) => m.to === account.email && m.name === "verifyEmail")
      .at(-1);
    const lastSignIn = async () =>
      (
        await getDb()
          .select({ at: userSchema.lastSignInAt })
          .from(userSchema)
          .where(eq(userSchema.id, account.id))
      )[0]?.at;
    const before = await lastSignIn();
    switchOn();
    const device = new Device();
    const res = await device.get(`/verify-email?token=${linkOf(mail?.text ?? "")}${to}`);
    if (to) expect([res.status, res.headers.get("location")]).toEqual([302, "/app"]);
    else expect([res.status, await res.json()]).toEqual([200, { status: true, user: null }]);
    expect(await device.session()).toBeNull();
    expect(device.cookies.has(SESSION_COOKIE)).toBe(false);
    // Nobody signed in, so it is no last sign-in.
    expect(await lastSignIn()).toEqual(before);
    expect(res.headers.get("set-auth-token")).toBeNull();
    const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, account.id));
    expect(user?.emailVerified).toBe(true);
  });

  it.each(["admin", "support"] as const)(
    "%s: a password change and two-factor going on and off keep them signed in",
    async (role) => {
      const { id, device } = await staff(role);
      switchOn();
      const enabling = await device.post("/two-factor/enable", { password: PASSWORD });
      const { totpURI } = (await enabling.json()) as { totpURI: string };
      const secret = fromBase32(new URL(totpURI).searchParams.get("secret") ?? "");
      const { code } = await getAuth().api.generateTOTP({ body: { secret } });
      expect((await device.post("/two-factor/verify-totp", { code })).status).toBe(200);
      const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, id));
      expect(user?.twoFactorEnabled).toBe(true);
      expect((await device.session())?.user.id).toBe(id);
      const newPassword = "another correct horse staple";
      const changed = await device.post("/change-password", { currentPassword: PASSWORD, newPassword });
      expect(changed.status).toBe(200);
      expect((await device.session())?.user.id).toBe(id);
      expect((await device.post("/two-factor/disable", { password: newPassword })).status).toBe(200);
      expect((await device.session())?.user.id).toBe(id);
    },
  );

  it.each([
    { who: "a member with a passkey", role: "member", passkey: true, on: true, password: 401 },
    { who: "staff with no passkey", role: "admin", passkey: false, on: true, password: 200 },
    { who: "staff with one, the switch off", role: "admin", passkey: true, on: false, password: 401 },
  ] as const)("changes nothing for $who", async ({ role, passkey, on, password }) => {
    const { id, email } = await staff(role, { passkey });
    if (on) switchOn();
    expect((await byPassword(email)).status).toBe(password);
    const { mails } = await ask(email);
    const text = mails[0]?.text ?? "";
    expect((await (await byCode(email, codeOf(text))).device.session())?.user.id).toBe(id);
    expect((await (await byLink(linkOf(text))).device.session())?.user.id).toBe(id);
  });

  it("lets every way in again once staff took the lost passkey off", async () => {
    const { id, email } = await staff("admin");
    switchOn();
    expect((await byPassword(email)).status).toBe(401);
    expect(await removeStaffPasskeys({ email, reason: "Lost phone" }, process.env, noWait)).toMatchObject({
      passkeys: 1,
    });
    expect((await byPassword(email)).status).toBe(200);
    const { mails } = await ask(email);
    const text = mails.find((m) => m.name === "signInEmail")?.text ?? "";
    expect((await (await byLink(linkOf(text))).device.session())?.user.id).toBe(id);
    expect((await (await byCode(email, codeOf(text))).device.session())?.user.id).toBe(id);
  });

  it.each([false, true])(
    "removing their last says every way in is back, and /admin stays shut to those (two-factor: %s)",
    async (twoFactorEnabled) => {
      switchOn();
      const { id, email, device } = await staff("admin");
      const { mails } = await ask(email);
      expect(mails.map((m) => m.name)).toEqual(["passkeyOnlySignIn"]);
      await getDb().update(userSchema).set({ twoFactorEnabled }).where(eq(userSchema.id, id));
      const [passkey] = await passkeysOf(id);
      expect((await device.post("/passkey/delete-passkey", { id: passkey?.id })).status).toBe(200);
      await settle();
      const mail = sharedMemorySender()
        .sent.filter((m) => m.to === email && m.name === "passkeyChanged")
        .at(-1);
      expect(mail?.text).toContain(emails.text.passkeyChanged.removed.passkeyOnly);

      const needOf = async (on: Device) => {
        const user = await getAuthUser(on.headers(), { live: true });
        if (!user || "code" in user) throw new Error("no auth user");
        expect(user.id).toBe(id);
        return staffPasskeyNeed(user);
      };
      // The session that removed it (a password's), and a new one by an emailed link.
      expect(await needOf(device)).toBe("add");
      if (twoFactorEnabled) return;
      const text = (await ask(email)).mails.find((m) => m.name === "signInEmail")?.text ?? "";
      expect(await needOf((await byLink(linkOf(text))).device)).toBe("add");
    },
  );

  it("tells them in the email when a passkey is added", async () => {
    switchOn();
    const { email } = await staff("admin");
    await settle();
    const mail = sharedMemorySender()
      .sent.filter((m) => m.to === email && m.name === "passkeyChanged")
      .at(-1);
    expect(mail?.text).toContain(emails.text.passkeyChanged.added.passkeyOnly);
  });
});

describe("the session's auth facts", () => {
  it("say whether the account has a passkey and whether this session was a passkey's", async () => {
    const { device } = await signedIn();
    const facts = async (d: Device) => {
      const user = await getAuthUser(d.headers(), { live: true });
      if (!user || "code" in user) throw new Error("no auth user");
      return { hasPasskey: user.hasPasskey, passkeySignIn: user.passkeySignIn };
    };
    expect(await facts(device)).toEqual({ hasPasskey: false, passkeySignIn: false });
    const authenticator = new Authenticator();
    expect((await register(device, authenticator)).status).toBe(200);
    expect(await facts(device)).toEqual({ hasPasskey: true, passkeySignIn: false });
    const phone = new Device();
    expect((await passkeySignIn(phone, authenticator)).status).toBe(200);
    expect(await facts(phone)).toEqual({ hasPasskey: true, passkeySignIn: true });
  });
});

describe("the passkey endpoints we don't serve", () => {
  it("never renames one (/passkey/update-passkey)", async () => {
    const { device } = await signedIn();
    expect((await device.post("/passkey/update-passkey", { id: "x", name: "y" })).status).toBe(404);
  });
});

describe("removing a passkey", () => {
  it("removes only the account's own", async () => {
    const owner = await signedIn();
    expect((await register(owner.device, new Authenticator())).status).toBe(200);
    const [row] = await passkeysOf(owner.id);
    const stranger = await signedIn();
    expect((await stranger.device.post("/passkey/delete-passkey", { id: row?.id })).status).toBe(401);
    expect(await passkeysOf(owner.id)).toHaveLength(1);
  });
});

describe("the email when a passkey is added or removed", () => {
  const notices = async (to: string) => {
    await settle();
    const rows = await getDb()
      .select()
      .from(notificationOutboxSchema)
      .where(
        and(eq(notificationOutboxSchema.recipient, to), eq(notificationOutboxSchema.name, "passkeyChanged")),
      )
      .orderBy(notificationOutboxSchema.createdAt);
    return rows.map(({ subject }) => subject.match(/\b(added|removed)\b/)?.[1]);
  };

  it("is queued once on add and once on removal", async () => {
    const { id, email, device } = await signedIn();
    expect((await register(device, new Authenticator())).status).toBe(200);
    expect(await notices(email)).toEqual(["added"]);
    const [row] = await passkeysOf(id);
    expect((await device.post("/passkey/delete-passkey", { id: row?.id })).status).toBe(200);
    expect(await notices(email)).toEqual(["added", "removed"]);
  });

  it("says the password signs in again only when it does", async () => {
    /** Whether the removal's email is told to say the password is back, having removed one of `passkeys`. */
    const saysBack = async (
      passkeys: number,
      { twoFactorEnabled = false, password = true }: { twoFactorEnabled?: boolean; password?: boolean } = {},
    ) => {
      const { id, email, device } = await signedIn();
      for (let i = 0; i < passkeys; i++) {
        expect((await register(device, new Authenticator())).status).toBe(200);
      }
      await getDb().update(userSchema).set({ twoFactorEnabled }).where(eq(userSchema.id, id));
      if (!password) await getDb().delete(accountSchema).where(eq(accountSchema.userId, id));
      const [row] = await passkeysOf(id);
      expect((await device.post("/passkey/delete-passkey", { id: row?.id })).status).toBe(200);
      await settle();
      const told = vi.mocked(notify).mock.calls.filter(([, { to }]) => to === email);
      expect(told.at(-1)).toMatchObject(["passkeyChanged", { data: { change: "removed" } }]);
      return (told.at(-1)?.[1].data as { passwordBack?: boolean }).passwordBack ?? false;
    };
    expect(await saysBack(1)).toBe(true);
    expect(await saysBack(2)).toBe(false);
    expect(await saysBack(1, { twoFactorEnabled: true })).toBe(false);
    expect(await saysBack(1, { password: false })).toBe(false);
  });

  it("isn't sent for a refused add or removal", async () => {
    const { email, device } = await signedIn();
    expect((await register(device, new Authenticator(false))).status).toBe(400);
    expect((await device.post("/passkey/delete-passkey", { id: crypto.randomUUID() })).status).not.toBe(200);
    expect(await notices(email)).toEqual([]);
  });
});
