import type { WorldUser } from "../../../data/test/fixtures";

import { randomUUID } from "node:crypto";
import {
  adminAuditLogModel,
  careGroupMemberService,
  careGroupService,
  SYSTEM_USER,
  timelineEntryService,
  todoService,
  userService,
} from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../../data/test/fixtures";
import { clientFor, codeOf, codesOf, rejection } from "../testing";

// admin.users.delete, deleteRecords, recordsToDelete and deletedAt: admins only. The service's
// own rules are in packages/data's staffDeletion.int.test.ts. Every name and
// word is made up.

const reason = "They wrote in and asked";

let admin: WorldUser;
let support: WorldUser;
beforeAll(async () => {
  admin = await createUser("del-admin", "admin");
  support = await createUser("del-support", "support");
});

const usersOf = (who: WorldUser) => clientFor(who.ctx.authUser).admin.users;
const deletes = (who: WorldUser, records = false, confirmEmail = who.user.email, by = admin) =>
  usersOf(by).delete({ userId: who.user.id, reason, confirmEmail, records });
const deletesRecords = (who: WorldUser, by = admin) =>
  usersOf(by).deleteRecords({ userId: who.user.id, reason });
const toDelete = (who: WorldUser, by = admin) => usersOf(by).recordsToDelete({ userId: who.user.id });
const deletedAt = (userId: string, by = admin) => usersOf(by).deletedAt({ userId });

const exists = async ({ user }: WorldUser) => !!ok(await userService.getById(system, user.id));
const audits = async ({ user }: WorldUser) =>
  ok(
    await adminAuditLogModel.search({
      authUser: SYSTEM_USER,
      filter: { target: user.id },
      paginate: { page: 1, limit: 100 },
    }),
  )
    .data.map((e) => ({ action: e.action, actorId: e.actorId, reason: e.reason }))
    .sort((a, b) => a.action.localeCompare(b.action));
const audited = (action: string) => ({ action, actorId: admin.user.id, reason });

/** A caretaker with a note, a todo, and a todo over the owner's subtask. */
const setup = async () => {
  const { u, groupId, recipient } = await createWorld({ members: ["caretaker"] });
  const me = u.caretaker;
  const entry = ok(
    await timelineEntryService.create(me.ctx, {
      id: randomUUID(),
      groupId,
      kind: "note",
      occurredAt: "2026-03-02T12:00:00.000Z",
      timeZone: "America/Los_Angeles",
      title: "Slept well",
    }),
  )!;
  const todo = async (who: WorldUser, title: string, parentId?: string) =>
    ok(await todoService.create(who.ctx, { groupId, title, parentId }))!;
  await todo(me, "Water the ferns");
  const top = await todo(me, "Tidy the porch");
  await todo(u.owner, "Sweep the steps", top.id);
  const noteLives = async () => !!ok(await timelineEntryService.getById(u.owner.ctx, entry.id));
  return { me, owner: u.owner, groupId, recipient, noteLives };
};

const COUNTS = { entries: 1, todos: 1, emptied: 1 };

describe("who may", () => {
  it("is admins: support and members get a 403 from each, and a signed-out caller a 401", async () => {
    const { me, owner, noteLives } = await setup();
    const calls = (by: WorldUser) => [
      deletes(me, true, undefined, by),
      deletesRecords(me, by),
      deletedAt(me.user.id, by),
      toDelete(me, by),
    ];
    for (const by of [support, owner, me])
      expect(await Promise.all(calls(by).map(codeOf))).toEqual(Array(4).fill("FORBIDDEN"));
    const nobody = { ...me, ctx: { authUser: null } } as unknown as WorldUser;
    expect(await Promise.all(calls(nobody).map(codeOf))).toEqual(Array(4).fill("UNAUTHORIZED"));
    expect(await exists(me)).toBe(true);
    expect(await noteLives()).toBe(true);
    expect(await audits(me)).toEqual([]);
  });

  it("refuses input that isn't an account's id, and a missing reason", async () => {
    const me = await createUser("del-input");
    const users = usersOf(admin);
    const confirmEmail = me.user.email;
    const answers = [
      users.delete({ userId: "not-an-id", reason, confirmEmail, records: false }),
      users.delete({ userId: me.user.id, reason: " ", confirmEmail, records: false }),
      users.deleteRecords({ userId: "not-an-id", reason }),
      users.deleteRecords({ userId: me.user.id, reason: "" }),
      users.deletedAt({ userId: "not-an-id" }),
    ].map(codeOf);
    expect(await Promise.all(answers)).toEqual(Array(5).fill("BAD_REQUEST"));
    expect(await exists(me)).toBe(true);
  });
});

describe("admin.users.delete", () => {
  it("deletes an account and leaves its records", async () => {
    const { me, noteLives } = await setup();
    expect(await deletes(me)).toEqual({ userId: me.user.id, records: null });
    expect(await exists(me)).toBe(false);
    expect(await noteLives()).toBe(true);
    expect(await audits(me)).toEqual([audited("user.deleted")]);
  });

  it("deletes its records too when asked, answering how many", async () => {
    const { me, noteLives } = await setup();
    expect(await deletes(me, true)).toEqual({ userId: me.user.id, records: COUNTS });
    expect(await exists(me)).toBe(false);
    expect(await noteLives()).toBe(false);
    expect(await audits(me)).toEqual([audited("user.deleted"), audited("user.recordsDeleted")]);
  });

  it("refuses a shared group's last owner, naming the groups, and changes nothing", async () => {
    const { owner, groupId, recipient } = await setup();
    const solo = await createGroup(owner);
    const error = await rejection(deletes(owner, true));
    expect(error).toMatchObject({ code: "CONFLICT", status: 409 });
    expect(error.data).toEqual({
      code: "accountDeletionService:lastOwner",
      groups: [{ id: groupId, name: recipient.displayName }],
    });
    expect(await exists(owner)).toBe(true);
    expect(ok(await careGroupService.getById(system, solo.group.id))).toBeTruthy();
    expect(await audits(owner)).toEqual([]);
  });

  it("refuses yourself, a staff account, a wrong email and an account that's gone", async () => {
    const me = await createUser("del-refused");
    const gone = await createUser("del-gone");
    await deletes(gone);
    expect(await codesOf(deletes(admin))).toBe("CONFLICT:accountAdmin:self");
    expect(await codesOf(deletes(support))).toBe("CONFLICT:staffDeletionService:staffAccount");
    expect(await codesOf(deletes(me, false, "someone-else@example.com"))).toBe(
      "BAD_REQUEST:staffDeletionService:wrongEmail",
    );
    expect(await codesOf(deletes(gone))).toBe("NOT_FOUND:accountDeletionService:notFound");
    for (const who of [admin, support, me]) expect(await exists(who)).toBe(true);
  });
});

