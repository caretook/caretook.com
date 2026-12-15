import type { Todo, TodoCreateInput } from "@caretook/data";
import type { CrudOp } from "./sync";

import { todoService } from "@caretook/data";
import {
  TICK_NEXT_METADATA,
  TODO_CLAIM_METADATA,
  TODO_RELEASE_METADATA,
  scrubbedColumns,
  undoNextMetadata,
} from "@caretook/data/domain";
import { nextTodoId } from "@caretook/data/series";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp, sqliteTime, upload } from "./testing";

// sync.upload for claiming a todo and giving it back (PATCHes flagged as
// one): any member takes an open, unassigned todo, and the Undo of a claimed
// repeat's tick. Rows as a device's SQLite holds them; each test makes its
// own users and group; every name is made up.

const TODO = "todo";
const WEEKLY_MO = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
// Mon 2026-11-16, 12:00 in Los Angeles, and later that day (PowerSync's form).
const NOON = "2026-11-16T20:00:00.000000Z";
const UNDONE = "2026-11-16T20:01:00.000000Z";
const AGAIN = "2026-11-16T20:02:00.000000Z";

/** The roles that tick only what's theirs, and never assign. */
const COMPLETERS = ["viewer", "easy_helper", "easy_viewer"] as const;
const ROLES = ["owner", "admin", "caretaker", ...COMPLETERS] as const;

const NOBODY = { assigneeId: null, assigneeName: null, claimed: false };
const COMPLETION_ONLY = "todoService:completionOnly";

type Who = { user: { id: string } };

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
    names: { viewer: "Judy", caretaker: "Rosa" },
  });
  const { u, group } = world;
  const addTodo = async (overrides: Partial<TodoCreateInput> = {}) =>
    ok(
      await todoService.create(u.caretaker.ctx, {
        groupId: group.id,
        title: "Water the ferns",
        dueOn: "2026-11-16",
        ...overrides,
      }),
    )!.id;
  const row = async (id: string) => ok(await todoService.getById(system, id, { includeDeleted: true }));
  const openIn = async (repeatId: string) =>
    ok(await todoService.list(system, { groupId: group.id })).data.filter(
      (t) => t.repeatId === repeatId && !t.doneAt,
    );
  const api = {
    owner: clientFor(u.owner.ctx.authUser),
    admin: clientFor(u.admin.ctx.authUser),
    caretaker: clientFor(u.caretaker.ctx.authUser),
    viewer: clientFor(u.viewer.ctx.authUser),
    easy_helper: clientFor(u.easy_helper.ctx.authUser),
    easy_viewer: clientFor(u.easy_viewer.ctx.authUser),
    outsider: clientFor(u.outsider.ctx.authUser),
  };
  return { ...world, addTodo, row, openIn, api };
};

const mine = (who: Who) => ({ assigneeId: who.user.id, assigneeName: null, claimed: true });

/** A device's claim: one flagged update. */
const claim = (id: string, who: Who, extra: Record<string, unknown> = {}): CrudOp => ({
  ...patchOp(TODO, id, {
    assignee_id: who.user.id,
    claimed: 1,
    updated_at: sqliteTime(),
    updated_by: who.user.id,
    ...extra,
  }),
  metadata: TODO_CLAIM_METADATA,
});
const release = (id: string, who: Who, extra: Record<string, unknown> = {}): CrudOp => ({
  ...patchOp(TODO, id, {
    assignee_id: null,
    claimed: 0,
    updated_at: sqliteTime(),
    updated_by: who.user.id,
    ...extra,
  }),
  metadata: TODO_RELEASE_METADATA,
});
const tick = (id: string, who: Who, at = NOON): CrudOp =>
  patchOp(TODO, id, { done_at: at, done_by: who.user.id });

