import type { SQL } from "drizzle-orm";
import type { Tx } from "../db";
import type { WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import {
  accessCodeSchema,
  adminAuditLogSchema,
  careGroupConsentSchema,
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupMemberSchema,
  careGroupSchema,
  emailSuppressionSchema,
  notificationOutboxSchema,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";
import { SYSTEM_USER } from "../constants";
import {
  accessCodeService,
  accountDeletionService,
  careGroupInviteService,
  careGroupMemberService,
  careGroupService,
  emailSuppressionService,
  joinRequestService,
} from ".";

// Deleting an account against what starts or changes a membership, two real
// transactions at once: the second waits for the first and then gets its
// ordinary answer, and neither is ever a deadlock. Every lock is taken
// accounts, then groups, then memberships, then invites and join requests.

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

const blockedBy = (pid: number) =>
  vi.waitFor(
    async () => {
      const pids = await backendsBlockedBy(pid);
      expect(pids).toHaveLength(1);
      return pids[0]!;
    },
    { timeout: 10_000, interval: 10 },
  );

/**
 * Hold the row `gate` locks, start `first` until it stops there, start
 * `second` until it waits for `first`, then let go of the row. Both codes.
 */
const race = async (gate: SQL, first: () => Promise<unknown>, second: () => Promise<unknown>) => {
  let results: Promise<[unknown, unknown]> | undefined;
  await getDb().transaction(async (tx) => {
    const [me] = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows;
    expect((await tx.execute(gate)).rows, "the gate's row").toHaveLength(1);
    const a = first();
    const firstPid = await blockedBy(me!.pid);
    const b = second();
    results = Promise.all([a, b]);
    await blockedBy(firstPid);
  });
  const [a, b] = await results!;
  return [codeOf(a), codeOf(b)];
};

const lockGroup = (groupId: string) => sql`SELECT 1 FROM ${careGroupSchema} WHERE id = ${groupId} FOR UPDATE`;
const lockInvite = (id: string) => sql`SELECT 1 FROM ${careGroupInviteSchema} WHERE id = ${id} FOR UPDATE`;
const lockMembership = (groupId: string, { user }: WorldUser) =>
  sql`SELECT 1 FROM ${careGroupMemberSchema} WHERE group_id = ${groupId} AND user_id = ${user.id} FOR UPDATE`;
/** A waiting mail to `who`, which their deletion empties once it holds its other locks. */
const lockMail = async ({ user }: WorldUser) => {
  const [row] = await getDb()
    .insert(notificationOutboxSchema)
    .values({
      name: "testMessage",
      recipient: user.email,
      subject: "A message",
      html: "<p>Hello</p>",
      text: "Hello",
      idempotencyKey: `test:${randomUUID()}`,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    })
    .returning();
  return sql`SELECT 1 FROM ${notificationOutboxSchema} WHERE id = ${row!.id} FOR UPDATE`;
};

const remove = (who: WorldUser) => () =>
  accountDeletionService.remove(who.ctx, { confirmEmail: who.user.email });

/** A group with a maker (admin) and a joiner from outside, who is a caretaker in another one. */
const setup = async () => {
  const w = await createWorld({ members: ["admin", "caretaker"], extras: ["outsider"] });
  const elsewhere = (
    await createGroup(await createUser("elsewhere"), [{ user: w.u.outsider.user, role: "caretaker" }])
  ).group.id;
  return { ...w, owner: w.u.owner, maker: w.u.admin, joiner: w.u.outsider, elsewhere };
};
type Setup = Awaited<ReturnType<typeof setup>>;

const newLink = async (s: Setup, by: WorldUser = s.maker) =>
  ok(
    await careGroupInviteService.createLink(by.ctx, { groupId: s.groupId, role: "viewer", expiresInDays: 7 }),
  );
const newInvite = async (s: Setup) =>
  ok(
    await careGroupInviteService.createEmail(s.maker.ctx, {
      groupId: s.groupId,
      email: s.joiner.user.email,
      role: "viewer",
      attested: true,
    }),
  );
const accept = (s: Setup, token: string) => () =>
  careGroupInviteService.accept(s.joiner.ctx, { token, consent: true, legal: true });
const newRequest = async (s: Setup, by?: WorldUser) => {
  const asked = ok(await accept(s, (await newLink(s, by)).token)());
  if (asked.status !== "requested" || !asked.requestId) throw new Error("expected a request");
  return asked.requestId;
};

const inviteRow = async (id: string) =>
  (await getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.id, id)))[0];
