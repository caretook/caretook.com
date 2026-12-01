import type { TodoCreateInput, Tx } from "../db";
import type { World, WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, newYDoc, ok, typeParagraph } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  adminAuditLogSchema,
  calendarSyncJobSchema,
  careGroupMemberSchema,
  googleCalendarConnectionSchema,
  noteDocumentSchema,
  noteUpdateSchema,
  todoSchema,
  userSchema,
} from "../db/schema";
import { nextTodoId } from "../db/schema/appointments/series";
import { buildNoteDoc, fromBase64 } from "../domain/live-notes/noteYjs";
import {
  medicationService,
  noteDocumentService,
  providerService,
  recordsDeletionService,
  todoService,
} from ".";

// Every name and word is made up.

const WEEKLY = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
const REPEATING = { dueOn: "2026-11-16", repeatRule: WEEKLY };

const run = (tx: Tx, who: WorldUser) => recordsDeletionService.deleteRecordsOf(tx, { userId: who.user.id });
const deleteRecordsOf = async (who: WorldUser) => ok(await withTransaction((tx) => run(tx, who)));

const add = async (who: WorldUser, groupId: string, input: Partial<TodoCreateInput> = {}) =>
  ok(await todoService.create(who.ctx, { groupId, title: "Water the ferns", ...input } as TodoCreateInput))!;

const rowOf = async (id: string) =>
  (await getDb().select().from(todoSchema).where(eq(todoSchema.id, id)))[0]!;
const rowsIn = (groupId: string) =>
  getDb().select().from(todoSchema).where(eq(todoSchema.groupId, groupId)).orderBy(todoSchema.id);
const isLive = async (id: string) => !(await rowOf(id)).deletedAt;

/** The one live row of the chain that isn't done. */
const openIn = async (groupId: string, repeatId: string) =>
  (await rowsIn(groupId)).find((t) => t.repeatId === repeatId && !t.doneAt && !t.deletedAt)!;

/** Tick a todo, and return the occurrence that made. */
const tick = async (who: WorldUser, id: string) => {
  const { groupId, repeatId } = await rowOf(id);
  ok(await todoService.complete(who.ctx, id));
  return openIn(groupId, repeatId!);
};

/** Skip a todo as a device does: its delete, then the upload of the next it made. */
const skipUpload = async (who: WorldUser, w: World, id: string) => {
  const row = await rowOf(id);
  ok(await todoService.remove(who.ctx, id));
  const dueOn = "2026-11-23";
  const nextId = nextTodoId(row.repeatId!, dueOn);
  ok(
    await todoService.upsertOccurrence(who.ctx, {
      id: nextId,
      groupId: row.groupId,
      recipientId: w.recipientId,
      title: row.title,
      dueOn,
      repeatRule: row.repeatRule!,
      repeatStartsOn: row.repeatStartsOn!,
      repeatId: row.repeatId!,
    }),
  );
  return nextId;
};

const write = async (who: WorldUser, groupId: string, documentId: string, words: string, doc = newYDoc()) => {
  ok(await noteDocumentService.create(who.ctx, { id: documentId, groupId, subject: "todo" }));
  const data = typeParagraph(doc, words);
  ok(await noteDocumentService.appendUpdate(who.ctx, { id: randomUUID(), groupId, documentId, data }));
};
const noteOf = async (id: string) => ({
  document: (await getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.id, id)))[0]!,
  updates: await getDb().select().from(noteUpdateSchema).where(eq(noteUpdateSchema.documentId, id)),
});

/** What the caller of a run writes: the ids it emptied. */
const recordRun = (who: WorldUser, emptied: string[]) =>
  getDb()
    .insert(adminAuditLogSchema)
    .values({
      action: "user.recordsDeleted",
      targetUserId: who.user.id,
      changes: { emptied: [null, emptied] },
    });

const connectCalendar = (who: WorldUser, groupId: string) =>
  getDb().insert(googleCalendarConnectionSchema).values({
    userId: who.user.id,
    groupId,
    calendarId: "calendar-example",
    calendarName: "Caretook: Pat Example",
    createdBy: SYSTEM_USER.id,
    updatedBy: SYSTEM_USER.id,
  });

const setup = async () => {
  const w = await createWorld({ members: ["caretaker"] });
  return { w, g: w.groupId, me: w.u.caretaker, other: w.u.owner };
};

