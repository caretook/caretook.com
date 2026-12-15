import type { TodoCreateInput } from "../db";
import type { TodoUpdateData } from "../models/todo";

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { withTransaction } from "../db";
import { nextTodoId } from "../db/schema/appointments/series";
import { careGroupMemberModel, todoModel } from "../models";
import { careGroupMemberService, todoService } from ".";

// Claiming and releasing a todo, and the Undo of a claimed repeat's tick. The
// recipient is in Los Angeles; fictional groups and todos throughout.

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
// Mon 2026-11-16, 12:00 in Los Angeles.
const MONDAY_NOON = "2026-11-16T20:00:00.000Z";

const ROLES = ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const;
/** The roles that tick, claim and release, but never assign. */
const COMPLETERS = ["viewer", "easy_helper", "easy_viewer"] as const;

const NOBODY = { assigneeId: null, assigneeName: null, claimed: false };

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider", "staff"],
  });
  const { u, group } = world;
  const addTodo = async (overrides: Partial<TodoCreateInput> = {}) => {
    const todo = ok(
      await todoService.create(u.caretaker.ctx, {
        groupId: group.id,
        title: "Water the ferns",
        dueOn: "2026-11-16",
        ...overrides,
      }),
    );
    if (!todo) throw new Error("todo not readable");
    return todo;
  };
  const row = async (id: string) => ok(await todoModel.getById(id, { ...system, includeDeleted: true }));
  /** Written directly, as the system; an assignee held first, as the service holds one. */
  const set = async (
    id: string,
    { assigneeId, ...data }: Omit<TodoUpdateData, "assigneeId"> & { assigneeId?: string | null },
  ) =>
    ok(
      await withTransaction(async (tx) => {
        const held = assigneeId && ok(await careGroupMemberModel.holdCurrentMember(group.id, assigneeId, tx));
        if (assigneeId && !held) throw new Error("not a member");
        const assignee = assigneeId === undefined ? {} : { assigneeId: held || null };
        return todoModel.update({
          ...system,
          tx,
          filter: { id: { type: "eq", value: id } },
          data: { ...data, ...assignee },
        });
      }),
    );
  /** A weekly todo the viewer claimed and ticked, and the next its tick made. */
  const tickedClaim = async () => {
    const todo = await addTodo({ repeatRule: WEEKLY_MO });
    ok(await todoService.claim(u.viewer.ctx, todo.id));
    ok(await todoService.complete(u.viewer.ctx, todo.id, { doneAt: MONDAY_NOON }));
    return { id: todo.id, nextId: nextTodoId(todo.id, "2026-11-23") };
  };
  return { ...world, addTodo, row, set, tickedClaim };
};

const takenBy = (name: string) => ({
  code: "todoService:taken",
  meta: { issues: [{ path: "holder", message: name }] },
});