const requestRow = async (id: string) =>
  (await getDb().select().from(careGroupJoinRequestSchema).where(eq(careGroupJoinRequestSchema.id, id)))[0];
const memberRow = async ({ groupId }: { groupId: string }, { user }: WorldUser) =>
  (
    await getDb()
      .select()
      .from(careGroupMemberSchema)
      .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, user.id)))
  )[0];
const consentsOf = ({ user }: WorldUser) =>
  getDb().select().from(careGroupConsentSchema).where(eq(careGroupConsentSchema.userId, user.id));
const expectGone = async ({ user }: WorldUser) => {
  expect(await getDb().select().from(userSchema).where(eq(userSchema.id, user.id))).toEqual([]);
  expect(
    await getDb().select().from(careGroupMemberSchema).where(eq(careGroupMemberSchema.userId, user.id)),
  ).toEqual([]);
};

describe("deleting the joiner's account", () => {
  it("waits for the approval of their request, and takes the membership it made", async () => {
    const s = await setup();
    const id = await newRequest(s);
    const approve = () => joinRequestService.approve(s.owner.ctx, id);
    expect(await race(lockGroup(s.groupId), approve, remove(s.joiner))).toEqual(["ok", "ok"]);
    await expectGone(s.joiner);
  });

  it("first: the approval then finds no request", async () => {
    const s = await setup();
    const id = await newRequest(s);
    const approve = () => joinRequestService.approve(s.owner.ctx, id);
    expect(await race(lockMembership(s.elsewhere, s.joiner), remove(s.joiner), approve)).toEqual([
      "ok",
      "joinRequestService:notFound",
    ]);
    await expectGone(s.joiner);
  });

  it("waits for their email invite's accept, and takes the membership it made", async () => {
    const s = await setup();
    const { token } = await newInvite(s);
    expect(await race(lockGroup(s.groupId), accept(s, token), remove(s.joiner))).toEqual(["ok", "ok"]);
    await expectGone(s.joiner);
  });

  it("first: the accept is then nobody's, and records nothing", async () => {
    const s = await setup();
    const { token } = await newInvite(s);
    expect(await race(lockMembership(s.elsewhere, s.joiner), remove(s.joiner), accept(s, token))).toEqual([
      "ok",
      "permissions:unauthenticated",
    ]);
    await expectGone(s.joiner);
    expect(await consentsOf(s.joiner)).toEqual([]);
  });

  it("waits for their ask through a link, and takes the request it made", async () => {
    const s = await setup();
    const { token, invite } = await newLink(s);
    expect(await race(lockGroup(s.groupId), accept(s, token), remove(s.joiner))).toEqual(["ok", "ok"]);
    await expectGone(s.joiner);
    expect(await inviteRow(invite.id)).toMatchObject({ status: "pending", useCount: 1 });
  });

  it("first: the ask through a link is then nobody's, and takes no use", async () => {
    const s = await setup();
    const { token, invite } = await newLink(s);
    expect(await race(lockMembership(s.elsewhere, s.joiner), remove(s.joiner), accept(s, token))).toEqual([
      "ok",
      "permissions:unauthenticated",
    ]);
    await expectGone(s.joiner);
    expect(await consentsOf(s.joiner)).toEqual([]);
    expect(await inviteRow(invite.id)).toMatchObject({ status: "pending", useCount: 0 });
  });
});

