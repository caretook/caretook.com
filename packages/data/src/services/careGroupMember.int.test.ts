import type { GroupRoleName } from "../constants";
import type { Tx } from "../db";

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { GROUP_ROLE_NAMES } from "../constants";
import { getDb, withTransaction } from "../db";
import { isError } from "../errors";
import { careGroupMemberModel } from "../models";
import {
  careGroupMemberService,
  careGroupService,
  emergencyContactService,
  memberSharingService,
  userContactService,
} from ".";

// The member role matrix (test-health slice 11): every role, and a user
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

// The target row is locked before its role is read (account-security slice
// 1, B-336), so a change that waited on another sees the committed role.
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

// Every membership lock is taken in id order (account-security-2 slice 1,
// B-1020): a role change (target and owners) and an emergency-list save
// (every member) on the same group wait on each other, never deadlock.
describe("careGroupMemberModel: one lock order", () => {
  it("orders each lock helper's rows by id", async () => {
    const id = crypto.randomUUID();
    const texts = ok(
      await withTransaction((tx) => {
        const q = careGroupMemberModel.lockQueries;
        return Promise.resolve(
          [q.owners(id, tx), q.forChange(id, tx), q.groupMembers(id, tx)].map((b) => b.toSQL().sql),
        );
      }),
    );
    expect(texts).toHaveLength(3);
    for (const text of texts) expect(text).toMatch(/order by "care_group_member"\."id" for update$/);
  });

  it("finishes a role change and an emergency-list save started at once, every time", async () => {
    const w = await matrixWorld();
    for (const who of [w.u.admin, w.u.caretaker, w.u.viewer]) {
      ok(
        await userContactService.update(who.ctx, { phones: [{ label: "Mobile", number: "(555) 010-2299" }] }),
      );
      ok(await memberSharingService.update(who.ctx, w.groupId, { sharedFields: ["phones"] }));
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
        emergencyContactService.setOrder(w.u.owner.ctx, w.groupId, lists[i % 2]!),
        emergencyContactService.setPrimary(w.u.admin.ctx, w.groupId, w.u.viewer.user.id),
      ]);
      expect(codeOf(role), `round ${i}`).toBe("ok");
      expect(codeOf(order), `round ${i}`).toBe("ok");
      expect(codeOf(primary), `round ${i}`).toBe("ok");
    }
    const after = ok(await emergencyContactService.setPrimary(system, w.groupId, w.u.viewer.user.id));
    expect(after.contacts).toEqual(lists[1]);
    expect(after.primaryUserId).toBe(w.u.viewer.user.id);
  });
});