describe("sync.upload: claiming a todo", () => {
  it.each(ROLES)("the %s's flagged claim is applied and theirs, whoever the PATCH names", async (role) => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    const named = claim(id, u[role], { assignee_id: u.owner.user.id, updated_by: u.owner.user.id });
    // A replay changes nothing.
    expect(await outcomes(api[role], [named, named])).toEqual(["applied", "applied"]);
    expect(await row(id)).toMatchObject({ ...mine(u[role]), updatedBy: u[role].user.id });
  });

  it("a second member's is refused, naming who has it", async () => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    expect(await outcomes(api.viewer, [claim(id, u.viewer)])).toEqual(["applied"]);
    for (const role of ["owner", "easy_helper"] as const)
      expect(await upload(api[role], [claim(id, u[role])]), role).toEqual([
        {
          id,
          status: "rejected",
          code: "todoService:taken",
          issues: [{ path: "holder", message: "Judy" }],
        },
      ]);
    expect(await row(id)).toMatchObject(mine(u.viewer));
  });

  it("takes only the todo, whatever else the PATCH carries", async () => {
    const { u, group, addTodo, row, api } = await setup();
    const id = await addTodo();
    const before = await row(id);
    const extras = [
      { title: "Not the title", due_on: "2026-12-25", assignee_name: "Aunt Jo" },
      { done_at: NOON, deleted_at: NOON },
      { group_id: randomUUID(), recipient_id: randomUUID(), made_up: "x" },
    ];
    for (const extra of extras) {
      expect(await outcomes(api.easy_viewer, [claim(id, u.easy_viewer, extra)])).toEqual(["applied"]);
      expect(await outcomes(api.easy_viewer, [release(id, u.easy_viewer, extra)])).toEqual(["applied"]);
    }
    expect(await outcomes(api.easy_viewer, [claim(id, u.easy_viewer, extras[0])])).toEqual(["applied"]);
    expect(await row(id)).toEqual({
      ...before,
      ...mine(u.easy_viewer),
      groupId: group.id,
      updatedAt: expect.anything() as unknown,
      updatedBy: u.easy_viewer.user.id,
    });
  });

  it("refuses a typed name's, a done one, a deleted one and an outsider", async () => {
    const { u, addTodo, row, api } = await setup();
    const [named, done, deleted, open] = [
      await addTodo({ assigneeName: "Aunt Jo" }),
      await addTodo(),
      await addTodo(),
      await addTodo(),
    ];
    ok(await todoService.complete(u.caretaker.ctx, done));
    ok(await todoService.remove(u.caretaker.ctx, deleted));
    expect(
      await outcomes(
        api.viewer,
        [named, done, deleted].map((id) => claim(id, u.viewer)),
      ),
    ).toEqual(["todoService:taken", "todoService:claimDone", "todoService:notFound"]);
    expect(await outcomes(api.outsider, [claim(open, u.outsider), release(open, u.outsider)])).toEqual([
      "todoService:notFound",
      "todoService:notFound",
    ]);
    expect(await row(open)).toMatchObject(NOBODY);
  });

  it.each(["easy_helper", "easy_viewer"] as const)(
    "a claim then a tick by the %s in one upload are both applied",
    async (role) => {
      const { u, addTodo, row, api } = await setup();
      const id = await addTodo();
      expect(await outcomes(api[role], [claim(id, u[role]), tick(id, u[role])])).toEqual([
        "applied",
        "applied",
      ]);
      expect(await row(id)).toMatchObject({ ...mine(u[role]), doneBy: u[role].user.id });
    },
  );
});

describe("sync.upload: giving a claim back", () => {
  it.each(ROLES)("a release by the %s who claimed it is applied, and a replay too", async (role) => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    const ops = [claim(id, u[role]), release(id, u[role]), release(id, u[role])];
    expect(await outcomes(api[role], ops)).toEqual(["applied", "applied", "applied"]);
    expect(await row(id)).toMatchObject(NOBODY);
  });

  it.each(COMPLETERS)("the %s can't release what a writer assigned them", async (role) => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo({ assigneeId: u[role].user.id });
    expect(await outcomes(api[role], [release(id, u[role])])).toEqual(["todoService:notClaimed"]);
    expect(await row(id)).toMatchObject({ assigneeId: u[role].user.id, claimed: false });
  });

  it("one that isn't theirs by now is applied and left alone", async () => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    expect(await outcomes(api.viewer, [claim(id, u.viewer)])).toEqual(["applied"]);
    expect(await outcomes(api.easy_helper, [release(id, u.easy_helper)])).toEqual(["applied"]);
    expect(await row(id)).toMatchObject(mine(u.viewer));
  });

  it("one deleted meanwhile is applied, as nobody holds it; a missing one is refused", async () => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    expect(await outcomes(api.viewer, [claim(id, u.viewer)])).toEqual(["applied"]);
    ok(await todoService.remove(u.caretaker.ctx, id));
    const deleted = await row(id);
    const ops = [release(id, u.viewer), release(randomUUID(), u.viewer)];
    expect(await outcomes(api.viewer, ops)).toEqual(["applied", "todoService:notFound"]);
    expect(await outcomes(api.outsider, [release(id, u.outsider)])).toEqual(["todoService:notFound"]);
    expect(await row(id)).toEqual(deleted);
  });
});

