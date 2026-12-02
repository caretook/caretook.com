import type { TodoRow } from "./todos.sync";
import type { GroupRole } from "../../../test/fixtures";

import { addDays, localDate, TICK_NEXT_METADATA, undoNextMetadata } from "@caretook/data/domain";
import { nextTodoId } from "@caretook/data/series";
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderWithDevice } from "../../../test/device";
import { at, fx, hoursAgo, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import { forbidden, readRows } from "../timeline/timeline.sync";
import {
  completeTodo,
  removeTodo,
  reopenTodo,
  restoreTodo,
  skipTodo,
  todoMissing,
  todoQuery,
  toTodo,
} from "./todos.sync";

// A change synced between a tick's, reopen's, skip's or delete's first read
// and its write: each decides from the row its write finds.

const today = localDate(new Date(), TEST_TIME_ZONE);
const tomorrow = addDays(today, 1);

const id = (n: number) => `3f6b1d58-0c2a-4e7d-9b43-6d8e2f1a${String(n).padStart(4, "0")}`;
const ID = id(1);
const SUB_ID = id(2);
const MEMBER_ID = id(3);
const JUDY_ID = id(4);
const NEXT_ID = nextTodoId(ID, tomorrow);
const JUDY = fx.person({ id: JUDY_ID, name: "Judy Marsh", role: "caretaker" });

type Values = NonNullable<Parameters<typeof todo>[0]>;
const bins = (v: Values = {}) => todo({ id: ID, title: "Put the bins out", dueOn: today, ...v });
const daily: Values = { repeatRule: "FREQ=DAILY;INTERVAL=1", repeatStartsOn: "2026-01-05", repeatId: ID };
const mine: Values = { assigneeId: TEST_USER.id };
const judys: Values = { assigneeId: JUDY_ID };
const done: Values = { doneAt: hoursAgo(1), doneBy: TEST_USER.id };
const gone: Values = { deletedAt: hoursAgo(1) };
/** The next as a tick an hour ago made it, with whatever the ticked todo held. */
const next = (v: Values = {}) =>
  bins({ ...daily, id: NEXT_ID, dueOn: tomorrow, createdAt: hoursAgo(1), updatedAt: hoursAgo(1), ...v });
const member = (role: GroupRole) => fx.member({ id: MEMBER_ID, userId: TEST_USER.id, role });

type Fixture = ReturnType<typeof todo>;
const device = (fixtures: Fixture[], role: GroupRole = "caretaker") =>
  renderWithDevice({
    element: <p>Device</p>,
    url: `/app/groups/${TEST_GROUP.id}/todos`,
    fixtures: [JUDY, member(role), fixtures],
    role: null,
  });
type Device = Awaited<ReturnType<typeof device>>;
type Db = Device["db"];

const read = async (db: Db, todoId = ID) => {
  const [row] = await readRows<TodoRow>(db, todoQuery(todoId));
  return row ? toTodo(row) : null;
};
const flags = async (db: Db) =>
  (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map(({ data }) => {
    const op = JSON.parse(data) as { op: string; id: string; metadata?: string };
    return [op.op, op.id, op.metadata ?? null];
  });

/** Another device's change arriving after the write's first read, just before its transaction starts. */
const arrivesBeforeTheWrite = ({ db, sync }: Device, ...fixtures: Fixture[]) => {
  const transaction = db.drizzle.transaction.bind(db.drizzle);
  vi.spyOn(db.drizzle, "transaction").mockImplementationOnce(async (...args) => {
    await sync(fixtures);
    return transaction(...args);
  });
};
afterEach(() => {
  vi.restoreAllMocks();
});

const WRITES = [
  { name: "completeTodo", write: completeTodo, before: { ...daily }, missing: todoMissing },
  { name: "reopenTodo", write: reopenTodo, before: { ...daily, ...done }, missing: todoMissing },
  { name: "skipTodo", write: skipTodo, before: { ...daily }, missing: todoMissing },
  { name: "removeTodo", write: removeTodo, before: { ...daily }, missing: { ok: true, removed: null } },
];

describe.each(WRITES)("$name", ({ write, before, missing }) => {
  test("deleted just before the write: answers as for one that's gone, with nothing queued", async () => {
    const shown = await device([bins(before)]);
    arrivesBeforeTheWrite(shown, bins({ ...before, ...gone }));
    expect(await write(shown.db, ID)).toEqual(missing);
    expect(await flags(shown.db)).toEqual([]);
  });

  test("a role that can no longer act is refused, with nothing queued", async () => {
    const shown = await device([bins(before)]);
    arrivesBeforeTheWrite(shown, member("viewer"));
    const refusal = await write(shown.db, ID);
    expect(refusal.ok).toBe(false);
    if (write === skipTodo || write === removeTodo) expect(refusal).toEqual(forbidden);
    expect(await read(shown.db)).toMatchObject({ deletedAt: null, title: "Put the bins out" });
    expect(await flags(shown.db)).toEqual([]);
  });
});

describe("a tick", () => {
  test("its next carries the assignee the row has in the write", async () => {
    const shown = await device([bins({ ...daily, ...mine })]);
    arrivesBeforeTheWrite(shown, bins({ ...daily, ...judys }));
    expect(await completeTodo(shown.db, ID)).toMatchObject({ ok: true });
    expect(await read(shown.db, NEXT_ID)).toMatchObject({ assigneeId: JUDY_ID, dueOn: tomorrow });
    expect(await flags(shown.db)).toEqual([
      ["PATCH", ID, null],
      ["PUT", NEXT_ID, TICK_NEXT_METADATA],
    ]);
  });

  test("a claim arriving: the next has nobody", async () => {
    const shown = await device([bins({ ...daily, ...mine })]);
    arrivesBeforeTheWrite(shown, bins({ ...daily, ...judys, claimed: 1 }));
    expect(await completeTodo(shown.db, ID)).toMatchObject({ ok: true });
    expect(await read(shown.db, NEXT_ID)).toMatchObject({ assigneeId: null, claimed: false });
  });

  test("a repeat arriving makes the next; one stopped makes none", async () => {
    const started = await device([bins()]);
    arrivesBeforeTheWrite(started, bins(daily));
    expect(await completeTodo(started.db, ID)).toMatchObject({ ok: true });
    expect(await read(started.db, NEXT_ID)).toMatchObject({ dueOn: tomorrow, doneAt: null });

    const stopped = await device([bins(daily)]);
    arrivesBeforeTheWrite(stopped, bins());
    expect(await completeTodo(stopped.db, ID)).toMatchObject({ ok: true });
    expect(await read(stopped.db, NEXT_ID)).toBeNull();
  });

  test("already ticked there: changes nothing more", async () => {
    const shown = await device([bins(daily)]);
    const theirs = { ...daily, doneAt: hoursAgo(1), doneBy: JUDY_ID };
    arrivesBeforeTheWrite(shown, bins(theirs), next());
    expect(await completeTodo(shown.db, ID)).toEqual({ ok: true, id: ID, parentReady: null, ticked: [] });
    expect(await read(shown.db)).toMatchObject({ doneBy: JUDY_ID });
    expect(await flags(shown.db)).toEqual([]);
  });

  test("a viewer's own, given to someone else just before the write, is refused", async () => {
    const shown = await device([bins(mine)], "viewer");
    arrivesBeforeTheWrite(shown, bins(judys));
    expect(await completeTodo(shown.db, ID)).toMatchObject({ ok: false });
    expect(await flags(shown.db)).toEqual([]);
  });
});

describe("a reopen", () => {
  test("the next is compared with the row in the write: one that no longer matches stays", async () => {
    const shown = await device([bins({ ...daily, ...done, ...mine }), next(mine)]);
    arrivesBeforeTheWrite(shown, bins({ ...daily, ...done, ...judys }));
    expect(await reopenTodo(shown.db, ID)).toEqual({ ok: true, id: ID });
    expect(await read(shown.db)).toMatchObject({ doneAt: null, repeatRule: null, assigneeId: JUDY_ID });
    expect(await read(shown.db, NEXT_ID)).toMatchObject({ deletedAt: null, assigneeId: TEST_USER.id });
    expect(await flags(shown.db)).toEqual([["PATCH", ID, null]]);
  });

  test("the next changed with it goes, as untouched", async () => {
    const shown = await device([bins({ ...daily, ...done, ...mine }), next(mine)]);
    arrivesBeforeTheWrite(shown, bins({ ...daily, ...done, ...judys }), next(judys));
    expect(await reopenTodo(shown.db, ID)).toEqual({ ok: true, id: ID });
    expect((await read(shown.db, NEXT_ID))?.deletedAt).not.toBeNull();
    expect(await flags(shown.db)).toEqual([
      ["PATCH", ID, null],
      ["PATCH", NEXT_ID, undoNextMetadata(ID)],
    ]);
  });

  test("already reopened there: changes nothing more", async () => {
    const shown = await device([bins({ ...daily, ...done }), next()]);
    arrivesBeforeTheWrite(shown, bins(daily));
    expect(await reopenTodo(shown.db, ID)).toEqual({ ok: true, id: ID });
    expect(await read(shown.db, NEXT_ID)).toMatchObject({ deletedAt: null });
    expect(await flags(shown.db)).toEqual([]);
  });

  test("a viewer's own, given to someone else just before the write, is refused", async () => {
    const shown = await device([bins({ ...mine, ...done })], "viewer");
    arrivesBeforeTheWrite(shown, bins({ ...judys, ...done }));
    expect(await reopenTodo(shown.db, ID)).toMatchObject({ ok: false });
    expect(await flags(shown.db)).toEqual([]);
  });
});

describe("a skip", () => {
  test("its next carries the assignee the row has in the write", async () => {
    const shown = await device([bins({ ...daily, ...mine })]);
    arrivesBeforeTheWrite(shown, bins({ ...daily, ...judys }));
    expect(await skipTodo(shown.db, ID)).toEqual({ ok: true, id: ID });
    expect(await read(shown.db, NEXT_ID)).toMatchObject({ assigneeId: JUDY_ID, dueOn: tomorrow });
    expect(await flags(shown.db)).toEqual([
      ["PATCH", ID, null],
      ["PUT", NEXT_ID, null],
    ]);
  });
});

describe("a delete", () => {
  test("its Undo puts back what the row and its subtask held at the write", async () => {
    const sub = (v: Values = {}) => todo({ id: SUB_ID, title: "Find the bags", parentId: ID, ...v });
    const shown = await device([bins(mine), sub()]);
    const edited = { title: "Bins and recycling", ...judys };
    arrivesBeforeTheWrite(shown, bins(edited), sub({ title: "Buy bags" }));
    const removal = await removeTodo(shown.db, ID);
    if (!removal.ok || !removal.removed) throw new Error("Not removed");
    expect(removal.removed.title).toBe(edited.title);
    expect(await read(shown.db)).toMatchObject({ title: "" });

    expect(await restoreTodo(shown.db, removal.removed)).toEqual({ ok: true });
    expect(await read(shown.db)).toMatchObject({ ...edited, deletedAt: null });
    expect(await read(shown.db, SUB_ID)).toMatchObject({ title: "Buy bags", deletedAt: null });
  });

  test("a subtask added just before the write goes and comes back with it; one deleted there doesn't come back", async () => {
    const other = (v: Values = {}) => todo({ id: SUB_ID, title: "Find the bags", parentId: ID, ...v });
    const added = todo({ id: id(5), title: "Rinse the jars", parentId: ID });
    const shown = await device([bins(), other()]);
    arrivesBeforeTheWrite(shown, other({ title: "", deletedAt: at() }), added);
    const removal = await removeTodo(shown.db, ID);
    if (!removal.ok || !removal.removed) throw new Error("Not removed");
    expect((await read(shown.db, id(5)))?.deletedAt).not.toBeNull();

    expect(await restoreTodo(shown.db, removal.removed)).toEqual({ ok: true });
    expect(await read(shown.db, id(5))).toMatchObject({ title: "Rinse the jars", deletedAt: null });
    expect((await read(shown.db, SUB_ID))?.deletedAt).not.toBeNull();
  });
});
