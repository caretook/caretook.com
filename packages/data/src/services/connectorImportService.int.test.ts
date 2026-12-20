import type { WorldUser } from "../../test/fixtures";
import type { ConnectorImportKind } from "../db";
import type { AppError } from "../errors";
import type { ConnectorImportItem, ConnectorImportOptions, ConnectorImportResult } from ".";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  CONNECTOR_IMPORT_RECORDS_MAX,
  connectorImportKeySchema,
  connectorImportSchema,
  todoSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { connectorImportKeyModel } from "../models";
import { careGroupMemberService, connectorImportService, todoService } from ".";

// The import's id map: each record runs through the caller's writer in its
// own savepoint with its key; known keys answer without writing; a refusal
// keeps nothing of its record; only writers may import. What calls add is
// tied to one import, which only the member who began it can join. The writers here
// add todos, so what a rollback leaves can be counted. All data is fictional.

const CLIENT = "Test Assistant";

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
  return { clientName: CLIENT, write, isLive };
};

const answersOf = (res: ConnectorImportResult | AppError) => ok(res).answers;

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
    const added = answersOf(
      await connectorImportService.importEach(w.u.caretaker.ctx, w.groupId, items, first),
    );
    expect(added.map((a) => a.outcome)).toEqual(["added", "added"]);
    expect(await keysOf(w.groupId)).toEqual(
      expect.arrayContaining(added.map((a) => ({ kind: "todo", externalId: a.externalId, recordId: a.id }))),
    );

    const again = fakes(w.groupId);
    const rerun = answersOf(await connectorImportService.importEach(w.u.admin.ctx, w.groupId, items, again));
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
    const res = answersOf(await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, f));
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
    const res = answersOf(await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, f));
    expect(f.write.mock.calls.map(([, it]) => `${it.kind}:${it.externalId}`)).toEqual([
      "note:z",
      "todo:a",
      "todo:b",
    ]);
    expect(res.map((a) => a.externalId)).toEqual(["b", "z", "a"]);
  });

  it("marks a known key whose record is gone as deleted, and writes nothing for it", async () => {
    const w = await createWorld();
    const [added] = answersOf(
      await connectorImportService.importEach(
        w.u.owner.ctx,
        w.groupId,
        [item("x", "Old todo")],
        fakes(w.groupId),
      ),
    );
    const f = fakes(w.groupId, new Set([added!.id!]));
    const [again] = answersOf(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("x", "Old todo")], f),
    );
    expect(again).toMatchObject({ outcome: "alreadyThere", id: added!.id, deleted: true });
    expect(f.isLive).toHaveBeenCalledWith(expect.anything(), "todo", [added!.id]);
    expect(f.write).not.toHaveBeenCalled();
  });

  it("refuses a non-member and a viewer before reading or writing any key", async () => {
    const w = await createWorld({ extras: ["outsider"] });
    answersOf(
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
    const here = answersOf(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, fakes(w.groupId)),
    );
    const there = answersOf(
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
    const opts = { clientName: CLIENT, write, isLive: fakes(w.groupId).isLive };
    const [first] = answersOf(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, [item("e", "x")], opts),
    );
    expect(first).toMatchObject({ outcome: "alreadyThere", id: existing.id });
    expect(first!.deleted).toBeUndefined();
    const [again] = answersOf(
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
    const res = answersOf(
      await connectorImportService.importEach(w.u.owner.ctx, w.groupId, items, { ...f, write }),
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
        ...f,
        write,
      });
      oneIsDone.resolve();
      return res;
    });
    const answers = (await Promise.all(runs)).map((res) => answersOf(res));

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
      ...fakes(w.groupId),
      write,
    });
    expect(isError(res) && res.code).toBe("db:transaction");
    expect(write).toHaveBeenCalledTimes(tries);
  });
});

