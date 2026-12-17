import type { Tx } from "@caretook/data";

import {
  adminAuditLogModel,
  careGroupMemberModel,
  careGroupMemberService,
  careGroupService,
  carePeriodSchema,
  careRecipientDetailsSchema,
  careRecipientHomeAddressSchema,
  careRecipientSchema,
  getDb,
  isError,
  medicationSchema,
  medicationService,
  noteDocumentSchema,
  providerSchema,
  providerService,
  SYSTEM_USER,
  timelineEntrySchema,
  timelineEntryService,
  withTransaction,
} from "@caretook/data";
import { getSupportEmail, setBackgroundRunner } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, ok } from "../../../data/test/fixtures";
import { clientFor, codesOf, rejection } from "../testing";

// Care groups in /admin: admin.groups.* for admin, support
// and members. Reads carry no care data; every admin write records one audit
// entry in its own transaction, and a group always keeps an owner.

const system = { authUser: SYSTEM_USER };

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const staff = async (role: "admin" | "support") => {
  const who = await createUser(`grp-${role}`, role);
  return { ...who, api: clientFor(who.ctx.authUser) };
};

/** Every audit entry about `groupId` with `action`. */
const auditFor = async (groupId: string, action: string) => {
  const res = await adminAuditLogModel.search({
    authUser: SYSTEM_USER,
    filter: { target: groupId },
    paginate: { page: 1, limit: 500 },
  });
  if (isError(res)) throw new Error(String(res.code));
  return res.data.filter((e) => e.action === action);
};

const roleOf = (groupId: string, userId: string) => careGroupMemberModel.getRole(groupId, userId);

/** Every key in `value`, at any depth. */
const keysOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(keysOf)
    : value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, v]) => [key, ...keysOf(v)])
      : [];

/** A group named with `tag`: an owner, a caretaker and a viewer. */
const tagged = async (tag: string) => {
  const owner = await createUser(`${tag}-owner`);
  const caretaker = await createUser(`${tag}-caretaker`);
  const viewer = await createUser(`${tag}-viewer`);
  const { group, recipient } = ok(
    await careGroupService.create(owner.ctx, {
      name: `${tag} Family`,
      recipient: { name: `${tag} Recipient`, preferredName: `Nana ${tag}`, timeZone: "America/Los_Angeles" },
    }),
  );
  if (!group || !recipient) throw new Error("no group");
  ok(
    await careGroupMemberModel.create({
      ...system,
      data: { groupId: group.id, userId: caretaker.user.id, role: "caretaker", invitedBy: owner.user.id },
    }),
  );
  ok(
    await careGroupMemberModel.create({
      ...system,
      data: { groupId: group.id, userId: viewer.user.id, role: "viewer" },
    }),
  );
  return { owner, caretaker, viewer, group, recipient };
};

const tagOf = () => `G${randomUUID().slice(0, 8)}`;

/** Every queued email named `name` to any of `to`. */
const outboxTo = (name: string, to: string[]) =>
  getDb().query.notificationOutboxSchema.findMany({
    where: (t, { and, eq, inArray }) => and(eq(t.name, name), inArray(t.recipient, to)),
  });

/** Every audit row about `groupId`, of any action. */
const allAuditFor = async (groupId: string) => {
  const res = await adminAuditLogModel.search({
    authUser: SYSTEM_USER,
    filter: { target: groupId },
    paginate: { page: 1, limit: 500 },
  });
  if (isError(res)) throw new Error(String(res.code));
  return res.data.filter((e) => e.action !== "group.view");
};

/** `tagged`'s group with its owner gone (as when their account is deleted). */
const ownerless = async (tag: string) => {
  const world = await tagged(tag);
  ok(
    await careGroupMemberModel.remove({
      ...system,
      filter: {
        groupId: { type: "eq", value: world.group.id },
        userId: { type: "eq", value: world.owner.user.id },
      },
    }),
  );
  return world;
};