describe("claim", () => {
  it("any role takes an unassigned todo, and may then tick it", async () => {
    const { u, addTodo, row } = await setup();
    for (const role of ROLES) {
      const todo = await addTodo();
      const mine = { assigneeId: u[role].user.id, assigneeName: null, claimed: true };
      expect(ok(await todoService.claim(u[role].ctx, todo.id)), role).toMatchObject(mine);
      expect(await row(todo.id), role).toMatchObject({ ...mine, updatedBy: u[role].user.id });
      expect(ok(await todoService.complete(u[role].ctx, todo.id)), role).toMatchObject({
        doneBy: u[role].user.id,
      });
    }
  });

  it("only a present member may", async () => {
    const { u, addTodo, membershipOf, row } = await setup();
    const todo = await addTodo();
    ok(await careGroupMemberService.remove(u.owner.ctx, (await membershipOf(u.easy_viewer)).id));
    for (const who of [u.outsider, u.easy_viewer])
      expect(await todoService.claim(who.ctx, todo.id)).toMatchObject({ code: "todoService:notFound" });
    expect(await todoService.claim(u.staff.ctx, todo.id)).toMatchObject({
      code: expect.stringMatching(/^(todoService:notFound|permissions:unauthorized)$/) as unknown,
    });
    expect(await todoService.claim(system, todo.id)).toMatchObject({ code: "permissions:unauthorized" });
    expect(await row(todo.id)).toMatchObject(NOBODY);
  });

  it("one somebody has is refused with their name: a typed name's, a member's, a done one too", async () => {
    const { u, addTodo, row } = await setup();
    const typed = await addTodo({ assigneeName: "Aunt Jo" });
    expect(await todoService.claim(u.viewer.ctx, typed.id)).toMatchObject(takenBy("Aunt Jo"));
    const assigned = await addTodo({ assigneeId: u.admin.user.id });
    expect(await todoService.claim(u.viewer.ctx, assigned.id)).toMatchObject(takenBy("admin"));
    ok(await todoService.complete(u.admin.ctx, assigned.id));
    expect(await todoService.claim(u.viewer.ctx, assigned.id)).toMatchObject(takenBy("admin"));
    const claimed = await addTodo();
    ok(await todoService.claim(u.easy_viewer.ctx, claimed.id));
    expect(await todoService.claim(u.caretaker.ctx, claimed.id)).toMatchObject(takenBy("easy_viewer"));
    expect(await row(claimed.id)).toMatchObject({ assigneeId: u.easy_viewer.user.id, claimed: true });
  });

  it("a done one nobody has, and a deleted one, are refused", async () => {
    const { u, addTodo, row } = await setup();
    const done = await addTodo();
    ok(await todoService.complete(u.owner.ctx, done.id));
    expect(await todoService.claim(u.viewer.ctx, done.id)).toMatchObject({ code: "todoService:claimDone" });
    const deleted = await addTodo();
    ok(await todoService.remove(u.owner.ctx, deleted.id));
    expect(await todoService.claim(u.viewer.ctx, deleted.id)).toMatchObject({ code: "todoService:notFound" });
    for (const { id } of [done, deleted]) expect(await row(id)).toMatchObject(NOBODY);
  });

  it("again by the holder changes nothing, and never makes an assignment a claim", async () => {
    const { u, addTodo, row } = await setup();
    for (const how of ["claimed", "assigned"] as const) {
      const todo = await addTodo(how === "assigned" ? { assigneeId: u.viewer.user.id } : {});
      if (how === "claimed") ok(await todoService.claim(u.viewer.ctx, todo.id));
      const before = await row(todo.id);
      ok(await todoService.claim(u.viewer.ctx, todo.id));
      expect(await row(todo.id)).toEqual(before);
      expect(before?.claimed).toBe(how === "claimed");
    }
  });

  it("one whose claimer's account is gone is open again: the next claimer's own", async () => {
    const { u, addTodo, set } = await setup();
    const todo = await addTodo();
    // As the account's foreign key leaves it.
    await set(todo.id, { assigneeId: null, claimed: true });
    expect(ok(await todoService.release(u.viewer.ctx, todo.id))).toMatchObject({ assigneeId: null });
    expect(ok(await todoService.claim(u.viewer.ctx, todo.id))).toMatchObject({
      assigneeId: u.viewer.user.id,
      claimed: true,
    });
  });
});

describe("claims at once", () => {
  it("two: the first holds, the other is refused with the holder's name", async () => {
    const { u, addTodo, row } = await setup();
    const todo = await addTodo();
    const { first, second } = await racing(
      (tx) => todoService.claim({ ...u.viewer.ctx, tx }, todo.id),
      () => todoService.claim(u.easy_helper.ctx, todo.id),
    );
    ok(first);
    expect(second).toMatchObject(takenBy("viewer"));
    expect(await row(todo.id)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: true });
  });

  it("a claim while a writer's assignment is open is refused", async () => {
    const { u, addTodo, row } = await setup();
    const todo = await addTodo();
    const { first, second } = await racing(
      (tx) => todoService.update({ ...u.owner.ctx, tx }, todo.id, { assigneeId: u.admin.user.id }),
      () => todoService.claim(u.viewer.ctx, todo.id),
    );
    ok(first);
    expect(second).toMatchObject(takenBy("admin"));
    expect(await row(todo.id)).toMatchObject({ assigneeId: u.admin.user.id, claimed: false });
  });

  it("a writer's edit while a claim is open keeps it; their assignment replaces it", async () => {
    const { u, addTodo, row } = await setup();
    for (const [patch, after] of [
      [{ title: "Mist the ferns" }, { assigneeId: u.viewer.user.id, claimed: true }],
      [{ assigneeId: u.admin.user.id }, { assigneeId: u.admin.user.id, claimed: false }],
    ] as const) {
      const todo = await addTodo();
      const { first, second } = await racing(
        (tx) => todoService.claim({ ...u.viewer.ctx, tx }, todo.id),
        () => todoService.update(u.caretaker.ctx, todo.id, patch),
      );
      ok(first);
      ok(second);
      expect(await row(todo.id)).toMatchObject(after);
    }
  });
});

