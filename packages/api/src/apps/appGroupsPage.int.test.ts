import type { AppClientIssuer, AuthUser } from "@caretook/data";

import {
  appGroupService,
  appSettingSchema,
  appSettingService,
  getDb,
  oauthClientSchema,
  registeredAppService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, ok } from "../../../data/test/fixtures";
import { TEST_ORIGIN } from "../connectors/testing";
import { appGroupsPath, loadAppGroups, submitAppGroups } from "./appGroupsPage";

// The page that turns an app on or off for a person's care groups, as the
// web route drives it: what it lists, what each switch does, and what it
// refuses (a group they don't manage, turning on without two-factor once its
// date has come, another origin's post, an unknown or turned-off app).

const HOME = "https://harbor.example.com";

const issuer: AppClientIssuer = {
  issue: async ({ name, redirectUris }) => {
    const clientId = `app-${randomUUID()}`;
    await getDb()
      .insert(oauthClientSchema)
      .values({ clientId, name, redirectUris, scopes: ["openid", "profile", "email"] });
    return { clientId, clientSecret: `secret-${randomUUID()}` };
  },
  rotate: () => Promise.resolve({ clientSecret: "unused" }),
  setDisabled: () => Promise.resolve(null),
  update: () => Promise.resolve(null),
};

let staff: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  staff = await createUser("app-groups-staff", "admin");
});

afterEach(async () => {
  await getDb().delete(appSettingSchema);
  appSettingService.clearSettingsCache();
});

const newApp = async () =>
  ok(
    await registeredAppService.create(
      staff.ctx,
      {
        slug: `harbor-notes-${randomUUID().slice(0, 8)}`,
        name: "Harbor Notes",
        homeUrl: HOME,
        termsUrl: `${HOME}/terms`,
        privacyUrl: `${HOME}/privacy`,
        redirectUris: [`${HOME}/auth/callback`],
        reason: "Test app",
      },
      issuer,
    ),
  ).app;

type App = Awaited<ReturnType<typeof newApp>>;

const pageRequest = (app: App, init: RequestInit = {}, search = "") =>
  new Request(`${TEST_ORIGIN}${appGroupsPath(app.slug)}${search}`, init);

const load = (app: App, authUser: AuthUser | null, search = "") =>
  loadAppGroups({
    request: pageRequest(app, {}, search),
    slug: app.slug,
    readAuthUser: () => Promise.resolve(authUser),
  });

const post = (
  app: App,
  authUser: AuthUser | null,
  fields: Record<string, string>,
  origin: string | null = TEST_ORIGIN,
) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return submitAppGroups({
    request: pageRequest(app, { method: "POST", headers: origin ? { origin } : {} }),
    slug: app.slug,
    readAuthUser: () => Promise.resolve(authUser),
    form,
  });
};

const turn = (app: App, authUser: AuthUser, groupId: string, intent: "on" | "off") =>
  post(app, authUser, { groupId, intent, forUser: authUser.id });

/** The group ids `authUser` sees in the app. */
const seenInApp = async (app: App, authUser: AuthUser) =>
  ok(await appGroupService.list({ authUser }, { appId: app.id })).map((g) => g.id);

/** Two-factor required from a date long past. */
const requireTwoFactor = async () => {
  await getDb()
    .insert(appSettingSchema)
    .values({ key: "security.twoFactorRequiredFrom", value: "2020-01-01T00:00:00.000Z" });
  appSettingService.clearSettingsCache();
};