describe("admin.groups reads", () => {
  it("finds groups by group or recipient name, with members, owners and created date", async () => {
    const { api } = await staff("support");
    const tag = tagOf();
    const { group, owner } = await tagged(tag);

    for (const q of [`${tag} Fam`, `${tag} Recip`, `nana ${tag.toLowerCase()}`]) {
      const res = await api.admin.groups.search({ q });
      expect(res.count).toBe(1);
      expect(res.groups[0]).toMatchObject({
        id: group.id,
        name: `${tag} Family`,
        recipientName: `${tag} Recipient`,
        memberCount: 3,
        owners: [{ id: owner.user.id, email: owner.user.email }],
      });
      expect(Date.parse(res.groups[0]!.createdAt)).not.toBeNaN();
    }
    // A pattern's wildcards match only themselves.
    expect((await api.admin.groups.search({ q: `${tag}%` })).count).toBe(0);
  });

  it("filters to groups with no owner, such as one whose only owner left", async () => {
    const { api } = await staff("support");
    const tag = tagOf();
    const orphaned = await tagged(`${tag}a`);
    const owned = await tagged(`${tag}b`);
    // The owner's membership goes (as when their account is deleted).
    ok(
      await careGroupMemberModel.remove({
        ...system,
        filter: {
          groupId: { type: "eq", value: orphaned.group.id },
          userId: { type: "eq", value: orphaned.owner.user.id },
        },
      }),
    );

    const all = await api.admin.groups.search({ q: tag });
    expect(all.groups.map((g) => g.id).sort()).toEqual([orphaned.group.id, owned.group.id].sort());
    const ownerless = await api.admin.groups.search({ q: tag, noOwner: true });
    expect(ownerless.groups.map((g) => g.id)).toEqual([orphaned.group.id]);
    expect(ownerless.groups[0]!.owners).toEqual([]);
    expect(ownerless.groups[0]!.memberCount).toBe(2);
  });

  it("gives a group's members, counts and dates, and selects no content columns", async () => {
    const { api, user: supportUser } = await staff("support");
    const tag = tagOf();
    const { group, owner, caretaker } = await tagged(tag);
    const secret = `Secret-${randomUUID()}`;
    ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "note",
        title: secret,
        occurredAt: "2026-11-10T18:30:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "symptom",
        details: { name: secret, severity: 3 },
        occurredAt: "2026-11-10T19:30:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    ok(
      await providerService.create(owner.ctx, {
        groupId: group.id,
        type: "clinician",
        name: secret,
        address: secret,
      }),
    );
    ok(
      await medicationService.create(owner.ctx, {
        groupId: group.id,
        name: secret,
        directions: secret,
        schedule: { type: "asNeeded" },
      }),
    );

    const res = await api.admin.groups.get({ id: group.id });
    expect(res).toMatchObject({
      id: group.id,
      name: `${tag} Family`,
      recipientName: `${tag} Recipient`,
      recipientPreferredName: `Nana ${tag}`,
      // Two entries, plus the medication's "started" change entry.
      counts: { entries: 3, providers: 1, medications: 1 },
    });
    expect(Date.parse(res.lastActivityAt!)).toBeGreaterThanOrEqual(Date.parse(res.createdAt));
    const caretakerRow = res.members.find((m) => m.userId === caretaker.user.id);
    expect(caretakerRow).toMatchObject({
      role: "caretaker",
      email: caretaker.user.email,
      invitedBy: { id: owner.user.id, email: owner.user.email },
    });
    expect(res.members.map((m) => m.role).sort()).toEqual(["caretaker", "owner", "viewer"]);

    // No care content anywhere in the answer: not the text, and no key that
    // is a care table's content column. `id`, `name`, `email` and the
    // timestamps are the group's, the recipient's names and members' accounts.
    expect(JSON.stringify(res)).not.toContain(secret);
    const allowed = new Set(["id", "groupId", "name", "preferredName", "email", "createdAt", "updatedAt"]);
    const contentColumns = new Set(
      [
        timelineEntrySchema,
        noteDocumentSchema,
        providerSchema,
        medicationSchema,
        carePeriodSchema,
        careRecipientSchema,
        careRecipientDetailsSchema,
        careRecipientHomeAddressSchema,
      ]
        .flatMap((table) => Object.entries(table))
        .filter(([, column]) => !!column && typeof column === "object" && "columnType" in column)
        .map(([key]) => key)
        .filter((column) => !allowed.has(column)),
    );
    expect(keysOf(res).filter((key) => contentColumns.has(key))).toEqual([]);

    // Opening it records a view before it answers.
    expect((await auditFor(group.id, "group.view")).map((e) => e.actor?.id)).toEqual([supportUser.id]);
  });

  it("lists a group's last activity as its detail gives it, else its creation", async () => {
    const { api } = await staff("support");
    const tag = tagOf();
    const active = await tagged(`${tag}a`);
    ok(
      await timelineEntryService.create(active.owner.ctx, {
        groupId: active.group.id,
        kind: "note",
        title: "A made-up note",
        occurredAt: "2026-11-10T18:30:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    // Every member gone and nothing in it: no activity at all.
    const idle = await tagged(`${tag}b`);
    ok(
      await careGroupMemberModel.remove({
        ...system,
        filter: { groupId: { type: "eq", value: idle.group.id } },
      }),
    );

    const listed = new Map((await api.admin.groups.search({ q: tag })).groups.map((g) => [g.id, g]));
    const activeDetail = await api.admin.groups.get({ id: active.group.id });
    expect(activeDetail.lastActivityAt).not.toBeNull();
    expect(listed.get(active.group.id)!.lastActivityAt).toBe(activeDetail.lastActivityAt);

    const idleDetail = await api.admin.groups.get({ id: idle.group.id });
    expect(idleDetail.lastActivityAt).toBeNull();
    expect(listed.get(idle.group.id)!.lastActivityAt).toBe(idleDetail.createdAt);
  });

  it("answers a 404 for an unknown group", async () => {
    const { api } = await staff("support");
    expect(await codesOf(api.admin.groups.get({ id: randomUUID() }))).toBe("NOT_FOUND:");
  });
});

describe("admin.groups writes", () => {
  it("promotes a member to owner, changes a role and removes a member, one audit entry each", async () => {
    const { api, user: adminUser } = await staff("admin");
    const { group, caretaker, viewer, owner } = await tagged(tagOf());
    const reason = "Owner's family asked by phone; verified";

    expect(
      await api.admin.groups.promoteOwner({ groupId: group.id, userId: caretaker.user.id, reason }),
    ).toEqual({ groupId: group.id, userId: caretaker.user.id, role: "owner" });
    expect(await roleOf(group.id, caretaker.user.id)).toBe("owner");
    const promoted = await auditFor(group.id, "group.promoteOwner");
    expect(promoted).toHaveLength(1);
    expect(promoted[0]).toMatchObject({
      actor: { id: adminUser.id },
      targetUser: { id: caretaker.user.id },
      reason,
      changes: { role: ["caretaker", "owner"] },
    });
    // invited_by stays as it was.
    const after = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: {
          groupId: { type: "eq", value: group.id },
          userId: { type: "eq", value: caretaker.user.id },
        },
      }),
    );
    expect(after?.invitedBy).toBe(owner.user.id);

    await api.admin.groups.changeRole({ groupId: group.id, userId: viewer.user.id, role: "admin", reason });
    expect(await roleOf(group.id, viewer.user.id)).toBe("admin");
    expect(await auditFor(group.id, "group.changeRole")).toMatchObject([
      { changes: { role: ["viewer", "admin"] }, reason },
    ]);

    // With two owners, one may be demoted and one removed.
    await api.admin.groups.changeRole({
      groupId: group.id,
      userId: owner.user.id,
      role: "caretaker",
      reason,
    });
    expect(await roleOf(group.id, owner.user.id)).toBe("caretaker");
    await api.admin.groups.removeMember({ groupId: group.id, userId: viewer.user.id, reason });
    expect(await roleOf(group.id, viewer.user.id)).toBeNull();
    expect(await auditFor(group.id, "group.removeMember")).toMatchObject([
      { targetUser: { id: viewer.user.id }, changes: { role: ["admin", null] }, reason },
    ]);
    expect(await auditFor(group.id, "group.changeRole")).toHaveLength(2);
  });

  it("never leaves a group without an owner, and records nothing when refused", async () => {
    const { api } = await staff("admin");
    const { group, owner, caretaker } = await tagged(tagOf());
    const reason = "Requested";
    expect(
      await codesOf(
        api.admin.groups.changeRole({ groupId: group.id, userId: owner.user.id, role: "admin", reason }),
      ),
    ).toBe("CONFLICT:careGroupMemberService:lastOwner");
    expect(
      await codesOf(api.admin.groups.removeMember({ groupId: group.id, userId: owner.user.id, reason })),
    ).toBe("CONFLICT:careGroupMemberService:lastOwner");
    expect(await roleOf(group.id, owner.user.id)).toBe("owner");
    // Already that role; not a member; no such group.
    expect(
      await codesOf(api.admin.groups.promoteOwner({ groupId: group.id, userId: owner.user.id, reason })),
    ).toBe("CONFLICT:groupAdminService:unchanged");
    const stranger = await createUser("grp-stranger");
    expect(
      await codesOf(api.admin.groups.removeMember({ groupId: group.id, userId: stranger.user.id, reason })),
    ).toBe("NOT_FOUND:groupAdminService:notMember");
    expect(
      await codesOf(
        api.admin.groups.promoteOwner({ groupId: randomUUID(), userId: caretaker.user.id, reason }),
      ),
    ).toBe("NOT_FOUND:groupAdminService:notFound");
    // A reason is required.
    expect(
      await codesOf(
        api.admin.groups.promoteOwner({ groupId: group.id, userId: caretaker.user.id, reason: " " }),
      ),
    ).toBe("BAD_REQUEST:");

    for (const action of ["group.changeRole", "group.removeMember", "group.promoteOwner"])
      expect(await auditFor(group.id, action)).toEqual([]);
  });

  it("refuses to make a staff account an owner or admin, changing, recording and mailing nothing", async () => {
    const { api } = await staff("admin");
    const { group, owner } = await tagged(tagOf());
    const reason = "Family asked by phone";
    for (const { user } of [await staff("admin"), await staff("support")]) {
      const input = { groupId: group.id, userId: user.id, reason };
      ok(
        await careGroupMemberModel.create({
          ...system,
          data: { groupId: group.id, userId: user.id, role: "viewer" },
        }),
      );
      expect(await codesOf(api.admin.groups.promoteOwner(input))).toBe(
        "CONFLICT:groupAdminService:staffMember",
      );
      expect(await codesOf(api.admin.groups.changeRole({ ...input, role: "admin" }))).toBe(
        "CONFLICT:groupAdminService:staffMember",
      );
      expect(await roleOf(group.id, user.id)).toBe("viewer");
      expect(await outboxTo("staffGroupChange", [owner.user.email, user.email])).toEqual([]);
    }
    expect(await allAuditFor(group.id)).toEqual([]);
  });

  it("lowers a staff account from owner to admin to viewer, but won't make the admin an owner again", async () => {
    const { api } = await staff("admin");
    const { group } = await tagged(tagOf());
    const { user } = await staff("admin");
    const input = { groupId: group.id, userId: user.id, reason: "Family asked by phone" };
    ok(
      await careGroupMemberModel.create({
        ...system,
        data: { groupId: group.id, userId: user.id, role: "owner" },
      }),
    );
    await api.admin.groups.changeRole({ ...input, role: "admin" });
    expect(await roleOf(group.id, user.id)).toBe("admin");
    expect(await codesOf(api.admin.groups.promoteOwner(input))).toBe(
      "CONFLICT:groupAdminService:staffMember",
    );
    await api.admin.groups.changeRole({ ...input, role: "viewer" });
    expect(await roleOf(group.id, user.id)).toBe("viewer");
  });

  it("sends an owner invite to an address in an ownerless group, attested by the admin", async () => {
    const { api, user: adminUser } = await staff("admin");
    const { group } = await ownerless(tagOf());
    const email = `new-owner-${randomUUID().slice(0, 8)}@example.com`;
    const sent = await api.admin.groups.inviteOwner({ groupId: group.id, email, reason: "Only owner died" });
    expect(sent.email).toBe(email);

    const queued = await getDb().query.notificationOutboxSchema.findMany({
      where: (t, { and, eq }) => and(eq(t.recipient, email), eq(t.name, "ownerInvite")),
    });
    expect(queued).toHaveLength(1);
    const invite = await getDb().query.careGroupInviteSchema.findFirst({
      where: (t, { eq }) => eq(t.id, sent.inviteId),
    });
    expect(invite).toMatchObject({ role: "owner", status: "pending", consentAttestedBy: adminUser.id });
    expect(await auditFor(group.id, "group.inviteOwner")).toMatchObject([
      { actor: { id: adminUser.id }, reason: "Only owner died", changes: { email: [null, email] } },
    ]);
    // A second invite to the same address waits on the first.
    expect(await codesOf(api.admin.groups.inviteOwner({ groupId: group.id, email, reason: "Again" }))).toBe(
      "CONFLICT:careGroupInviteService:alreadyInvited",
    );
    expect(await auditFor(group.id, "group.inviteOwner")).toHaveLength(1);
    // No owner, so no one to tell.
    const told = await getDb().query.notificationOutboxSchema.findMany({
      where: (t, { and, eq, like }) => and(eq(t.name, "staffGroupChange"), like(t.html, `%${group.id}%`)),
    });
    expect(told).toEqual([]);
  });

  it("refuses an owner invite to a staff account, the admin's own too, naming the email field and queuing nothing", async () => {
    const { api, user } = await staff("admin");
    const support = await staff("support");
    const { group } = await ownerless(tagOf());
    for (const { email } of [user, support.user]) {
      expect(
        await rejection(api.admin.groups.inviteOwner({ groupId: group.id, email, reason: "Asked by phone" })),
      ).toMatchObject({
        code: "CONFLICT",
        data: {
          code: "careGroupInviteService:staffOwner",
          issues: [{ path: "email", message: "Staff accounts can't be invited as owners" }],
        },
      });
      expect(await outboxTo("ownerInvite", [email])).toEqual([]);
    }
    expect(await allAuditFor(group.id)).toEqual([]);
  });

  it("refuses an owner invite into a group with an owner, writing no invite, email or audit row", async () => {
    const { api } = await staff("admin");
    const { group, owner, caretaker, viewer } = await tagged(tagOf());
    const email = `extra-owner-${randomUUID().slice(0, 8)}@example.com`;
    expect(
      await codesOf(api.admin.groups.inviteOwner({ groupId: group.id, email, reason: "Asked by phone" })),
    ).toBe("CONFLICT:groupAdminService:hasOwner");

    const invites = await getDb().query.careGroupInviteSchema.findMany({
      where: (t, { eq }) => eq(t.groupId, group.id),
    });
    expect(invites).toEqual([]);
    const people = [email, owner.user.email, caretaker.user.email, viewer.user.email];
    expect(
      await getDb().query.notificationOutboxSchema.findMany({
        where: (t, { inArray }) => inArray(t.recipient, people),
      }),
    ).toEqual([]);
    expect(await allAuditFor(group.id)).toEqual([]);
  });

  it("emails every owner once per staff change, with no health details and no staff name", async () => {
    const { api, user: adminUser } = await staff("admin");
    const tag = tagOf();
    const { group, owner, caretaker, viewer } = await tagged(tag);
    const second = await createUser(`${tag}-second`);
    ok(
      await careGroupMemberModel.create({
        ...system,
        data: { groupId: group.id, userId: second.user.id, role: "owner" },
      }),
    );
    const secret = `Secret-${randomUUID()}`;
    ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "symptom",
        details: { name: secret, severity: 3 },
        occurredAt: "2026-11-10T19:30:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    const reason = `Family asked ${secret}`;
    const owners = [owner.user.email, second.user.email];
    const others = [caretaker.user.email, viewer.user.email];

    // Make owner: the two owners, and the new one.
    await api.admin.groups.promoteOwner({ groupId: group.id, userId: caretaker.user.id, reason });
    let rows = await outboxTo("staffGroupChange", [...owners, ...others]);
    expect(rows.map((r) => r.recipient).sort()).toEqual([...owners, caretaker.user.email].sort());
    expect(rows[0]!.text).toContain(`${tag}-caretaker`);

    // Change role: the three owners, one each.
    await api.admin.groups.changeRole({ groupId: group.id, userId: viewer.user.id, role: "admin", reason });
    rows = await outboxTo("staffGroupChange", [...owners, ...others]);
    expect(rows).toHaveLength(6);

    // Remove: the three owners again; the viewer (now admin) hears nothing.
    await api.admin.groups.removeMember({ groupId: group.id, userId: viewer.user.id, reason });
    rows = await outboxTo("staffGroupChange", [...owners, ...others]);
    expect(rows).toHaveLength(9);
    expect(rows.filter((r) => r.recipient === viewer.user.email)).toEqual([]);
    for (const to of [...owners, caretaker.user.email])
      expect(rows.filter((r) => r.recipient === to)).toHaveLength(3);
    // One per audit entry and owner.
    expect(new Set(rows.map((r) => r.idempotencyKey)).size).toBe(9);

    for (const row of rows) {
      for (const part of [row.subject, row.html, row.text]) {
        expect(part).not.toContain(secret);
        expect(part).not.toContain(adminUser.email);
        expect(part).not.toContain("grp-admin");
      }
      expect(row.text).toContain(getSupportEmail());
    }
  });

  it("refuses support every write (a 403) and a member everything", async () => {
    const support = await staff("support");
    const member = await createUser("grp-member");
    const memberApi = clientFor(member.ctx.authUser);
    const { group, caretaker } = await tagged(tagOf());
    const input = { groupId: group.id, userId: caretaker.user.id, reason: "Because" };

    for (const api of [support.api, memberApi]) {
      expect(await codesOf(api.admin.groups.promoteOwner(input))).toBe("FORBIDDEN:");
      expect(await codesOf(api.admin.groups.changeRole({ ...input, role: "viewer" }))).toBe("FORBIDDEN:");
      expect(await codesOf(api.admin.groups.removeMember(input))).toBe("FORBIDDEN:");
      expect(
        await codesOf(
          api.admin.groups.inviteOwner({
            groupId: group.id,
            email: "someone@example.com",
            reason: "Because",
          }),
        ),
      ).toBe("FORBIDDEN:");
    }
    expect(await codesOf(memberApi.admin.groups.search({}))).toBe("FORBIDDEN:");
    expect(await codesOf(memberApi.admin.groups.get({ id: group.id }))).toBe("FORBIDDEN:");
    expect(await roleOf(group.id, caretaker.user.id)).toBe("caretaker");
    for (const action of [
      "group.promoteOwner",
      "group.changeRole",
      "group.removeMember",
      "group.inviteOwner",
    ])
      expect(await auditFor(group.id, action)).toEqual([]);
  });
});