describe("release", () => {
  it("any role gives back their own claim, and it's unassigned; again changes nothing", async () => {
    const { u, addTodo, row } = await setup();
    for (const role of ROLES) {
      const todo = await addTodo();
      ok(await todoService.claim(u[role].ctx, todo.id));
      expect(ok(await todoService.release(u[role].ctx, todo.id)), role).toMatchObject(NOBODY);
      const after = await row(todo.id);
      expect(after, role).toMatchObject(NOBODY);
      ok(await todoService.release(u[role].ctx, todo.id));
      expect(await row(todo.id), role).toEqual(after);
    }
  });

  it("what a writer gave them isn't theirs to give back, and another's stays", async () => {
    const { u, addTodo, row } = await setup();
    for (const role of COMPLETERS) {
      const given = await addTodo({ assigneeId: u[role].user.id });
      expect(await todoService.release(u[role].ctx, given.id), role).toMatchObject({
        code: "todoService:notClaimed",
      });
      expect(await row(given.id), role).toMatchObject({ assigneeId: u[role].user.id, claimed: false });

      const others = await addTodo();
      ok(await todoService.claim(u.admin.ctx, others.id));
      const typed = await addTodo({ assigneeName: "Aunt Jo" });
      for (const { id } of [others, typed]) {
        const before = await row(id);
        ok(await todoService.release(u[role].ctx, id));
        expect(await row(id), role).toEqual(before);
      }
    }
  });

  it("a claim a writer then assigned back to its claimer isn't a claim anymore", async () => {
    const { u, addTodo } = await setup();
    const todo = await addTodo();
    ok(await todoService.claim(u.viewer.ctx, todo.id));
    ok(await todoService.update(u.owner.ctx, todo.id, { assigneeId: u.admin.user.id }));
    ok(await todoService.update(u.owner.ctx, todo.id, { assigneeId: u.viewer.user.id }));
    expect(await todoService.release(u.viewer.ctx, todo.id)).toMatchObject({
      code: "todoService:notClaimed",
    });
  });

  it("a plain edit of the assignee stays a writer's", async () => {
    const { u, addTodo, row } = await setup();
    for (const role of COMPLETERS) {
      const todo = await addTodo();
      const refused = { code: "todoService:completionOnly" };
      const edit = (assigneeId: string | null) => todoService.update(u[role].ctx, todo.id, { assigneeId });
      expect(await edit(u[role].user.id), role).toMatchObject(refused);
      ok(await todoService.claim(u[role].ctx, todo.id));
      expect(await edit(null), role).toMatchObject(refused);
      expect(await edit(u.owner.user.id), role).toMatchObject(refused);
      expect(await row(todo.id), role).toMatchObject({ assigneeId: u[role].user.id, claimed: true });
    }
  });

  it("only a present member may, and not a deleted one", async () => {
    const { u, addTodo, row } = await setup();
    const todo = await addTodo();
    ok(await todoService.claim(u.viewer.ctx, todo.id));
    expect(await todoService.release(u.outsider.ctx, todo.id)).toMatchObject({
      code: "todoService:notFound",
    });
    expect(await row(todo.id)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: true });
    ok(await todoService.remove(u.owner.ctx, todo.id));
    expect(await todoService.release(u.viewer.ctx, todo.id)).toMatchObject({ code: "todoService:notFound" });
  });

  it("a ticked one keeps its claimer, who reopens it", async () => {
    const { u, addTodo, row } = await setup();
    const todo = await addTodo();
    ok(await todoService.claim(u.viewer.ctx, todo.id));
    ok(await todoService.complete(u.viewer.ctx, todo.id));
    const before = await row(todo.id);
    ok(await todoService.release(u.viewer.ctx, todo.id));
    expect(await row(todo.id)).toEqual(before);
    expect(ok(await todoService.reopen(u.viewer.ctx, todo.id))).toMatchObject({ doneAt: null });
  });
});

