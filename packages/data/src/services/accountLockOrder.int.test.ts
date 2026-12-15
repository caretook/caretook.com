import type { SQL } from "drizzle-orm";
import type { GroupRoleName } from "../constants";
import type { WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupMemberSchema,
  notificationOutboxSchema,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";
import { SYSTEM_USER } from "../constants";
import {
  accountAdminService,
  accountDeletionService,
  careGroupInviteService,
  careGroupMemberService,
  careGroupService,
  joinRequestService,
} from ".";

// Two account deletions, or two staff changes, in two real transactions at
// once: the second waits for the first (or needn't) and gets its ordinary
// answer, never a deadlock. A deletion against a join or a membership change
// is accountDeleteRaces.int.test.ts.

/** A result's code; a deadlock's is the failing layer's, so it is named by Postgres's own code. */
const codeOf = (res: unknown) => {
  if (!isError(res)) return "ok";
  for (let cause: unknown = res; cause instanceof Error; cause = cause.cause)
    if ((cause as { code?: unknown }).code === "40P01") return "DEADLOCK";
  return res.code as string;
};

// Each test holds two transactions at a step, and a deadlock takes Postgres a second to see.
vi.setConfig({ testTimeout: 30_000 });

const backendsBlockedBy = async (pid: number) =>
  (
    await getDb().execute<{ pid: number }>(
      sql`SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`,
    )
  ).rows.map((row) => row.pid);

/**
 * Hold the row `gate` locks, start `first` until it stops there, start
 * `second` until it waits for `first` or is done, then let go of the row.
 * Both codes, and whether the second waited.
 */
const race = async (gate: SQL, first: () => Promise<unknown>, second: () => Promise<unknown>) => {
  let results: Promise<[unknown, unknown]> | undefined;
  let waited = false;
  await getDb().transaction(async (tx) => {
    const [me] = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows;
    expect((await tx.execute(gate)).rows, "the gate's row").toHaveLength(1);
    const until = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 10_000, interval: 10 });
    const a = first();
    let firstPid = 0;
    await until(async () => {
      const pids = await backendsBlockedBy(me!.pid);
      expect(pids, "the first, stopped at the gate").toHaveLength(1);
      firstPid = pids[0]!;
    });
    let done = false;
    const b = second().finally(() => {
      done = true;
    });
    results = Promise.all([a, b]);
    await until(async () => {
      waited = (await backendsBlockedBy(firstPid)).length === 1;
      expect(waited || done, "the second, waiting for the first or done").toBe(true);
    });
  });
  const [a, b] = await results!;
  return { codes: [codeOf(a), codeOf(b)], waited };
};

const lockUser = ({ user }: WorldUser) => sql`SELECT 1 FROM ${userSchema} WHERE id = ${user.id} FOR UPDATE`;
const lockInvite = (id: string) => sql`SELECT 1 FROM ${careGroupInviteSchema} WHERE id = ${id} FOR UPDATE`;
const lockMembership = (groupId: string, { user }: WorldUser) =>
  sql`SELECT 1 FROM ${careGroupMemberSchema} WHERE group_id = ${groupId} AND user_id = ${user.id} FOR UPDATE`;

const remove = (who: WorldUser) => () =>
  accountDeletionService.remove(who.ctx, { confirmEmail: who.user.email });

const newLink = async (by: WorldUser, groupId: string) =>
  ok(await careGroupInviteService.createLink(by.ctx, { groupId, role: "viewer", expiresInDays: 7 }));
const newInvite = async (by: WorldUser, groupId: string, to: WorldUser) =>
  ok(
    await careGroupInviteService.createEmail(by.ctx, {
      groupId,
      email: to.user.email,
      role: "viewer",
      attested: true,
    }),
  );
const newRequest = async (by: WorldUser, groupId: string, from: WorldUser) => {
  const { token } = await newLink(by, groupId);
  const asked = ok(await careGroupInviteService.accept(from.ctx, { token, consent: true, legal: true }));
  if (asked.status !== "requested" || !asked.requestId) throw new Error("expected a request");
  return asked.requestId;
};

