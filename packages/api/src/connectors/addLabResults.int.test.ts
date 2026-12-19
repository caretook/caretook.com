import {
  careGroupService,
  careRecipientService,
  entryProviderService,
  providerService,
  timelineEntryService,
} from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, TEST_ORIGIN, textOf } from "./testing";

// add_lab_results through /mcp: the values become the entry's details, the
// text its live document, "via" the client, with its providers linked; a whole day starts in the
// recipient's zone; a refusal writes nothing; and import_records adds them by
// the same tool. All data is fictional.

const CLIENT = "Test Claude";
const ZONE = "Asia/Tokyo";
const handler = mcpHandler();
const TEXT = "Potassium 4.1 mmol/L\nSodium 139 mmol/L";
const RESULTS = [
  { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145, flag: "low" },
  { name: "Ketones", text: "Negative", rangeText: "Negative" },
];

/** A group in Tokyo with a provider, its owner's assistant connected, and another group's provider. */
const world = async () => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner, []);
  const { group: other } = await createGroup(owner, []);
  const byGroup = { groupId: { type: "eq" as const, value: group.id } };
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const recipient = ok(await careRecipientService.list(owner.ctx, { filter: byGroup })).data[0]!;
  ok(
    await careRecipientService.update(owner.ctx, {
      filter: { id: { type: "eq", value: recipient.id } },
      data: { timeZone: ZONE },
    }),
  );
  const addProvider = async (groupId: string, name: string) =>
    ok(await providerService.create(owner.ctx, { groupId, type: "clinician", name }))!;
  const provider = await addProvider(group.id, "Dr. Example");
  const stranger = await addProvider(other.id, "Dr. Elsewhere");
  const { tokens } = await connectAssistant({
    email: owner.user.email,
    groupId: group.id,
    clientName: CLIENT,
  });
  return {
    owner,
    group,
    provider,
    stranger,
    tool: (name: string, args: Record<string, unknown>) => callTool(handler, tokens.access_token, name, args),
    entry: async (id: string) => ok(await timelineEntryService.getById(owner.ctx, id))!,
    labResults: async () =>
      ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data.filter(
        (e) => e.kind === "labResults",
      ),
  };
};