describe("sync.upload: without a flag", () => {
  it("a PATCH of claimed changes nothing, and a PUT's is ignored", async () => {
    const { u, group, recipient, addTodo, row, api } = await setup();
    const id = await addTodo();
    const before = await row(id);
    for (const role of ["viewer", "caretaker"] as const)
      expect(await outcomes(api[role], [patchOp(TODO, id, { claimed: 1 })]), role).toEqual(["applied"]);
    expect(await row(id)).toEqual(before);

    const made = randomUUID();
    const data = {
      group_id: group.id,
      recipient_id: recipient.id,
      title: "Sort the mail",
      assignee_id: u.viewer.user.id,
      claimed: 1,
      created_at: NOON,
      updated_at: NOON,
    };
    expect(await outcomes(api.caretaker, [putOp(TODO, made, data)])).toEqual(["applied"]);
    expect(await row(made)).toMatchObject({ assigneeId: u.viewer.user.id, claimed: false });
  });

  it.each(COMPLETERS)("a PATCH of assignee_id by the %s is still refused", async (role) => {
    const { u, addTodo, row, api } = await setup();
    const id = await addTodo();
    const data = { assignee_id: u[role].user.id, claimed: 1 };
    expect(await outcomes(api[role], [patchOp(TODO, id, data)])).toEqual([COMPLETION_ONLY]);
    expect(await row(id)).toMatchObject(NOBODY);
  });

  it("a DELETE or PUT carrying the flag is an ordinary one", async () => {
    const { addTodo, row, api } = await setup();
    const id = await addTodo();
    const ops = [
      { ...deleteOp(TODO, id), metadata: TODO_CLAIM_METADATA },
      { ...putOp(TODO, id, {}), metadata: TODO_RELEASE_METADATA },
    ];
    expect(await outcomes(api.viewer, ops)).toEqual(["permissions:unauthorized", "todoService:invalid"]);
    expect(await row(id)).toMatchObject({ ...NOBODY, deletedAt: null });
  });
});