/** `who`'s groups (theirs alone, or run by someone else when they have a `role`), in id order. */
const groupsOf = async (who: WorldUser, count: number, role?: GroupRoleName) => {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const { group } = role
      ? await createGroup(await createUser("keeper"), [{ user: who.user, role }])
      : await createGroup(who);
    ids.push(group.id);
  }
  return ids.sort();
};

const expectGone = async (...people: WorldUser[]) => {
  const ids = people.map(({ user }) => user.id);
  expect(await getDb().select().from(userSchema).where(inArray(userSchema.id, ids))).toEqual([]);
};
const invitesIn = (groupId: string) =>
  getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.groupId, groupId));

const BOTH = { codes: ["ok", "ok"], waited: true };

describe("two people deleting their accounts", () => {
  // The first goes through its groups by id, so a link of theirs in the later
  // one, held, stops them after the earlier one's rows and before the rest.
  const setup = async (role?: GroupRoleName) => {
    const [first, second] = [await createUser("first"), await createUser("second")];
    const [mine, later] = (await groupsOf(first, 2, role)) as [string, string];
    const [theirs] = (await groupsOf(second, 1, role)) as [string];
    const gate = lockInvite((await newLink(first, later)).invite.id);
    return { first, second, mine, theirs, gate };
  };

  for (const [name, role] of [
    ["shared groups", "admin"],
    ["groups of their own", undefined],
  ] as const) {
    it(`who invited each other (${name})`, async () => {
      const s = await setup(role);
      await newInvite(s.first, s.mine, s.second);
      await newInvite(s.second, s.theirs, s.first);
      expect(await race(s.gate, remove(s.first), remove(s.second))).toEqual(BOTH);
      await expectGone(s.first, s.second);
      expect([...(await invitesIn(s.mine)), ...(await invitesIn(s.theirs))]).toEqual([]);
    });

    it(`who asked to join each other's group (${name})`, async () => {
      const s = await setup(role);
      await newRequest(s.first, s.mine, s.second);
      await newRequest(s.second, s.theirs, s.first);
      expect(await race(s.gate, remove(s.first), remove(s.second))).toEqual(BOTH);
      await expectGone(s.first, s.second);
    });
  }

  it("who each declined the other's request to join", async () => {
    const s = await setup("admin");
    const asked = await newRequest(s.first, s.mine, s.second);
    const asks = await newRequest(s.second, s.theirs, s.first);
    ok(await joinRequestService.decline(s.first.ctx, asked));
    ok(await joinRequestService.decline(s.second.ctx, asks));
    expect(await race(s.gate, remove(s.first), remove(s.second))).toEqual(BOTH);
    await expectGone(s.first, s.second);
    expect(
      await getDb()
        .select()
        .from(careGroupJoinRequestSchema)
        .where(inArray(careGroupJoinRequestSchema.id, [asked, asks])),
    ).toEqual([]);
  });

  it("who are in one group", async () => {
    const [first, second] = [await createUser("first"), await createUser("second")];
    const { group } = await createGroup(await createUser("keeper"), [
      { user: first.user, role: "admin" },
      { user: second.user, role: "admin" },
    ]);
    const gate = lockInvite((await newLink(first, group.id)).invite.id);
    expect(await race(gate, remove(first), remove(second))).toEqual(BOTH);
    await expectGone(first, second);
  });

  it("who each let a member into the other's group", async () => {
    const [first, second] = [await createUser("first"), await createUser("second")];
    const keeper = await createUser("keeper");
    const groups = [];
    for (const [member, inviter] of [
      [first, second],
      [second, first],
    ] as const) {
      const { group } = await createGroup(keeper, [{ user: member.user, role: "admin" }]);
      const guest = await createUser("guest");
      const data = { groupId: group.id, userId: guest.user.id, invitedBy: inviter.user.id };
      ok(await careGroupMemberService.create(system, { ...data, role: "viewer" }));
      groups.push({ id: group.id, guest });
    }
    const gate = lockMembership(groups[0]!.id, groups[0]!.guest);
    const { codes } = await race(gate, remove(first), remove(second));
    expect(codes).toEqual(["ok", "ok"]);
    await expectGone(first, second);
  });
});