describe("deleting the account of who made the invite or link", () => {
  it("waits for an approval, which keeps the membership without them", async () => {
    const s = await setup();
    const id = await newRequest(s);
    const approve = () => joinRequestService.approve(s.owner.ctx, id);
    expect(await race(lockGroup(s.groupId), approve, remove(s.maker))).toEqual(["ok", "ok"]);
    await expectGone(s.maker);
    expect(await memberRow(s, s.joiner)).toMatchObject({ role: "viewer", invitedBy: null });
  });

  it("first: the approval is then refused as a revoked link's", async () => {
    const s = await setup();
    const id = await newRequest(s);
    const approve = () => joinRequestService.approve(s.owner.ctx, id);
    expect(await race(lockMembership(s.groupId, s.maker), remove(s.maker), approve)).toEqual([
      "ok",
      "careGroupInviteService:unusable",
    ]);
    expect(await memberRow(s, s.joiner)).toBeUndefined();
    expect(await requestRow(id)).toMatchObject({ status: "pending", decidedBy: null });
  });

  for (const kind of ["email", "link"] as const) {
    const made = async (s: Setup) => (kind === "email" ? newInvite(s) : newLink(s));

    it(`waits for an accept (${kind})`, async () => {
      const s = await setup();
      const { token, invite } = await made(s);
      expect(await race(lockGroup(s.groupId), accept(s, token), remove(s.maker))).toEqual(["ok", "ok"]);
      await expectGone(s.maker);
      const row = await inviteRow(invite.id);
      if (kind === "link") expect(row).toMatchObject({ status: "revoked", useCount: 1 });
      else {
        expect(row).toMatchObject({ status: "accepted", acceptedBy: s.joiner.user.id });
        expect(await memberRow(s, s.joiner)).toMatchObject({ role: "viewer", invitedBy: null });
      }
    });

    it(`first: the accept is then refused and uses nothing up (${kind})`, async () => {
      const s = await setup();
      const { token, invite } = await made(s);
      expect(await race(lockMembership(s.groupId, s.maker), remove(s.maker), accept(s, token))).toEqual([
        "ok",
        "careGroupInviteService:unusable",
      ]);
      expect(await memberRow(s, s.joiner)).toBeUndefined();
      expect(await consentsOf(s.joiner)).toEqual([]);
      expect(await inviteRow(invite.id)).toMatchObject({ status: "revoked", acceptedBy: null, useCount: 0 });
    });
  }

  it("first: a sign-up through their link then takes no use", async () => {
    const s = await setup();
    const { token, invite } = await newLink(s);
    const signUp = () =>
      careGroupInviteService.useLinkForSignUp(token, `new-${randomUUID().slice(0, 8)}@example.com`);
    expect(await race(await lockMail(s.maker), remove(s.maker), signUp)).toEqual(["ok", "ticket:invalid"]);
    expect(await inviteRow(invite.id)).toMatchObject({ status: "revoked", useCount: 0 });
  });

  it("waits for a link being made, and withdraws it", async () => {
    const s = await setup();
    const make = () => newLink(s);
    expect(await race(lockGroup(s.groupId), make, remove(s.maker))).toEqual(["ok", "ok"]);
    const rows = await getDb()
      .select()
      .from(careGroupInviteSchema)
      .where(eq(careGroupInviteSchema.groupId, s.groupId));
    expect(rows.map((row) => row.status)).toEqual(["revoked"]);
  });

  it("waits for an expired invite being replaced, and withdraws the new one", async () => {
    const s = await setup();
    const { invite: old } = await newInvite(s);
    await getDb()
      .update(careGroupInviteSchema)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(careGroupInviteSchema.id, old.id));
    expect(await race(lockGroup(s.groupId), () => newInvite(s), remove(s.maker))).toEqual(["ok", "ok"]);
    const rows = await getDb()
      .select()
      .from(careGroupInviteSchema)
      .where(eq(careGroupInviteSchema.groupId, s.groupId))
      .orderBy(careGroupInviteSchema.id);
    expect(rows.map((row) => row.status)).toEqual(["revoked", "revoked"]);
  });

  it("first: they then make no link and no invite", async () => {
    for (const kind of ["email", "link"] as const) {
      const s = await setup();
      const make = () =>
        kind === "email"
          ? careGroupInviteService.createEmail(s.maker.ctx, {
              groupId: s.groupId,
              email: s.joiner.user.email,
              role: "viewer",
              attested: true,
            })
          : careGroupInviteService.createLink(s.maker.ctx, {
              groupId: s.groupId,
              role: "viewer",
              expiresInDays: 7,
            });
      expect(await race(lockMembership(s.groupId, s.maker), remove(s.maker), make)).toEqual([
        "ok",
        kind === "email" ? "permissions:unauthorized" : "careGroupInviteService:notAllowed",
      ]);
      expect(
        await getDb()
          .select()
          .from(careGroupInviteSchema)
          .where(eq(careGroupInviteSchema.groupId, s.groupId)),
      ).toEqual([]);
    }
  });
});

