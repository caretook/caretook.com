import { validateAppToken } from "@caretook/auth";
import { appGroupService, appSettingService, getDb, memoryStore } from "@caretook/data";
import { appSettingSchema, ATTESTATION_TEXT } from "@caretook/data/schema";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../../data/test/fixtures";
import { TEST_ORIGIN } from "../../connectors/testing";
import { createRateLimiter, createUserLimits } from "../../rateLimit";
import { clientFor } from "../../testing";
import { appSignIn, registerApp, signedIn, type Person, type TestApp } from "../testing";
import { createAppApiHandler } from "./http";

// The apps' group invites through the API's handler, with real tokens: who
// may send and cancel, every refusal's code, the email, and what signing up
// from it gives.

const PASSWORD = "a long enough passphrase";
const anonymous = clientFor(null);
const roomy = () => createRateLimiter({ limit: 10_000, windowMs: 60_000 });

const handlerWith = (userLimits?: ReturnType<typeof createUserLimits>) =>
  createAppApiHandler({
    validate: validateAppToken(),
    origin: TEST_ORIGIN,
    limiter: roomy(),
    ipLimiter: roomy(),
    ...(userLimits ? { userLimits } : {}),
  });
const handler = handlerWith();

const call = async (token: string, method: string, path: string, body?: unknown, using = handler) => {
  const res = await using(
    new Request(`${TEST_ORIGIN}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { clientIp: "203.0.113.9" },
  );
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & {
      error?: { code: string; field?: string };
    },
  };
};

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return sharedMemorySender().sent.filter((m) => m.to === to && m.name === "appInvite");
};

/** The token in the newest appInvite mail to `email`. */
const tokenFrom = async (email: string) => {
  const token = (await mailTo(email)).at(-1)?.text.match(/\/invite\/([A-Za-z0-9_-]+)/)?.[1];
  if (!token) throw new Error(`No app invite link for ${email}`);
  return token;
};

/** Plain SQL on the test database: its rows. */
const sql = async (text: string, values: unknown[]): Promise<Record<string, unknown>[]> =>
  (await getDb().$client.query<Record<string, unknown>>(text, values)).rows;

const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

const signUp = (token: string, email: string, consent = false) =>
  anonymous.app.invite.signUp({
    token,
    name: "Nova Harbor",
    email,
    password: PASSWORD,
    appTerms: true,
    ...(consent ? { consent: true as const } : {}),
  });

const userIdOf = async (email: string) => {
  const id = (await sql(`select id from "user" where email = $1`, [email]))[0]?.id;
  return typeof id === "string" ? id : null;
};

const setting = async (key: "security.twoFactorRequiredFrom" | "signup.appInvites", value: unknown) => {
  await getDb().insert(appSettingSchema).values({ key, value });
  appSettingService.clearSettingsCache();
};

afterEach(async () => {
  await sql("delete from app_setting", []);
  appSettingService.clearSettingsCache();
});

describe("the apps' group invites", () => {
  let app: TestApp;
  let owner: Person;
  let helper: Person;
  let caretakerEmail: string;
  let tokens: { owner: string; helper: string };
  let groupId: string;
  let invites: string;

  const tokenFor = async (person: Person) => (await appSignIn(app, person)).access_token;
  const invite = (body: unknown, token = tokens.owner) => call(token, "POST", invites, body);

  beforeAll(async () => {
    app = await registerApp(await signedIn("api-invites-staff", "admin"));
    owner = await signedIn("api-invites-owner");
    helper = await signedIn("api-invites-helper");
    const caretaker = await createUser("api-invites-caretaker");
    caretakerEmail = caretaker.user.email;
    const { group } = await createGroup(owner, [
      { user: helper.user, role: "caretaker" },
      { user: caretaker.user, role: "caretaker" },
    ]);
    groupId = group.id;
    invites = `/groups/${groupId}/invites`;
    ok(await appGroupService.turnOn(owner.ctx, { appId: app.id, groupId }));
    ok(
      await appGroupService.setRole(owner.ctx, {
        appId: app.id,
        groupId,
        userId: helper.user.id,
        role: "reader",
      }),
    );
    tokens = { owner: await tokenFor(owner), helper: await tokenFor(helper) };
  });

  it("emails an app role's invite naming the group, and signing up from it gives the role", async () => {
    const email = newAddress("reader");
    const sent = await invite({ email, role: "reader" });
    expect(sent.status).toBe(201);
    expect(Object.keys(sent.body).sort()).toEqual(["email", "expiresAt", "id", "role"]);
    expect(sent.body).toMatchObject({ email, role: "reader" });

    const mail = await mailTo(email);
    expect(mail).toHaveLength(1);
    expect(mail[0]!.subject).toContain("Harbor Notes");
    expect(mail[0]!.text).toContain("Edith");

    await signUp(await tokenFrom(email), email);
    const userId = await userIdOf(email);
    expect(
      await sql(
        "select role from registered_app_member where app_id = $1 and group_id = $2 and user_id = $3",
        [app.id, groupId, userId],
      ),
    ).toEqual([{ role: "reader" }]);
    expect(
      await sql("select 1 from care_group_member where group_id = $1 and user_id = $2", [groupId, userId]),
    ).toEqual([]);
  });

  it("asks an admin invite for the attestation, and its joiner for consent", async () => {
    const email = newAddress("admin");
    const unattested = await invite({ email, role: "admin" });
    expect(unattested.status).toBe(400);
    expect(unattested.body.error?.field).toBe("attested");
    expect(await mailTo(email)).toEqual([]);

    expect((await invite({ email, role: "admin", attested: true })).status).toBe(201);
    const token = await tokenFrom(email);
    await expect(signUp(token, email)).rejects.toThrow();
    expect(await userIdOf(email)).toBeNull();

    await signUp(token, email, true);
    const userId = await userIdOf(email);
    expect(
      await sql("select role from care_group_member where group_id = $1 and user_id = $2", [groupId, userId]),
    ).toEqual([{ role: "admin" }]);
    expect(
      await sql("select 1 from care_group_consent where group_id = $1 and user_id = $2", [groupId, userId]),
    ).toHaveLength(1);
  });

  it("refuses each way with its own code, and sends nothing for any", async () => {
    const email = newAddress("refused");
    const cases: [unknown, string | undefined, number, string][] = [
      [{ email, role: "owner" }, tokens.owner, 400, "badRequest"],
      [{ email, role: "reader" }, tokens.helper, 403, "managersOnly"],
      [{ email: helper.user.email, role: "reader" }, tokens.owner, 409, "alreadyHasRole"],
      [{ email: caretakerEmail, role: "admin", attested: true }, tokens.owner, 409, "alreadyInCaretookGroup"],
    ];
    for (const [body, token, status, code] of cases) {
      const res = await invite(body, token);
      expect([res.status, res.body.error?.code]).toEqual([status, code]);
    }
    const { group: elsewhere } = await createGroup(owner);
    const outOfReach = await call(tokens.owner, "POST", `/groups/${elsewhere.id}/invites`, {
      email,
      role: "reader",
    });
    expect([outOfReach.status, outOfReach.body.error?.code]).toEqual([404, "notFound"]);
    expect(await mailTo(email)).toEqual([]);

    expect((await invite({ email, role: "reader" })).status).toBe(201);
    const again = await invite({ email, role: "editor" });
    expect([again.status, again.body.error?.code]).toEqual([409, "alreadyInvited"]);
    expect(await mailTo(email)).toHaveLength(1);
  });

  it("stops at the app's daily limit and while staff have invites switched off", async () => {
    const day = newAddress("daily");
    await sql(
      `insert into app_invite_day (app_id, day, count) values ($1, (now() at time zone 'UTC')::date, 100)
       on conflict (app_id, day) do update set count = 100`,
      [app.id],
    );
    try {
      const res = await invite({ email: day, role: "reader" });
      expect([res.status, res.body.error?.code]).toEqual([409, "appInviteLimit"]);
    } finally {
      await sql("delete from app_invite_day where app_id = $1", [app.id]);
    }

    const off = newAddress("off");
    await setting("signup.appInvites", false);
    const res = await invite({ email: off, role: "reader" });
    expect([res.status, res.body.error?.code]).toEqual([403, "invitesUnavailable"]);
    expect([...(await mailTo(day)), ...(await mailTo(off))]).toEqual([]);
  });

  it("counts invites against the person's hourly invite emails", async () => {
    const limited = handlerWith(
      createUserLimits({ enabled: true, limits: { inviteEmail: { limit: 1 } }, store: () => memoryStore() }),
    );
    const first = await call(
      tokens.owner,
      "POST",
      invites,
      { email: newAddress("hour"), role: "reader" },
      limited,
    );
    expect(first.status).toBe(201);
    const past = await call(
      tokens.owner,
      "POST",
      invites,
      { email: newAddress("hour"), role: "reader" },
      limited,
    );
    expect([past.status, past.body.error?.code]).toEqual([429, "tooManyRequests"]);
    expect(Number(past.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("counts an invite against the hourly invite emails only once it passes its checks", async () => {
    const limited = handlerWith(
      createUserLimits({ enabled: true, limits: { inviteEmail: { limit: 1 } }, store: () => memoryStore() }),
    );
    const send = (path: string, body: unknown) => call(tokens.owner, "POST", path, body, limited);
    const { group: elsewhere } = await createGroup(owner);
    const refused = [
      await send(invites, { email: "not an address", role: "reader" }),
      await send(`/groups/${elsewhere.id}/invites`, { email: newAddress("hour-off"), role: "reader" }),
    ];
    expect(refused.map((res) => res.status)).toEqual([400, 404]);
    expect((await send(invites, { email: newAddress("hour-after"), role: "reader" })).status).toBe(201);
  });

  it("asks two-factor for an admin invite past its date, but not for an app role or a cancel", async () => {
    await setting("security.twoFactorRequiredFrom", "2020-01-01T00:00:00.000Z");
    expect(owner.authUser.twoFactorEnabled).toBeFalsy();
    const admin = newAddress("2fa-admin");
    const refused = await invite({ email: admin, role: "admin", attested: true });
    expect([refused.status, refused.body.error?.code]).toEqual([403, "twoFactorRequired"]);
    expect(await mailTo(admin)).toEqual([]);

    const email = newAddress("2fa-reader");
    const sent = await invite({ email, role: "reader" });
    expect(sent.status).toBe(201);
    const token = await tokenFrom(email);
    const cancel = `${invites}/${String(sent.body.id)}`;

    const byHelper = await call(tokens.helper, "DELETE", cancel);
    expect([byHelper.status, byHelper.body.error?.code]).toEqual([403, "managersOnly"]);
    expect((await call(tokens.owner, "DELETE", cancel)).status).toBe(204);
    await expect(signUp(token, email)).rejects.toThrow();
    expect(await userIdOf(email)).toBeNull();
    const twice = await call(tokens.owner, "DELETE", cancel);
    expect([twice.status, twice.body.error?.code]).toEqual([404, "notFound"]);
  });

  it("tells apps, in the description, what an admin can open and the words the inviter confirms", async () => {
    const doc = (await call(tokens.owner, "GET", "/openapi.json")).body as {
      paths: Record<string, { post?: { description?: string } }>;
    };
    const description = doc.paths["/groups/{groupId}/invites"]?.post?.description ?? "";
    expect(description).toContain("care records");
    expect(description).toContain(ATTESTATION_TEXT);
  });
});
