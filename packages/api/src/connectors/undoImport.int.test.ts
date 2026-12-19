import { careGroupMemberService, careGroupService, timelineEntryService, todoService } from "@caretook/data";
import { beforeEach, describe, expect, it } from "vitest";
import { createGroup, createUser, ok, system } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  toolRequest,
} from "./testing";

// undo_import and list_imports through /mcp: an import is listed, taken back
// and no longer listed; what was changed since is named as kept; each
// member's assistant reaches only the imports that member may undo. All data
// is fictional.

const handler = mcpHandler();

const world = async () => {
  const owner = await createUser("olive");
  const caretaker = await createUser("cass");
  const other = await createUser("ollie");
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: other.user, role: "caretaker" },
  ]);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  /** The member's own assistant: its tools by name, and the raw answer to an undo. */
  const assistantOf = async (
    { user }: Pick<Awaited<ReturnType<typeof createUser>>, "user">,
    scope: "read" | "readWrite" = "readWrite",
  ) => {
    await enablePasswordSignIn(user.id);
    const { tokens } = await connectAssistant({
      email: user.email,
      groupId: group.id,
      scope,
      clientName: "Test Importer",
    });
    const call = (name: string, args: Record<string, unknown> = {}) =>
      callTool(handler, tokens.access_token, name, args);
    return {
      importRecords: async (records: Record<string, unknown>[]) => {
        const res = await call("import_records", { records });
        expect(res.isError, textOf(res)).toBeFalsy();
        const { importId, records: answers } = res.structuredContent;
        return {
          importId: importId as string,
          ids: Object.fromEntries(
            (answers as { externalId: string; id: string }[]).map((a) => [a.externalId, a.id]),
          ),
        };
      },
      imports: async () => {
        const res = await call("list_imports");
        expect(res.isError, textOf(res)).toBeFalsy();
        return { imports: res.structuredContent.imports as { id: string }[], text: textOf(res) };
      },
      undo: (importId: string) => call("undo_import", { importId }),
      postUndo: (importId: string) =>
        mcpPost(handler, tokens.access_token, toolRequest("undo_import", { importId })),
    };
  };
  return {
    owner,
    caretaker,
    other,
    group,
    assistantOf,
    setReadOnly: async (on: boolean) =>
      ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsReadOnly: on } })),
    live: async () =>
      [
        ...ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data,
        ...ok(await todoService.list(owner.ctx, { groupId: group.id })).data,
      ]
        .map((r) => r.id)
        .sort(),
  };
};

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => {
  w = await world();
}, 30_000);

const note = (externalId: string) => ({
  kind: "note",
  externalId,
  text: "Went over the list.",
  occurredAt: "2026-03-02T17:00:00.000Z",
});
const todo = (externalId: string) => ({ kind: "todo", externalId, title: "Book a ride" });
const symptom = { kind: "symptom", externalId: "s", name: "Knee pain", severity: 3 };

describe("undo_import and list_imports", { timeout: 30_000 }, () => {
  it("list an import, take it back, and list it no more", async () => {
    const mine = await w.assistantOf(w.caretaker);
    const before = await w.live();
    const { importId } = await mine.importRecords([note("a"), note("b"), todo("t"), symptom]);

    const listed = await mine.imports();
    expect(listed.imports).toEqual([
      {
        id: importId,
        // In the recipient's zone (Los Angeles).
        createdAt: expect.stringMatching(/T\d\d:\d\d:\d\d-0[78]:00$/) as string,
        importedBy: "cass",
        clientName: "Test Importer",
        records: 4,
        counts: { note: 2, todo: 1, symptom: 1 },
      },
    ]);
    expect(listed.text).toContain(importId);

    const undone = await mine.undo(importId);
    expect(undone.isError, textOf(undone)).toBeFalsy();
    expect(undone.structuredContent).toMatchObject({ removed: 4, kept: [], alreadyDeleted: 0 });
    expect(await w.live()).toEqual(before);
    expect((await mine.imports()).imports).toEqual([]);
  });

  it("name a record edited since as kept, with its reason and id", async () => {
    const mine = await w.assistantOf(w.caretaker);
    const { importId, ids } = await mine.importRecords([todo("edited"), todo("free")]);
    ok(await todoService.update(w.owner.ctx, ids.edited!, { title: "Book a ride for two" }));

    const undone = await mine.undo(importId);
    expect(undone.structuredContent).toMatchObject({
      removed: 1,
      kept: [{ kind: "todo", externalId: "edited", id: ids.edited, reason: "changed" }],
    });
    const [kept] = undone.structuredContent.kept as { why: string }[];
    const line = textOf(undone)
      .split("\n")
      .find((l) => l.includes(ids.edited!));
    expect(line).toContain(kept!.why);
    expect(await w.live()).toEqual([ids.edited]);
    // Still listed, for what is left of it.
    expect((await mine.imports()).imports).toMatchObject([{ id: importId, records: 1 }]);
  });

  it("reach a member's own imports, and every member's for an owner, those of someone who left too", async () => {
    const mine = await w.assistantOf(w.caretaker);
    const others = await w.assistantOf(w.other);
    const owners = await w.assistantOf(w.owner);
    const { importId } = await mine.importRecords([note("a")]);

    expect((await others.imports()).imports).toEqual([]);
    const refused = await others.undo(importId);
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "connectorImportUndoService:notFound", issues: [{ path: "importId" }] },
    });
    expect(await w.live()).toHaveLength(1);

    const membership = ok(
      await careGroupMemberService.list(system, {
        filter: {
          groupId: { type: "eq", value: w.group.id },
          userId: { type: "eq", value: w.caretaker.user.id },
        },
      }),
    ).data[0]!;
    ok(await careGroupMemberService.remove(w.owner.ctx, membership.id));
    const listed = await owners.imports();
    expect(listed.imports).toMatchObject([{ id: importId, importedBy: null }]);
    expect(listed.text).toContain("previous member");
    expect((await owners.undo(importId)).structuredContent).toMatchObject({ removed: 1 });
    expect(await w.live()).toEqual([]);
  });

  it("refuse an undo while the group is read only, and to a read grant, which may still list", async () => {
    const mine = await w.assistantOf(w.caretaker);
    const { importId } = await mine.importRecords([note("a")]);
    await w.setReadOnly(true);
    const refused = await mine.undo(importId);
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ error: { code: "mcp:groupReadOnly" } });
    await w.setReadOnly(false);

    const reading = await w.assistantOf(w.owner, "read");
    expect((await reading.imports()).imports).toMatchObject([{ id: importId }]);
    expect((await reading.postUndo(importId)).status).toBe(403);
    expect(await w.live()).toHaveLength(1);
  });
});