describe("deleting the account of who answers the request", () => {
  for (const answer of ["approve", "decline"] as const) {
    it(`waits for them to ${answer} it`, async () => {
      const s = await setup();
      const id = await newRequest(s, s.owner);
      const run = () => joinRequestService[answer](s.maker.ctx, id);
      const gate =
        answer === "approve"
          ? lockGroup(s.groupId)
          : sql`SELECT 1 FROM ${careGroupJoinRequestSchema} WHERE id = ${id} FOR UPDATE`;
      // A decline takes their account before the request; an approval the group too.
      expect(await race(gate, run, remove(s.maker))).toEqual(["ok", "ok"]);
      await expectGone(s.maker);
      const status = answer === "approve" ? "approved" : "declined";
      expect(await requestRow(id)).toMatchObject({ status, decidedBy: null });
    });

    it(`first: they then ${answer} nothing`, async () => {
      const s = await setup();
      const id = await newRequest(s, s.owner);
      const run = () => joinRequestService[answer](s.maker.ctx, id);
      expect(await race(lockMembership(s.groupId, s.maker), remove(s.maker), run)).toEqual([
        "ok",
        "joinRequestService:notFound",
      ]);
      expect(await memberRow(s, s.joiner)).toBeUndefined();
      expect(await requestRow(id)).toMatchObject({ status: "pending", decidedBy: null });
    });
  }

  it("finishes when a request in the group that goes with the account is being declined", async () => {
    const owner = await createUser("solo-owner");
    const { group } = await createGroup(owner);
    const joiner = await createUser("solo-joiner");
    const { token } = ok(
      await careGroupInviteService.createLink(owner.ctx, {
        groupId: group.id,
        role: "viewer",
        expiresInDays: 7,
      }),
    );
    const asked = ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true }));
    if (asked.status !== "requested" || !asked.requestId) throw new Error("expected a request");
    const id = asked.requestId;
    const decline = () => joinRequestService.decline(owner.ctx, id);
    expect(await race(lockMembership(group.id, owner), remove(owner), decline)).toEqual([
      "ok",
      "joinRequestService:notFound",
    ]);
    expect(await careGroupService.getById(system, group.id)).toBeNull();
  });
});

describe("deleting an account while its membership changes", () => {
  // The member's own link is what the change withdraws last, so holding it stops the change there.
  const changes = {
    "role change": (s: Setup) => async () =>
      careGroupMemberService.updateRole(s.owner.ctx, {
        id: (await s.membershipOf(s.maker)).id,
        role: "viewer",
      }),
    removal: (s: Setup) => async () =>
      careGroupMemberService.remove(s.owner.ctx, (await s.membershipOf(s.maker)).id),
  };
  for (const [name, change] of Object.entries(changes)) {
    it(`waits for a ${name}`, async () => {
      const s = await setup();
      const { invite } = await newLink(s);
      expect(await race(lockInvite(invite.id), change(s), remove(s.maker))).toEqual(["ok", "ok"]);
      await expectGone(s.maker);
      expect(await inviteRow(invite.id)).toMatchObject({ status: "revoked" });
    });

    it(`first: a ${name} then finds no member`, async () => {
      const s = await setup();
      expect(await race(await lockMail(s.maker), remove(s.maker), change(s))).toEqual([
        "ok",
        "careGroupMemberService:notFound",
      ]);
      await expectGone(s.maker);
    });
  }
});