describe("sync.upload: a repeating todo's tick, Undo and tick again", () => {
  const NEXT_DAY = "2026-11-23";

  /** A device's ops on a weekly todo, each action one local transaction (`write`); `assigneeId` is the twin's. */
  const deviceOps = (todo: Todo, who: Who, assigneeId: string | null) => {
    const { id } = todo;
    const next = nextTodoId(id, NEXT_DAY);
    const by = who.user.id;
    const content = {
      title: todo.title,
      assignee_id: assigneeId,
      assignee_name: null,
      due_on: NEXT_DAY,
      due_time: null,
      provider_id: null,
      medication_id: null,
      repeat_rule: WEEKLY_MO,
      repeat_starts_on: "2026-11-16",
      repeat_id: id,
      parent_id: null,
      claimed: 0,
    };
    const inWrite = (write: number, ...ops: CrudOp[]) => ops.map((op) => ({ ...op, write }));
    return {
      next,
      claim: inWrite(1, claim(id, who)),
      tick: inWrite(2, tick(id, who), {
        ...putOp(TODO, next, {
          group_id: todo.groupId,
          recipient_id: todo.recipientId,
          ...content,
          created_at: NOON,
          updated_at: NOON,
          created_by: by,
          updated_by: by,
        }),
        metadata: TICK_NEXT_METADATA,
      }),
      undo: inWrite(3, patchOp(TODO, id, { done_at: null, done_by: null }), {
        ...patchOp(TODO, next, {
          ...scrubbedColumns("todo"),
          deleted_at: UNDONE,
          updated_at: UNDONE,
          updated_by: by,
        }),
        metadata: undoNextMetadata(id),
      }),
      again: inWrite(4, tick(id, who, AGAIN), {
        // Only the columns that changed, as PowerSync queues an update.
        ...patchOp(TODO, next, {
          title: "The device's older title",
          assignee_id: assigneeId,
          deleted_at: null,
          created_at: AGAIN,
          updated_at: AGAIN,
        }),
        metadata: TICK_NEXT_METADATA,
      }),
    };
  };

  const weekly = async (
    world: Awaited<ReturnType<typeof setup>>,
    overrides: Partial<TodoCreateInput> = {},
  ) => {
    const id = await world.addTodo({ repeatRule: WEEKLY_MO, ...overrides });
    return (await world.row(id))!;
  };

  it.each(COMPLETERS)("the %s who claimed it: all applied, one open unassigned next left", async (role) => {
    const world = await setup();
    const { u, row, openIn, api } = world;
    // Each action its own upload, then the whole queue as one.
    for (const together of [false, true]) {
      const todo = await weekly(world);
      const ops = deviceOps(todo, u[role], null);
      const actions = [ops.claim, ops.tick, ops.undo, ops.again];
      for (const batch of together ? [actions.flat()] : actions)
        expect(await outcomes(api[role], batch)).toEqual(batch.map(() => "applied"));
      expect(await row(todo.id)).toMatchObject({ ...mine(u[role]), doneBy: u[role].user.id });
      const open = await openIn(todo.id);
      expect(open).toHaveLength(1);
      expect(open[0]).toMatchObject({ ...NOBODY, id: ops.next, title: todo.title, dueOn: NEXT_DAY });
    }
  });

  it.each(COMPLETERS)("the %s's Undo leaves the claimed todo the one open row", async (role) => {
    const world = await setup();
    const { u, row, openIn, api } = world;
    const todo = await weekly(world);
    const ops = deviceOps(todo, u[role], null);
    const batch = [...ops.claim, ...ops.tick, ...ops.undo];
    expect(await outcomes(api[role], batch)).toEqual(batch.map(() => "applied"));
    expect(await openIn(todo.id)).toMatchObject([{ ...mine(u[role]), id: todo.id }]);
    expect((await row(ops.next))?.deletedAt).not.toBeNull();
  });

  it.each(COMPLETERS)(
    "the %s's reopen and flagged delete are both applied when another member claimed the next meanwhile",
    async (role) => {
      const world = await setup();
      const { u, row, api } = world;
      const todo = await weekly(world);
      const ops = deviceOps(todo, u[role], null);
      expect(await outcomes(api[role], [...ops.claim, ...ops.tick])).toEqual(Array(3).fill("applied"));
      expect(await outcomes(api.caretaker, [claim(ops.next, u.caretaker)])).toEqual(["applied"]);
      expect(await outcomes(api[role], ops.undo)).toEqual(["applied", "applied"]);
      // The next is theirs and carries the repeat; the reopened one stops repeating.
      expect(await row(ops.next)).toMatchObject({ ...mine(u.caretaker), deletedAt: null, repeatId: todo.id });
      expect(await row(todo.id)).toMatchObject({ ...mine(u[role]), doneAt: null, repeatRule: null });
    },
  );

  it("a writer on an assigned todo: all applied, and the next keeps its assignee", async () => {
    const world = await setup();
    const { u, row, openIn, api } = world;
    const todo = await weekly(world, { assigneeId: u.viewer.user.id });
    const ops = deviceOps(todo, u.caretaker, u.viewer.user.id);
    for (const batch of [ops.tick, ops.undo, ops.again])
      expect(await outcomes(api.caretaker, batch)).toEqual(["applied", "applied"]);
    expect(await row(todo.id)).toMatchObject({ doneBy: u.caretaker.user.id });
    const assigned = { assigneeId: u.viewer.user.id, claimed: false };
    const open = await openIn(todo.id);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ ...assigned, id: ops.next, title: todo.title });
  });

  it("an Undo naming a todo that isn't the uploader's claim, or no id at all, has the bare flag's rights", async () => {
    const world = await setup();
    const { u, row, api } = world;
    const todo = await weekly(world);
    const ops = deviceOps(todo, u.caretaker, null);
    expect(await outcomes(api.caretaker, ops.tick)).toEqual(["applied", "applied"]);
    for (const named of [todo.id, randomUUID(), "not-an-id", ""]) {
      const flagged = {
        ...patchOp(TODO, ops.next, { deleted_at: UNDONE }),
        metadata: undoNextMetadata(named),
      };
      expect(await outcomes(api.viewer, [flagged]), named).toEqual([COMPLETION_ONLY]);
    }
    expect((await row(ops.next))?.deletedAt).toBeNull();
  });
});
