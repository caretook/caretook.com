import { validateAppToken } from "@caretook/auth";
import { appGroupService, appSettingService, getDb, legalAcceptanceService } from "@caretook/data";
import { appSettingSchema } from "@caretook/data/schema";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../../data/test/fixtures";
import { TEST_ORIGIN } from "../../connectors/testing";
import { createRateLimiter } from "../../rateLimit";
import { appSignIn, registerApp, signedIn, type Person, type TestApp } from "../testing";
import { APP_ENDPOINTS } from "./endpoints";
import { createAppApiHandler } from "./http";

// The apps' care group calls through the API's handler, with real tokens.
// A test that sets an app setting puts it back: left on, the worker's next
// file inherits it (two-factor required failed deletionAdmin's, B-2703).

afterEach(async () => {
  await getDb().delete(appSettingSchema);
  appSettingService.clearSettingsCache();
});

const handler = createAppApiHandler({
  validate: validateAppToken(),
  origin: TEST_ORIGIN,
  limiter: createRateLimiter({ limit: 10_000, windowMs: 60_000 }),
  ipLimiter: createRateLimiter({ limit: 10_000, windowMs: 60_000 }),
});

const call = async (token: string, method: string, path: string, body?: unknown) => {
  const res = await handler(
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
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & {
      error?: { code: string; field?: string };
    },
  };
};

type Member = { id: string; role: string | null; caretookRole?: string | null };

/** Plain SQL on the test database (this package doesn't depend on drizzle-orm). */
const sql = (text: string, values: unknown[]) => getDb().$client.query(text, values);

