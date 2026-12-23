import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";
import type { HeldMember } from "../models";

import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { GROUP_ROLE_NAMES } from "../constants";
import { afterCommit, getDb, withTransaction } from "../db";
import {
  careGroupInviteSchema,
  connectorGrantSchema,
  googleCalendarConnectionSchema,
  memberCalendarSettingSchema,
  oauthClientSchema,
  reminderOverrideSchema,
  todoSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { fakeGoogleCalendar, setCalendarBackgroundRunner, setGoogleCalendarClient } from "../google";
import { careGroupMemberModel } from "../models";
import {
  calendarSettingService,
  careGroupInviteService,
  careGroupMemberService,
  careGroupService,
  connectorGrantService,
  emergencyListService,
  googleConnectionService,
  timelineEntryService,
  todoService,
  memberSharingService,
  userContactService,
  userService,
} from ".";

// The member role matrix: every role, and a user
// outside the group, against every member action, at the service that owns
// the rules. Owners and admins manage members; only an owner adds, makes,
// changes or removes an owner; the last owner stays one; anyone may leave.
// The router and the connector only pass these answers through. Every test
// builds its own world. All data is fictional.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

type Actor = GroupRoleName | "outsider";
const OTHERS = GROUP_ROLE_NAMES.filter((r) => r !== "owner");
const ACTORS: readonly Actor[] = [...GROUP_ROLE_NAMES, "outsider"];
const isManager = (actor: Actor) => actor === "owner" || actor === "admin";

/** A group with one member in every role, one owner, and an outsider. */
const matrixWorld = async () => {
  const w = await createWorld({ members: OTHERS, extras: ["outsider"] });
  const ids = Object.fromEntries(
    await Promise.all(GROUP_ROLE_NAMES.map(async (r) => [r, (await w.membershipOf(w.u[r])).id] as const)),
  ) as Record<GroupRoleName, string>;
  /** Every member's role, by the role they started with. */
  const roles = async () => {
    const rows = ok(
      await careGroupMemberService.list(system, { filter: { groupId: { type: "eq", value: w.groupId } } }),
    );
    const byUser = new Map(rows.data.map((m) => [m.userId, m.role]));
    return Object.fromEntries(GROUP_ROLE_NAMES.map((r) => [r, byUser.get(w.u[r].user.id) ?? null]));
  };
  const SEEDED = Object.fromEntries(GROUP_ROLE_NAMES.map((r) => [r, r]));
  return { ...w, ids, roles, SEEDED };
};

describe("careGroupMemberService.updateRole: the matrix", () => {
  /** What `actor` gets for giving the member who is `target` the role `to` (one owner in the group). */
  const expected = (actor: Actor, target: GroupRoleName, to: GroupRoleName) => {
    if (actor === "outsider") return "careGroupMemberService:notFound";
    if (target === to) return "ok";
    if (target === "owner" || to === "owner") {
      if (actor !== "owner") return "careGroupMemberService:ownerOnly";
      return target === "owner" ? "careGroupMemberService:lastOwner" : "ok";
    }
    return isManager(actor) ? "ok" : "baseModel:update:nothingUpdated";
  };

  it.each(ACTORS)(
    "answers a %s for every member and every role, changing only what it allows",
    async (actor) => {
      const w = await matrixWorld();
      for (const target of GROUP_ROLE_NAMES) {
        for (const to of GROUP_ROLE_NAMES) {
          const want = expected(actor, target, to);
          const res = await careGroupMemberService.updateRole(w.u[actor].ctx, {
            id: w.ids[target],
            role: to,
          });
          const label = `${actor} makes ${target} ${to}`;
          expect(codeOf(res), label).toBe(want);
          expect(await w.roles(), label).toEqual({ ...w.SEEDED, [target]: want === "ok" ? to : target });
          if (want === "ok")
            ok(await careGroupMemberService.updateRole(system, { id: w.ids[target], role: target }));
        }
      }
    },
  );

  it("lets an owner change another owner once there are two, and then the last one stays", async () => {
    const w = await matrixWorld();
    const owner = w.u.owner.ctx;
    ok(await careGroupMemberService.updateRole(owner, { id: w.ids.admin, role: "owner" }));
    // A member who is not an owner still can't touch one, however many there are.
    expect(
      codeOf(await careGroupMemberService.updateRole(w.u.caretaker.ctx, { id: w.ids.admin, role: "viewer" })),
    ).toBe("careGroupMemberService:ownerOnly");
    expect(
      ok(await careGroupMemberService.updateRole(owner, { id: w.ids.owner, role: "viewer" })),
    ).toMatchObject({
      role: "viewer",
    });
    // The new owner is now the last one, and the old one can't manage owners.
    expect(
      codeOf(await careGroupMemberService.updateRole(w.u.admin.ctx, { id: w.ids.admin, role: "caretaker" })),
    ).toBe("careGroupMemberService:lastOwner");
    expect(codeOf(await careGroupMemberService.updateRole(owner, { id: w.ids.admin, role: "viewer" }))).toBe(
      "careGroupMemberService:ownerOnly",
    );
    expect(await w.roles()).toEqual({ ...w.SEEDED, owner: "viewer", admin: "owner" });
  });

  it("never moves a membership to another group or user", async () => {
    const w = await matrixWorld();
    expect(
      codeOf(
        await careGroupMemberModel.update({
          ...w.u.owner.ctx,
          filter: { id: { type: "eq", value: w.ids.viewer } },
          data: { userId: w.u.outsider.user.id },
        }),
      ),
    ).toBe("permissions:fieldUnauthorized");
  });
});

describe("careGroupMemberService.remove: the matrix", () => {
  /** What `actor` gets for removing the member who is `target` (one owner in the group). */
  const expected = (actor: Actor, target: GroupRoleName) => {
    if (actor === "outsider") return "careGroupMemberService:notFound";
    if (target === "owner")
      return actor === "owner" ? "careGroupMemberService:lastOwner" : "careGroupMemberService:ownerOnly";
    if (actor === target || isManager(actor)) return "ok";
    return "baseModel:remove:nothingRemoved";
  };

  it.each(ACTORS)("answers a %s for every member, removing only what it allows", async (actor) => {
    const w = await matrixWorld();
    for (const target of GROUP_ROLE_NAMES) {
      const want = expected(actor, target);
      const label = `${actor} removes ${target}`;
      expect(codeOf(await careGroupMemberService.remove(w.u[actor].ctx, w.ids[target])), label).toBe(want);
      expect(await w.roles(), label).toEqual({ ...w.SEEDED, [target]: want === "ok" ? null : target });
      if (want === "ok") {
        // Back in, under a new membership id, for the next target.
        const back = ok(
          await careGroupMemberService.create(system, {
            groupId: w.groupId,
            userId: w.u[target].user.id,
            role: target,
          }),
        );
        w.ids[target] = back!.id;
        expect(await careGroupService.getById(w.u[target].ctx, w.groupId)).toMatchObject({ id: w.groupId });
      }
    }
  });

  it("takes the group away from the member who goes", async () => {
    const w = await matrixWorld();
    ok(await careGroupMemberService.remove(w.u.admin.ctx, w.ids.caretaker));
    expect(await careGroupService.getById(w.u.caretaker.ctx, w.groupId)).toBeNull();
    expect(ok(await careGroupMemberService.list(w.u.caretaker.ctx)).data).toEqual([]);
  });

  it("lets an owner remove another owner, an admin never, and the last owner stays", async () => {
    const w = await matrixWorld();
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id: w.ids.caretaker, role: "owner" }));
    expect(codeOf(await careGroupMemberService.remove(w.u.admin.ctx, w.ids.caretaker))).toBe(
      "careGroupMemberService:ownerOnly",
    );
    expect(codeOf(await careGroupMemberService.remove(w.u.owner.ctx, w.ids.caretaker))).toBe("ok");
    expect(codeOf(await careGroupMemberService.remove(w.u.owner.ctx, w.ids.owner))).toBe(
      "careGroupMemberService:lastOwner",
    );
  });
});

