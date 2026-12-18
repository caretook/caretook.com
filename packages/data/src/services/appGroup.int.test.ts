import type { AppClientIssuer } from "./registeredAppService";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import {
  careGroupMemberSchema,
  oauthClientSchema,
  registeredAppGroupSchema,
  registeredAppMemberSchema,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";
import * as accountDeletionService from "./accountDeletionService";
import * as appGroupService from "./appGroupService";
import * as careGroupMemberService from "./careGroupMemberService";
import * as careGroupService from "./careGroupService";
import * as registeredAppService from "./registeredAppService";

// Care groups in a registered app and the roles people have there: who sees a
// group, what they see of it, who changes roles, and what ends with a
// manager's role, a group or an account.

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

const codeOf = (res: unknown) => (isError(res) ? res.code : null);

/** Every key anywhere in `value`, nested ones too. */
const keysOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(keysOf)
    : value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
      : [];

const appRows = async (groupId: string) =>
  getDb()
    .select({ userId: registeredAppMemberSchema.userId, role: registeredAppMemberSchema.role })
    .from(registeredAppMemberSchema)
    .where(eq(registeredAppMemberSchema.groupId, groupId));

describe("appGroupService", () => {
  let staff: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    staff = await createUser("app-group-staff", "admin");
  });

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
          reason: "Test app",
        },
        issuer,
      ),
    );
    return app.id;
  };

  /** A world with the app on for its group, turned on by its owner. */
  const worldWithApp = async () => {
    const world = await createWorld({ extras: ["outsider"] as const });
    const appId = await newApp();
    ok(await appGroupService.turnOn(world.u.owner.ctx, { appId, groupId: world.groupId }));
    return { ...world, appId };
  };

  /** Someone with only a role in the app (no membership), given by the owner. */
  const appOnlyPerson = async (world: Awaited<ReturnType<typeof worldWithApp>>, role = "reader") => {
    const person = await createUser("app-only");
    // Brought in as a caretaker, given a role, then removed in Caretook: the app role stays.
    const membership = ok(
      await careGroupMemberService.create(system, {
        groupId: world.groupId,
        userId: person.user.id,
        role: "caretaker",
      }),
    );
    ok(
      await appGroupService.setRole(world.u.owner.ctx, {
        appId: world.appId,
        groupId: world.groupId,
        userId: person.user.id,
        role,
      }),
    );
    ok(await careGroupMemberService.remove(system, membership!.id));
    return person;
  };

  it("starts a group with its starter as owner and the app on; at their limit it makes nothing", async () => {
    const appId = await newApp();
    const person = await createUser("starter");
    const started = ok(
      await appGroupService.start(person.ctx, {
        appId,
        group: { recipientName: "Rosa Example", preferredName: "Ro", timeZone: "Europe/Lisbon" },
      }),
    );
    expect(started).toMatchObject({
      role: "owner",
      recipient: { name: "Rosa Example", preferredName: "Ro", timeZone: "Europe/Lisbon" },
    });
    expect(ok(await appGroupService.list(person.ctx, { appId })).map((g) => g.id)).toEqual([started.id]);
    const [membership] = await getDb()
      .select({ role: careGroupMemberSchema.role })
      .from(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.groupId, started.id));
    expect(membership?.role).toBe("owner");

    await getDb().update(userSchema).set({ groupLimit: 1 }).where(eq(userSchema.id, person.user.id));
    const refused = await appGroupService.start(person.ctx, {
      appId,
      group: { recipientName: "Second Example", timeZone: "Europe/Lisbon" },
    });
    expect(codeOf(refused)).toBe("groupLimitService:atLimit");
    expect(ok(await appGroupService.list(person.ctx, { appId }))).toHaveLength(1);
    expect(ok(await careGroupService.list(person.ctx)).data).toHaveLength(1);
  });

  it("shows no group the app isn't on for, nor to a second app", async () => {
    const world = await createWorld();
    const [appId, otherApp] = [await newApp(), await newApp()];
    expect(ok(await appGroupService.list(world.u.owner.ctx, { appId }))).toEqual([]);
    expect(codeOf(await appGroupService.get(world.u.owner.ctx, { appId, groupId: world.groupId }))).toBe(
      "appGroupService:notFound",
    );

    ok(await appGroupService.turnOn(world.u.owner.ctx, { appId, groupId: world.groupId }));
    expect(ok(await appGroupService.list(world.u.owner.ctx, { appId })).map((g) => g.id)).toEqual([
      world.groupId,
    ]);
    expect(ok(await appGroupService.list(world.u.owner.ctx, { appId: otherApp }))).toEqual([]);
    expect(
      codeOf(await appGroupService.members(world.u.owner.ctx, { appId: otherApp, groupId: world.groupId })),
    ).toBe("appGroupService:notFound");
  });

  it("shows owners everyone with their Caretook role, others only the app's people, never an email or more of the recipient", async () => {
    const world = await worldWithApp();
    const { appId, groupId } = world;
    const person = await appOnlyPerson(world);

    const all = ok(await appGroupService.members(world.u.owner.ctx, { appId, groupId }));
    const byId = new Map(all.map((p) => [p.id, p]));
    expect(byId.get(world.u.viewer.user.id)).toMatchObject({ role: null, caretookRole: "viewer" });
    expect(byId.get(world.u.admin.user.id)).toMatchObject({ role: "admin", caretookRole: "admin" });
    expect(byId.get(person.user.id)).toMatchObject({ role: "reader", caretookRole: null });
    expect(all).toHaveLength(5);

    const seen = ok(await appGroupService.members(person.ctx, { appId, groupId }));
    expect(seen.map((p) => p.id).sort()).toEqual(
      [world.u.owner.user.id, world.u.admin.user.id, person.user.id].sort(),
    );
    expect(keysOf(seen)).not.toContain("caretookRole");

    // A Caretook caretaker with no app role isn't in the app at all.
    expect(codeOf(await appGroupService.members(world.u.caretaker.ctx, { appId, groupId }))).toBe(
      "appGroupService:notFound",
    );

    const groups = [
      ...ok(await appGroupService.list(person.ctx, { appId })),
      ok(await appGroupService.get(world.u.owner.ctx, { appId, groupId })),
    ];
    expect(keysOf([all, seen, groups])).not.toContain("email");
    for (const group of groups) {
      expect(Object.keys(group).sort()).toEqual(["id", "name", "recipient", "role"]);
      expect(Object.keys(group.recipient ?? {}).sort()).toEqual(["name", "preferredName", "timeZone"]);
    }
  });

  it("gives someone with only an app role no membership and nothing in Caretook", async () => {
    const world = await worldWithApp();
    const person = await appOnlyPerson(world);
    const memberships = await getDb()
      .select()
      .from(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.userId, person.user.id));
    expect(memberships).toEqual([]);
    expect(ok(await careGroupService.list(person.ctx)).data).toEqual([]);
    expect(ok(await appGroupService.list(person.ctx, { appId: world.appId }))).toMatchObject([
      { id: world.groupId, role: "reader" },
    ]);
  });

  it("lets only owners and admins set roles, never on an owner or admin, never for a stranger", async () => {
    const world = await worldWithApp();
    const { appId, groupId } = world;
    const person = await appOnlyPerson(world);
    const set = (who: { ctx: typeof world.u.owner.ctx }, userId: string, role = "editor") =>
      appGroupService.setRole(who.ctx, { appId, groupId, userId, role });

    expect(codeOf(await set(person, world.u.viewer.user.id))).toBe("appGroupService:managersOnly");
    expect(codeOf(await set(world.u.caretaker, world.u.viewer.user.id))).toBe("appGroupService:notFound");
    expect(codeOf(await set(world.u.outsider, world.u.viewer.user.id))).toBe("appGroupService:notFound");
    expect(codeOf(await set(world.u.admin, world.u.owner.user.id))).toBe("appGroupService:managedInCaretook");
    expect(codeOf(await set(world.u.owner, world.u.admin.user.id))).toBe("appGroupService:managedInCaretook");
    expect(codeOf(await set(world.u.owner, world.u.outsider.user.id))).toBe("appGroupService:notFound");
    expect(codeOf(await set(world.u.owner, world.u.viewer.user.id, "admin"))).toBe("appGroupService:invalid");

    ok(await set(world.u.admin, world.u.viewer.user.id));
    ok(await set(world.u.admin, person.user.id, "editor"));
    expect(
      codeOf(await appGroupService.removeRole(person.ctx, { appId, groupId, userId: person.user.id })),
    ).toBe("appGroupService:managersOnly");
    ok(
      await appGroupService.removeRole(world.u.owner.ctx, { appId, groupId, userId: world.u.viewer.user.id }),
    );
    expect((await appRows(groupId)).map((r) => [r.userId, r.role])).toEqual([[person.user.id, "editor"]]);
  });

  it("ends an admin's old app role when Caretook lowers them, and keeps a removed caretaker's", async () => {
    const world = await worldWithApp();
    const { appId, groupId } = world;
    // An app role given before they were made admin.
    const admin = world.u.admin;
    const adminMembership = await world.membershipOf(admin);
    ok(
      await careGroupMemberService.updateRole(world.u.owner.ctx, { id: adminMembership.id, role: "viewer" }),
    );
    ok(
      await appGroupService.setRole(world.u.owner.ctx, {
        appId,
        groupId,
        userId: admin.user.id,
        role: "editor",
      }),
    );
    ok(await careGroupMemberService.updateRole(world.u.owner.ctx, { id: adminMembership.id, role: "admin" }));
    expect(ok(await appGroupService.list(admin.ctx, { appId }))).toMatchObject([{ role: "admin" }]);

    ok(
      await careGroupMemberService.updateRole(world.u.owner.ctx, { id: adminMembership.id, role: "viewer" }),
    );
    expect(ok(await appGroupService.list(admin.ctx, { appId }))).toEqual([]);

    // A caretaker made a viewer keeps theirs; removed, they keep it too.
    const caretaker = world.u.caretaker;
    ok(
      await appGroupService.setRole(world.u.owner.ctx, {
        appId,
        groupId,
        userId: caretaker.user.id,
        role: "helper",
      }),
    );
    const membership = await world.membershipOf(caretaker);
    ok(await careGroupMemberService.updateRole(world.u.owner.ctx, { id: membership.id, role: "viewer" }));
    ok(await careGroupMemberService.remove(world.u.owner.ctx, membership.id));
    expect(ok(await appGroupService.list(caretaker.ctx, { appId }))).toMatchObject([{ role: "helper" }]);
    expect((await appRows(groupId)).map((r) => r.userId)).toEqual([caretaker.user.id]);
  });

  it("turns off for everyone in the app and back on with the roles; only owners and admins turn it", async () => {
    const world = await worldWithApp();
    const { appId, groupId } = world;
    const person = await appOnlyPerson(world);

    expect(codeOf(await appGroupService.turnOff(world.u.caretaker.ctx, { appId, groupId }))).toBe(
      "appGroupService:managersOnly",
    );
    expect(codeOf(await appGroupService.turnOff(person.ctx, { appId, groupId }))).toBe(
      "appGroupService:notFound",
    );
    expect(codeOf(await appGroupService.turnOff(world.u.outsider.ctx, { appId, groupId }))).toBe(
      "appGroupService:notFound",
    );

    ok(await appGroupService.turnOff(world.u.admin.ctx, { appId, groupId }));
    for (const who of [world.u.owner, world.u.admin, person])
      expect(ok(await appGroupService.list(who.ctx, { appId }))).toEqual([]);
    expect(ok(await appGroupService.managed(world.u.admin.ctx, { appId }))).toMatchObject([
      { id: groupId, on: false },
    ]);

    ok(await appGroupService.turnOn(world.u.admin.ctx, { appId, groupId }));
    expect(ok(await appGroupService.list(person.ctx, { appId }))).toMatchObject([{ role: "reader" }]);
    expect(ok(await appGroupService.managed(world.u.owner.ctx, { appId }))).toMatchObject([
      { id: groupId, on: true },
    ]);
    expect(ok(await appGroupService.managed(world.u.caretaker.ctx, { appId }))).toEqual([]);
  });

  it("removes the rows with the group and with the account", async () => {
    const world = await worldWithApp();
    const person = await appOnlyPerson(world);
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: person.user.id, actorId: null }),
      ),
    );
    expect(await appRows(world.groupId)).toEqual([]);

    await appOnlyPerson(world);
    ok(
      await careGroupService.remove(world.u.owner.ctx, {
        groupId: world.groupId,
        confirmName: world.group.name,
      }),
    );
    expect(await appRows(world.groupId)).toEqual([]);
    const groups = await getDb()
      .select()
      .from(registeredAppGroupSchema)
      .where(eq(registeredAppGroupSchema.groupId, world.groupId));
    expect(groups).toEqual([]);
  });

  describe("a group's only owner deleting their account", () => {
    /** An owner alone in Caretook, with someone else in the group only through the app. */
    const ownerWithAppPerson = async () => {
      const world = await worldWithApp();
      for (const who of [world.u.admin, world.u.caretaker, world.u.viewer])
        ok(await careGroupMemberService.remove(system, (await world.membershipOf(who)).id));
      await appOnlyPerson(world);
      return world;
    };
    const remove = (world: Awaited<ReturnType<typeof ownerWithAppPerson>>) =>
      accountDeletionService.remove(world.u.owner.ctx, { confirmEmail: world.u.owner.user.email });

    it("is refused while someone else has only an app role there", async () => {
      const world = await ownerWithAppPerson();
      expect(ok(await accountDeletionService.blockers(world.u.owner.ctx)).map((g) => g.id)).toEqual([
        world.groupId,
      ]);
      expect(codeOf(await remove(world))).toBe("accountDeletionService:lastOwner");
    });

    it("goes ahead once the app is off for the group", async () => {
      const world = await ownerWithAppPerson();
      ok(await appGroupService.turnOff(world.u.owner.ctx, { appId: world.appId, groupId: world.groupId }));
      expect(ok(await accountDeletionService.blockers(world.u.owner.ctx))).toEqual([]);
      ok(await remove(world));
    });

    it("goes ahead once the group has another owner", async () => {
      const world = await ownerWithAppPerson();
      const second = await createUser("second-owner");
      ok(
        await careGroupMemberService.create(system, {
          groupId: world.groupId,
          userId: second.user.id,
          role: "owner",
        }),
      );
      ok(await remove(world));
    });

    it("goes ahead once the group is deleted", async () => {
      const world = await ownerWithAppPerson();
      ok(
        await careGroupService.remove(world.u.owner.ctx, {
          groupId: world.groupId,
          confirmName: world.group.name,
        }),
      );
      ok(await remove(world));
    });
  });
});