describe("a group going while someone it invited deletes their account", () => {
  // The group's mail goes before its invites; the account's invites before its mail.
  const setup = async () => {
    const [owner, invited] = [await createUser("owner"), await createUser("invited")];
    const { group } = await createGroup(owner, []);
    const gate = lockInvite((await newLink(owner, group.id)).invite.id);
    const { invite } = await newInvite(owner, group.id, invited);
    await getDb()
      .insert(notificationOutboxSchema)
      .values({
        name: "groupInvite",
        recipient: invited.user.email,
        subject: "An invite",
        html: "<p>Hello</p>",
        text: "Hello",
        idempotencyKey: `groupInvite:${invite.id}:${randomUUID()}`,
        createdBy: SYSTEM_USER.id,
        updatedBy: SYSTEM_USER.id,
      });
    return { owner, invited, gate, group };
  };

  it("with its owner's account", async () => {
    const s = await setup();
    expect(await race(s.gate, remove(s.owner), remove(s.invited))).toEqual(BOTH);
    await expectGone(s.owner, s.invited);
  });

  it("deleted by its owner", async () => {
    const s = await setup();
    const { id: groupId, name: confirmName } = s.group;
    const go = () => careGroupService.remove(s.owner.ctx, { groupId, confirmName });
    expect(await race(s.gate, go, remove(s.invited))).toEqual(BOTH);
    await expectGone(s.invited);
  });
});

describe("two staff changes at once", () => {
  // Other tests' admins stand aside (and come back), so these are the only ones.
  let aside: string[] = [];
  const admins = async (count: number) => {
    const made: WorldUser[] = [];
    for (let i = 0; i < count; i++) made.push(await createUser(`admin-${i}`, "admin"));
    const others = await getDb()
      .update(userSchema)
      .set({ role: "member" })
      .where(
        and(
          eq(userSchema.role, "admin"),
          notInArray(
            userSchema.id,
            made.map(({ user }) => user.id),
          ),
        ),
      )
      .returning({ id: userSchema.id });
    aside = others.map(({ id }) => id);
    return made as [WorldUser, WorldUser, WorldUser];
  };
  afterEach(async () => {
    if (aside.length)
      await getDb().update(userSchema).set({ role: "admin" }).where(inArray(userSchema.id, aside));
    aside = [];
  });
  const enabledAdmins = async () =>
    (
      await getDb()
        .select({ id: userSchema.id })
        .from(userSchema)
        .where(sql`role = 'admin' AND disabled_at IS NULL`)
    ).map(({ id }) => id);

  const reason = "Test";
  const changes = {
    disable: (by: WorldUser, who: WorldUser) => () =>
      accountAdminService.disable(by.ctx, { userId: who.user.id, reason }),
    demote: (by: WorldUser, who: WorldUser) => () =>
      accountAdminService.setRole(by.ctx, { userId: who.user.id, role: "member", reason }),
  };
  for (const [name, change] of Object.entries(changes)) {
    it(`two admins ${name} each other: both do, with a third`, async () => {
      const [third, one, two] = await admins(3);
      expect(await race(lockUser(third), change(one, two), change(two, one))).toEqual(BOTH);
      expect(await enabledAdmins()).toEqual([third.user.id]);
    });

    it(`two admins ${name} each other: one is left`, async () => {
      const [one, two] = await admins(2);
      expect(await race(lockUser(one), change(one, two), change(two, one))).toEqual({
        codes: ["ok", "accountAdmin:lastAdmin"],
        waited: true,
      });
      expect(await enabledAdmins()).toEqual([one.user.id]);
    });

    it(`an admin is let into a group by another while a third ${name}s someone`, async () => {
      const [maker, third, joiner] = await admins(3);
      const { group } = await createGroup(maker);
      const { token } = await newInvite(maker, group.id, joiner);
      const target = await createUser("target", "admin");
      const join = () => careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true });
      const { codes } = await race(lockUser(third), change(third, target), join);
      expect(codes).toEqual(["ok", "ok"]);
    });
  }
});
