import type { ConnectorImportKind } from "../db";
import type { ConnectorImportItem, ConnectorImportOptions } from ".";

import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { connectorImportKeySchema, todoSchema } from "../db/schema";
import { isError, newError } from "../errors";
import { connectorImportKeyModel } from "../models";
import { connectorImportService, todoService } from ".";

// The import's id map: each record runs through the caller's writer in its
// own savepoint with its key; known keys answer without writing; a refusal
// keeps nothing of its record; only writers may import. The writers here
// add todos, so what a rollback leaves can be counted. All data is fictional.

type Item = ConnectorImportItem & { title: string; refuse?: boolean };

const item = (externalId: string, title: string, kind: ConnectorImportKind = "todo"): Item => ({
  kind,
  externalId,
  title,
});

const todosTitled = (groupId: string, title: string) =>
  getDb()
    .select({ id: todoSchema.id })
    .from(todoSchema)
    .where(and(eq(todoSchema.groupId, groupId), eq(todoSchema.title, title)));

const keysOf = (groupId: string) =>
  getDb()
    .select({
      kind: connectorImportKeySchema.kind,
      externalId: connectorImportKeySchema.externalId,
      recordId: connectorImportKeySchema.recordId,
    })
    .from(connectorImportKeySchema)
    .where(eq(connectorImportKeySchema.groupId, groupId));

/** Writers that add a todo per item (a refused one after writing it), and a live check with ids marked gone. */
const fakes = (groupId: string, gone: Set<string> = new Set()) => {
  const write = vi.fn<ConnectorImportOptions<Item>["write"]>(async (txCtx, it) => {
    const todo = await todoService.create(txCtx, { groupId, title: it.title });
    if (isError(todo)) return todo;
    if (!todo) return newError({ code: "baseModel:create:nothingCreated" });
    if (it.refuse) return newError({ code: "connectorTool:invalid" });
    return { id: todo.id };
  });
  const isLive = vi.fn<ConnectorImportOptions<Item>["isLive"]>((_txCtx, _kind, ids) =>
    Promise.resolve(ids.filter((id) => !gone.has(id))),
  );
  return { write, isLive };
};