describe("careGroupMemberService.leave", () => {
  it.each(OTHERS)("lets a %s leave", async (role) => {
    const w = await matrixWorld();
    expect(codeOf(await careGroupMemberService.leave(w.u[role].ctx, w.groupId))).toBe("ok");
    expect(await careGroupService.getById(w.u[role].ctx, w.groupId)).toBeNull();
    expect(await w.roles()).toEqual({ ...w.SEEDED, [role]: null });
  });

  it("keeps the last owner until there's another, then lets them go", async () => {
    const w = await matrixWorld();
    expect(codeOf(await careGroupMemberService.leave(w.u.owner.ctx, w.groupId))).toBe(
      "careGroupMemberService:lastOwner",
    );
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id: w.ids.admin, role: "owner" }));
    expect(codeOf(await careGroupMemberService.leave(w.u.owner.ctx, w.groupId))).toBe("ok");
    expect(await careGroupService.getById(w.u.owner.ctx, w.groupId)).toBeNull();
    expect(await w.roles()).toEqual({ ...w.SEEDED, owner: null, admin: "owner" });
  });

  it("answers someone outside the group with notFound", async () => {
    const w = await matrixWorld();
    expect(codeOf(await careGroupMemberService.leave(w.u.outsider.ctx, w.groupId))).toBe(
      "careGroupMemberService:notFound",
    );
    expect(await w.roles()).toEqual(w.SEEDED);
  });
});