describe("the app's groups page", () => {
  it("lists the groups the person manages with their state, and none they are only a caretaker in", async () => {
    const app = await newApp();
    const world = await createWorld({ members: ["admin", "caretaker"] as const });
    const owner = world.u.owner.ctx.authUser;
    const theirOwn = await createGroup(world.u.admin);
    // The owner is only a caretaker in someone else's group: it isn't listed.
    await createGroup(world.u.caretaker, [{ user: world.u.owner.user, role: "caretaker" }]);
    ok(await appGroupService.turnOn({ authUser: owner }, { appId: app.id, groupId: world.groupId }));

    const page = await load(app, owner);
    if (!("state" in page) || page.state !== "groups") throw new Error(`no page: ${JSON.stringify(page)}`);
    expect(page.groups).toEqual([{ id: world.groupId, name: "Test Family", on: true }]);

    const admin = await load(app, world.u.admin.ctx.authUser);
    if (!("state" in admin) || admin.state !== "groups") throw new Error("no page");
    expect(new Map(admin.groups.map((g) => [g.id, g.on]))).toEqual(
      new Map([
        [world.groupId, true],
        [theirOwn.group.id, false],
      ]),
    );
    const caretaker = await load(app, world.u.caretaker.ctx.authUser);
    if (!("state" in caretaker) || caretaker.state !== "groups") throw new Error("no page");
    expect(caretaker.groups.map((g) => g.id)).not.toContain(world.groupId);
  });

  it("turning on makes the group readable to the app; turning off ends it", async () => {
    const app = await newApp();
    const world = await createWorld({ members: ["caretaker"] as const });
    const owner = world.u.owner.ctx.authUser;
    expect(await seenInApp(app, owner)).toEqual([]);

    expect(await turn(app, owner, world.groupId, "on")).toEqual({
      ok: true,
      groupId: world.groupId,
      on: true,
    });
    expect(await seenInApp(app, owner)).toEqual([world.groupId]);

    expect(await turn(app, owner, world.groupId, "off")).toEqual({
      ok: true,
      groupId: world.groupId,
      on: false,
    });
    expect(await seenInApp(app, owner)).toEqual([]);
  });

  it("refuses a group the person doesn't manage, as not found", async () => {
    const app = await newApp();
    const world = await createWorld({ members: ["caretaker"] as const, extras: ["outsider"] as const });
    for (const who of [world.u.caretaker, world.u.outsider]) {
      expect(await turn(app, who.ctx.authUser, world.groupId, "on")).toEqual({
        ok: false,
        groupId: world.groupId,
        error: "notFound",
      });
    }
    expect(await seenInApp(app, world.u.owner.ctx.authUser)).toEqual([]);
  });

  it("with the two-factor date past and no two-factor, refuses turning on and lets turning off through", async () => {
    const app = await newApp();
    const world = await createWorld({ members: [] as const });
    const owner = world.u.owner.ctx.authUser;
    ok(await appGroupService.turnOn({ authUser: owner }, { appId: app.id, groupId: world.groupId }));
    await requireTwoFactor();

    expect(await turn(app, owner, world.groupId, "off")).toMatchObject({ ok: true, on: false });
    expect(await turn(app, owner, world.groupId, "on")).toEqual({
      ok: false,
      groupId: world.groupId,
      error: "twoFactor",
    });
    expect(await seenInApp(app, owner)).toEqual([]);
    const withTwoFactor = { ...owner, twoFactorEnabled: true };
    expect(await turn(app, withTwoFactor, world.groupId, "on")).toMatchObject({ ok: true, on: true });
  });

  it("sends a signed-out person to the app's sign-in and back here", async () => {
    const app = await newApp();
    const page = await load(app, null);
    if (!("state" in page) || page.state !== "redirect") throw new Error("no redirect");
    const to = new URL(page.to, TEST_ORIGIN);
    expect(to.pathname).toBe("/sign-in");
    expect(to.searchParams.get("redirectTo")).toBe(appGroupsPath(app.slug));

    const world = await createWorld({ members: [] as const });
    const posted = await post(app, null, { groupId: world.groupId, intent: "on" });
    expect(posted).toEqual({ redirect: page.to });
  });

  it("is not found for an unknown or turned-off app", async () => {
    const app = await newApp();
    const world = await createWorld({ members: [] as const });
    const owner = world.u.owner.ctx.authUser;
    const unknown = { ...app, slug: `harbor-notes-${randomUUID().slice(0, 8)}` };
    expect(await load(unknown, owner)).toEqual({ state: "notFound" });

    ok(await registeredAppService.disable(staff.ctx, app.id, { reason: "Test off" }, issuer));
    expect(await load(app, owner)).toEqual({ state: "notFound" });
    expect(await turn(app, owner, world.groupId, "on")).toEqual({
      ok: false,
      groupId: world.groupId,
      error: "notFound",
    });
  });

  it("refuses a post from another origin, or with none, and changes nothing", async () => {
    const app = await newApp();
    const world = await createWorld({ members: [] as const });
    const owner = world.u.owner.ctx.authUser;
    for (const origin of ["https://elsewhere.example.com", null]) {
      const posted = await post(app, owner, { groupId: world.groupId, intent: "on" }, origin);
      if (!("response" in posted)) throw new Error(`not refused: ${JSON.stringify(posted)}`);
      expect(posted.response.status).toBe(403);
    }
    expect(await seenInApp(app, owner)).toEqual([]);
  });

  it("changes nothing for a form shown to another account", async () => {
    const app = await newApp();
    const world = await createWorld({ members: [] as const });
    const owner = world.u.owner.ctx.authUser;
    const posted = await post(app, owner, { groupId: world.groupId, intent: "on", forUser: randomUUID() });
    expect(posted).toMatchObject({ ok: false, error: "otherUser" });
    expect(await seenInApp(app, owner)).toEqual([]);
  });

  it("sends Done to the app's home address whatever the link says", async () => {
    const app = await newApp();
    const owner = (await createWorld({ members: [] as const })).u.owner.ctx.authUser;
    const page = await load(app, owner, `?redirectTo=${encodeURIComponent("https://elsewhere.example.com")}`);
    if (!("state" in page) || page.state !== "groups") throw new Error("no page");
    expect(page.app.homeUrl).toBe(HOME);
  });
});