describe("removeUndoneNext naming the reopened claim", () => {
  it("applies after reopen took the next away", async () => {
    const { u, tickedClaim, row } = await setup();
    const { id, nextId } = await tickedClaim();
    ok(await todoService.reopen(u.viewer.ctx, id));
    ok(await todoService.removeUndoneNext(u.viewer.ctx, nextId, id));
    expect((await row(nextId))?.deletedAt).not.toBeNull();
    expect(await row(id)).toMatchObject({ doneAt: null, claimed: true, repeatRule: WEEKLY_MO });
  });

  it("removes an untouched next still there, only with the claim named", async () => {
    const { u, tickedClaim, set, row } = await setup();
    const { id, nextId } = await tickedClaim();
    // Open again, with its next left behind.
    await set(id, { doneAt: null, doneBy: null });
    expect(await todoService.removeUndoneNext(u.viewer.ctx, nextId)).toMatchObject({
      code: "todoService:completionOnly",
    });
    ok(await todoService.removeUndoneNext(u.viewer.ctx, nextId, id));
    expect((await row(nextId))?.deletedAt).not.toBeNull();
  });

  it("leaves a next another member claimed or a writer assigned, and the reopen stands", async () => {
    const { u, tickedClaim, row } = await setup();
    for (const how of ["claimed", "assigned"] as const) {
      const { id, nextId } = await tickedClaim();
      ok(
        how === "claimed"
          ? await todoService.claim(u.easy_helper.ctx, nextId)
          : await todoService.update(u.owner.ctx, nextId, { assigneeId: u.easy_helper.user.id }),
      );
      const before = await row(nextId);
      expect(ok(await todoService.reopen(u.viewer.ctx, id))).toMatchObject({ repeatRule: null });
      ok(await todoService.removeUndoneNext(u.viewer.ctx, nextId, id));
      expect(await row(nextId)).toEqual(before);
      expect(before).toMatchObject({ deletedAt: null, assigneeId: u.easy_helper.user.id });
      expect(await row(id)).toMatchObject({ doneAt: null, assigneeId: u.viewer.user.id, claimed: true });
    }
  });

  it("leaves a next claimed or assigned while the chain still has the reopened one open", async () => {
    const { u, tickedClaim, set, row } = await setup();
    for (const claimed of [true, false]) {
      const { id, nextId } = await tickedClaim();
      await set(id, { doneAt: null, doneBy: null });
      await set(nextId, { assigneeId: u.easy_helper.user.id, claimed });
      ok(await todoService.removeUndoneNext(u.viewer.ctx, nextId, id));
      expect(await row(nextId)).toMatchObject({ deletedAt: null, assigneeId: u.easy_helper.user.id });
    }
  });

  it("their own claim elsewhere takes no other todo's next away", async () => {
    const { u, addTodo, tickedClaim, set, row } = await setup();
    const other = await addTodo();
    ok(await todoService.claim(u.viewer.ctx, other.id));
    const { id, nextId } = await tickedClaim();
    await set(id, { doneAt: null, doneBy: null });
    ok(await todoService.removeUndoneNext(u.viewer.ctx, nextId, other.id));
    expect(await row(nextId)).toMatchObject({ deletedAt: null });
  });

  it("naming anything but their own live, open claim in the group gives nothing new", async () => {
    const { u, addTodo, tickedClaim, set, row } = await setup();
    const { id, nextId } = await tickedClaim();
    const refused = { code: "todoService:completionOnly" };
    // Done still (nothing was reopened): no right from it.
    expect(await todoService.removeUndoneNext(u.viewer.ctx, nextId, id)).toMatchObject(refused);
    await set(id, { doneAt: null, doneBy: null });

    const assigned = await addTodo({ assigneeId: u.easy_viewer.user.id });
    const deleted = await addTodo();
    ok(await todoService.claim(u.easy_viewer.ctx, deleted.id));
    ok(await todoService.remove(u.owner.ctx, deleted.id));
    const elsewhere = await setup();
    ok(
      await careGroupMemberService.create(system, {
        groupId: elsewhere.group.id,
        userId: u.easy_viewer.user.id,
        role: "viewer",
      }),
    );
    const abroad = await elsewhere.addTodo();
    ok(await todoService.claim(u.easy_viewer.ctx, abroad.id));
    const named = [
      undefined,
      null,
      "",
      "no-uuid",
      randomUUID(),
      id,
      nextId,
      assigned.id,
      deleted.id,
      abroad.id,
    ];
    for (const reopened of named)
      expect(
        await todoService.removeUndoneNext(u.easy_viewer.ctx, nextId, reopened),
        String(reopened),
      ).toMatchObject(refused);
    expect(await todoService.removeUndoneNext(u.outsider.ctx, nextId, id)).toMatchObject({
      code: "todoService:notFound",
    });
    expect(await row(nextId)).toMatchObject({ deletedAt: null });
  });
});
