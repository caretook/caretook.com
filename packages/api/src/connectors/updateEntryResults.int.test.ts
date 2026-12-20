import { assistantActionService, careGroupService, timelineEntryService } from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { racing } from "../../../data/test/racing";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// update_entry's results through /mcp: a lab results entry with no values takes
// them and keeps the rest of itself; any other entry is refused, unchanged; and
// of two fills at once, one lands. All data is fictional.

const handler = mcpHandler();
const AT = "2026-03-02T01:30:00.000Z";
const HAS_VALUES = "It already has values. People correct them in Caretook.";
const RESULTS = [
  { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145, flag: "low" },
  { name: "Potassium", value: 4.1, unit: "mmol/L" },
  { name: "Ketones", text: "Negative", rangeText: "Negative" },
];
const OTHERS = [{ name: "Glucose", value: 92, unit: "mg/dL" }];

/** A group with its owner's assistant connected, and another of the owner's groups it isn't connected to. */
const world = async () => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner, []);
  const { group: other } = await createGroup(owner, []);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const { tokens } = await connectAssistant({ email: owner.user.email, groupId: group.id });
  return {
    owner,
    group,
    other,
    update: (args: Record<string, unknown>) => callTool(handler, tokens.access_token, "update_entry", args),
    /** An entry another assistant added; its id. */
    add: async (action: Record<string, unknown>, groupId = group.id) =>
      ok(
        await assistantActionService.run(owner.ctx, groupId, [{ occurredAt: AT, ...action }], {
          via: "Another Helper",
        }),
      ).ids[0]!,
    entry: async (id: string) => ok(await timelineEntryService.getById(owner.ctx, id))!,
  };
};

describe("update_entry with results", { timeout: 30_000 }, () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => {
    w = await world();
  }, 60_000);

  it("fills a lab results entry that has only a text, leaving the rest of it", async () => {
    const id = await w.add({ type: "addLabResults", title: "Blood panel", text: "Drawn while fasting" });
    const before = await w.entry(id);
    expect(before).toMatchObject({ body: "Drawn while fasting", via: "Another Helper", details: null });

    const updated = await w.update({ entryId: id, results: RESULTS });
    expect(updated.isError, textOf(updated)).toBeFalsy();
    expect(textOf(updated)).toContain("3 values added");
    const after = await w.entry(id);
    expect(after).toEqual({ ...before, details: { results: RESULTS }, updatedAt: after.updatedAt });
  });

  it("refuses an entry with values, a note and another group's entry, writing nothing", async () => {
    const text = "Drawn while fasting";
    const filled = await w.add({ type: "addLabResults", results: RESULTS });
    const note = await w.add({ type: "addNote", text });
    const elsewhere = await w.add({ type: "addLabResults", text }, w.other.id);
    for (const [entryId, why] of [
      [filled, HAS_VALUES],
      [note, "Only lab results take values"],
      [elsewhere, "entryNotFound"],
    ] as const) {
      const before = await w.entry(entryId);
      const refused = await w.update({ entryId, title: "Renamed", results: OTHERS });
      expect(refused.isError).toBe(true);
      expect(JSON.stringify(refused)).toContain(why);
      expect(await w.entry(entryId)).toEqual(before);
    }

    const renamed = await w.update({ entryId: filled, title: "Renamed" });
    expect(renamed.isError, textOf(renamed)).toBeFalsy();
    expect(await w.entry(filled)).toMatchObject({ title: "Renamed", details: { results: RESULTS } });
  });

  it("lets one of two fills at once land, and neither of two in one batch", async () => {
    const id = await w.add({ type: "addLabResults", text: "Drawn while fasting" });
    const fill = (results: unknown) => ({ type: "updateEntry", entryId: id, results });

    const twice = await assistantActionService.run(w.owner.ctx, w.group.id, [fill(RESULTS), fill(OTHERS)], {
      via: "Another Helper",
    });
    expect(twice).toMatchObject({ code: "assistantActionService:invalid", meta: { index: 1 } });
    expect((await w.entry(id)).details).toBeNull();

    // The first has written and not committed when the second asks.
    const { first, second } = await racing(
      (tx) =>
        assistantActionService.run({ ...w.owner.ctx, tx }, w.group.id, [fill(RESULTS)], {
          via: "Another Helper",
        }),
      () => w.update({ entryId: id, results: OTHERS }),
    );
    ok(first);
    expect(second.isError).toBe(true);
    expect(textOf(second)).toContain(HAS_VALUES);
    expect((await w.entry(id)).details).toEqual({ results: RESULTS });
  });
});
