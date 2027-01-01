import { careGroupService, timelineEntryService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// log_nutrition and import_records' nutrition records through /mcp: one entry
// for each food or drink, all or none. All data is fictional.

const handler = mcpHandler();

// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const world = async () => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner, []);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const writer = await connectAssistant({
    email: owner.user.email,
    groupId: group.id,
    clientName: "Test Claude",
  });
  return {
    call: (name: string, args: Record<string, unknown>) =>
      callTool(handler, writer.tokens.access_token, name, args),
    entries: async () =>
      ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data.filter(
        (e) => e.kind === "nutrition",
      ),
  };
};

const toast = { item: "food", name: "Toast", portion: "half", calories: 90 };
const soup = { item: "food", name: "Lentil soup", portion: "all" };
const label = { nutrients: { sodium: 135, protein: 12 }, serving: "1 bottle (237 mL)", servings: 1.5 };
const shake = { item: "drink", name: "Shake", volume: 355, calories: 330, ...label };
const oats = { item: "food", name: "Oats", portion: "half", calories: 90, ...label };
const water = { item: "drink", name: "Water", volume: 250 };

const issuesIn = (result: { structuredContent: Record<string, unknown> }) =>
  (result.structuredContent.error as { issues: { path: string }[] }).issues.map((i) => i.path);

// Each test runs a whole OAuth dance (scrypt hashes): past the 5 s default under load.
describe("log_nutrition", { timeout: 30_000 }, () => {
  it("makes one entry for each food and drink, at the same time, via the client", async () => {
    const w = await world();
    const at = minutesFromNow(-30);
    const result = await w.call("log_nutrition", { items: [toast, soup, water], occurredAt: at });
    expect(result.isError, textOf(result)).toBeFalsy();
    const ids = result.structuredContent.entryIds!;
    const entries = await w.entries();
    const byId = ids.map((id) => entries.find((e) => e.id === id)!);
    expect(byId.map((e) => [e.title, e.details, e.via, new Date(e.occurredAt).toISOString()])).toEqual([
      ["Toast", { item: "food", portion: "half", energy: 90 }, "Test Claude", at],
      ["Lentil soup", { item: "food", portion: "all", energy: null }, "Test Claude", at],
      ["Water", { item: "drink", volume: 250 }, "Test Claude", at],
    ]);
    expect(textOf(result)).toContain("Logged: Water");
  });

  it("stores a label's totals as they were sent, by the tool and by an import, and says them back", async () => {
    const w = await world();
    const logged = await w.call("log_nutrition", { items: [shake, oats] });
    expect(logged.isError, textOf(logged)).toBeFalsy();
    expect(textOf(logged)).toContain("Sodium 135 mg · Protein 12 g");
    const records = [shake, oats].map((item, i) => ({ kind: "nutrition", externalId: String(i), ...item }));
    const imported = await w.call("import_records", { records });
    expect(imported.isError, textOf(imported)).toBeFalsy();
    const stored = (await w.entries()).map((e) => [e.title, e.details]);
    const drunk = ["Shake", { item: "drink", volume: 355, energy: 330, ...label }];
    const eaten = ["Oats", { item: "food", portion: "half", energy: 90, ...label }];
    expect(stored).toHaveLength(4);
    expect(stored.filter(([title]) => title === "Shake")).toEqual([drunk, drunk]);
    expect(stored.filter(([title]) => title === "Oats")).toEqual([eaten, eaten]);

    const unknown = await w.call("log_nutrition", { items: [{ ...shake, nutrients: { caffeine: 80 } }] });
    expect(unknown.isError).toBe(true);
    expect(issuesIn(unknown)).toEqual(["items.0.nutrients"]);
    expect(await w.entries()).toHaveLength(4);
  });

  it("refuses a missing portion or volume by item, and a future time once, writing nothing", async () => {
    const w = await world();
    const noPortion = await w.call("log_nutrition", { items: [water, { item: "food", name: "Rice" }] });
    expect(noPortion.isError).toBe(true);
    expect(issuesIn(noPortion)).toEqual(["items.1.portion"]);
    const noVolume = await w.call("log_nutrition", { items: [toast, { item: "drink", name: "Tea" }] });
    expect(issuesIn(noVolume)).toEqual(["items.1.volume"]);
    const ahead = await w.call("log_nutrition", {
      items: [toast, water],
      occurredAt: minutesFromNow(24 * 60),
    });
    expect(ahead.isError).toBe(true);
    expect(issuesIn(ahead)).toEqual(["occurredAt"]);
    expect(await w.entries()).toEqual([]);
  });

  it("is imported one record at a time, added once, a bad one refused on its own", async () => {
    const w = await world();
    const records = [
      { kind: "nutrition", externalId: "1", ...toast, occurredAt: minutesFromNow(-60) },
      { kind: "nutrition", externalId: "2", ...water },
      { kind: "nutrition", externalId: "3", item: "drink", name: "Juice" },
    ];
    type Answer = { outcome: string; id: string | null; error?: { issues: { path: string }[] } };
    const run = async () => {
      const result = await w.call("import_records", { records });
      expect(result.isError, textOf(result)).toBeFalsy();
      return result.structuredContent as unknown as { records: Answer[]; undated: number[] };
    };
    const first = await run();
    expect(first.records.map((a) => a.outcome)).toEqual(["added", "added", "refused"]);
    expect(first.records[2]!.error!.issues.map((i) => i.path)).toEqual(["volume"]);
    expect(first.undated).toEqual([1]);
    const again = await run();
    expect(again.records.map((a) => a.outcome)).toEqual(["alreadyThere", "alreadyThere", "refused"]);
    expect((await w.entries()).map((e) => e.title).sort()).toEqual(["Toast", "Water"]);
  });

  it("refuses a field of the other kind on that field, in a call whole and in an import alone", async () => {
    const w = await world();
    const mismatches = [
      { field: "portion", kind: "food", item: { ...water, portion: "half" } },
      { field: "volume", kind: "drink", item: { ...soup, volume: 300 } },
    ];
    for (const { field, kind, item } of mismatches) {
      const result = await w.call("log_nutrition", { items: [toast, item] });
      expect(result.isError, field).toBe(true);
      expect(issuesIn(result)).toEqual([`items.1.${field}`]);
      expect(textOf(result)).toContain(kind);
    }
    expect(await w.entries()).toEqual([]);

    const records = [toast, ...mismatches.map((m) => m.item), water].map((item, i) => ({
      kind: "nutrition",
      externalId: String(i),
      ...item,
    }));
    const imported = await w.call("import_records", { records });
    const answers = imported.structuredContent.records as {
      outcome: string;
      error?: { issues: { path: string }[] };
    }[];
    expect(answers.map((a) => [a.outcome, a.error?.issues.map((i) => i.path)])).toEqual([
      ["added", undefined],
      ["refused", ["portion"]],
      ["refused", ["volume"]],
      ["added", undefined],
    ]);
    expect((await w.entries()).map((e) => e.title).sort()).toEqual(["Toast", "Water"]);
  });
});