describe("connectorImportService.importEach: one import over several calls", () => {
  type World = { groupId: string; u: { caretaker: WorldUser } };
  const importsOf = (groupId: string) =>
    getDb().select().from(connectorImportSchema).where(eq(connectorImportSchema.groupId, groupId));
  const tiedTo = async (importId: string) =>
    (
      await getDb()
        .select({ externalId: connectorImportKeySchema.externalId })
        .from(connectorImportKeySchema)
        .where(eq(connectorImportKeySchema.importId, importId))
    )
      .map((k) => k.externalId)
      .sort();
  const run = (
    w: World,
    items: Item[],
    options: Partial<ConnectorImportOptions<Item>> = {},
    ctx = w.u.caretaker.ctx,
  ) => connectorImportService.importEach(ctx, w.groupId, items, { ...fakes(w.groupId), ...options });
  const codeOf = (res: unknown) => (isError(res) ? res.code : undefined);

  /** Give an import `length` more records, by their keys alone. */
  const fill = (groupId: string, importId: string, length: number) =>
    getDb()
      .insert(connectorImportKeySchema)
      .values(
        Array.from({ length }, (_, i) => ({
          groupId,
          kind: "todo" as const,
          externalId: `filler-${i}`,
          recordId: randomUUID(),
          importId,
          createdBy: system.authUser.id,
          updatedBy: system.authUser.id,
        })),
      );

  it("ties what each call added to the import, and neither a known key nor a record the writer found", async () => {
    const w = await createWorld();
    const existing = ok(await todoService.create(w.u.owner.ctx, { groupId: w.groupId, title: "Existing" }))!;
    ok(await run(w, [item("known", "From another import")]));

    const first = ok(await run(w, [item("a", "One"), item("known", "From another import")]));
    const importId = first.importId!;
    const f = fakes(w.groupId);
    const second = ok(
      await run(w, [item("b", "Two"), item("found", "Existing"), item("a", "One")], {
        importId,
        write: (txCtx, it, idOf) =>
          it.externalId === "found"
            ? Promise.resolve({ id: existing.id, alreadyThere: true })
            : f.write(txCtx, it, idOf),
      }),
    );
    expect(second.importId).toBe(importId);
    expect(second.answers.map((a) => a.outcome)).toEqual(["added", "alreadyThere", "alreadyThere"]);
    expect(await tiedTo(importId)).toEqual(["a", "b"]);
    expect((await importsOf(w.groupId)).find((i) => i.id === importId)).toMatchObject({
      importedBy: w.u.caretaker.user.id,
      clientName: CLIENT,
    });
    expect(await importsOf(w.groupId)).toHaveLength(2);
  });

  it("makes no import for a call that adds nothing, nor for a trial", async () => {
    const w = await createWorld();
    const refused = ok(await run(w, [{ ...item("r", "Refused"), refuse: true }]));
    const trial = ok(await run(w, [item("t", "Tried")], { dryRun: true }));
    expect([refused.importId, trial.importId]).toEqual([null, null]);
    expect(trial.answers.map((a) => a.outcome)).toEqual(["added"]);
    expect(await importsOf(w.groupId)).toEqual([]);
  });

  it("refuses another group's import, another member's and one 31 days old, writing nothing", async () => {
    const w = await createWorld();
    const other = await createWorld();
    const begin = async (world: World, ctx = w.u.caretaker.ctx) =>
      ok(await run(world, [item(randomUUID(), "Begins an import")], {}, ctx)).importId!;
    ok(
      await careGroupMemberService.create(system, {
        groupId: other.groupId,
        userId: w.u.caretaker.user.id,
        role: "caretaker",
      }),
    );
    const elsewhere = await begin(other);
    const owners = await begin(w, w.u.owner.ctx);
    const old = await begin(w);
    await getDb()
      .update(connectorImportSchema)
      .set({ createdAt: sql`now() - interval '31 days'` })
      .where(eq(connectorImportSchema.id, old));
    const keys = await keysOf(w.groupId);

    for (const [importId, code] of [
      [elsewhere, "connectorImportService:importNotFound"],
      [owners, "connectorImportService:importNotFound"],
      [old, "connectorImportService:importTooOld"],
    ] as const) {
      const f = fakes(w.groupId);
      expect(codeOf(await run(w, [item("n", "Never added")], { ...f, importId }))).toBe(code);
      expect(f.write).not.toHaveBeenCalled();
    }
    expect(await keysOf(w.groupId)).toHaveLength(keys.length);
  });

  it("fills an import to its limit and no further, two calls at once too, and answers its last call again", async () => {
    const w = await createWorld();
    const importId = ok(await run(w, [item("first", "First")])).importId!;
    await fill(w.groupId, importId, CONNECTOR_IMPORT_RECORDS_MAX - 3);
    // Room for two: each call alone fits, both together don't.
    const calls = ["x", "y"].map((name) => [item(`${name}1`, name), item(`${name}2`, name)]);
    const results = await Promise.all(calls.map((items) => run(w, items, { importId })));
    expect(results.map(codeOf).filter(Boolean)).toEqual(["connectorImportService:importFull"]);
    expect(await tiedTo(importId)).toHaveLength(CONNECTOR_IMPORT_RECORDS_MAX);

    const last = calls[results.findIndex((res) => !isError(res))]!;
    const again = ok(await run(w, last, { importId }));
    expect(again.importId).toBe(importId);
    expect(again.answers.map((a) => a.outcome)).toEqual(["alreadyThere", "alreadyThere"]);
  });

  it("counts against the limit only what a call adds, and keeps nothing of a call that adds too much", async () => {
    const w = await createWorld();
    const existing = ok(await todoService.create(w.u.owner.ctx, { groupId: w.groupId, title: "Existing" }))!;
    const importId = ok(await run(w, [item("first", "First")])).importId!;
    await fill(w.groupId, importId, CONNECTOR_IMPORT_RECORDS_MAX - 2);
    const f = fakes(w.groupId);
    const write: typeof f.write = vi.fn((txCtx, it, idOf) =>
      it.externalId === "found"
        ? Promise.resolve({ id: existing.id, alreadyThere: true })
        : f.write(txCtx, it, idOf),
    );
    const tooMany = [item("found", "Existing"), item("o1", "Over"), item("o2", "Over")];
    const keys = await keysOf(w.groupId);
    for (const dryRun of [true, false])
      expect(codeOf(await run(w, tooMany, { importId, write, dryRun }))).toBe(
        "connectorImportService:importFull",
      );
    expect(await todosTitled(w.groupId, "Over")).toEqual([]);
    expect(await keysOf(w.groupId)).toHaveLength(keys.length);

    const fits = [item("found", "Existing"), { ...item("r", "Refused"), refuse: true }, item("last", "Last")];
    const res = ok(await run(w, fits, { importId, write }));
    expect(res.answers.map((a) => a.outcome)).toEqual(["alreadyThere", "refused", "added"]);
    expect(await tiedTo(importId)).toHaveLength(CONNECTOR_IMPORT_RECORDS_MAX);
  });
});
