import type { TodoRow } from "./todos.sync";
import type { GroupRole } from "../../../test/fixtures";

import {
  addDays,
  localDate,
  TICK_NEXT_METADATA,
  TODO_CLAIM_METADATA,
  TODO_RELEASE_METADATA,
  undoNextMetadata,
} from "@caretook/data/domain";
import { nextTodoId } from "@caretook/data/series";
import { afterEach, describe, expect, test, vi } from "vitest";
import { openDevice } from "../../../test/device";
import { fx, hoursAgo, todo, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import { readRows } from "../timeline/timeline.sync";
import { claimTodo, releaseTodo } from "./todoClaims.sync";
import { completeTodo, reopenTodo, skipTodo, todoQuery, toTodo, updateTodo } from "./todos.sync";

// A todo taken and given back on the device: one flagged PATCH each, for any
// role, decided inside the write; what a claim does to a tick's next, to its
// Undo and to a writer's edit. What the server makes of the uploads is
// syncTodoClaims.int.test.ts's.

const DAILY = "FREQ=DAILY;INTERVAL=1";
const today = localDate(new Date(), TEST_TIME_ZONE);
const tomorrow = addDays(today, 1);

const ID = "5c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e01";
const NEXT_ID = nextTodoId(ID, tomorrow);
const JUDY_ID = "5c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e02";
const JUDY = fx.person({ id: JUDY_ID, name: "Judy Marsh", role: "caretaker" });

const DEE_ID = "5c0e7a12-4b9d-4d3e-9f26-1a8b3c5d7e03";
const dee = (v: Parameters<typeof fx.provider>[0] = {}) =>
  fx.provider({ id: DEE_ID, type: "person", name: "Dee Alvarez", ...v });

type Values = NonNullable<Parameters<typeof todo>[0]>;
const open = (v: Values = {}) => todo({ id: ID, title: "Pick up the groceries", ...v });
const mine: Values = { assigneeId: TEST_USER.id, claimed: 1 };
const judys: Values = { assigneeId: JUDY_ID, claimed: 1 };
const daily: Values = { dueOn: today, repeatRule: DAILY, repeatStartsOn: "2026-01-05", repeatId: ID };
const done: Values = { doneAt: hoursAgo(1), doneBy: TEST_USER.id };

const device = (fixtures: ReturnType<typeof open>[] = [open()], role: GroupRole | null = "caretaker") =>
  openDevice({
    fixtures: [JUDY, dee(), fixtures],
    role,
  });
type Device = Awaited<ReturnType<typeof device>>;
type Db = Device["db"];

const read = async (db: Db, id = ID) => {
  const [row] = await readRows<TodoRow>(db, todoQuery(id));
  return row ? toTodo(row) : null;
};
const queued = async (db: Db) => {
  const rows = await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id");
  return rows.map(({ data }) => {
    const op = JSON.parse(data) as {
      op: string;
      id: string;
      data?: Record<string, unknown>;
      metadata?: string;
    };
    return { op: op.op, id: op.id, data: op.data ?? {}, metadata: op.metadata ?? null };
  });
};
/** The queued ops, each with the flag it uploads with. */
const flags = async (db: Db) => (await queued(db)).map((o) => [o.op, o.id, o.metadata]);
const CLAIM = ["PATCH", ID, TODO_CLAIM_METADATA];
const RELEASE = ["PATCH", ID, TODO_RELEASE_METADATA];

const ok = (result: { ok: boolean }) => {
  expect(result).toMatchObject({ ok: true });
};
const refused = (result: { ok: boolean }) => {
  expect(result).toMatchObject({ ok: false });
};

/** Another device's change arriving just before the next local write starts. */
const arrivesBeforeTheWrite = ({ db, sync }: Device, fixtures: ReturnType<typeof open>[]) => {
  const transaction = db.drizzle.transaction.bind(db.drizzle);
  vi.spyOn(db.drizzle, "transaction").mockImplementationOnce(async (...args) => {
    await sync(fixtures);
    return transaction(...args);
  });
};
afterEach(() => {
  vi.restoreAllMocks();
});

const ROLES = ["viewer", "easy_helper", "easy_viewer", "caretaker"] as const;

describe("claim", () => {
  test.each(ROLES)("as %s: takes an open todo, in one flagged PATCH", async (role) => {
    const { db } = await device([open()], role);
    expect(await claimTodo(db, ID)).toEqual({ ok: true, id: ID });
    expect(await read(db)).toMatchObject({
      assigneeId: TEST_USER.id,
      assigneeName: null,
      claimed: true,
      updatedBy: TEST_USER.id,
    });
    expect(await flags(db)).toEqual([CLAIM]);
  });

  test("two quick claims make one", async () => {
    const { db } = await device();
    for (const result of await Promise.all([claimTodo(db, ID), claimTodo(db, ID)])) ok(result);
    expect(await flags(db)).toEqual([CLAIM]);
  });

  test.each<[string, Values]>([
    ["someone else's claim", judys],
    ["someone else's by a writer", { assigneeId: JUDY_ID }],
    ["one with a typed name", { assigneeName: "Aunt Jo" }],
    ["one a saved person has", { contactId: DEE_ID }],
    ["a done one", done],
    ["a done one someone has", { ...done, ...judys }],
    ["a deleted one", { deletedAt: hoursAgo(1) }],
  ])("refuses %s, with nothing queued", async (_, values) => {
    const { db } = await device([open(values)]);
    const before = await read(db);
    refused(await claimTodo(db, ID));
    expect(await read(db)).toEqual(before);
    expect(await flags(db)).toEqual([]);
  });

  test("takes one whose saved person was deleted", async () => {
    const { db } = await openDevice({
      fixtures: [JUDY, dee({ deletedAt: hoursAgo(1) }), open({ contactId: DEE_ID })],
      role: "viewer",
    });
    ok(await claimTodo(db, ID));
    expect(await read(db)).toMatchObject({ assigneeId: TEST_USER.id, contactId: null, claimed: true });
  });

  test("refuses a missing one, and someone not in the group", async () => {
    const { db } = await device([open()], null);
    refused(await claimTodo(db, NEXT_ID));
    refused(await claimTodo(db, ID));
    expect(await flags(db)).toEqual([]);
  });

  test.each<[string, Values]>([
    ["claimed", mine],
    ["a writer gave them", { assigneeId: TEST_USER.id }],
    ["finished", { ...mine, ...done }],
  ])("one already theirs (%s) is fine and stays as it is", async (_, values) => {
    const { db } = await device([open(values)]);
    const before = await read(db);
    expect(await claimTodo(db, ID)).toEqual({ ok: true, id: ID });
    expect(await read(db)).toEqual(before);
    expect(await flags(db)).toEqual([]);
  });

  test("another's claim arriving just before the write holds", async () => {
    const shown = await device();
    arrivesBeforeTheWrite(shown, [open(judys)]);
    refused(await claimTodo(shown.db, ID));
    expect(await read(shown.db)).toMatchObject({ assigneeId: JUDY_ID, claimed: true });
    expect(await flags(shown.db)).toEqual([]);
  });

  test("whoever claims a todo may tick it", async () => {
    const { db } = await device([open()], "viewer");
    refused(await completeTodo(db, ID));
    ok(await claimTodo(db, ID));
    ok(await completeTodo(db, ID));
    expect(await read(db)).toMatchObject({ doneBy: TEST_USER.id });
  });
});

describe("release", () => {
  test.each(ROLES)("as %s: gives back their own claim, in one flagged PATCH", async (role) => {
    const { db } = await device([open(mine)], role);
    expect(await releaseTodo(db, ID)).toEqual({ ok: true });
    expect(await read(db)).toMatchObject({ assigneeId: null, assigneeName: null, claimed: false });
    expect(await flags(db)).toEqual([RELEASE]);
  });

  test("a claim, its release and another claim go up as three", async () => {
    const { db } = await device([open()], "viewer");
    ok(await claimTodo(db, ID));
    ok(await releaseTodo(db, ID));
    ok(await claimTodo(db, ID));
    expect(await flags(db)).toEqual([CLAIM, RELEASE, CLAIM]);
  });

  test.each(ROLES)("as %s: a writer's assignment is refused", async (role) => {
    const { db } = await device([open({ assigneeId: TEST_USER.id })], role);
    refused(await releaseTodo(db, ID));
    expect(await read(db)).toMatchObject({ assigneeId: TEST_USER.id });
    expect(await flags(db)).toEqual([]);
  });

  test.each<[string, Values]>([
    ["nobody's", {}],
    ["someone else's", judys],
    ["their own, done", { ...mine, ...done }],
    ["their own, deleted", { ...mine, deletedAt: hoursAgo(1) }],
  ])("%s is fine and changes nothing", async (_, values) => {
    const { db } = await device([open(values)]);
    const before = await read(db);
    expect(await releaseTodo(db, ID)).toEqual({ ok: true });
    expect(await read(db)).toEqual(before);
    expect(await flags(db)).toEqual([]);
  });

  test("one a writer reassigned just before the write stays theirs", async () => {
    const shown = await device([open(mine)]);
    arrivesBeforeTheWrite(shown, [open({ assigneeId: JUDY_ID })]);
    ok(await releaseTodo(shown.db, ID));
    expect(await read(shown.db)).toMatchObject({ assigneeId: JUDY_ID });
    expect(await flags(shown.db)).toEqual([]);
  });
});

describe("a claimed repeating todo", () => {
  test("its tick's next has nobody; Undo takes it away, naming this one; ticking again brings it back with nobody", async () => {
    const { db } = await device([open({ ...daily, ...mine })], "viewer");
    ok(await completeTodo(db, ID));
    const unassigned = { assigneeId: null, assigneeName: null, claimed: false, deletedAt: null };
    expect(await read(db, NEXT_ID)).toMatchObject(unassigned);
    ok(await reopenTodo(db, ID));
    expect((await read(db, NEXT_ID))?.deletedAt).not.toBeNull();
    ok(await completeTodo(db, ID));
    expect(await read(db, NEXT_ID)).toMatchObject(unassigned);
    expect(await flags(db)).toEqual([
      ["PATCH", ID, null],
      ["PUT", NEXT_ID, TICK_NEXT_METADATA],
      ["PATCH", ID, null],
      ["PATCH", NEXT_ID, undoNextMetadata(ID)],
      ["PATCH", ID, null],
      ["PATCH", NEXT_ID, TICK_NEXT_METADATA],
    ]);
  });

  test("a skip's next has nobody", async () => {
    const { db } = await device([open({ ...daily, ...judys })]);
    ok(await skipTodo(db, ID));
    expect(await read(db, NEXT_ID)).toMatchObject({ assigneeId: null, claimed: false, deletedAt: null });
  });

  test("a writer's assignment carries over, as no claim", async () => {
    const { db } = await device([open({ ...daily, assigneeId: JUDY_ID })]);
    ok(await completeTodo(db, ID));
    expect(await read(db, NEXT_ID)).toMatchObject({ assigneeId: JUDY_ID, claimed: false });
  });

  test("a claimed next is touched: Undo keeps it, and this one stops repeating", async () => {
    const { db } = await device([open(daily)]);
    ok(await completeTodo(db, ID));
    ok(await claimTodo(db, NEXT_ID));
    ok(await reopenTodo(db, ID));
    expect(await read(db)).toMatchObject({ doneAt: null, repeatRule: null });
    expect(await read(db, NEXT_ID)).toMatchObject({
      assigneeId: TEST_USER.id,
      claimed: true,
      deletedAt: null,
    });
  });

  test("a next that was claimed and deleted comes back unclaimed, with nobody", async () => {
    const gone = open({
      ...daily,
      ...judys,
      id: NEXT_ID,
      title: "",
      dueOn: tomorrow,
      deletedAt: hoursAgo(1),
    });
    const { db } = await device([open(daily), gone]);
    ok(await completeTodo(db, ID));
    expect(await read(db, NEXT_ID)).toMatchObject({ assigneeId: null, claimed: false, deletedAt: null });
  });
});

describe("a writer's edit", () => {
  const CLAIM_COLUMNS = ["assignee_id", "assignee_name", "claimed"];
  const claimColumnsSent = async (db: Db) =>
    (await queued(db)).flatMap(({ data }) => CLAIM_COLUMNS.filter((c) => c in data));

  test.each<[string, Parameters<typeof updateTodo>[2]]>([
    ["someone else", { assigneeId: TEST_USER.id }],
    ["a typed name", { assigneeId: null, assigneeName: "Aunt Jo" }],
    ["nobody", { assigneeId: null }],
  ])("a new assignee (%s) is no claim", async (_, patch) => {
    const { db } = await device([open(judys)]);
    ok(await updateTodo(db, ID, patch));
    expect(await read(db)).toMatchObject({ ...patch, claimed: false });
  });

  test("the same assignee stays a claim", async () => {
    const { db } = await device([open(judys)]);
    ok(await updateTodo(db, ID, { assigneeId: JUDY_ID, title: "Groceries" }));
    expect(await read(db)).toMatchObject({ assigneeId: JUDY_ID, claimed: true });
  });

  test("a title edit sends neither the assignee nor the claim", async () => {
    const { db } = await device([open(judys)]);
    ok(await updateTodo(db, ID, { title: "Groceries" }));
    expect(await read(db)).toMatchObject({ title: "Groceries", assigneeId: JUDY_ID, claimed: true });
    expect(await claimColumnsSent(db)).toEqual([]);
  });

  test("a claim arriving just before a title edit's write stays, and isn't sent", async () => {
    const shown = await device();
    arrivesBeforeTheWrite(shown, [open(judys)]);
    ok(await updateTodo(shown.db, ID, { title: "Groceries" }));
    expect(await read(shown.db)).toMatchObject({ title: "Groceries", assigneeId: JUDY_ID, claimed: true });
    expect(await claimColumnsSent(shown.db)).toEqual([]);
  });

  test("any other change arriving then stays too; the edit's own fields win", async () => {
    const shown = await device();
    arrivesBeforeTheWrite(shown, [open({ ...daily, title: "Shop", dueTime: "09:00" })]);
    ok(await updateTodo(shown.db, ID, { title: "Groceries" }));
    expect(await read(shown.db)).toMatchObject({ ...daily, title: "Groceries", dueTime: "09:00" });
    expect(Object.keys((await queued(shown.db))[0]?.data ?? {}).sort()).toEqual(["title", "updated_at"]);
  });

  test("a delete arriving just before the write refuses it, with nothing queued", async () => {
    const shown = await device();
    arrivesBeforeTheWrite(shown, [open({ deletedAt: hoursAgo(1) })]);
    refused(await updateTodo(shown.db, ID, { title: "Groceries" }));
    expect(await flags(shown.db)).toEqual([]);
  });
});