describe("admin.users.deleteRecords", () => {
  it("deletes a deleted account's records, and can be run again", async () => {
    const { me, noteLives } = await setup();
    expect(await codesOf(deletesRecords(me))).toBe("CONFLICT:staffDeletionService:notDeleted");
    expect(await noteLives()).toBe(true);
    await deletes(me);
    expect(await deletesRecords(me)).toEqual(COUNTS);
    expect(await noteLives()).toBe(false);
    expect(await deletesRecords(me)).toEqual({ entries: 0, todos: 0, emptied: 0 });
    expect(await audits(me)).toEqual([
      audited("user.deleted"),
      audited("user.recordsDeleted"),
      audited("user.recordsDeleted"),
    ]);
  });
});

describe("admin.users.recordsToDelete", () => {
  it("counts per group what deleteRecords then takes, a group they left too, and changes nothing", async () => {
    const { me, owner, groupId, recipient, noteLives } = await setup();
    const other = await createUser("del-other");
    const { group: shared } = await createGroup(other, [{ user: me.user, role: "caretaker" }]);
    const solo = await createGroup(me);
    const note = (who: WorldUser, group: string, kind: "note" | "event" = "note") =>
      timelineEntryService.create(who.ctx, {
        id: randomUUID(),
        groupId: group,
        kind,
        occurredAt: "2026-03-02T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
        title: "Walked to the pond",
      });
    const todo = (who: WorldUser, group: string) =>
      todoService.create(who.ctx, { groupId: group, title: "Fold the towels" });
    // Theirs in the group they leave and their own, others' beside them, and one already deleted.
    for (const group of [shared.id, shared.id, solo.group.id]) ok(await note(me, group));
    ok(await todo(me, shared.id));
    ok(await note(other, shared.id));
    ok(await todo(other, shared.id));
    ok(await note(owner, groupId));
    const gone = ok(await note(me, shared.id))!;
    ok(await timelineEntryService.remove(me.ctx, gone.id));
    const membership = ok(
      await careGroupMemberService.list(system, {
        filter: {
          groupId: { type: "eq", value: shared.id },
          userId: { type: "eq", value: me.user.id },
        },
        paginate: { page: 1, limit: 1 },
      }),
    ).data[0]!;
    ok(await careGroupMemberService.remove(system, membership.id));

    const person = ({ user }: WorldUser) => ({ id: user.id, name: user.name, email: user.email });
    const groups = await toDelete(me);
    expect(new Map(groups.map((g) => [g.id, g]))).toEqual(
      new Map([
        [
          groupId,
          expect.objectContaining({
            displayName: recipient.displayName,
            isMember: true,
            goesWhole: false,
            entries: 1,
            // One stays, emptied, over the owner's subtask: the count is the most that go.
            todos: COUNTS.todos + COUNTS.emptied,
            otherMembers: 1,
            owners: [person(owner)],
          }),
        ],
        [
          shared.id,
          expect.objectContaining({
            isMember: false,
            goesWhole: false,
            entries: 2,
            todos: 1,
            otherMembers: 1,
            owners: [person(other)],
          }),
        ],
        [
          solo.group.id,
          expect.objectContaining({
            isMember: true,
            goesWhole: true,
            entries: 1,
            todos: 0,
            otherMembers: 0,
            owners: [],
          }),
        ],
      ]),
    );
    expect(await noteLives()).toBe(true);
    expect(await audits(me)).toEqual([]);

    // The account goes first, and its own group with it: the rest is as counted.
    await deletes(me);
    const rest = await toDelete(me);
    expect(rest.map((g) => g.id).sort()).toEqual([groupId, shared.id].sort());
    const sum = (key: "entries" | "todos") => rest.reduce((n, g) => n + g[key], 0);
    const deleted = await deletesRecords(me);
    expect({ entries: sum("entries"), todos: sum("todos") }).toEqual({
      entries: deleted.entries,
      todos: deleted.todos + deleted.emptied,
    });
    expect(deleted.entries).toBe(3);
    // What stayed emptied isn't theirs to delete again.
    expect(await toDelete(me)).toEqual([]);
  });
});

describe("admin.users.deletedAt", () => {
  it("answers when a deleted account was deleted, and null for any other id", async () => {
    const me = await createUser("del-at");
    expect(await deletedAt(me.user.id)).toBeNull();
    const before = Date.now();
    await deletes(me);
    const at = await deletedAt(me.user.id);
    expect(at).toBe(new Date(at!).toISOString());
    // Within a minute: the date is the database's.
    expect(Math.abs(Date.parse(at!) - before)).toBeLessThan(60_000);
    expect(await deletedAt(randomUUID())).toBeNull();
  });
});