describe("the hand-over", () => {
  it("lets an owner make another member owner, demote themselves, then leave", async () => {
    const w = await matrixWorld();
    const owner = w.u.owner.ctx;
    ok(await careGroupMemberService.updateRole(owner, { id: w.ids.caretaker, role: "owner" }));
    ok(await careGroupMemberService.updateRole(owner, { id: w.ids.owner, role: "viewer" }));
    expect(await w.roles()).toEqual({ ...w.SEEDED, owner: "viewer", caretaker: "owner" });

    ok(await careGroupMemberService.leave(owner, w.groupId));
    expect(await careGroupService.getById(owner, w.groupId)).toBeNull();
    expect(await w.roles()).toEqual({ ...w.SEEDED, owner: null, caretaker: "owner" });
    // The new owner holds the group: they can do what only an owner can.
    ok(await careGroupMemberService.updateRole(w.u.caretaker.ctx, { id: w.ids.admin, role: "owner" }));
  });
});

// What ends with a membership: one set of steps for a member who goes
// (`remove`, which keeps their name on their open todos) and for an account
// being deleted (which keeps no name).
describe("careGroupMemberService.leaveSteps", () => {
  const google = fakeGoogleCalendar();
  const pending: Promise<unknown>[] = [];
  /** Wait for the work started after a commit (Google's revoke). */
  const settled = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  beforeAll(() => {
    setCalendarBackgroundRunner((work) => pending.push(work));
    setGoogleCalendarClient(google);
  });
  afterAll(() => {
    setCalendarBackgroundRunner(null);
    setGoogleCalendarClient(undefined);
  });

  /** A group whose admin and owner each have one of everything that ends with a membership. */
  const busyWorld = async () => {
    const w = await createWorld({ members: ["admin"] });
    const { groupId } = w;
    const clientId = `client-${randomUUID()}`;
    const redirectUri = "https://assistant.example.com/oauth/callback";
    await getDb()
      .insert(oauthClientSchema)
      .values({
        clientId,
        name: "Test Assistant",
        redirectUris: [redirectUri],
        tokenEndpointAuthMethod: "none",
        scopes: ["group:read", "group:write", "offline_access"],
      });
    ok(
      await careGroupService.update(system, {
        filter: { id: { type: "eq", value: groupId } },
        data: { connectorsEnabled: true },
      }),
    );
    const entry = ok(
      await timelineEntryService.create(w.u.owner.ctx, {
        groupId,
        kind: "note",
        title: "Ate lunch",
        occurredAt: "2026-11-17T12:00:00-08:00",
        timeZone: "America/Los_Angeles",
      }),
    )!;
    const refreshTokenOf = (userId: string) => `1//fake-refresh-${userId}`;
    for (const { user, ctx } of [w.u.admin, w.u.owner]) {
      ok(await connectorGrantService.grant(ctx, { clientId, groupId, scope: "read", redirectUri }));
      ok(await calendarSettingService.update(ctx, groupId, { remindersOn: true }));
      await getDb().insert(reminderOverrideSchema).values({
        userId: user.id,
        groupId,
        entryId: entry.id,
        mode: "mute",
        createdBy: user.id,
        updatedBy: user.id,
      });
      const started = ok(await googleConnectionService.start(ctx, groupId));
      const state = new URL(started.url).searchParams.get("state")!;
      const code = google.grant({ refreshToken: refreshTokenOf(user.id) });
      ok(await googleConnectionService.complete(ctx, { code, state }));
      await settled();
      const email = `invited-${randomUUID().slice(0, 8)}@example.com`;
      ok(await careGroupInviteService.createEmail(ctx, { groupId, email, role: "viewer", attested: true }));
      ok(await careGroupInviteService.createLink(ctx, { groupId, role: "viewer" }));
    }
    const assigneeId = w.u.admin.user.id;
    const open = ok(
      await todoService.create(w.u.owner.ctx, { groupId, title: "Refill the pill box", assigneeId }),
    )!;
    const done = ok(
      await todoService.create(w.u.owner.ctx, { groupId, title: "Call the pharmacy", assigneeId }),
    )!;
    ok(await todoService.complete(w.u.admin.ctx, done.id));

    /** What's left of `who`'s in the group, and whether Google was told. */
    const heldBy = async (who: { user: { id: string } }) => {
      const db = getDb();
      const id = who.user.id;
      return {
        grants: await db.$count(
          connectorGrantSchema,
          and(
            eq(connectorGrantSchema.groupId, groupId),
            eq(connectorGrantSchema.userId, id),
            isNull(connectorGrantSchema.revokedAt),
          ),
        ),
        settings: await db.$count(
          memberCalendarSettingSchema,
          and(eq(memberCalendarSettingSchema.groupId, groupId), eq(memberCalendarSettingSchema.userId, id)),
        ),
        overrides: await db.$count(
          reminderOverrideSchema,
          and(eq(reminderOverrideSchema.groupId, groupId), eq(reminderOverrideSchema.userId, id)),
        ),
        google: await db.$count(
          googleCalendarConnectionSchema,
          and(
            eq(googleCalendarConnectionSchema.groupId, groupId),
            eq(googleCalendarConnectionSchema.userId, id),
            isNull(googleCalendarConnectionSchema.disconnectedAt),
          ),
        ),
        googleRevoked: google.revoked().includes(refreshTokenOf(id)),
        invites: (
          await db
            .select({ kind: careGroupInviteSchema.kind, status: careGroupInviteSchema.status })
            .from(careGroupInviteSchema)
            .where(and(eq(careGroupInviteSchema.groupId, groupId), eq(careGroupInviteSchema.createdBy, id)))
            .orderBy(asc(careGroupInviteSchema.kind))
        ).map((i) => `${i.kind} ${i.status}`),
      };
    };
    const assigneeOf = async (id: string) =>
      (
        await getDb()
          .select({ assigneeId: todoSchema.assigneeId, assigneeName: todoSchema.assigneeName })
          .from(todoSchema)
          .where(eq(todoSchema.id, id))
      )[0];
    return { ...w, open, done, heldBy, assigneeOf };
  };

  const HELD = {
    grants: 1,
    settings: 1,
    overrides: 1,
    google: 1,
    googleRevoked: false,
    invites: ["email pending", "link pending"],
  };
  const ENDED = {
    grants: 0,
    settings: 0,
    overrides: 0,
    google: 0,
    googleRevoked: true,
    invites: ["email revoked", "link revoked"],
  };

  it("ends everything of theirs and types no name into their open todos with keepName: false", async () => {
    const w = await busyWorld();
    const { admin, owner } = w.u;
    expect(await w.heldBy(admin)).toEqual(HELD);

    const left = await withTransaction((tx) =>
      careGroupMemberService.leaveSteps(tx, { groupId: w.groupId, userId: admin.user.id, keepName: false }),
    );
    expect(codeOf(left)).toBe("ok");
    await settled();
    expect(await w.heldBy(admin)).toEqual(ENDED);
    expect(await w.heldBy(owner)).toEqual(HELD);
    // The membership is the caller's, and the todos wait for the account row.
    expect(await w.membershipOf(admin)).toMatchObject({ role: "admin" });
    expect(await w.assigneeOf(w.open.id)).toEqual({ assigneeId: admin.user.id, assigneeName: null });

    ok(await userService.remove(system, { filter: { id: { type: "eq", value: admin.user.id } } }));
    expect(await w.assigneeOf(w.open.id)).toEqual({ assigneeId: null, assigneeName: null });
    expect(await w.assigneeOf(w.done.id)).toEqual({ assigneeId: null, assigneeName: null });
  });

  it("revokes nothing at Google when the caller's transaction rolls back", async () => {
    const w = await busyWorld();
    const { admin } = w.u;
    const left = await withTransaction(async (tx) => {
      ok(
        await careGroupMemberService.leaveSteps(tx, {
          groupId: w.groupId,
          userId: admin.user.id,
          keepName: false,
        }),
      );
      return newError({ code: "careGroupMemberService:notFound" });
    });
    expect(codeOf(left)).toBe("careGroupMemberService:notFound");
    await settled();
    expect(await w.heldBy(admin)).toEqual(HELD);
  });

  it("has nothing to do for a member with none of it", async () => {
    const w = await createWorld({ members: ["viewer"] });
    const left = await withTransaction((tx) =>
      careGroupMemberService.leaveSteps(tx, {
        groupId: w.groupId,
        userId: w.u.viewer.user.id,
        keepName: false,
      }),
    );
    expect(left).toBeNull();
  });

  it("runs in `remove`, which keeps their name on their open todos", async () => {
    const w = await busyWorld();
    const { admin, owner } = w.u;
    const { id } = await w.membershipOf(admin);
    ok(await careGroupMemberService.remove(owner.ctx, id));
    await settled();
    expect(await w.heldBy(admin)).toEqual(ENDED);
    expect(await w.heldBy(owner)).toEqual(HELD);
    expect(await w.assigneeOf(w.open.id)).toEqual({ assigneeId: null, assigneeName: "admin" });
    expect(await w.assigneeOf(w.done.id)).toEqual({ assigneeId: admin.user.id, assigneeName: null });
  });
});