describe("deleting an account while staff clear its address's suppression", () => {
  const suppressed = async () => {
    const who = await createUser("bounced");
    const support = await createUser("bounced-support", "support");
    const eventId = `msg_${randomUUID()}`;
    ok(await emailSuppressionService.suppress(who.user.email, "bounce", eventId));
    const ofEvent = eq(emailSuppressionSchema.eventId, eventId);
    const clear = () =>
      emailSuppressionService.clear(support.ctx, { address: who.user.email, reason: "Mailbox fixed" });
    const expectBlanked = async () => {
      await expectGone(who);
      const rows = await getDb().select().from(emailSuppressionSchema).where(ofEvent);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ address: "", clearReason: null, clearedBy: support.user.id });
      expect(rows[0]!.clearedAt).not.toBeNull();
    };
    const lockRow = sql`SELECT 1 FROM ${emailSuppressionSchema} WHERE ${ofEvent} FOR UPDATE`;
    return { who, clear, lockRow, expectBlanked };
  };

  it("waits for the clear, then blanks the row it left", async () => {
    const { who, clear, lockRow, expectBlanked } = await suppressed();
    expect(await race(lockRow, clear, remove(who))).toEqual(["ok", "ok"]);
    await expectBlanked();
  });

  it("first: the clear then finds no account and keeps no address", async () => {
    const { who, clear, expectBlanked } = await suppressed();
    expect(await race(await lockMail(who), remove(who), clear)).toEqual(["ok", "ok"]);
    await expectBlanked();
  });
});

describe("deleting an account that a deadlock undoes", () => {
  it("runs again, and deletes it once", async () => {
    const s = await setup();
    const userId = s.joiner.user.id;
    let deletion: Promise<unknown> | undefined;
    await getDb().transaction(async (tx) => {
      // This side never looks for a deadlock itself, so the deletion is the one undone.
      await tx.execute(sql`SET LOCAL deadlock_timeout = '60s'`);
      const [me] = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows;
      expect((await tx.execute(lockMembership(s.elsewhere, s.joiner))).rows).toHaveLength(1);
      deletion = remove(s.joiner)();
      await blockedBy(me!.pid);
      // The deletion holds the account and waits for the membership: this gets the row only once it's undone.
      const account = await tx.execute(sql`SELECT 1 FROM ${userSchema} WHERE id = ${userId} FOR UPDATE`);
      expect(account.rows).toHaveLength(1);
    });
    expect(codeOf(await deletion)).toBe("ok");
    await expectGone(s.joiner);
    const audits = await getDb()
      .select({ action: adminAuditLogSchema.action })
      .from(adminAuditLogSchema)
      .where(eq(adminAuditLogSchema.targetUserId, userId));
    expect(audits).toEqual([{ action: "user.deleted" }]);
  });
});