/** How many connections to this database wait on a lock. */
const lockWaiters = async () => {
  const res = await getDb().$client.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
  );
  return res.rows[0]?.n ?? 0;
};

/**
 * An owner's change and a staff change at once: `first` runs in a
 * transaction held open; `second` starts, and once it waits on a lock, the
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

/** `userId`'s membership id in `groupId`. */
const membershipIdOf = async (groupId: string, userId: string) => {
  const m = ok(
    await careGroupMemberModel.get({
      ...system,
      filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
    }),
  );
  if (!m) throw new Error("no membership");
  return m.id;
};

// Staff changes lock the membership before reading its role
// (B-1019): a change that waited on an owner's names the role the
// owner left, and an owner that change demoted hears of it only if still one.
describe("admin.groups writes racing an owner's change", () => {
  /** `tagged`'s group with a second owner, whose membership the owner changes. */
  const twoOwners = async () => {
    const { api } = await staff("admin");
    const tag = tagOf();
    const world = await tagged(tag);
    const second = await createUser(`${tag}-second`);
    ok(
      await careGroupMemberModel.create({
        ...system,
        data: { groupId: world.group.id, userId: second.user.id, role: "owner" },
      }),
    );
    const everyone = [world.owner, second, world.caretaker, world.viewer].map((u) => u.user.email);
    return { api, ...world, second, everyone };
  };

  it("names the role after an owner's demotion in a staff role change, and tells the demoted no more", async () => {
    const { api, group, owner, second, everyone } = await twoOwners();
    const secondId = await membershipIdOf(group.id, second.user.id);
    const reason = "Family asked by phone";

    const { first, second: staffChange } = await racing(
      (tx) => careGroupMemberService.updateRole({ ...owner.ctx, tx }, { id: secondId, role: "caretaker" }),
      () =>
        api.admin.groups.changeRole({ groupId: group.id, userId: second.user.id, role: "viewer", reason }),
    );
    ok(first);
    expect(staffChange).toMatchObject({ role: "viewer" });
    expect(await roleOf(group.id, second.user.id)).toBe("viewer");
    expect(await auditFor(group.id, "group.changeRole")).toMatchObject([
      { changes: { role: ["caretaker", "viewer"] } },
    ]);

    const rows = await outboxTo("staffGroupChange", everyone);
    expect(rows.map((r) => r.recipient)).toEqual([owner.user.email]);
    expect(rows[0]!.text).toContain("from a caretaker to a viewer");
  });

  it("names the role after an owner's demotion in a staff removal, and tells the demoted no more", async () => {
    const { api, group, owner, second, everyone } = await twoOwners();
    const secondId = await membershipIdOf(group.id, second.user.id);
    const reason = "Family asked by phone";

    const { first, second: removed } = await racing(
      (tx) => careGroupMemberService.updateRole({ ...owner.ctx, tx }, { id: secondId, role: "admin" }),
      () => api.admin.groups.removeMember({ groupId: group.id, userId: second.user.id, reason }),
    );
    ok(first);
    expect(removed).toMatchObject({ userId: second.user.id });
    expect(await roleOf(group.id, second.user.id)).toBeNull();
    expect(await auditFor(group.id, "group.removeMember")).toMatchObject([
      { changes: { role: ["admin", null] } },
    ]);

    const rows = await outboxTo("staffGroupChange", everyone);
    expect(rows.map((r) => r.recipient)).toEqual([owner.user.email]);
    expect(rows[0]!.text).toContain("(an admin)");
  });

  it("tells a member an owner promoted meanwhile of their removal, as a former owner", async () => {
    const { api } = await staff("admin");
    const { group, owner, caretaker, viewer } = await tagged(tagOf());
    const caretakerId = await membershipIdOf(group.id, caretaker.user.id);
    const everyone = [owner, caretaker, viewer].map((u) => u.user.email);

    const { first } = await racing(
      (tx) => careGroupMemberService.updateRole({ ...owner.ctx, tx }, { id: caretakerId, role: "owner" }),
      () => api.admin.groups.removeMember({ groupId: group.id, userId: caretaker.user.id, reason: "Asked" }),
    );
    ok(first);
    expect(await roleOf(group.id, caretaker.user.id)).toBeNull();
    const rows = await outboxTo("staffGroupChange", everyone);
    expect(rows.map((r) => r.recipient).sort()).toEqual([owner.user.email, caretaker.user.email].sort());
    expect(rows[0]!.text).toContain("(an owner)");
  });
});
