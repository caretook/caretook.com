import type { TodoCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createGroup, createWorld, ok } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import { isError } from "../errors";
import { siblingOrder } from "../domain/todos/todoTree";
import { todoModel } from "../models";
import { todoService } from ".";

// Subtasks on the server: the parent on create and
// upsert, the depth limit, and no repeats in a tree. Every test builds its
// own world.

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const issuesOf = (res: unknown) =>
  isError(res)
    ? ((res.meta as { issues?: { path: string }[] } | undefined)?.issues ?? []).map((i) => i.path)
    : [];

const setup = async () => {
  const world = await createWorld({ extras: ["outsider", "staff"] });
  const { u, group } = world;
  const input = (overrides: Partial<TodoCreateInput> = {}): TodoCreateInput => ({
    groupId: group.id,
    title: "Get ready for the hospital stay",
    ...overrides,
  });
  const addTodo = async (overrides: Partial<TodoCreateInput> = {}) => {
    const todo = ok(await todoService.create(u.caretaker.ctx, input(overrides)));
    if (!todo) throw new Error("todo not readable");
    return todo;
  };
  return { ...world, input, addTodo };
};

describe("todoService: subtasks", () => {
  it("lets a writer add a subtask and a sub-subtask, and refuses a fourth level", async () => {
    const { u, input, addTodo } = await setup();
    const top = await addTodo();
    const sub = ok(await todoService.create(u.owner.ctx, input({ title: "Pack a bag", parentId: top.id })));
    expect(sub).toMatchObject({ parentId: top.id, createdBy: u.owner.user.id });
    const subSub = ok(
      await todoService.create(u.admin.ctx, input({ title: "Find the charger", parentId: sub!.id })),
    );
    expect(subSub).toMatchObject({ parentId: sub!.id });
    expect(ok(await todoService.getById(u.viewer.ctx, subSub!.id))).toMatchObject({ parentId: sub!.id });

    const tooDeep = await todoService.create(
      u.caretaker.ctx,
      input({ title: "Too deep", parentId: subSub!.id }),
    );
    expect(codeOf(tooDeep)).toBe("todoService:badParent");
    expect(issuesOf(tooDeep)).toEqual(["parentId"]);
  });

  it("refuses a parent in another group, a deleted one, a missing one and a repeating one", async () => {
    const { u, input, addTodo } = await setup();
    // The caretaker's own second group: a parent they can see, elsewhere.
    const { group: other } = await createGroup(u.caretaker);
    const elsewhere = ok(
      await todoService.create(u.caretaker.ctx, { groupId: other.id, title: "Elsewhere" }),
    );
    const deleted = await addTodo({ title: "Deleted" });
    ok(await todoService.remove(u.caretaker.ctx, deleted.id));
    const repeating = await addTodo({ title: "Bins", dueOn: "2026-11-16", repeatRule: WEEKLY_MO });

    for (const parentId of [elsewhere!.id, deleted.id, randomUUID(), repeating.id]) {
      const res = await todoService.create(u.caretaker.ctx, input({ title: "Sub", parentId }));
      expect(codeOf(res)).toBe("todoService:badParent");
      expect(issuesOf(res)).toEqual(["parentId"]);
    }
  });

  it("takes the parent on upsert, checked the same way; a replay keeps the parent it has", async () => {
    const { u, group, addTodo } = await setup();
    const top = await addTodo();
    const id = randomUUID();
    const created = ok(
      await todoService.upsert(u.caretaker.ctx, { id, groupId: group.id, title: "Sub", parentId: top.id }),
    );
    expect(created).toMatchObject({ created: true, row: { id, parentId: top.id } });

    const other = await addTodo({ title: "Other" });
    const replay = ok(
      await todoService.upsert(u.caretaker.ctx, { id, groupId: group.id, title: "Sub", parentId: other.id }),
    );
    expect(replay).toMatchObject({ created: false, row: { parentId: top.id } });

    const deleted = await addTodo({ title: "Deleted" });
    ok(await todoService.remove(u.caretaker.ctx, deleted.id));
    const refused = await todoService.upsert(u.caretaker.ctx, {
      id: randomUUID(),
      groupId: group.id,
      title: "Sub",
      parentId: deleted.id,
    });
    expect(codeOf(refused)).toBe("todoService:badParent");
  });

  it("never changes the parent on update", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Sub", parentId: top.id });
    const res = await todoService.update(u.caretaker.ctx, sub.id, { parentId: null } as never);
    expect(codeOf(res)).toBe("todoService:invalid");
    expect(ok(await todoService.getById(u.caretaker.ctx, sub.id))).toMatchObject({ parentId: top.id });
  });

  it("refuses a repeat on a subtask and on a todo with live subtasks, both on create and on update", async () => {
    const { u, input, addTodo } = await setup();
    const top = await addTodo({ dueOn: "2026-11-16" });

    const repeatingSub = await todoService.create(
      u.caretaker.ctx,
      input({ title: "Sub", parentId: top.id, dueOn: "2026-11-16", repeatRule: WEEKLY_MO }),
    );
    expect(codeOf(repeatingSub)).toBe("todoService:repeatWithSubtasks");
    expect(issuesOf(repeatingSub)).toEqual(["repeatRule"]);

    const sub = await addTodo({ title: "Sub", parentId: top.id, dueOn: "2026-11-16" });
    for (const id of [sub.id, top.id]) {
      const res = await todoService.update(u.caretaker.ctx, id, { repeatRule: WEEKLY_MO });
      expect(codeOf(res)).toBe("todoService:repeatWithSubtasks");
      expect(issuesOf(res)).toEqual(["repeatRule"]);
    }
    // Other edits still go through, and once its only subtask is gone the parent may repeat.
    ok(await todoService.update(u.caretaker.ctx, top.id, { title: "Hospital stay" }));
    ok(await todoService.remove(u.caretaker.ctx, sub.id));
    expect(ok(await todoService.update(u.caretaker.ctx, top.id, { repeatRule: WEEKLY_MO }))).toMatchObject({
      repeatRule: WEEKLY_MO,
    });
  });

  it("refuses a viewer's subtask; a non-member reads and writes nothing", async () => {
    const { u, group, input, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Sub", parentId: top.id });

    expect(codeOf(await todoService.create(u.viewer.ctx, input({ title: "Sub", parentId: top.id })))).toBe(
      "permissions:unauthorized",
    );
    for (const role of ["outsider", "staff"] as const) {
      expect(codeOf(await todoService.create(u[role].ctx, input({ title: "Sub", parentId: top.id })))).toBe(
        "permissions:unauthorized",
      );
      expect(
        codeOf(
          await todoService.upsert(u[role].ctx, {
            id: randomUUID(),
            groupId: group.id,
            title: "Sub",
            parentId: top.id,
          }),
        ),
      ).toBe("permissions:unauthorized");
      expect(await todoService.getById(u[role].ctx, sub.id)).toBeNull();
      expect(ok(await todoService.list(u[role].ctx, { groupId: group.id })).data).toEqual([]);
    }
    const page = ok(await todoService.list(u.owner.ctx, { groupId: group.id }));
    // Storage order is created_at to the millisecond, then a random id: compare sorted, so order is
    // ignored but a duplicated row fails.
    expect(page.data.map((t) => t.id).sort()).toEqual([top.id, sub.id].sort());
  });
});