describe("deleting an account while it uses an access code", () => {
  const newCode = async (staff: WorldUser) =>
    ok(await accessCodeService.create(staff.ctx, { label: "Race", expiresInDays: 7, maxUses: 1 }));
  const codeRow = async (id: string) =>
    (await getDb().select().from(accessCodeSchema).where(eq(accessCodeSchema.id, id)))[0];
  const redeem = (tx: Tx, code: string, { user }: WorldUser) =>
    accessCodeService.redeem(tx, {
      code,
      userId: user.id,
      group: { recipientName: "Edith Example", timeZone: "America/Los_Angeles" },
    });

  it("first: the code starts no group and keeps its use", async () => {
    const s = await setup();
    const code = await newCode(await createUser("staff", "admin"));
    const use = () => withTransaction((tx) => redeem(tx, code.code, s.joiner));
    const [deleted, used] = await race(lockMembership(s.elsewhere, s.joiner), remove(s.joiner), use);
    expect(deleted).toBe("ok");
    expect(used).not.toBe("ok");
    expect(used).not.toBe("DEADLOCK");
    await expectGone(s.joiner);
    expect(await codeRow(code.id)).toMatchObject({ useCount: 0 });
  });

  it("waits for it, then takes the group it started", async () => {
    const s = await setup();
    const code = await newCode(await createUser("staff", "admin"));
    // Stopped on an unrelated row once it has done everything but commit.
    let groupId = "";
    const use = () =>
      withTransaction(async (tx) => {
        const used = await redeem(tx, code.code, s.joiner);
        if (isError(used)) return used;
        groupId = used.groupId;
        await tx.execute(lockGroup(s.groupId));
        return used;
      });
    expect(await race(lockGroup(s.groupId), use, remove(s.joiner))).toEqual(["ok", "ok"]);
    await expectGone(s.joiner);
    expect(await careGroupService.getById(system, groupId)).toBeNull();
    expect(await codeRow(code.id)).toMatchObject({ useCount: 1 });
  });
});