describe("the apps' group calls", () => {
  let app: TestApp;
  let owner: Person;
  let admin: Person;
  let helper: Person;
  let tokens: { owner: string; admin: string; helper: string };
  let groupId: string;
  let caretakerId: string;

  const tokenFor = async (person: Person) => (await appSignIn(app, person)).access_token;
  const membersOf = async (token: string) =>
    (await call(token, "GET", `/groups/${groupId}/members`)).body.members as Member[];

  beforeAll(async () => {
    app = await registerApp(await signedIn("api-groups-staff", "admin"));
    owner = await signedIn("api-groups-owner");
    admin = await signedIn("api-groups-admin");
    helper = await signedIn("api-groups-helper");
    const caretaker = await createUser("api-groups-caretaker");
    caretakerId = caretaker.user.id;
    const { group } = await createGroup(owner, [
      { user: admin.user, role: "admin" },
      { user: helper.user, role: "caretaker" },
      { user: caretaker.user, role: "caretaker" },
    ]);
    groupId = group.id;
    ok(await appGroupService.turnOn(owner.ctx, { appId: app.id, groupId }));
    tokens = {
      owner: await tokenFor(owner),
      admin: await tokenFor(admin),
      helper: await tokenFor(helper),
    };
  });

  it("starts a group for someone with no two-factor, past its date, and owing Caretook's terms", async () => {
    const person = await signedIn("api-groups-starter");
    const token = await tokenFor(person);
    await getDb()
      .insert(appSettingSchema)
      .values({ key: "security.twoFactorRequiredFrom", value: "2020-01-01T00:00:00.000Z" });
    appSettingService.clearSettingsCache();
    // As an account made through this app's invite: Caretook's terms still owed.
    await sql("update registered_app_acceptance set at_sign_up = true where user_id = $1", [person.user.id]);
    expect(ok(await legalAcceptanceService.owesTerms(person.user.id))).toBe(true);
    expect(person.authUser.twoFactorEnabled).toBeFalsy();
    const started = await call(token, "POST", "/groups", {
      recipientName: "Rosa Example",
      preferredName: "Ro",
      timeZone: "Europe/Lisbon",
    });
    expect(started.status).toBe(201);
    expect(started.body).toMatchObject({ role: "owner", name: "Ro's care" });
    const listed = await call(token, "GET", "/groups");
    expect(listed.body.groups).toEqual([started.body]);

    await sql(`update "user" set group_limit = 1 where id = $1`, [person.user.id]);
    const refused = await call(token, "POST", "/groups", { recipientName: "Second Example" });
    expect(refused.status).toBe(409);
    expect(refused.body.error?.code).toBe("groupLimitReached");

    const invalid = await call(token, "POST", "/groups", { recipientName: " " });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error?.field).toBe("recipientName");
  });

  it("answers a group the app isn't on for as it answers an unknown one, on every call", async () => {
    const { group } = await createGroup(owner);
    for (const id of [group.id, "8f6d2a52-3b0c-4d4e-9a51-1f2e3d4c5b6a"]) {
      const calls = [
        call(tokens.owner, "GET", `/groups/${id}`),
        call(tokens.owner, "GET", `/groups/${id}/recipient`),
        call(tokens.owner, "GET", `/groups/${id}/members`),
        call(tokens.owner, "PUT", `/groups/${id}/members/${owner.user.id}`, { role: "reader" }),
        call(tokens.owner, "DELETE", `/groups/${id}/members/${owner.user.id}`),
      ];
      for (const res of await Promise.all(calls)) {
        expect(res.status).toBe(404);
        expect(res.body.error?.code).toBe("notFound");
      }
    }
    const rows = await sql("select 1 from registered_app_group where group_id = $1", [group.id]);
    expect(rows.rows).toEqual([]);
  });

  it("gives an app only the recipient's name, preferred name and time zone", async () => {
    const res = await call(tokens.owner, "GET", `/groups/${groupId}/recipient`);
    expect(res.body).toEqual({
      name: "Edith Example",
      preferredName: null,
      timeZone: "America/Los_Angeles",
    });
  });

  it("lets an admin give, change and take away a role, and shows members by who asks", async () => {
    const path = `/groups/${groupId}/members/${helper.user.id}`;
    // A Caretook caretaker with no app role is out of the app's reach.
    expect((await call(tokens.helper, "GET", `/groups/${groupId}`)).status).toBe(404);

    const given = await call(tokens.admin, "PUT", path, { role: "reader" });
    expect(given.status).toBe(200);
    expect(given.body).toEqual({
      id: helper.user.id,
      name: helper.user.name,
      picture: null,
      role: "reader",
      caretookRole: "caretaker",
    });
    expect((await call(tokens.helper, "GET", "/me")).body.id).toBe(given.body.id);
    expect((await call(tokens.admin, "PUT", path, { role: "helper" })).body.role).toBe("helper");

    const all = await membersOf(tokens.admin);
    expect(all).toHaveLength(4);
    expect(all.find((m) => m.id === caretakerId)).toMatchObject({ role: null, caretookRole: "caretaker" });
    const seen = await membersOf(tokens.helper);
    expect(seen.map((m) => m.id).sort()).toEqual([owner.user.id, admin.user.id, helper.user.id].sort());
    expect(seen.every((m) => !("caretookRole" in m) && !("email" in m))).toBe(true);

    const reserved = await call(tokens.admin, "PUT", path, { role: "admin" });
    expect(reserved.status).toBe(400);
    expect(reserved.body.error?.field).toBe("role");
    for (const res of [
      await call(tokens.helper, "PUT", path, { role: "reader" }),
      await call(tokens.helper, "DELETE", path),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.error?.code).toBe("managersOnly");
    }
    const ownerPath = `/groups/${groupId}/members/${owner.user.id}`;
    for (const res of [
      await call(tokens.admin, "PUT", ownerPath, { role: "reader" }),
      await call(tokens.admin, "DELETE", ownerPath),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error?.code).toBe("managedInCaretook");
    }

    expect((await call(tokens.admin, "DELETE", path)).status).toBe(204);
    expect((await call(tokens.helper, "GET", `/groups/${groupId}`)).status).toBe(404);
  });

  it("has each group call in the description", async () => {
    const res = await call(tokens.owner, "GET", "/openapi.json");
    const paths = res.body.paths as Record<string, Record<string, unknown>>;
    for (const endpoint of APP_ENDPOINTS) {
      expect(paths[endpoint.path]).toHaveProperty(endpoint.method.toLowerCase());
    }
    expect(Object.keys(paths)).toEqual(
      expect.arrayContaining([
        "/groups",
        "/groups/{groupId}",
        "/groups/{groupId}/recipient",
        "/groups/{groupId}/members",
        "/groups/{groupId}/members/{userId}",
      ]),
    );
  });
});