// The rollup (a done parent reopens when a live child is open, up to the
// top, as the system; it never completes one), `openSubtasks`, and the
// cascading delete.
describe("todoService: the rollup and the cascading delete", () => {
  const stateOf = async (ctx: Parameters<typeof todoService.getById>[0], id: string) => {
    const todo = ok(await todoService.getById(ctx, id, { includeDeleted: true }));
    if (!todo) throw new Error("todo not readable");
    return { done: !!todo.doneAt, doneBy: todo.doneBy, deleted: !!todo.deletedAt };
  };

  it("ticking the last open sub-subtask leaves its parent and grandparent open; reopening it reopens both once ticked", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id });
    const sibling = await addTodo({ title: "Print the medication list", parentId: top.id });
    const first = await addTodo({ title: "Find the charger", parentId: sub.id });
    const last = await addTodo({ title: "Fold the pajamas", parentId: sub.id });
    ok(await todoService.complete(u.caretaker.ctx, sibling.id));
    ok(await todoService.complete(u.caretaker.ctx, first.id));
    expect(await stateOf(u.owner.ctx, sub.id)).toMatchObject({ done: false });

    ok(await todoService.complete(u.admin.ctx, last.id));
    for (const id of [sub.id, top.id])
      expect(await stateOf(u.owner.ctx, id)).toEqual({ done: false, doneBy: null, deleted: false });
    // Ticked by hand, bottom up.
    ok(await todoService.complete(u.admin.ctx, sub.id));
    ok(await todoService.complete(u.admin.ctx, top.id));

    ok(await todoService.reopen(u.caretaker.ctx, last.id));
    for (const id of [sub.id, top.id])
      expect(await stateOf(u.owner.ctx, id)).toEqual({ done: false, doneBy: null, deleted: false });
    // Written as the system, not the actor.
    const parent = ok(await todoService.getById(u.owner.ctx, top.id))!;
    expect(parent.updatedBy).not.toBe(u.caretaker.user.id);
    // The other children are as they were.
    for (const id of [sibling.id, first.id])
      expect(await stateOf(u.owner.ctx, id)).toMatchObject({ done: true });
  });

  it("adding an open subtask reopens a done parent, up the chain", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id });
    ok(await todoService.complete(u.caretaker.ctx, sub.id));
    ok(await todoService.complete(u.caretaker.ctx, top.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: true });

    // A done parent at the middle level takes a new open subtask: both above reopen.
    await addTodo({ title: "Find the charger", parentId: sub.id });
    for (const id of [sub.id, top.id]) expect(await stateOf(u.owner.ctx, id)).toMatchObject({ done: false });
  });

  it("deleting the last open subtask with done siblings leaves the parent open; so does deleting the only one", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const done = await addTodo({ title: "Pack a bag", parentId: top.id });
    const open = await addTodo({ title: "Call the dog sitter", parentId: top.id });
    ok(await todoService.complete(u.caretaker.ctx, done.id));
    ok(await todoService.remove(u.owner.ctx, open.id));
    expect(await stateOf(u.caretaker.ctx, top.id)).toEqual({ done: false, doneBy: null, deleted: false });

    const lone = await addTodo({ title: "Lone parent" });
    const only = await addTodo({ title: "Only step", parentId: lone.id });
    ok(await todoService.remove(u.owner.ctx, only.id));
    expect(await stateOf(u.caretaker.ctx, lone.id)).toMatchObject({ done: false });
  });

  it("a viewer's tick of their own last subtask leaves a parent assigned to someone else open, for them", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo({ assigneeId: u.caretaker.user.id });
    const theirs = await addTodo({ title: "Pack a bag", parentId: top.id });
    const mine = await addTodo({ title: "Walk the dog", parentId: top.id, assigneeId: u.viewer.user.id });
    ok(await todoService.complete(u.caretaker.ctx, theirs.id));

    ok(await todoService.complete(u.viewer.ctx, mine.id));
    expect(await stateOf(u.owner.ctx, top.id)).toEqual({ done: false, doneBy: null, deleted: false });
    // The viewer can't tick the parent by hand; its assignee can.
    expect(codeOf(await todoService.complete(u.viewer.ctx, top.id))).toBe("todoService:completionOnly");
    ok(await todoService.complete(u.caretaker.ctx, top.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: true, doneBy: u.caretaker.user.id });
  });

  it("refuses completing a parent with open live subtasks (openSubtasks), for a viewer and a writer", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo({ assigneeId: u.viewer.user.id });
    const open = await addTodo({ title: "Pack a bag", parentId: top.id });
    const gone = await addTodo({ title: "Gone", parentId: top.id });
    ok(await todoService.remove(u.caretaker.ctx, gone.id));

    for (const who of [u.viewer, u.caretaker])
      expect(codeOf(await todoService.complete(who.ctx, top.id))).toBe("todoService:openSubtasks");
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: false });

    // Its steps done, the parent stays open; a hand tick goes through.
    ok(await todoService.complete(u.caretaker.ctx, open.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: false });
    ok(await todoService.complete(u.viewer.ctx, top.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: true, doneBy: u.viewer.user.id });
    // Reopening it by hand reopens only the parent; a replayed tick of the done subtask changes nothing.
    ok(await todoService.reopen(u.viewer.ctx, top.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: false });
    expect(await stateOf(u.owner.ctx, open.id)).toMatchObject({ done: true });
    ok(await todoService.complete(u.caretaker.ctx, open.id));
    expect(await stateOf(u.owner.ctx, top.id)).toMatchObject({ done: false });
  });

  it("deleting a parent soft-deletes every live descendant in one transaction; a viewer deletes nothing", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id });
    const subSub = await addTodo({ title: "Find the charger", parentId: sub.id });
    const sibling = await addTodo({ title: "Print the medication list", parentId: top.id });
    const unrelated = await addTodo({ title: "Unrelated" });

    expect(codeOf(await todoService.remove(u.viewer.ctx, top.id))).toBe("permissions:unauthorized");
    for (const id of [top.id, sub.id, subSub.id, sibling.id])
      expect(await stateOf(u.owner.ctx, id)).toMatchObject({ deleted: false });

    const removed = ok(await todoService.remove(u.caretaker.ctx, top.id));
    expect(new Set(removed.ids)).toEqual(new Set([top.id, sub.id, subSub.id, sibling.id]));
    const rows = await Promise.all(
      [top.id, sub.id, subSub.id, sibling.id].map((id) =>
        todoService.getById(u.owner.ctx, id, { includeDeleted: true }),
      ),
    );
    const deletedAt = rows.map((r) => ok(r)?.deletedAt);
    expect(deletedAt.every(Boolean)).toBe(true);
    // One statement in one transaction: the same instant for all of them.
    expect(new Set(deletedAt.map(String)).size).toBe(1);
    expect(await stateOf(u.owner.ctx, unrelated.id)).toMatchObject({ deleted: false });
    expect(codeOf(await todoService.remove(u.caretaker.ctx, top.id))).toBe("todoService:notFound");
  });

  it("rollUp is idempotent: run again on settled rows, it changes nothing", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo();
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id });
    ok(await todoService.complete(u.caretaker.ctx, sub.id));
    ok(await todoService.complete(u.caretaker.ctx, top.id));
    const before = ok(await todoService.getById(u.owner.ctx, top.id))!;
    expect(await withTransaction((tx) => todoService.rollUp(tx, top.id))).toBeNull();
    const after = ok(await todoService.getById(u.owner.ctx, top.id))!;
    expect(after).toMatchObject({ doneAt: before.doneAt, doneBy: u.caretaker.user.id });
  });
});

