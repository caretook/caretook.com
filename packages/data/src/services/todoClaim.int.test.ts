import type { Todo, TodoCreateInput, Tx } from "../db";

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import { nextTodoId } from "../db/schema/appointments/series";
import { isError } from "../errors";
import { todoModel } from "../models";
import { careGroupMemberService, todoService } from ".";

// What a todo's `claimed` (its assignee took it themselves) changes in the
// other writes: an edit, a repeat's next and its reopen, a restored next, and
// the claimer leaving. Rows are claimed directly, as the system. The recipient
// is in Los Angeles; fictional groups and todos throughout.

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
// Mon 2026-11-16, 12:00 in Los Angeles.
const MONDAY_NOON = "2026-11-16T20:00:00.000Z";

const setup = async () => {
  const world = await createWorld();
  const { u, group } = world;
  const set = async (id: string, data: Partial<Todo>) =>
    ok(
      await todoModel.update({
        authUser: SYSTEM_USER,
        filter: { id: { type: "eq", value: id } },
        data,
      }),
    );
  const claim = (id: string) => set(id, { assigneeId: u.viewer.user.id, claimed: true });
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
  /** A weekly todo the viewer claimed. */
  const addClaimedRepeat = async () => {
    const todo = await addTodo({ repeatRule: WEEKLY_MO });
    await claim(todo.id);
    return { todo, nextId: nextTodoId(todo.id, "2026-11-23") };
  };
  const row = async (id: string) =>
    ok(await todoModel.getById(id, { authUser: SYSTEM_USER, includeDeleted: true }));
  return { ...world, set, claim, addTodo, addClaimedRepeat, row };
};