describe("a maker's declined invites", () => {
  /** An admin's and an owner's email invites, each declined; one of the admin's ran out. */
  const declinedWorld = async () => {
    const w = await createWorld({ members: ["admin"] });
    const declined = async (who: typeof w.u.owner) => {
      const email = `declined-${randomUUID().slice(0, 8)}@example.com`;
      const made = ok(
        await careGroupInviteService.createEmail(who.ctx, {
          groupId: w.groupId,
          email,
          role: "viewer",
          attested: true,
        }),
      );
      ok(await careGroupInviteService.decline(made.token));
      return made;
    };
    const fresh = await declined(w.u.admin);
    const old = await declined(w.u.admin);
    await getDb()
      .update(careGroupInviteSchema)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(careGroupInviteSchema.id, old.invite.id));
    const others = await declined(w.u.owner);
    const statusOf = async (made: { invite: { id: string } }) =>
      (
        await getDb()
          .select({ status: careGroupInviteSchema.status })
          .from(careGroupInviteSchema)
          .where(eq(careGroupInviteSchema.id, made.invite.id))
      )[0]?.status;
    const statuses = async () => [await statusOf(fresh), await statusOf(old), await statusOf(others)];
    return { ...w, fresh, statuses };
  };

  it("are withdrawn when they're demoted or leave, so the decline can't be undone", async () => {
    const demoted = await declinedWorld();
    const { id } = await demoted.membershipOf(demoted.u.admin);
    ok(await careGroupMemberService.updateRole(demoted.u.owner.ctx, { id, role: "viewer" }));
    expect(await demoted.statuses()).toEqual(["revoked", "declined", "declined"]);
    ok(await careGroupMemberService.updateRole(demoted.u.owner.ctx, { id, role: "admin" }));
    expect(codeOf(await careGroupInviteService.undoDecline(demoted.fresh.token))).toBe(
      "careGroupInviteService:unusable",
    );
    expect(await demoted.statuses()).toEqual(["revoked", "declined", "declined"]);

    const left = await declinedWorld();
    ok(await careGroupMemberService.leave(left.u.admin.ctx, left.groupId));
    expect(await left.statuses()).toEqual(["revoked", "declined", "declined"]);
  });
});