// A subtask's due inherits its parent's and is
// never after the parent's day. The server clamps, never refuses; only a
// writer's edit is clamped.
describe("todoService: subtask due dates", () => {
  const FRIDAY = "2026-11-27";
  const TUESDAY = "2026-11-24";
  const MONDAY = "2026-11-23";
  const dueOf = async (ctx: Parameters<typeof todoService.getById>[0], id: string) => {
    const todo = ok(await todoService.getById(ctx, id));
    if (!todo) throw new Error("todo not readable");
    return { dueOn: todo.dueOn, dueTime: todo.dueTime };
  };
  /** A due written past the rules, as the system: an old row from before them. */
  const forceDue = (id: string, dueOn: string | null, dueTime: string | null = null) =>
    withTransaction((tx) =>
      todoModel.update({
        authUser: SYSTEM_USER,
        tx,
        filter: { id: { type: "eq", value: id } },
        data: { dueOn, dueTime },
      }),
    );

  it("a new subtask with no due takes its parent's day and time; under an undated parent, none", async () => {
    const { u, group, addTodo } = await setup();
    const top = await addTodo({ dueOn: FRIDAY, dueTime: "09:00" });
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id });
    expect(sub).toMatchObject({ dueOn: FRIDAY, dueTime: "09:00" });
    const subSub = await addTodo({ title: "Find the charger", parentId: sub.id });
    expect(subSub).toMatchObject({ dueOn: FRIDAY, dueTime: "09:00" });
    const own = await addTodo({ title: "Book the sitter", parentId: top.id, dueOn: TUESDAY });
    expect(own).toMatchObject({ dueOn: TUESDAY, dueTime: null });

    const undated = await addTodo({ title: "Move house" });
    expect(await addTodo({ title: "Boxes", parentId: undated.id })).toMatchObject({ dueOn: null });
    // Through upsert's first write too.
    const upserted = ok(
      await todoService.upsert(u.caretaker.ctx, {
        id: randomUUID(),
        groupId: group.id,
        title: "Print the forms",
        parentId: top.id,
      }),
    );
    expect(upserted.row).toMatchObject({ dueOn: FRIDAY, dueTime: "09:00" });
  });

  it("a create, an upsert's first write and an update past the parent's day are clamped, not refused", async () => {
    const { u, group, addTodo } = await setup();
    const top = await addTodo({ dueOn: FRIDAY, dueTime: "09:00" });
    const late = await addTodo({
      title: "Pack a bag",
      parentId: top.id,
      dueOn: "2026-11-30",
      dueTime: "15:00",
    });
    expect(late).toMatchObject({ dueOn: FRIDAY, dueTime: "09:00" });
    const upserted = ok(
      await todoService.upsert(u.caretaker.ctx, {
        id: randomUUID(),
        groupId: group.id,
        title: "Print the forms",
        parentId: top.id,
        dueOn: "2026-12-02",
      }),
    );
    expect(upserted.row).toMatchObject({ dueOn: FRIDAY, dueTime: "09:00" });

    const sub = await addTodo({
      title: "Book the sitter",
      parentId: top.id,
      dueOn: TUESDAY,
      dueTime: "10:00",
    });
    ok(await todoService.update(u.caretaker.ctx, sub.id, { dueOn: "2026-12-01", dueTime: "11:00" }));
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: FRIDAY, dueTime: "09:00" });
    // The same day, any time, is kept.
    ok(await todoService.update(u.caretaker.ctx, sub.id, { dueOn: FRIDAY, dueTime: "18:00" }));
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: FRIDAY, dueTime: "18:00" });
  });

  it("a parent moved earlier, or an undated one given a day, clamps open descendants two levels down and leaves done ones", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo({ dueOn: FRIDAY });
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id, dueOn: FRIDAY, dueTime: "15:00" });
    const subSub = await addTodo({ title: "Find the charger", parentId: sub.id, dueOn: FRIDAY });
    const early = await addTodo({ title: "Book the sitter", parentId: top.id, dueOn: MONDAY });
    const done = await addTodo({ title: "Print the forms", parentId: top.id, dueOn: FRIDAY });
    ok(await todoService.complete(u.caretaker.ctx, done.id));

    ok(await todoService.update(u.caretaker.ctx, top.id, { dueOn: TUESDAY, dueTime: "08:00" }));
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: TUESDAY, dueTime: "08:00" });
    expect(await dueOf(u.owner.ctx, subSub.id)).toEqual({ dueOn: TUESDAY, dueTime: "08:00" });
    expect(await dueOf(u.owner.ctx, early.id)).toEqual({ dueOn: MONDAY, dueTime: null });
    expect(await dueOf(u.owner.ctx, done.id)).toEqual({ dueOn: FRIDAY, dueTime: null });

    const undated = await addTodo({ title: "Move house" });
    const boxes = await addTodo({ title: "Boxes", parentId: undated.id, dueOn: "2026-12-04" });
    const tape = await addTodo({ title: "Tape", parentId: boxes.id, dueOn: "2026-12-03" });
    const plain = await addTodo({ title: "Movers", parentId: undated.id });
    ok(await todoService.update(u.caretaker.ctx, undated.id, { dueOn: "2026-12-01" }));
    expect(await dueOf(u.owner.ctx, boxes.id)).toEqual({ dueOn: "2026-12-01", dueTime: null });
    expect(await dueOf(u.owner.ctx, tape.id)).toEqual({ dueOn: "2026-12-01", dueTime: null });
    expect(await dueOf(u.owner.ctx, plain.id)).toEqual({ dueOn: null, dueTime: null });
  });

  it("clearing a parent's day changes none of its subtasks", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo({ dueOn: FRIDAY, dueTime: "09:00" });
    const sub = await addTodo({ title: "Pack a bag", parentId: top.id, dueOn: TUESDAY });
    const inherited = await addTodo({ title: "Print the forms", parentId: top.id });
    ok(await todoService.update(u.caretaker.ctx, top.id, { dueOn: null, dueTime: null }));
    expect(await dueOf(u.owner.ctx, top.id)).toEqual({ dueOn: null, dueTime: null });
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: TUESDAY, dueTime: null });
    expect(await dueOf(u.owner.ctx, inherited.id)).toEqual({ dueOn: FRIDAY, dueTime: "09:00" });
  });

  it("a completer's edit of a late subtask is neither clamped nor refused", async () => {
    const { u, addTodo } = await setup();
    const top = await addTodo({ dueOn: TUESDAY });
    const sub = await addTodo({ title: "Walk the dog", parentId: top.id, assigneeId: u.viewer.user.id });
    ok(await forceDue(sub.id, FRIDAY, "15:00"));

    // The viewer's upload repeats what it has (a completer's PATCH changes no content).
    ok(
      await todoService.update(u.viewer.ctx, sub.id, {
        title: "Walk the dog",
        dueOn: FRIDAY,
        dueTime: "15:00",
      }),
    );
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: FRIDAY, dueTime: "15:00" });
    // A writer's edit of it, even a title-only one, is clamped.
    ok(await todoService.update(u.caretaker.ctx, sub.id, { title: "Walk the dog early" }));
    expect(await dueOf(u.owner.ctx, sub.id)).toEqual({ dueOn: TUESDAY, dueTime: null });
  });
});

