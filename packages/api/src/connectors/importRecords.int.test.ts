import {
  careGroupService,
  recipientConditionService,
  timelineEntryService,
  todoService,
  userModel,
} from "@caretook/data";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// import_records through /mcp's HTTP handler, with a token from the real
// OAuth dance: each record is added by its kind's own tool with "via" the
// client's name, a re-run adds nothing and answers with the same ids, a
// refused or malformed record leaves nothing while the rest are added, and
// the call's own limits (its size, the read-only switch) refuse it whole.
// The tests share one group and tell their records apart by external id
// and text. All data is fictional.

const CLIENT = "Test Importer";
const handler = mcpHandler();

type Answer = { index: number; outcome: string; id: string | null; deleted?: boolean; error?: unknown };
const recordsOf = (result: Awaited<ReturnType<typeof callTool>>) =>
  result.structuredContent.records as Answer[];

/** A time `hours` from now (negative: ago), by the clock /mcp's handler reads. */
// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const fromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const hoursAgo = (hours: number) => fromNow(-hours);
const daysAhead = (days: number) => fromNow(days * 24);

let w: Awaited<ReturnType<typeof world>>;

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  await enablePasswordSignIn(caretaker.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const writer = await connectAssistant({
    email: caretaker.user.email,
    groupId: group.id,
    clientName: CLIENT,
  });
  const token = writer.tokens.access_token;
  return {
    owner,
    caretaker,
    group,
    importRecords: (records: Record<string, unknown>[], importId?: string) =>
      callTool(handler, token, "import_records", { records, importId }),
    setReadOnly: (on: boolean) =>
      careGroupService.update(owner.ctx, { filter: byId, data: { connectorsReadOnly: on } }),
    entries: async () =>
      ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data,
    todos: async () => ok(await todoService.list(owner.ctx, { groupId: group.id })).data,
    conditions: async () => ok(await recipientConditionService.list(owner.ctx, { groupId: group.id })).data,
  };
};

beforeAll(async () => {
  w = await world();
});