describe("careGroupMemberService.create: the matrix", () => {
  /** What `actor` gets for adding a new user under `role`. */
  const expected = (actor: Actor, role: GroupRoleName) => {
    if (role === "owner") return actor === "owner" ? "ok" : "careGroupMemberService:ownerOnly";
    return isManager(actor) ? "ok" : "permissions:unauthorized";
  };

  it.each(ACTORS)("answers a %s adding someone in every role", async (actor) => {
    const w = await matrixWorld();
    for (const role of GROUP_ROLE_NAMES) {
      const newcomer = await createUser("newcomer");
      const res = await careGroupMemberService.create(w.u[actor].ctx, {
        groupId: w.groupId,
        userId: newcomer.user.id,
        role,
      });
      const want = expected(actor, role);
      expect(codeOf(res), `${actor} adds a ${role}`).toBe(want);
      const joined = ok(await careGroupService.getById(newcomer.ctx, w.groupId));
      expect(joined?.id ?? null, `${actor} adds a ${role}`).toBe(want === "ok" ? w.groupId : null);
    }
  });
});

/** Sessions in this test database waiting on a lock (a row another transaction holds). */
const lockWaiters = async () => {
  const res = await getDb().execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
  );
  return res.rows[0]?.n ?? 0;
};

/**
 * Two role changes at once: `first` runs in a transaction held open;
 * `second` starts on another connection, and once it waits on a lock, the
 * first commits and the second finishes after it.
 */
