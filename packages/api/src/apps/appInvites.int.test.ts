import type { AuthUser } from "@caretook/data";

import { appClientIssuer, getAuth, getAuthUser } from "@caretook/auth";
import {
  appInviteModel,
  appSettingService,
  getDb,
  legalAcceptanceService,
  newError,
  registeredAppService,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, ok } from "../../../data/test/fixtures";
import { enablePasswordSignIn, signInCookies } from "../connectors/testing";
import { clientFor, codesOf } from "../testing";

// app.invite.* through the router, with real auth and the memory sender:
// who may send, the sign-up an invite makes (and every way it makes nothing),
// accepting with an account, and the token only ever in the email.

const PASSWORD = "a long enough passphrase";
const anonymous = clientFor(null);

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return sharedMemorySender().sent.filter((m) => m.to === to && m.name === "appInvite");
};

/** Plain SQL on the test database: its rows. */
const sql = async (text: string, values: unknown[]): Promise<Record<string, unknown>[]> =>
  (await getDb().$client.query<Record<string, unknown>>(text, values)).rows;

const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

const signedIn = async (label: string, role: "admin" | "member" = "member") => {
  const login = await createUser(label, role);
  await enablePasswordSignIn(login.user.id);
  const cookies = await signInCookies(login.user.email);
  const authUser = (await getAuthUser(cookies)) as AuthUser;
  return { ...login, cookies, authUser, api: clientFor(authUser) };
};
type Person = Awaited<ReturnType<typeof signedIn>>;

let staff: Person;
let admin: Person;
let outsider: Person;