/** A promise to wait on, and what opens it. */
const gate = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe("connectorImportService.importEach", () => {
  it("adds new records with their keys, and a re-run answers with the same ids without writing", async () => {
    const w = await createWorld();
    const items = [item("1", "Buy gauze"), item("2", "Call the pharmacy")];
    const first = fakes(w.groupId);
    const added = ok(await connectorImportService.importEach(w.u.caretaker.ctx, w.groupId, items, first));
    expect(added.map((a) => a.outcome)).toEqual(["added", "added"]);
    expect(await keysOf(w.groupId)).toEqual(
      expect.arrayContaining(added.map((a) => ({ kind: "todo", externalId: a.externalId, recordId: a.id }))),
    );

    const again = fakes(w.groupId);
    const rerun = ok(await connectorImportService.importEach(w.u.admin.ctx, w.groupId, items, again));
    expect(rerun.map((a) => [a.outcome, a.id, a.deleted])).toEqual(
      added.map((a) => ["alreadyThere", a.id, undefined]),
    );
    expect(again.write).not.toHaveBeenCalled();
    expect(await todosTitled(w.groupId, "Buy gauze")).toHaveLength(1);
  });

  it("refuses one item, keeping nothing of it, and adds its neighbours; answers stay in order", async () => {
    const w = await createWorld();
    const shapeError = newError({ code: "connectorTool:invalid" });
    const items: Item[] = [
      item("a", "Water the plants"),
      { ...item("b", "Refused todo"), refuse: true },
      { ...item("c", "Never written"), error: shapeError },
      item("d", "Book a ride"),
    ];
    const f = fakes(w.groupId);
    const res = ok(await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, f));
    expect(res.map((a) => [a.index, a.externalId, a.outcome])).toEqual([
      [0, "a", "added"],
      [1, "b", "refused"],
      [2, "c", "refused"],
      [3, "d", "added"],
    ]);
    expect(res[1]!.error?.meta?.index).toBe(1);
    expect(res[2]!.error).toBe(shapeError);
    expect(res[2]!.error?.meta?.index).toBe(2);
    expect(f.write).toHaveBeenCalledTimes(3);
    expect(await todosTitled(w.groupId, "Refused todo")).toEqual([]);
    expect((await keysOf(w.groupId)).map((k) => k.externalId).sort()).toEqual(["a", "d"]);
  });

  it("writes in one order (kind, then id), so overlapping runs lock keys in one order, and answers in item order", async () => {
    const w = await createWorld();
    const items = [item("b", "Second b"), item("z", "Note z", "note"), item("a", "First a")];
    const f = fakes(w.groupId);
    const res = ok(await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, f));
    expect(f.write.mock.calls.map(([, it]) => `${it.kind}:${it.externalId}`)).toEqual([
      "note:z",
      "todo:a",
      "todo:b",
    ]);
    expect(res.map((a) => a.externalId)).toEqual(["b", "z", "a"]);
  });

  it("marks a known key whose record is gone as deleted, and writes nothing for it", async () => {
    const w = await createWorld();
    const [added] = ok(
      await connectorImportService.importEach(
        w.u.owner.ctx,
        w.groupId,
        [item("x", "Old todo")],
        fakes(w.groupId),
      ),
    );
    const f = fakes(w.groupId, new Set([added!.id!]));
    const [again] = ok(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("x", "Old todo")], f),
    );
    expect(again).toMatchObject({ outcome: "alreadyThere", id: added!.id, deleted: true });
    expect(f.isLive).toHaveBeenCalledWith(expect.anything(), "todo", [added!.id]);
    expect(f.write).not.toHaveBeenCalled();
  });

  it("refuses a non-member and a viewer before reading or writing any key", async () => {
    const w = await createWorld({ extras: ["outsider"] });
    ok(
      await connectorImportService.importEach(
        w.u.owner.ctx,
        w.groupId,
        [item("k", "Seen")],
        fakes(w.groupId),
      ),
    );
    for (const who of [w.u.outsider, w.u.viewer]) {
      const f = fakes(w.groupId);
      const res = await connectorImportService.importEach(who.ctx, w.groupId, [item("k", "Seen")], f);
      expect(isError(res) && res.code).toBe("permissions:unauthorized");
      expect(isError(res) && res.meta?.index).toBeNull();
      expect(f.isLive).not.toHaveBeenCalled();
      expect(f.write).not.toHaveBeenCalled();
    }
    expect(await keysOf(w.groupId)).toHaveLength(1);
  });

  it("keeps one key per kind and per group for the same external id", async () => {
    const w = await createWorld();
    const other = await createWorld();
    const items = [item("7", "Todo seven"), item("7", "Note seven", "note")];
    const here = ok(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, fakes(w.groupId)),
    );
    const there = ok(
      await connectorImportService.importEach(other.u.owner.ctx, other.groupId, [item("7", "Todo seven")], {
        ...fakes(other.groupId),
      }),
    );
    expect([...here, ...there].map((a) => a.outcome)).toEqual(["added", "added", "added"]);
    expect(new Set([...here, ...there].map((a) => a.id)).size).toBe(3);
  });

  it("stores the key against the record a writer finds already there", async () => {
    const w = await createWorld();
    const existing = ok(await todoService.create(w.u.owner.ctx, { groupId: w.groupId, title: "Existing" }))!;
    const write = vi.fn<ConnectorImportOptions<Item>["write"]>(() =>
      Promise.resolve({ id: existing.id, alreadyThere: true }),
    );
    const opts = { write, isLive: fakes(w.groupId).isLive };
    const [first] = ok(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("e", "x")], opts),
    );
    expect(first).toMatchObject({ outcome: "alreadyThere", id: existing.id });
    expect(first!.deleted).toBeUndefined();
    const [again] = ok(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("e", "x")], opts),
    );
    expect(again).toMatchObject({ outcome: "alreadyThere", id: existing.id });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("answers a racing duplicate with the winner's record and undoes the loser's write", async () => {
    const w = await createWorld();
    const winner = ok(await todoService.create(w.u.owner.ctx, { groupId: w.groupId, title: "Winner" }))!;
    const f = fakes(w.groupId);
    // Another run stores the key, committed, between this run's lookup and its insert.
    const write = vi.fn<ConnectorImportOptions<Item>["write"]>(async (txCtx, it, idOf) => {
      const res = await f.write(txCtx, it, idOf);
      if (it.externalId === "r")
        ok(
          await connectorImportKeyModel.create({
            ...system,
            data: { groupId: w.groupId, kind: "todo", externalId: "r", recordId: winner.id },
          }),
        );
      return res;
    });
    const items = [item("r", "Loser"), item("s", "Bystander")];
    const res = ok(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, { write, isLive: f.isLive }),
    );
    expect(res[0]).toMatchObject({ outcome: "alreadyThere", id: winner.id });
    expect(res[1]).toMatchObject({ outcome: "added" });
    expect(await todosTitled(w.groupId, "Loser")).toEqual([]);
    expect(await todosTitled(w.groupId, "Bystander")).toHaveLength(1);
  });

  it("runs the import a deadlock undid once more, so two taking the same keys in opposite orders both succeed", async () => {
    const w = await createWorld();
    // `after` puts a record last, whatever its key: each run holds its first key when it wants the other's.
    const p = item("p", "Practice P");
    const q = item("q", "Practice Q");
    const orders = [
      [p, { ...q, after: true }],
      [q, { ...p, after: true }],
    ];
    const bothHoldOne = gate();
    const oneIsDone = gate();
    let holding = 0;
    const runs = orders.map(async (items) => {
      const f = fakes(w.groupId);
      let writes = 0;
      const write: typeof f.write = vi.fn(async (txCtx, it, idOf) => {
        writes += 1;
        if (writes === 2) {
          holding += 1;
          if (holding === 2) bothHoldOne.resolve();
          await bothHoldOne.promise;
        }
        // Only a second try gets here: it lets the other run finish first.
        if (writes > 2) await oneIsDone.promise;
        return f.write(txCtx, it, idOf);
      });
      const res = await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, {
        write,
        isLive: f.isLive,
      });
      oneIsDone.resolve();
      return res;
    });
    const answers = (await Promise.all(runs)).map((res) => ok(res));

    expect(answers.map((as) => as.map((a) => a.outcome)).sort()).toEqual([
      ["added", "added"],
      ["alreadyThere", "alreadyThere"],
    ]);
    // Both name the records that stand, not those of the try that was undone.
    const stored = new Map((await keysOf(w.groupId)).map((k) => [k.externalId, k.recordId]));
    expect(stored.size).toBe(2);
    for (const a of answers.flat()) expect(a.id).toBe(stored.get(a.externalId));
    for (const { title, externalId } of [p, q])
      expect(await todosTitled(w.groupId, title)).toEqual([{ id: stored.get(externalId) }]);
  });

  it.each([
    ["a serialization failure", "40001", 2],
    ["any other failure", "23514", 1],
  ])("answers with %s that stays, after the tries it gets", async (_, code, tries) => {
    const w = await createWorld();
    const write = vi.fn<ConnectorImportOptions<Item>["write"]>(() =>
      Promise.reject(Object.assign(new Error("failed"), { code })),
    );
    const res = await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("k", "Never kept")], {
      write,
      isLive: fakes(w.groupId).isLive,
    });
    expect(isError(res) && res.code).toBe("db:transaction");
    expect(write).toHaveBeenCalledTimes(tries);
  });
});