const racing = async <A, B>(first: (tx: Tx) => Promise<A>, second: () => Promise<B>) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let ran = () => {};
  const firstRan = new Promise<void>((resolve) => (ran = resolve));
  const committed = withTransaction(async (tx) => {
    const res = await first(tx);
    ran();
    if (!isError(res)) await held;
    return res;
  });
  try {
    await firstRan;
    const later = second();
    await vi.waitFor(async () => expect(await lockWaiters()).toBeGreaterThan(0), {
      timeout: 10_000,
      interval: 10,
    });
    release();
    return { first: await committed, second: await later };
  } finally {
    release();
  }
};

// The target row is locked before its role is read (B-336), so a change
// that waited on another sees the committed role.
describe("careGroupMemberService.updateRole: two changes at once", () => {
  it("refuses an admin's demotion of a member an owner is promoting meanwhile", async () => {
    const w = await matrixWorld();
    const { first, second } = await racing(
      (tx) =>
        careGroupMemberService.updateRole({ ...w.u.owner.ctx, tx }, { id: w.ids.caretaker, role: "owner" }),
      () => careGroupMemberService.updateRole(w.u.admin.ctx, { id: w.ids.caretaker, role: "viewer" }),
    );
    expect(codeOf(first)).toBe("ok");
    expect(codeOf(second)).toBe("careGroupMemberService:ownerOnly");
    expect(await w.roles()).toEqual({ ...w.SEEDED, caretaker: "owner" });
  });

  it("lets an owner's promotion that waited on an admin's demotion land after it", async () => {
    const w = await matrixWorld();
    const { first, second } = await racing(
      (tx) =>
        careGroupMemberService.updateRole({ ...w.u.admin.ctx, tx }, { id: w.ids.caretaker, role: "viewer" }),
      () => careGroupMemberService.updateRole(w.u.owner.ctx, { id: w.ids.caretaker, role: "owner" }),
    );
    expect(codeOf(first)).toBe("ok");
    expect(codeOf(second)).toBe("ok");
    expect(await w.roles()).toEqual({ ...w.SEEDED, caretaker: "owner" });
  });

  it("keeps an owner when two owners demote each other at once", async () => {
    const w = await matrixWorld();
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id: w.ids.admin, role: "owner" }));
    const { first, second } = await racing(
      (tx) =>
        careGroupMemberService.updateRole({ ...w.u.owner.ctx, tx }, { id: w.ids.admin, role: "viewer" }),
      () => careGroupMemberService.updateRole(w.u.admin.ctx, { id: w.ids.owner, role: "viewer" }),
    );
    expect(codeOf(first)).toBe("ok");
    // The second actor is no longer an owner by the time it reads the target.
    expect(codeOf(second)).toBe("careGroupMemberService:ownerOnly");
    expect(await w.roles()).toEqual({ ...w.SEEDED, admin: "viewer" });
  });
});