describe("add_lab_results", { timeout: 30_000 }, () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => {
    w = await world();
  }, 60_000);

  it("adds one entry via the client, its text readable and its provider linked, and takes more lines", async () => {
    const added = await w.tool("add_lab_results", {
      title: "Blood panel",
      text: TEXT,
      occurredAt: "2026-03-02T01:30:00Z",
      providerIds: [w.provider.id],
    });
    expect(added.isError, textOf(added)).toBeFalsy();
    const [id] = added.structuredContent.entryIds!;
    const url = `${TEST_ORIGIN}/app/groups/${w.group.id}/entries/${id}`;
    expect(added.structuredContent).toEqual({ entryIds: [id], url, via: CLIENT });
    expect(textOf(added)).toContain("Blood panel");
    expect(textOf(added)).toContain(url);

    expect((await w.labResults()).map((e) => e.id)).toEqual([id]);
    const entry = await w.entry(id!);
    expect(entry).toMatchObject({ title: "Blood panel", via: CLIENT, allDay: false });
    expect(new Date(entry.occurredAt).toISOString()).toBe("2026-03-02T01:30:00.000Z");
    const links = ok(await entryProviderService.listForEntry(w.owner.ctx, id!)).data;
    expect(links.map((l) => l.providerId)).toEqual([w.provider.id]);

    const more = await w.tool("append_to_entry", { entryId: id, lines: [{ text: "Repeat in June" }] });
    expect(more.isError, textOf(more)).toBeFalsy();
    const listed = await w.tool("list_timeline", { from: "2026-03-01T00:00:00Z", kinds: ["labResults"] });
    const { entries } = listed.structuredContent as unknown as { entries: { id: string; text: string }[] };
    const text = entries.find((e) => e.id === id)!.text;
    expect(text).toContain(TEXT);
    expect(text).toContain("Repeat in June");
  });

  it("keeps values in the details, alone or beside a text, and none for a text alone", async () => {
    const add = async (args: Record<string, unknown>) => {
      const before = (await w.labResults()).length;
      const added = await w.tool("add_lab_results", { occurredAt: "2026-02-10T01:00:00Z", ...args });
      expect(added.isError, textOf(added)).toBeFalsy();
      expect(await w.labResults()).toHaveLength(before + 1);
      const entry = await w.entry(added.structuredContent.entryIds![0]!);
      expect(entry.via).toBe(CLIENT);
      return { added, entry };
    };
    const alone = await add({ results: RESULTS, providerIds: [w.provider.id] });
    expect(alone.entry.details).toEqual({ results: RESULTS });
    expect(textOf(alone.added)).toContain("2 values added");
    const links = ok(await entryProviderService.listForEntry(w.owner.ctx, alone.entry.id)).data;
    expect(links.map((l) => l.providerId)).toEqual([w.provider.id]);
    // Its live document is there, though empty: it takes lines.
    const line = { entryId: alone.entry.id, lines: [{ text: "Repeat in June" }] };
    const more = await w.tool("append_to_entry", line);
    expect(more.isError, textOf(more)).toBeFalsy();

    const both = await add({ results: RESULTS, text: TEXT });
    expect(both.entry.details).toEqual({ results: RESULTS });
    const listed = await w.tool("list_timeline", { from: "2026-02-01T00:00:00Z", kinds: ["labResults"] });
    const { entries } = listed.structuredContent as unknown as { entries: { id: string; text: string }[] };
    expect(entries.find((e) => e.id === both.entry.id)!.text).toContain(TEXT);

    expect((await add({ text: TEXT })).entry.details).toBeNull();
  });

  it("refuses a test named twice, at its result, writing nothing", async () => {
    const before = (await w.labResults()).length;
    const twice = await w.tool("add_lab_results", {
      results: [...RESULTS, { name: " sodium ", value: 140 }],
    });
    expect(twice.isError).toBe(true);
    expect(textOf(twice)).toContain("- results.2.name:");
    expect(await w.labResults()).toHaveLength(before);
  });

  it("dates a whole day at its start in the recipient's zone", async () => {
    // 20:00 UTC on March 4 is already March 5 in Tokyo.
    const added = await w.tool("add_lab_results", {
      text: TEXT,
      occurredAt: "2026-03-04T20:00:00Z",
      allDay: true,
    });
    expect(added.isError, textOf(added)).toBeFalsy();
    expect(textOf(added)).toMatch(/^Logged: Lab results · /);
    const entry = await w.entry(added.structuredContent.entryIds![0]!);
    expect(entry).toMatchObject({ allDay: true, timeZone: ZONE });
    expect(new Date(entry.occurredAt).toISOString()).toBe("2026-03-04T15:00:00.000Z");
  });

  it("refuses a future time, an empty text and another group's provider, writing nothing", async () => {
    const before = (await w.labResults()).length;
    // eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
    const ahead = new Date(Date.now() + 2 * 86_400_000).toISOString();
    for (const allDay of [false, true]) {
      const future = await w.tool("add_lab_results", { text: TEXT, occurredAt: ahead, allDay });
      expect(future.isError).toBe(true);
      expect(textOf(future)).toContain("occurredAt");
      expect(textOf(future)).toContain("Lab results can't be in the future");
    }
    const empty = await w.tool("add_lab_results", { text: "  " });
    expect(empty.isError).toBe(true);
    expect(textOf(empty)).toContain("text");
    const elsewhere = await w.tool("add_lab_results", { text: TEXT, providerIds: [w.stranger.id] });
    expect(elsewhere.isError).toBe(true);
    expect(await w.labResults()).toHaveLength(before);
  });

  it("is an import kind, dated today without a date, and a re-run adds nothing", async () => {
    const before = (await w.labResults()).length;
    const records = [{ kind: "labResults", externalId: "lab-1", title: "Lipids", text: TEXT }];
    const first = await w.tool("import_records", { records });
    expect(first.structuredContent).toMatchObject({ added: 1, undated: [0] });
    const [{ id }] = first.structuredContent.records as [{ id: string }];
    expect(await w.entry(id)).toMatchObject({ kind: "labResults", title: "Lipids", via: CLIENT });

    const again = await w.tool("import_records", { records });
    expect(again.structuredContent).toMatchObject({ added: 0, alreadyThere: 1, records: [{ id }] });
    expect(await w.labResults()).toHaveLength(before + 1);
  });

  it("imports reports' values, and a re-run adds nothing", async () => {
    const before = (await w.labResults()).length;
    const records = [131, 138].map((value, i) => ({
      kind: "labResults",
      externalId: `panel-${i}`,
      occurredAt: `2026-01-0${i + 1}T01:00:00Z`,
      results: [{ name: "Sodium", value, unit: "mmol/L" }],
    }));
    const first = await w.tool("import_records", { records });
    expect(first.structuredContent, textOf(first)).toMatchObject({ added: 2, refused: 0 });
    const ids = (first.structuredContent.records as { id: string }[]).map((r) => r.id);
    const stored = await Promise.all(ids.map(async (id) => (await w.entry(id)).details));
    expect(stored).toEqual(records.map(({ results }) => ({ results })));

    const again = await w.tool("import_records", { records });
    expect(again.structuredContent).toMatchObject({ added: 0, alreadyThere: 2 });
    expect(await w.labResults()).toHaveLength(before + 2);
  });
});