describe("import_records", () => {
  it("adds mixed kinds each via the client, one line per record with its id, and a re-run adds nothing", async () => {
    const records = [
      { kind: "note", externalId: "1", text: "Slept through the night.", occurredAt: hoursAgo(10) },
      { kind: "event", externalId: "1", title: "Eye exam", occurredAt: daysAhead(9) },
      { kind: "todo", externalId: "1", title: "Refill the pill organizer" },
      { kind: "condition", externalId: "1", name: "Glaucoma", sinceYear: 2019 },
      { kind: "todo", externalId: "2", title: "Call about the walker" },
      // The same key twice in one call: added once.
      { kind: "todo", externalId: "1", title: "Refill the pill organizer" },
    ];
    const first = await w.importRecords(records);
    expect(first.isError).toBeUndefined();
    const added = recordsOf(first);
    expect(added.map((a) => a.outcome)).toEqual([
      "added",
      "added",
      "added",
      "added",
      "added",
      "alreadyThere",
    ]);
    expect(added[5]!.id).toBe(added[2]!.id);
    const lines = textOf(first).split("\n");
    for (const a of added) expect(lines.find((l) => l.startsWith(`records[${a.index}] `))).toContain(a.id!);

    const [noteId, eventId, todoId, conditionId, otherTodoId] = added.map((a) => a.id!);
    const entries = await w.entries();
    for (const id of [noteId, eventId]) expect(entries.find((e) => e.id === id)?.via).toBe(CLIENT);
    const todos = await w.todos();
    for (const id of [todoId, otherTodoId]) expect(todos.find((t) => t.id === id)?.via).toBe(CLIENT);
    expect((await w.conditions()).map((c) => c.id)).toContain(conditionId);
    expect(entries.filter((e) => e.kind === "conditionChange").map((e) => e.via)).toEqual([CLIENT]);

    // A member deletes two of them; the re-run still adds nothing, and says which are gone.
    ok(await timelineEntryService.remove(w.owner.ctx, noteId!));
    ok(await todoService.remove(w.owner.ctx, otherTodoId!));
    const counts = async () => [
      (await w.entries()).length,
      (await w.todos()).length,
      (await w.conditions()).length,
    ];
    const before = await counts();
    const again = recordsOf(await w.importRecords(records));
    expect(again.map((a) => [a.outcome, a.id, !!a.deleted])).toEqual(
      added.map((a) => ["alreadyThere", a.id, a.id === noteId || a.id === otherTodoId]),
    );
    expect(await counts()).toEqual(before);
  });

  it("refuses a record its tool refuses, a malformed one and a bad external id, leaving nothing of them", async () => {
    const res = await w.importRecords([
      {
        kind: "note",
        externalId: "ahead",
        text: "Planned a visit to the aquarium.",
        occurredAt: daysAhead(2),
      },
      { kind: "todo", externalId: "untitled", dueOn: "2026-12-30" },
      { kind: "note", externalId: "x".repeat(201), text: "A note with too long an id." },
      { kind: "todo", externalId: "kept", title: "Water the ferns" },
    ]);
    expect(res.isError).toBeUndefined();
    const answers = recordsOf(res);
    expect(answers.map((a) => a.outcome)).toEqual(["refused", "refused", "refused", "added"]);
    const ahead = answers[0]!.error as { code: string; issues: { path: string; message: string }[] };
    expect(ahead.code).toBe("assistantActionService:invalid");
    expect(ahead.issues.map((i) => i.path)).toEqual(["occurredAt"]);
    // add_note's own refusal, pointing to add_todo.
    expect(ahead.issues[0]!.message).toContain("add_todo");
    expect(answers[1]!.error).toMatchObject({ code: "connectorTool:invalid", issues: [{ path: "title" }] });
    expect(answers[2]!.error).toMatchObject({ issues: [{ path: "externalId" }] });
    expect(textOf(res)).toMatch(/^records\[1\] todo "untitled": refused/m);

    const texts = (await w.entries()).map((e) => e.body ?? "");
    expect(texts.some((t) => t.includes("aquarium") || t.includes("too long an id"))).toBe(false);
    expect((await w.todos()).filter((t) => t.title === "Water the ferns")).toHaveLength(1);

    // Fixed and sent again, the refused ones are added; the added one is already there.
    const retry = recordsOf(
      await w.importRecords([
        { kind: "note", externalId: "ahead", text: "Visited the aquarium.", occurredAt: hoursAgo(1) },
        { kind: "todo", externalId: "kept", title: "Water the ferns" },
      ]),
    );
    expect(retry.map((a) => a.outcome)).toEqual(["added", "alreadyThere"]);
    expect(retry[1]!.id).toBe(answers[3]!.id);
  });

  it("refuses a call over the limit, and any call while the owner has set read only, before writing", async () => {
    const before = (await w.todos()).length;
    const many = Array.from({ length: 101 }, (_, i) => ({
      kind: "todo",
      externalId: `bulk-${i}`,
      title: `Bulk task ${i}`,
    }));
    const tooMany = await w.importRecords(many);
    expect(tooMany.isError).toBe(true);
    expect(tooMany.structuredContent).toMatchObject({ error: { code: "mcp:invalidArguments" } });

    ok(await w.setReadOnly(true));
    try {
      const readOnly = await w.importRecords(many.slice(0, 2));
      expect(readOnly.isError).toBe(true);
      expect(readOnly.structuredContent).toMatchObject({ error: { code: "mcp:groupReadOnly" } });
    } finally {
      ok(await w.setReadOnly(false));
    }
    expect((await w.todos()).length).toBe(before);
  });

  it("answers with the import's id, which a later call joins, and refuses an unknown one at importId", async () => {
    const task = (externalId: string) => ({ kind: "todo", externalId, title: `Sort box ${externalId}` });
    const first = await w.importRecords([task("join-1")]);
    const importId = first.structuredContent.importId as string;
    expect(textOf(first)).toContain(importId);
    const second = await w.importRecords([task("join-2")], importId);
    expect(recordsOf(second).map((a) => a.outcome)).toEqual(["added"]);
    expect(second.structuredContent.importId).toBe(importId);

    const unknown = await w.importRecords([task("join-3")], "00000000-0000-4000-8000-000000000000");
    expect(unknown.isError).toBe(true);
    expect(unknown.structuredContent).toMatchObject({
      error: { code: "connectorImportService:importNotFound", issues: [{ path: "importId" }] },
    });
  });

  it("reads the member's units in the import's transaction, not on a second connection (B-2774)", async () => {
    const reads = vi.spyOn(userModel, "getWholeById");
    try {
      const res = await w.importRecords([
        { kind: "note", externalId: "units-1", text: "Walked to the mailbox.", occurredAt: hoursAgo(3) },
        { kind: "note", externalId: "units-2", text: "Ate all of lunch.", occurredAt: hoursAgo(2) },
      ]);
      expect(recordsOf(res).map((a) => a.outcome)).toEqual(["added", "added"]);
      const inTx = reads.mock.calls.filter(([id, args]) => id === w.caretaker.user.id && args.tx);
      expect(inTx).toHaveLength(2);
    } finally {
      reads.mockRestore();
    }
  });
});
