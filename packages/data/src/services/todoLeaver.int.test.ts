import type { Todo, TodoCreateInput } from "../db";
import type { ServiceContext } from "./types";

import { describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { getDb, withTransaction } from "../db";
import { nextTodoId } from "../db/schema/appointments/series";
import { isError } from "../errors";
import { todoModel } from "../models";
import { careGroupMemberService, todoService } from ".";
import { isDeadlock, retryOnDeadlock } from "./retryOnDeadlock";

// A todo that comes back open after its member was removed while it was done
// or deleted: it's let go as a removal lets go the open ones (a typed-in
// name; a claim is unassigned), never refused, whichever of the write and
// the removal is first. Fictional groups and todos throughout.

vi.setConfig({ testTimeout: 30_000 });

const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
// Mon 2026-11-16, 12:00 in Los Angeles.
const MONDAY_NOON = "2026-11-16T20:00:00.000Z";
const NEXT_DAY = "2026-11-23";

type How = "assigned" | "claimed";

const setup = async (how: How = "assigned") => {
  const w = await createWorld();
  // The caretaker writes; the owner removes the viewer.
  const { caretaker: writer, viewer: leaver, owner } = w.u;
  const add = async (overrides: Partial<TodoCreateInput> = {}) =>
    ok(
      await todoService.create(writer.ctx, {
        groupId: w.group.id,
        title: "Water the ferns",
        dueOn: "2026-11-16",
        ...overrides,
      }),
    )!;
  /** A todo of the leaver's: assigned to them by the writer, or claimed. */
  const addTheirs = async (overrides: Partial<TodoCreateInput> = {}) => {
    if (how === "assigned") return add({ ...overrides, assigneeId: leaver.user.id });
    const { id } = await add(overrides);
    return ok(await todoService.claim(leaver.ctx, id))!;
  };
  const tick = async (id: string) => ok(await todoService.complete(writer.ctx, id, { doneAt: MONDAY_NOON }));
  const remove = async (id: string) => ok(await todoService.remove(writer.ctx, id));
  const row = async (id: string) => ok(await todoModel.getById(id, { ...system, includeDeleted: true }));
  const openTheirs = async () =>
    ok(await todoService.list(system, { groupId: w.group.id })).data.filter(
      (todo) => todo.assigneeId === leaver.user.id && !todo.doneAt,
    );
  const membership = await w.membershipOf(leaver);
  const removeMember = (ctx: ServiceContext) => careGroupMemberService.remove(ctx, membership.id);
  return { ...w, writer, leaver, owner, add, addTheirs, tick, remove, row, openTheirs, removeMember };
};
type Setup = Awaited<ReturnType<typeof setup>>;

type Path = {
  /** The todo that comes back, and the write that brings it. */
  make: (s: Setup) => Promise<{ id: string; write: (ctx: ServiceContext) => Promise<unknown> }>;
};

/** A done todo of theirs with one done subtask, which `write` then acts on. */
const doneParent = async (s: Setup) => {
  const parent = await s.addTheirs();
  const child = await s.add({ parentId: parent.id, title: "Fill the can" });
  await s.tick(child.id);
  await s.tick(parent.id);
  return { id: parent.id, childId: child.id };
};

const PATHS: Record<string, Path> = {
  "the Undo of a delete": {
    make: async (s) => {
      const { id } = await s.addTheirs();
      await s.remove(id);
      return { id, write: (ctx) => todoService.restoreOwn(ctx, id, { title: "Water the ferns" }) };
    },
  },
  "a reopen": {
    make: async (s) => {
      const { id } = await s.addTheirs();
      await s.tick(id);
      return { id, write: (ctx) => todoService.reopen(ctx, id) };
    },
  },
  "a repeating todo's reopen, with a next": {
    make: async (s) => {
      const { id } = await s.addTheirs({ repeatRule: WEEKLY_MO });
      await s.tick(id);
      expect(await s.row(nextTodoId(id, NEXT_DAY))).toMatchObject({ doneAt: null, deletedAt: null });
      return { id, write: (ctx) => todoService.reopen(ctx, id) };
    },
  },
  "a repeating todo's reopen, its next deleted": {
    make: async (s) => {
      const { id } = await s.addTheirs({ repeatRule: WEEKLY_MO });
      await s.tick(id);
      await s.remove(nextTodoId(id, NEXT_DAY));
      return { id, write: (ctx) => todoService.reopen(ctx, id) };
    },
  },
  "a repeating todo's reopen, its rule ended": {
    make: async (s) => {
      const { id } = await s.addTheirs({ repeatRule: `${WEEKLY_MO};UNTIL=20261116` });
      await s.tick(id);
      expect(await s.row(nextTodoId(id, NEXT_DAY))).toBeNull();
      return { id, write: (ctx) => todoService.reopen(ctx, id) };
    },
  },
  "a done parent, by a subtask's reopen": {
    make: async (s) => {
      const { id, childId } = await doneParent(s);
      return { id, write: (ctx) => todoService.reopen(ctx, childId) };
    },
  },
  "a done grandparent, by a subtask's reopen": {
    make: async (s) => {
      const { id } = await s.addTheirs();
      const middle = await s.add({ parentId: id, title: "Fill the can" });
      const leaf = await s.add({ parentId: middle.id, title: "Find the can" });
      for (const todo of [leaf.id, middle.id, id]) await s.tick(todo);
      return { id, write: (ctx) => todoService.reopen(ctx, leaf.id) };
    },
  },
  "a done parent, by a subtask's Undo": {
    make: async (s) => {
      const { id } = await s.addTheirs();
      const child = await s.add({ parentId: id, title: "Fill the can" });
      await s.remove(child.id);
      await s.tick(id);
      return { id, write: (ctx) => todoService.restoreOwn(ctx, child.id, { title: "Fill the can" }) };
    },
  },
  "a done parent, by a new subtask": {
    make: async (s) => {
      const { id } = await doneParent(s);
      return {
        id,
        write: (ctx) => todoService.create(ctx, { groupId: s.group.id, parentId: id, title: "Find the can" }),
      };
    },
  },
  "a done parent, by a device's rollup": {
    make: async (s) => {
      const { id, childId } = await doneParent(s);
      // Open here without its own rollup: the flagged write decides from the rows.
      ok(
        await todoModel.update({
          ...system,
          filter: { id: { type: "eq", value: childId } },
          data: { doneAt: null, doneBy: null },
        }),
      );
      return { id, write: (ctx) => todoService.rollUpUploaded(ctx, id) };
    },
  },
};

const LET_GO: Record<How, Partial<Todo>> = {
  assigned: { assigneeId: null, assigneeName: "viewer", claimed: false },
  claimed: { assigneeId: null, assigneeName: null, claimed: false },
};

const cases = Object.entries(PATHS).flatMap(([name, path]) =>
  (["assigned", "claimed"] as const).map((how) => [name, how, path] as const),
);

describe.each(cases)("%s (%s)", (_name, how, path) => {
  const begin = async () => {
    const s = await setup(how);
    return { s, ...(await path.make(s)) };
  };
  const expectLetGo = async (s: Setup, id: string) => {
    expect(await s.row(id)).toMatchObject({ doneAt: null, deletedAt: null, ...LET_GO[how] });
    expect(await s.openTheirs()).toEqual([]);
  };

  it("stays with a member who is still there", async () => {
    const { s, id, write } = await begin();
    ok(await write(s.writer.ctx));
    expect(await s.row(id)).toMatchObject({
      doneAt: null,
      deletedAt: null,
      assigneeId: s.leaver.user.id,
      assigneeName: null,
      claimed: how === "claimed",
    });
  });

  it("is let go when the member was removed in between, and not before", async () => {
    const { s, id, write } = await begin();
    ok(await s.removeMember(s.owner.ctx));
    expect(await s.row(id)).toMatchObject({ assigneeId: s.leaver.user.id, claimed: how === "claimed" });
    ok(await write(s.writer.ctx));
    await expectLetGo(s, id);
  });

  it("waits for an uncommitted removal, and is let go", async () => {
    const { s, id, write } = await begin();
    const { first, second } = await racing(
      (tx) => s.removeMember({ ...s.owner.ctx, tx }),
      () => write(s.writer.ctx),
    );
    ok(first);
    ok(second);
    await expectLetGo(s, id);
  });

  it("uncommitted, is waited for by the removal, which lets it go", async () => {
    const { s, id, write } = await begin();
    const { first, second } = await racing(
      (tx) => write({ ...s.writer.ctx, tx }),
      () => s.removeMember(s.owner.ctx),
    );
    ok(first);
    ok(second);
    await expectLetGo(s, id);
  });
});

describe("what the write answers and leaves alone", () => {
  it("a reopen and an Undo return the row as it was let go", async () => {
    const s = await setup();
    const done = await s.addTheirs();
    await s.tick(done.id);
    const deleted = await s.addTheirs();
    await s.remove(deleted.id);
    ok(await s.removeMember(s.owner.ctx));
    expect(ok(await todoService.reopen(s.writer.ctx, done.id))).toMatchObject(LET_GO.assigned);
    expect(
      ok(await todoService.restoreOwn(s.writer.ctx, deleted.id, { title: "Water the ferns" })),
    ).toMatchObject({ title: "Water the ferns", ...LET_GO.assigned });
  });

  it("the Undo of a done todo's delete leaves it done, and theirs, until it's reopened", async () => {
    const s = await setup();
    const { id } = await s.addTheirs();
    await s.tick(id);
    await s.remove(id);
    ok(await s.removeMember(s.owner.ctx));
    const back = ok(await todoService.restoreOwn(s.writer.ctx, id, { title: "Water the ferns" }));
    expect(back).toMatchObject({ deletedAt: null, assigneeId: s.leaver.user.id });
    expect(back?.doneAt).not.toBeNull();
    ok(await todoService.reopen(s.writer.ctx, id));
    expect(await s.row(id)).toMatchObject({ doneAt: null, ...LET_GO.assigned });
  });

  it("one who left and came back keeps it", async () => {
    const s = await setup();
    const { id } = await s.addTheirs();
    await s.tick(id);
    ok(await s.removeMember(s.owner.ctx));
    const again = { groupId: s.group.id, userId: s.leaver.user.id, role: "viewer" } as const;
    ok(await careGroupMemberService.create(s.owner.ctx, again));
    ok(await todoService.reopen(s.writer.ctx, id));
    expect(await s.row(id)).toMatchObject({ doneAt: null, assigneeId: s.leaver.user.id });
  });

  it("a reopen that keeps the next stops the reopened one repeating, and both are let go", async () => {
    const s = await setup();
    const { id } = await s.addTheirs({ repeatRule: WEEKLY_MO });
    await s.tick(id);
    ok(await s.removeMember(s.owner.ctx));
    ok(await todoService.reopen(s.writer.ctx, id));
    expect(await s.row(id)).toMatchObject({ doneAt: null, repeatRule: null, ...LET_GO.assigned });
    expect(await s.row(nextTodoId(id, NEXT_DAY))).toMatchObject({
      deletedAt: null,
      repeatRule: WEEKLY_MO,
      ...LET_GO.assigned,
    });
  });

  it("writes on todos naming nobody wait for no removal", async () => {
    const s = await setup();
    const done = await s.add();
    await s.tick(done.id);
    const deleted = await s.add();
    await s.remove(deleted.id);
    const parent = await s.add();
    const child = await s.add({ parentId: parent.id });
    await s.tick(child.id);
    await s.tick(parent.id);
    const results = await withTransaction(async (tx) => {
      ok(await s.removeMember({ ...s.owner.ctx, tx }));
      return {
        reopen: await todoService.reopen(s.writer.ctx, done.id),
        undo: await todoService.restoreOwn(s.writer.ctx, deleted.id, { title: "Water the ferns" }),
        rollup: await todoService.reopen(s.writer.ctx, child.id),
      };
    });
    const { reopen, undo, rollup } = ok(results);
    for (const res of [reopen, undo, rollup]) ok(res);
    expect(await s.row(parent.id)).toMatchObject({ doneAt: null });
  });
});

describe("the next of a done todo", () => {
  it.each(["deleted", "never made"] as const)("a skip's is let go: %s", async (which) => {
    const s = await setup();
    // Due past any test's today, so the next is the day after whenever it runs.
    const { id } = await s.addTheirs({ repeatRule: "FREQ=DAILY;INTERVAL=1", dueOn: "2099-01-05" });
    const next = nextTodoId(id, "2099-01-06");
    if (which === "deleted") {
      await s.tick(id);
      await s.remove(next);
    } else {
      const data = { doneAt: MONDAY_NOON, doneBy: s.writer.user.id };
      ok(await todoModel.update({ ...system, filter: { id: { type: "eq", value: id } }, data }));
    }
    ok(await s.removeMember(s.owner.ctx));
    const { nextId } = ok(await todoService.skip(s.writer.ctx, id));
    expect(nextId).toBe(next);
    expect(await s.row(next)).toMatchObject({ doneAt: null, deletedAt: null, ...LET_GO.assigned });
    expect(await s.openTheirs()).toEqual([]);
  });

  it("a tick's twin brought back, an Undo's removal and an uploaded skip leave nothing theirs", async () => {
    const s = await setup();
    const { id } = await s.addTheirs({ repeatRule: WEEKLY_MO });
    await s.tick(id);
    const next = nextTodoId(id, NEXT_DAY);
    await s.remove(next);
    ok(await s.removeMember(s.owner.ctx));
    ok(await todoService.restoreOccurrence(s.writer.ctx, next, { fromTick: true }));
    expect(
      await todoService.restoreOccurrence(s.writer.ctx, next, { content: { title: "Water the ferns" } }),
    ).toMatchObject({
      code: "todoService:assigneeNotMember",
    });
    ok(await todoService.removeUndoneNext(s.writer.ctx, next, id));
    ok(
      await todoService.upsertOccurrence(s.writer.ctx, {
        id: next,
        groupId: s.group.id,
        recipientId: s.recipient.id,
        title: "Water the ferns",
        dueOn: NEXT_DAY,
        repeatRule: WEEKLY_MO,
        repeatStartsOn: "2026-11-16",
        repeatId: id,
        assigneeId: s.leaver.user.id,
      }),
    );
    expect(await s.openTheirs()).toEqual([]);
    expect((await s.row(next))?.deletedAt).not.toBeNull();
  });
});

describe("a rollup that holds its parent's member late", () => {
  it.each(["the removal", "the write"] as const)("when Postgres ends %s", async (ended) => {
    const s = await setup();
    const { id, childId } = await doneParent(s);
    const other = await s.addTheirs({ title: "Trim the ferns" });

    // One upload's two writes: the first locks an open todo of the leaver's,
    // which their removal waits for with the membership the second's rollup needs.
    let removal: Promise<unknown> = Promise.resolve();
    let runs = 0;
    const res = await retryOnDeadlock(() =>
      withTransaction(async (tx) => {
        runs++;
        ok(await todoService.update({ ...s.writer.ctx, tx }, other.id, { title: "Trim the mint" }));
        if (runs === 1) {
          if (ended === "the removal") await tx.execute("SET LOCAL deadlock_timeout = '60s'");
          const me = (await tx.execute<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
          removal = s.removeMember(s.owner.ctx);
          await vi.waitFor(
            async () => {
              // It looks for a deadlock once, a second into its wait: past that, the write does.
              const { rowCount } = await getDb().$client.query(
                `SELECT 1 FROM pg_locks WHERE NOT granted AND $1::int = ANY(pg_blocking_pids(pid))
                   AND clock_timestamp() - waitstart >= $2::interval`,
                [me, ended === "the write" ? "1500 milliseconds" : "0"],
              );
              expect(rowCount).toBeGreaterThan(0);
            },
            { timeout: 10_000, interval: 10 },
          );
        }
        const reopened = await todoService.reopen({ ...s.writer.ctx, tx }, childId);
        if (runs === 1) expect(isDeadlock(reopened)).toBe(ended === "the write");
        return reopened;
      }),
    );
    ok(res);
    expect(isError(await removal), "the removal").toBe(false);
    expect(runs).toBe(ended === "the write" ? 2 : 1);

    await expect(s.membershipOf(s.leaver)).rejects.toThrow("no membership");
    expect(await s.row(id)).toMatchObject({ doneAt: null, ...LET_GO.assigned });
    expect(await s.row(other.id)).toMatchObject({ title: "Trim the mint", ...LET_GO.assigned });
    expect(await s.openTheirs()).toEqual([]);
  });
});