describe("todoService: step order", () => {
  /** The steps under `parentId` as the tree shows them. */
  const shown = async (parentId: string) => {
    const rows = ok(
      await todoModel.list({ authUser: SYSTEM_USER, filter: { parentId: { type: "eq", value: parentId } } }),
    );
    return siblingOrder(rows!.data).map((t) => t.title);
  };

  it("puts new steps last; moving one up swaps it with the one above", async () => {
    const { u, input, addTodo } = await setup();
    const top = await addTodo();
    // Two steps from before steps were ordered (no position), dated out of order.
    const late = ok(
      await todoService.create(u.caretaker.ctx, input({ title: "Book a ride", parentId: top.id })),
    )!;
    const early = ok(
      await todoService.create(u.caretaker.ctx, input({ title: "Pack a bag", parentId: top.id })),
    )!;
    await withTransaction(async (tx) => {
      for (const [id, dueOn] of [
        [late.id, "2026-11-30"],
        [early.id, "2026-11-20"],
      ] as const)
        ok(
          await todoModel.update({
            authUser: SYSTEM_USER,
            tx,
            filter: { id: { type: "eq", value: id } },
            data: { position: null, dueOn },
          }),
        );
    });
    const added = ok(
      await todoService.create(u.owner.ctx, input({ title: "Find the charger", parentId: top.id })),
    )!;
    expect(await shown(top.id)).toEqual(["Pack a bag", "Book a ride", "Find the charger"]);

    expect(ok(await todoService.move(u.caretaker.ctx, added.id, "up"))).toMatchObject({ position: 2 });
    expect(await shown(top.id)).toEqual(["Pack a bag", "Find the charger", "Book a ride"]);
    // First already: nothing moves.
    ok(await todoService.move(u.caretaker.ctx, early.id, "up"));
    expect(await shown(top.id)).toEqual(["Pack a bag", "Find the charger", "Book a ride"]);
  });

  it("refuses a move by a role that can't edit todos", async () => {
    const { u, input, addTodo } = await setup();
    const top = await addTodo();
    ok(await todoService.create(u.caretaker.ctx, input({ title: "Pack a bag", parentId: top.id })));
    const second = ok(
      await todoService.create(u.caretaker.ctx, input({ title: "Book a ride", parentId: top.id })),
    )!;

    expect(codeOf(await todoService.move(u.viewer.ctx, second.id, "up"))).toBe("todoService:completionOnly");
    expect(codeOf(await todoService.place(u.viewer.ctx, second.id, 1))).toBe("todoService:completionOnly");
    expect(codeOf(await todoService.move(u.outsider.ctx, second.id, "up"))).toBe("todoService:notFound");
    expect(await shown(top.id)).toEqual(["Pack a bag", "Book a ride"]);
  });
});