const EMPTIED = {
  deletedAt: null,
  title: "Deleted todo",
  assigneeName: null,
  providerId: null,
  medicationId: null,
  repeatRule: null,
  repeatStartsOn: null,
  repeatId: null,
};

describe("deleteRecordsOf: todos", () => {
  it("deletes theirs in two groups, a child its parent took too, and no one else's", async () => {
    const { g, me, other } = await setup();
    const { group: second } = await createGroup(await createUser("rd-owner"), [
      { user: me.user, role: "caretaker" },
    ]);
    const [parentId, childId] = [randomUUID(), randomUUID()].sort() as [string, string];
    await add(me, g, { id: parentId });
    await add(me, g, { id: childId, parentId });
    const elsewhere = await add(me, second.id);
    const theirs = await add(other, g, { title: "Call the pharmacy", dueOn: "2026-11-16" });
    const under = await add(me, g, { parentId: theirs.id });
    const kept = await rowOf(theirs.id);

    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 4, emptied: [] });

    for (const id of [parentId, childId, elsewhere.id, under.id]) expect(await isLive(id)).toBe(false);
    expect(await rowOf(theirs.id)).toEqual(kept);
    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 0, emptied: [] });
  });

  it("deletes the first of a repeating todo, and leaves every later occurrence and others' chains", async () => {
    const { w, g, me, other } = await setup();
    const mine = await add(me, g, REPEATING);
    const second = await tick(me, mine.id);
    const third = await tick(other, second.id);
    const skipped = await add(me, g, REPEATING);
    const afterSkip = await skipUpload(me, w, skipped.id);
    const theirs = await add(other, g, REPEATING);
    const theirNext = await tick(me, theirs.id);
    const theirSkip = await skipUpload(me, w, (await add(other, g, REPEATING)).id);
    expect((await rowOf(afterSkip)).createdBy).toBe(me.user.id);
    expect((await rowOf(theirSkip)).createdBy).toBe(me.user.id);
    const before = await rowsIn(g);

    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 1, emptied: [] });

    expect(await isLive(mine.id)).toBe(false);
    const rest = (rows: typeof before) => rows.filter((t) => t.id !== mine.id);
    expect(rest(await rowsIn(g))).toEqual(rest(before));
    for (const id of [second.id, third.id, afterSkip, theirs.id, theirNext.id, theirSkip])
      expect(await isLive(id)).toBe(true);
  });

  it("leaves an occurrence that left its chain, and the one after it", async () => {
    const { g, me, other } = await setup();
    const first = await add(me, g, REPEATING);
    const r1 = await tick(me, first.id);
    const r2 = await tick(other, r1.id);
    ok(await todoService.update(other.ctx, r2.id, { title: "Water the ferns and the palm" }));
    ok(await todoService.reopen(other.ctx, r1.id));
    // As a device's upload of it would leave it: theirs, not the system's.
    await getDb().update(todoSchema).set({ createdBy: me.user.id }).where(eq(todoSchema.id, r1.id));
    const before = [await rowOf(r1.id), await rowOf(r2.id)];
    expect(before.map((t) => t.repeatId)).toEqual([null, first.id]);

    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 1, emptied: [] });

    expect([await rowOf(r1.id), await rowOf(r2.id)]).toEqual(before);
  });

  it("leaves their skip's occurrence with its rule cleared or a new one; their own first one goes", async () => {
    const { w, g, me } = await setup();
    const cleared = await skipUpload(me, w, (await add(me, g, REPEATING)).id);
    ok(await todoService.update(me.ctx, cleared, { repeatRule: null }));
    const renewed = await skipUpload(me, w, (await add(me, g, REPEATING)).id);
    ok(await todoService.update(me.ctx, renewed, { repeatRule: null }));
    ok(await todoService.update(me.ctx, renewed, { repeatRule: "FREQ=DAILY;INTERVAL=1" }));
    const own = await add(me, g, REPEATING);
    ok(await todoService.update(me.ctx, own.id, { repeatRule: null }));
    const before = [await rowOf(cleared), await rowOf(renewed)];
    // Its own chain now, so only its id says what it was.
    expect(before.map((t) => t.repeatId)).toEqual([null, renewed]);

    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 1, emptied: [] });

    expect([await rowOf(cleared), await rowOf(renewed)]).toEqual(before);
    expect(await isLive(own.id)).toBe(false);
  });

  it("empties a todo with an occurrence under it that left its chain", async () => {
    const { w, g, me } = await setup();
    const parent = await add(me, g);
    const occurrence = await skipUpload(me, w, (await add(me, g, REPEATING)).id);
    ok(await todoService.update(me.ctx, occurrence, { repeatRule: null }));
    // The app gives an occurrence no parent.
    await getDb().execute(sql`UPDATE todo SET parent_id = ${parent.id} WHERE id = ${occurrence}`);
    const before = await rowOf(occurrence);

    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 0, emptied: [parent.id] });

    expect(await rowOf(parent.id)).toMatchObject(EMPTIED);
    expect(await rowOf(occurrence)).toEqual(before);
  });

  it("empties a todo over another's subtask or grandchild, and deletes their own subtask beside it", async () => {
    const { g, me, other } = await setup();
    const provider = ok(
      await providerService.create(me.ctx, { groupId: g, type: "practice", name: "Example Clinic" }),
    );
    const medication = ok(
      await medicationService.create(me.ctx, {
        groupId: g,
        name: "Metformin",
        schedule: { type: "scheduled", slots: [{ time: "09:00" }] },
      }),
    );
    const content = {
      title: "Ask about the xylophone",
      assigneeName: "Aunt Example",
      providerId: provider!.id,
      medicationId: medication!.id,
      dueOn: "2026-11-16",
    };
    const top = await add(me, g, content);
    const theirs = await add(other, g, { parentId: top.id, title: "Call the pharmacy" });
    const beside = await add(me, g, { parentId: top.id });
    const high = await add(me, g, content);
    const middle = await add(me, g, { ...content, parentId: high.id });
    const deep = await add(other, g, { parentId: middle.id, title: "Pick up the walker" });
    // A rule on a todo with subtasks: the app refuses it, an old row can have one.
    await getDb()
      .update(todoSchema)
      .set({ repeatRule: WEEKLY, repeatStartsOn: "2026-11-16", repeatId: top.id })
      .where(eq(todoSchema.id, top.id));
    // One note compacted into its snapshot and then typed in again, one all pending.
    const doc = newYDoc();
    await write(me, g, top.id, "Zebra crossing at noon", doc);
    ok(await noteDocumentService.compact(top.id));
    await write(me, g, top.id, "Quokka waits outside", doc);
    await write(me, g, high.id, "Quokka waits outside");
    const deviceCopy = (await noteOf(top.id)).document.snapshot;
    const before = [await rowOf(theirs.id), await rowOf(deep.id)];

    const res = await deleteRecordsOf(me);

    expect({ ...res, emptied: [...res.emptied].sort() }).toEqual({
      entries: 0,
      todos: 1,
      emptied: [top.id, high.id, middle.id].sort(),
    });
    for (const id of res.emptied) expect(await rowOf(id)).toMatchObject(EMPTIED);
    expect([await rowOf(theirs.id), await rowOf(deep.id)]).toEqual(before);
    expect(await isLive(beside.id)).toBe(false);
    for (const id of [top.id, high.id]) {
      const { document, updates } = await noteOf(id);
      expect(document).toMatchObject({ text: "", editors: {} });
      expect(updates).toEqual([]);
      const bytes = Buffer.from(fromBase64(document.snapshot!)).toString("latin1");
      expect(bytes).not.toContain("Zebra");
      expect(bytes).not.toContain("Quokka");
    }
    // A device with its own copy loses the words when it merges what's stored.
    const merged = buildNoteDoc(deviceCopy, [(await noteOf(top.id)).document.snapshot!]);
    expect(merged.getXmlFragment("default").length).toBe(0);

    // Ticking an emptied one makes no next.
    ok(await todoService.complete(other.ctx, theirs.id));
    const count = (await rowsIn(g)).length;
    ok(await todoService.complete(other.ctx, top.id));
    expect(await rowsIn(g)).toHaveLength(count);
  });

  it("leaves an emptied todo to the group on a later run", async () => {
    const { g, me, other } = await setup();
    const high = await add(me, g);
    const top = await add(me, g, { parentId: high.id });
    const theirs = await add(other, g, { parentId: top.id });
    const first = await deleteRecordsOf(me);
    expect([...first.emptied].sort()).toEqual([high.id, top.id].sort());
    await recordRun(me, first.emptied);
    const after = await rowsIn(g);

    // A plain second run changes nothing.
    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 0, emptied: [] });
    expect(await rowsIn(g)).toEqual(after);

    ok(await todoService.update(other.ctx, top.id, { title: "Sort the mail" }));
    await write(other, g, top.id, "By the door");
    ok(await todoService.remove(other.ctx, theirs.id));
    const before = { rows: await rowsIn(g), note: await noteOf(top.id) };
    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 0, emptied: [] });
    expect({ rows: await rowsIn(g), note: await noteOf(top.id) }).toEqual(before);
  });

  it("empties a new todo of theirs over one an earlier run emptied", async () => {
    const { g, me } = await setup();
    const high = await add(me, g);
    const top = await add(me, g, { parentId: high.id });
    await recordRun(me, [top.id]);
    expect(await deleteRecordsOf(me)).toEqual({ entries: 0, todos: 0, emptied: [high.id] });
    expect(await isLive(top.id)).toBe(true);
  });

  it("queues a calendar push for an emptied todo", async () => {
    const { g, me, other } = await setup();
    const top = await add(me, g, { dueOn: "2026-11-16" });
    await add(other, g, { parentId: top.id });
    await connectCalendar(other, g);

    expect((await deleteRecordsOf(me)).emptied).toEqual([top.id]);

    const jobs = await getDb()
      .select()
      .from(calendarSyncJobSchema)
      .where(eq(calendarSyncJobSchema.groupId, g));
    expect(jobs.map((job) => job.reason)).toEqual(["todo"]);
  });
});