beforeAll(async () => {
  [staff, admin, outsider] = await Promise.all([
    signedIn("app-invite-staff", "admin"),
    signedIn("harbor-admin"),
    signedIn("harbor-outsider"),
  ]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await sql("delete from app_setting", []);
  appSettingService.clearSettingsCache();
});

/** A new app, with `admin` as its one admin. */
const newApp = async () => {
  const { app } = ok(
    await registeredAppService.create(
      staff.ctx,
      {
        slug: `harbor-notes-${randomUUID().slice(0, 8)}`,
        name: "Harbor Notes",
        homeUrl: "https://harbor.example.com",
        termsUrl: "https://harbor.example.com/terms",
        privacyUrl: "https://harbor.example.com/privacy",
        redirectUris: ["https://harbor.example.com/auth/callback"],
        reason: "Registering a test app",
      },
      appClientIssuer(getAuth(), staff.cookies),
    ),
  );
  ok(await registeredAppService.setAdmins(staff.ctx, app.id, { emails: [admin.user.email], reason: "r" }));
  return app;
};
type App = Awaited<ReturnType<typeof newApp>>;

/** The token in the newest appInvite mail to `email`. */
const tokenFrom = async (email: string) => {
  const mail = (await mailTo(email)).at(-1);
  const token = mail?.text.match(/\/invite\/([A-Za-z0-9_-]+)/)?.[1];
  if (!token) throw new Error(`No app invite link for ${email}`);
  return token;
};

/** An invite to `email` from the app's admin, and its token. */
const invited = async (app: App, email = newAddress("invitee")) => {
  const sent = await admin.api.app.invite.send({ slug: app.slug, email });
  return { sent, email, token: await tokenFrom(email) };
};

const signUp = (token: string, email: string, password = PASSWORD) =>
  anonymous.app.invite.signUp({ token, name: "Nova Harbor", email, password, appTerms: true });

const userIdOf = async (email: string) => {
  const id = (await sql(`select id from "user" where email = $1`, [email.toLowerCase()]))[0]?.id;
  return typeof id === "string" ? id : null;
};

const appAcceptances = (userId: string) =>
  sql(`select app_id, at_sign_up from registered_app_acceptance where user_id = $1`, [userId]);

const inviteRow = async (id: string) =>
  (await sql(`select status, accepted_by from app_invite where id = $1`, [id]))[0];

describe("app.invite.send and who may", () => {
  it("an admin's send queues one appInvite; no response but the email carries the token", async () => {
    const app = await newApp();
    const { sent, email, token } = await invited(app);
    expect(sent).toMatchObject({ email, state: "usable" });
    expect(await mailTo(email)).toHaveLength(1);

    const responses = [
      sent,
      await admin.api.app.invite.list({ slug: app.slug }),
      await anonymous.app.invite.preview({ token }),
      await signUp(token, email),
    ];
    for (const response of responses) expect(JSON.stringify(response)).not.toContain(token);

    const again = await invited(app);
    const resent = await admin.api.app.invite.resend({ slug: app.slug, id: again.sent.id });
    const newToken = await tokenFrom(again.email);
    expect(newToken).not.toBe(again.token);
    expect(await mailTo(again.email)).toHaveLength(2);
    expect(JSON.stringify(resent)).not.toContain(newToken);
  });

  it("refuses a non-admin and a signed-out caller, sending nothing", async () => {
    const app = await newApp();
    const email = newAddress("not-sent");
    const { sent } = await invited(app);
    const input = { slug: app.slug, email };
    const byId = { slug: app.slug, id: sent.id };
    expect(await codesOf(outsider.api.app.invite.send(input))).toBe(
      "NOT_FOUND:registeredAppService:notFound",
    );
    expect(await codesOf(outsider.api.app.invite.resend(byId))).toBe(
      "NOT_FOUND:registeredAppService:notFound",
    );
    expect(await codesOf(outsider.api.app.invite.cancel(byId))).toBe(
      "NOT_FOUND:registeredAppService:notFound",
    );
    expect(await codesOf(outsider.api.app.invite.list({ slug: app.slug }))).toBe(
      "NOT_FOUND:registeredAppService:notFound",
    );
    expect(await codesOf(anonymous.app.invite.send(input))).toMatch(/^UNAUTHORIZED/);
    expect(await codesOf(anonymous.app.invite.list({ slug: app.slug }))).toMatch(/^UNAUTHORIZED/);
    expect(await mailTo(email)).toHaveLength(0);
  });
});

describe("app.invite.signUp", () => {
  it("makes a verified account that signs in, owing Caretook's terms, with the invite accepted", async () => {
    const app = await newApp();
    const { sent, email, token } = await invited(app);
    expect(await signUp(token, email)).toEqual({ email, verified: true });

    const userId = await userIdOf(email);
    if (!userId) throw new Error("no account made");
    await expect(signInCookies(email, PASSWORD)).resolves.toBeInstanceOf(Headers);
    expect(await appAcceptances(userId)).toEqual([{ app_id: app.id, at_sign_up: true }]);
    expect(await sql(`select 1 from legal_acceptance where user_id = $1`, [userId])).toEqual([]);
    expect(await inviteRow(sent.id)).toEqual({ status: "accepted", accepted_by: userId });
    expect(ok(await legalAcceptanceService.owesTerms(userId))).toBe(true);
  });

  it("an app's sign-in consent never makes anyone owe Caretook's terms", async () => {
    const app = await newApp();
    ok(await registeredAppService.acceptTerms(outsider.user.id, app.id));
    expect(ok(await legalAcceptanceService.owesTerms(outsider.user.id))).toBe(false);
  });

  it("another address, a weak password, a used, cancelled or expired token and the switch off make nothing", async () => {
    const app = await newApp();
    const tries: { why: string; code: string; email: string; run: () => Promise<unknown> }[] = [];

    const other = await invited(app);
    const stranger = newAddress("stranger");
    tries.push({
      why: "another address",
      code: "BAD_REQUEST:ticket:emailMismatch",
      email: stranger,
      run: () => signUp(other.token, stranger),
    });
    const weak = await invited(app);
    tries.push({
      why: "weak password",
      code: "BAD_REQUEST:ticket:weakPassword",
      email: weak.email,
      run: () => signUp(weak.token, weak.email, "short"),
    });
    const used = await invited(app);
    ok(await signUp(used.token, used.email));
    const usedAgain = await userIdOf(used.email);
    tries.push({
      why: "used",
      code: "FORBIDDEN:ticket:invalid",
      email: used.email,
      run: () => signUp(used.token, used.email),
    });
    const cancelled = await invited(app);
    await admin.api.app.invite.cancel({ slug: app.slug, id: cancelled.sent.id });
    tries.push({
      why: "cancelled",
      code: "FORBIDDEN:ticket:invalid",
      email: cancelled.email,
      run: () => signUp(cancelled.token, cancelled.email),
    });
    const expired = await invited(app);
    await sql(`update app_invite set expires_at = now() - interval '1 minute' where id = $1`, [
      expired.sent.id,
    ]);
    tries.push({
      why: "expired",
      code: "FORBIDDEN:ticket:invalid",
      email: expired.email,
      run: () => signUp(expired.token, expired.email),
    });

    for (const t of tries) expect(await codesOf(t.run()), t.why).toBe(t.code);
    for (const t of tries.filter((t) => t.why !== "used")) expect(await userIdOf(t.email), t.why).toBeNull();
    expect(await userIdOf(used.email)).toBe(usedAgain);

    const off = await invited(app);
    ok(
      await appSettingService.setSetting(staff.ctx, {
        key: "signup.appInvites",
        value: false,
        reason: "Abuse",
      }),
    );
    expect(await codesOf(signUp(off.token, off.email))).toBe("FORBIDDEN:ticket:invalid");
    expect(await userIdOf(off.email)).toBeNull();
  });

  it("an address with an account answers accountExists and makes nothing", async () => {
    const app = await newApp();
    const { sent, token } = await invited(app, outsider.user.email);
    expect(await codesOf(signUp(token, outsider.user.email))).toBe("CONFLICT:ticket:accountExists");
    expect((await appAcceptances(outsider.user.id)).filter((a) => a.app_id === app.id)).toEqual([]);
    expect(await inviteRow(sent.id)).toEqual({ status: "pending", accepted_by: null });
  });

  it("a failed accept leaves no account", async () => {
    const app = await newApp();
    const { sent, email, token } = await invited(app);
    vi.spyOn(appInviteModel, "update").mockResolvedValueOnce(
      newError({ code: "baseModel:update:nothingUpdated" }),
    );
    expect(await codesOf(signUp(token, email))).not.toBe("ok");
    expect(await userIdOf(email)).toBeNull();
    expect(await sql(`select 1 from registered_app_acceptance where app_id = $1`, [app.id])).toEqual([]);
    expect(await inviteRow(sent.id)).toEqual({ status: "pending", accepted_by: null });
  });

  it("with forNobody under a session is refused, making nothing", async () => {
    const app = await newApp();
    const { email, token } = await invited(app);
    const input = {
      token,
      name: "Nova",
      email,
      password: PASSWORD,
      appTerms: true as const,
      forNobody: true as const,
    };
    expect(await codesOf(outsider.api.app.invite.signUp(input))).toBe("UNAUTHORIZED:");
    expect(await userIdOf(email)).toBeNull();
  });
});

describe("app.invite.accept", () => {
  it("by the invited account marks it; by another is refused", async () => {
    const app = await newApp();
    const { sent, token } = await invited(app, outsider.user.email);
    expect(await codesOf(admin.api.app.invite.accept({ token }))).toBe(
      "FORBIDDEN:appInviteService:wrongEmail",
    );
    expect(await inviteRow(sent.id)).toEqual({ status: "pending", accepted_by: null });
    expect(await outsider.api.app.invite.accept({ token })).toEqual({ appId: app.id });
    expect(await inviteRow(sent.id)).toEqual({ status: "accepted", accepted_by: outsider.user.id });
  });
});