// Every membership lock is taken in id order (B-1020): a role change
// (target and owners) and an emergency-list save
// (every member) on the same group wait on each other, never deadlock.
describe("careGroupMemberModel: one lock order", () => {
  it("orders each lock helper's rows by id", async () => {
    const id = crypto.randomUUID();
    const texts = ok(
      await withTransaction((tx) => {
        const q = careGroupMemberModel.lockQueries;
        return Promise.resolve(
          [q.owners(id, tx), q.forChange(id, tx), q.groupMembers(id, tx), q.forAccount(id, [id], tx)].map(
            (b) => b.toSQL().sql,
          ),
        );
      }),
    );
    expect(texts).toHaveLength(4);
    for (const text of texts) expect(text).toMatch(/order by "care_group_member"\."id" for update$/);
  });

  it("finishes a role change and an emergency-list save started at once, every time", async () => {
    const w = await matrixWorld();
    for (const who of [w.u.admin, w.u.caretaker, w.u.viewer]) {
      ok(
        await userContactService.update(who.ctx, {
          phones: [{ label: "Mobile", number: "(555) 010-2299" }],
        }),
      );
      ok(await memberSharingService.setSharedFields(who.ctx, w.groupId, ["phones"]));
    }
    // Creation order the reverse of id order, so a lock taken by creation
    // order would cross the role change's id-order lock.
    await getDb().execute(
      sql`UPDATE care_group_member m SET created_at = now() - make_interval(secs => r.n)
          FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM care_group_member
                WHERE group_id = ${w.groupId}) r
          WHERE m.id = r.id`,
    );
    const lists = [
      [w.u.admin, w.u.caretaker, w.u.viewer],
      [w.u.viewer, w.u.caretaker, w.u.admin],
    ].map((l) => l.map((who) => ({ kind: "member" as const, userId: who.user.id })));
    for (let i = 0; i < 8; i++) {
      const [role, order, primary] = await Promise.all([
        careGroupMemberService.updateRole(w.u.owner.ctx, {
          id: w.ids.caretaker,
          role: i % 2 ? "caretaker" : "viewer",
        }),
        emergencyListService.saveList(w.u.owner.ctx, w.groupId, { people: lists[i % 2]! }),
        emergencyListService.saveList(w.u.admin.ctx, w.groupId, {
          people: lists[1]!,
          primaryUserId: w.u.viewer.user.id,
        }),
      ]);
      expect(codeOf(role), `round ${i}`).toBe("ok");
      expect(codeOf(order), `round ${i}`).toBe("ok");
      expect(codeOf(primary), `round ${i}`).toBe("ok");
    }
    const after = ok(await emergencyListService.saveList(system, w.groupId, { people: lists[1]! }));
    expect(after.contacts).toEqual(lists[1]);
    expect(after.primaryUserId).toBe(w.u.viewer.user.id);
  });
});

// The one maker of a held member's id: the membership row is held FOR KEY
// SHARE, so a removal waits until the holder commits.
describe("careGroupMemberModel.holdCurrentMember", () => {
  it("answers a member's id, and null once they've left", async () => {
    const w = await matrixWorld();
    const id = w.u.caretaker.user.id;
    expect(ok(await withTransaction((tx) => careGroupMemberModel.holdCurrentMember(w.groupId, id, tx)))).toBe(
      id,
    );
    ok(await careGroupMemberService.leave(w.u.caretaker.ctx, w.groupId));
    expect(
      ok(await withTransaction((tx) => careGroupMemberModel.holdCurrentMember(w.groupId, id, tx))),
    ).toBeNull();
  });

  it("makes a removal of the held member wait for the holder's commit", async () => {
    const w = await matrixWorld();
    const id = w.u.caretaker.user.id;
    const order: string[] = [];
    const { first, second } = await racing(
      async (tx) => {
        const held = await careGroupMemberModel.holdCurrentMember(w.groupId, id, tx);
        if (!isError(held)) afterCommit(tx, () => order.push("holder committed"));
        return held;
      },
      async () => {
        const res = await careGroupMemberService.remove(w.u.admin.ctx, w.ids.caretaker);
        order.push("removed");
        return res;
      },
    );
    expect(first).toBe(id);
    expect(codeOf(second)).toBe("ok");
    expect(order).toEqual(["holder committed", "removed"]);
    expect((await w.roles()).caretaker).toBeNull();
  });

  it("takes no plain string as a held member", () => {
    // @ts-expect-error: only holdCurrentMember makes a HeldMember
    const held: HeldMember = "00000000-0000-4000-8000-000000000000";
    expect(held).toBeTypeOf("string");
  });
});