/** Sessions in this test database waiting on a lock (a row another transaction holds). */
const lockWaiters = async () => {
  const res = await getDb().execute<{ n: number }>(
    sql`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
  );
  return res.rows[0]?.n ?? 0;
};

/** `first` runs in a transaction held open until `second`, on another connection, waits on its lock. */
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

describe("editing a claimed todo", () => {
  it("a title edit keeps the claim; a new todo is unclaimed", async () => {
    const { u, addTodo, claim, row } = await setup();
    const todo = await addTodo();
    expect(todo.claimed).toBe(false);
    await claim(todo.id);
    ok(await todoService.update(u.caretaker.ctx, todo.id, { title: "Water and mist the ferns" }));
    // The same assignee sent again is no change.
    ok(await todoService.update(u.caretaker.ctx, todo.id, { assigneeId: u.viewer.user.id }));
    expect(await row(todo.id)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: true });
  });

  it("a writer's new assignee clears it: a member, a typed name or nobody", async () => {
    const { u, addTodo, claim, row } = await setup();
    for (const to of [
      { assigneeId: u.owner.user.id, assigneeName: null },
      { assigneeId: null, assigneeName: "Aunt Jo" },
      { assigneeId: null, assigneeName: null },
    ]) {
      const todo = await addTodo();
      await claim(todo.id);
      ok(await todoService.update(u.caretaker.ctx, todo.id, to));
      expect(await row(todo.id)).toMatchObject({ ...to, claimed: false });
    }
  });

  it("a title edit that starts while a change of assignee is open keeps the new assignee", async () => {
    const { u, addTodo, row } = await setup();
    const todo = await addTodo();
    const { first, second } = await racing(
      (tx) =>
        todoModel.update({
          authUser: SYSTEM_USER,
          tx,
          filter: { id: { type: "eq", value: todo.id } },
          data: { assigneeId: u.viewer.user.id, claimed: true },
        }),
      () => todoService.update(u.caretaker.ctx, todo.id, { title: "Water and mist the ferns" }),
    );
    ok(first);
    ok(second);
    expect(await row(todo.id)).toMatchObject({
      title: "Water and mist the ferns",
      assigneeId: u.viewer.user.id,
      claimed: true,
    });
  });
});

describe("a claimed repeating todo", () => {
  it("has an unassigned next; an assigned one's keeps its assignee", async () => {
    const { u, addTodo, addClaimedRepeat, row } = await setup();
    const { todo, nextId } = await addClaimedRepeat();
    ok(await todoService.complete(u.viewer.ctx, todo.id, { doneAt: MONDAY_NOON }));
    expect(await row(nextId)).toMatchObject({ assigneeId: null, assigneeName: null, claimed: false });
    // The done one keeps who took it.
    expect(await row(todo.id)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: true });

    const assigned = await addTodo({ repeatRule: WEEKLY_MO, assigneeId: u.viewer.user.id });
    ok(await todoService.complete(u.viewer.ctx, assigned.id, { doneAt: MONDAY_NOON }));
    expect(await row(nextTodoId(assigned.id, "2026-11-23"))).toMatchObject({
      assigneeId: u.viewer.user.id,
      claimed: false,
    });
  });

  it("reopened, takes its untouched next away", async () => {
    const { u, addClaimedRepeat, row } = await setup();
    const { todo, nextId } = await addClaimedRepeat();
    ok(await todoService.complete(u.viewer.ctx, todo.id, { doneAt: MONDAY_NOON }));
    expect(ok(await todoService.reopen(u.viewer.ctx, todo.id))).toMatchObject({
      doneAt: null,
      repeatRule: WEEKLY_MO,
    });
    expect((await row(nextId))?.deletedAt).not.toBeNull();
  });

  it("reopened after its next was claimed, leaves that one and stops repeating", async () => {
    const { u, addTodo, set, row } = await setup();
    // Assigned to the one who claims the next, so only the claim tells them apart.
    const todo = await addTodo({ repeatRule: WEEKLY_MO, assigneeId: u.viewer.user.id });
    const nextId = nextTodoId(todo.id, "2026-11-23");
    ok(await todoService.complete(u.viewer.ctx, todo.id, { doneAt: MONDAY_NOON }));
    await set(nextId, { claimed: true });
    expect(ok(await todoService.reopen(u.viewer.ctx, todo.id))).toMatchObject({ repeatRule: null });
    expect(await row(nextId)).toMatchObject({ deletedAt: null, claimed: true });
  });

  it("ticked again, brings its deleted next back unclaimed, as a device's restore does", async () => {
    const { u, addClaimedRepeat, claim, row } = await setup();
    const ticked = await addClaimedRepeat();
    ok(await todoService.complete(u.viewer.ctx, ticked.todo.id, { doneAt: MONDAY_NOON }));
    await claim(ticked.nextId);
    ok(await todoService.remove(u.caretaker.ctx, ticked.nextId));
    ok(await todoService.reopen(u.viewer.ctx, ticked.todo.id));
    ok(await todoService.complete(u.viewer.ctx, ticked.todo.id, { doneAt: MONDAY_NOON }));
    expect(await row(ticked.nextId)).toMatchObject({ deletedAt: null, assigneeId: null, claimed: false });

    const restored = await addClaimedRepeat();
    ok(await todoService.complete(u.viewer.ctx, restored.todo.id, { doneAt: MONDAY_NOON }));
    await claim(restored.nextId);
    ok(await todoService.remove(u.caretaker.ctx, restored.nextId));
    ok(
      await todoService.restoreOccurrence(u.caretaker.ctx, restored.nextId, {
        content: { title: "Water the ferns", assigneeId: null },
      }),
    );
    expect(await row(restored.nextId)).toMatchObject({ deletedAt: null, assigneeId: null, claimed: false });
  });
});

describe("the claimer leaves the group", () => {
  it("their open claim has nobody, an assigned todo their name; a done claim keeps them", async () => {
    const { u, addTodo, claim, membershipOf, row } = await setup();
    const claimed = await addTodo();
    await claim(claimed.id);
    const assigned = await addTodo({ assigneeId: u.viewer.user.id });
    const done = await addTodo();
    await claim(done.id);
    ok(await todoService.complete(u.viewer.ctx, done.id));
    const others = await addTodo({ assigneeId: u.owner.user.id });

    const membership = await membershipOf(u.viewer);
    ok(await careGroupMemberService.remove(u.owner.ctx, membership.id));

    expect(await row(claimed.id)).toMatchObject({ assigneeId: null, assigneeName: null, claimed: false });
    expect(await row(assigned.id)).toMatchObject({
      assigneeId: null,
      assigneeName: u.viewer.user.name,
      claimed: false,
    });
    expect(await row(done.id)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: true });
    expect(await row(others.id)).toMatchObject({ assigneeId: u.owner.user.id });
  });

  it("counts both", async () => {
    const { u, group, addTodo, claim } = await setup();
    await claim((await addTodo()).id);
    await addTodo({ assigneeId: u.viewer.user.id });
    const released = await withTransaction((tx) =>
      todoService.releaseAssignee(tx, group.id, u.viewer.user.id),
    );
    expect(ok(released)).toEqual({ count: 2 });
  });
});