describe("deleting an account while what names its address is written", () => {
  // An invite or a waiting mail needs nothing of the account, so it can come
  // while the deletion waits for its groups. Rows that name the account by id
  // can't: their foreign key waits for the account, held first (the tests above).

  const backend = async (tx: Tx) =>
    (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows[0]!.pid;
  const until = (check: () => Promise<void>) => vi.waitFor(check, { timeout: 10_000, interval: 10 });

  // A test that fails at a step lets go of its rows and lets its runs end, so
  // it fails on its own error and leaves nothing holding a connection.
  let opens: (() => Promise<void>)[] = [];
  let runs: Promise<unknown>[] = [];
  afterEach(async () => {
    for (const open of opens) await open();
    await Promise.allSettled(runs);
    opens = [];
    runs = [];
  });

  /** The row `gate` locks, held until `open` is called, and the backend holding it. */
  const hold = async (gate: SQL) => {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));
    let done: Promise<void> | undefined;
    const pid = await new Promise<number>((held, failed) => {
      done = getDb().transaction(async (tx) => {
        expect((await tx.execute(gate)).rows, "the gate's row").toHaveLength(1);
        held(await backend(tx));
        await opened;
      });
      done.catch(failed);
    });
    const letGo = async () => {
      open();
      await done;
    };
    opens.push(letGo);
    return { pid, open: letGo };
  };

  /** Whether the person's own group comes before or after the other's in id order. */
  type Order = "before" | "after";
  const ORDERS: Order[] = ["before", "after"];

  /** Start `run` and wait until it stops at `gate`. */
  const stoppedAt = async (gate: { pid: number }, run: () => Promise<unknown>) => {
    const result = run();
    runs.push(result);
    return { result, pid: await blockedBy(gate.pid) };
  };

  /** Whether no one holds the group's row: a lock that won't wait, refused by Postgres (55P03) when someone does. */
  const isFree = async (groupId: string) => {
    try {
      await getDb().execute(sql`${lockGroup(groupId)} NOWAIT`);
      return true;
    } catch (error) {
      for (let cause: unknown = error; cause instanceof Error; cause = cause.cause)
        if ((cause as { code?: unknown }).code === "55P03") return false;
      throw error;
    }
  };

  const inviteTo = async (by: WorldUser, groupId: string, to: WorldUser) =>
    ok(
      await careGroupInviteService.createEmail(by.ctx, {
        groupId,
        email: to.user.email,
        role: "viewer",
        attested: true,
      }),
    ).invite;
  const mailTo = async ({ user }: WorldUser, values: { key?: string; text?: string } = {}) => {
    const [row] = await getDb()
      .insert(notificationOutboxSchema)
      .values({
        name: "testMessage",
        recipient: user.email,
        subject: "A message",
        html: "<p>Hello</p>",
        text: values.text ?? "Hello",
        idempotencyKey: values.key ?? `test:${randomUUID()}`,
        createdBy: SYSTEM_USER.id,
        updatedBy: SYSTEM_USER.id,
      })
      .returning();
    return row!.id;
  };
  const linkIn = async (by: WorldUser, groupId: string) =>
    ok(await careGroupInviteService.createLink(by.ctx, { groupId, role: "viewer", expiresInDays: 7 })).invite
      .id;
  /** `count` groups of `owner`'s alone, in id order: the order a deletion goes through them. */
  const ownGroups = async (owner: WorldUser, count: number) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) ids.push((await createGroup(owner)).group.id);
    return ids.sort();
  };
  /**
   * One group of `me`'s alone and one of `owner`'s alone, with `me`'s first or
   * last in id order: the owner's two, sorted, and one of them handed over.
   */
  const inOrder = async (order: Order, me: WorldUser, owner: WorldUser) => {
    const ids = await ownGroups(owner, 2);
    const [mine, theirs] = (order === "before" ? ids : ids.reverse()) as [string, string];
    ok(await careGroupMemberService.create(system, { groupId: mine, userId: me.user.id, role: "owner" }));
    ok(await careGroupMemberService.leave(owner.ctx, mine));
    const group = ok(await careGroupService.getById(system, theirs));
    if (!group) throw new Error("expected a group");
    return { mine, group };
  };
  const expectNothingFor = async (who: WorldUser, mail: string[]) => {
    await expectGone(who);
    expect(
      await getDb()
        .select()
        .from(careGroupInviteSchema)
        .where(eq(careGroupInviteSchema.email, who.user.email)),
    ).toEqual([]);
    for (const id of mail) {
      const [row] = await getDb()
        .select()
        .from(notificationOutboxSchema)
        .where(eq(notificationOutboxSchema.id, id));
      expect(row).toMatchObject({ recipient: "", subject: "", html: "", text: "", status: "skipped" });
    }
  };

  // The group's mail goes before its invites; the account's invites before its mail.
  const goings = {
    "with its owner's account": (owner: WorldUser) => remove(owner),
    "deleted by its owner": (owner: WorldUser, { id, name }: { id: string; name: string }) => {
      return () => careGroupService.remove(owner.ctx, { groupId: id, confirmName: name });
    },
  };
  for (const [name, going] of Object.entries(goings)) {
    for (const order of ORDERS)
      it(`an invite from a group that then goes ${name} (theirs ${order} it)`, async () => {
        const [me, owner] = [await createUser("me"), await createUser("owner")];
        const { mine, group } = await inOrder(order, me, owner);
        const link = await linkIn(owner, group.id);

        const waiting = await hold(lockGroup(mine));
        const deletion = await stoppedAt(waiting, remove(me));
        const invite = await inviteTo(owner, group.id, me);
        const mail = await mailTo(me, { key: `groupInvite:${invite.id}:${randomUUID()}` });
        // Stopped after the group's mail, before that invite (its link, the older row, goes first).
        const cascade = await hold(lockInvite(link));
        const gone = await stoppedAt(cascade, going(owner, group));
        await waiting.open();
        await until(async () => expect(await backendsBlockedBy(gone.pid)).toEqual([deletion.pid]));
        await cascade.open();

        expect([codeOf(await deletion.result), codeOf(await gone.result)]).toEqual(["ok", "ok"]);
        await expectNothingFor(me, [mail]);
        expect(await careGroupService.getById(system, group.id)).toBeNull();
      });
  }

  for (const order of ORDERS)
    it(`an invite from a shared group: the deletion waits for that group and takes it (theirs ${order} it)`, async () => {
      const [me, owner] = [await createUser("me"), await createUser("owner")];
      const { mine, group } = await inOrder(order, me, owner);
      const waiting = await hold(lockGroup(mine));
      const deletion = await stoppedAt(waiting, remove(me));
      const invite = await inviteTo(owner, group.id, me);
      const mail = await mailTo(me, { key: `groupInvite:${invite.id}:${randomUUID()}` });
      const theirs = await hold(lockGroup(group.id));
      await waiting.open();
      await until(async () => expect(await backendsBlockedBy(theirs.pid)).toEqual([deletion.pid]));
      // It started again from the account alone and takes the groups in id order:
      // its own is free again if it comes after, and held if it comes before.
      expect(await isFree(mine)).toBe(order === "after");
      await theirs.open();
      expect(codeOf(await deletion.result)).toBe("ok");
      await expectNothingFor(me, [mail]);
      expect(await careGroupService.getById(system, group.id)).not.toBeNull();
    });

  // Each of two deletions takes what its group sent the other.
  const late = {
    invite: async (group: string, by: WorldUser, to: WorldUser) => {
      await inviteTo(by, group, to);
      ok(await careGroupMemberService.leave(by.ctx, group));
      return [];
    },
    mail: async (group: string, by: WorldUser, to: WorldUser) => {
      ok(await careGroupMemberService.leave(by.ctx, group));
      return [await mailTo(to, { text: `See /app/groups/${group}/settings` })];
    },
  };
  for (const [name, write] of Object.entries(late)) {
    it(`late ${name} from each of two groups to the other's owner, both deleting their accounts`, async () => {
      const [one, two, helper] = [
        await createUser("one"),
        await createUser("two"),
        await createUser("helper"),
      ];
      const [oneWaits, oneGroup, oneLast] = (await ownGroups(one, 3)) as [string, string, string];
      const [twoWaits, twoGroup] = (await ownGroups(two, 2)) as [string, string];
      for (const groupId of [oneGroup, twoGroup])
        ok(await careGroupMemberService.create(system, { groupId, userId: helper.user.id, role: "admin" }));
      const link = await linkIn(one, oneLast);

      const gates = [await hold(lockGroup(oneWaits)), await hold(lockGroup(twoWaits))] as const;
      const first = await stoppedAt(gates[0], remove(one));
      const second = await stoppedAt(gates[1], remove(two));
      const toTwo = await write(oneGroup, helper, two);
      const toOne = await write(twoGroup, helper, one);
      // The first stops again past its groups' rows, before the rows to its own address.
      const cascade = await hold(lockInvite(link));
      await gates[0].open();
      await until(async () => expect(await backendsBlockedBy(cascade.pid)).toEqual([first.pid]));
      await gates[1].open();
      await until(async () => expect(await backendsBlockedBy(first.pid)).toEqual([second.pid]));
      await cascade.open();

      expect([codeOf(await first.result), codeOf(await second.result)]).toEqual(["ok", "ok"]);
      await expectNothingFor(one, toOne);
      await expectNothingFor(two, toTwo);
    });
  }

  // Mail with no invite or request of theirs behind it: to someone who has left the group since.
  const mails = {
    "a link": (groupId: string) => ({ text: `See /app/groups/${groupId}` }),
    "a reminder": (groupId: string, { user }: WorldUser) => ({
      key: `reminder:${user.id}:${groupId}:${randomUUID()}`,
    }),
  };
  for (const [name, values] of Object.entries(mails)) {
    it(`mail (${name}) waiting from each of two groups to the other's owner`, async () => {
      const [one, two] = [await createUser("one"), await createUser("two")];
      const [[oneGroup], [twoGroup]] = [await ownGroups(one, 1), await ownGroups(two, 1)];
      const toTwo = await mailTo(two, values(oneGroup!, two));
      const toOne = await mailTo(one, values(twoGroup!, one));
      const gate = lockInvite(await linkIn(one, oneGroup!));
      expect(await race(gate, remove(one), remove(two))).toEqual(["ok", "ok"]);
      await expectNothingFor(one, [toOne]);
      await expectNothingFor(two, [toTwo]);
    });
  }
});