describe("races", () => {
  /** Backends waiting for the one with this pid. */
  const waitersOn = async (pid: number) =>
    (
      await getDb().execute<{ pid: number }>(
        sql`SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`,
      )
    ).rows.length;

  /** `first` in a transaction held open until `second`, on another connection, waits for it. */
  const racing = async <A, B>(first: (tx: Tx) => Promise<A>, second: () => Promise<B>) => {
    let later: Promise<B> | undefined;
    const done = await withTransaction(async (tx) => {
      const res = ok(await first(tx));
      const pid = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows[0]!.pid;
      later = second();
      await vi.waitFor(async () => expect(await waitersOn(pid)).toBe(1), { timeout: 10_000, interval: 10 });
      return res;
    });
    return { first: ok(done), second: await later! };
  };

  const withDeletedSubtask = async () => {
    const { g, me, other } = await setup();
    const top = await add(me, g);
    const theirs = await add(other, g, { parentId: top.id, title: "Call the pharmacy" });
    ok(await todoService.remove(other.ctx, theirs.id));
    const undo = (tx?: Tx) =>
      todoService.restoreOwn({ ...other.ctx, tx }, theirs.id, { title: "Call the pharmacy" });
    return { me, top, theirs, undo };
  };

  it("an Undo not yet committed is waited for, and its todo's parent is emptied", async () => {
    const { me, top, theirs, undo } = await withDeletedSubtask();
    const { second } = await racing(undo, () => deleteRecordsOf(me));
    expect(second).toEqual({ entries: 0, todos: 0, emptied: [top.id] });
    expect(await rowOf(theirs.id)).toMatchObject({ deletedAt: null, title: "Call the pharmacy" });
    expect(await rowOf(top.id)).toMatchObject(EMPTIED);
  });

  it("an Undo after it waits, and brings nothing back", async () => {
    const { me, top, undo } = await withDeletedSubtask();
    const { second } = await racing(
      (tx) => run(tx, me),
      () => undo(),
    );
    expect(second).toBeNull();
    expect(await isLive(top.id)).toBe(false);
  });

  it.each(["left the group", "their account is gone"])("a subtask's insert waits: %s", async (how) => {
    const { g, me, other } = await setup();
    const top = await add(me, g);
    if (how === "left the group")
      await getDb()
        .delete(careGroupMemberSchema)
        .where(and(eq(careGroupMemberSchema.groupId, g), eq(careGroupMemberSchema.userId, me.user.id)));
    else await getDb().delete(userSchema).where(eq(userSchema.id, me.user.id));
    const id = randomUUID();
    const { first } = await racing(
      (tx) => run(tx, me),
      () => todoService.create(other.ctx, { id, groupId: g, parentId: top.id, title: "Call the pharmacy" }),
    );
    expect(first).toEqual({ entries: 0, todos: 1, emptied: [] });
    expect(await isLive(top.id)).toBe(false);
    expect(await rowOf(id)).toMatchObject({ deletedAt: null, title: "Call the pharmacy" });
  });
});
