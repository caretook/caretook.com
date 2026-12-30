import type { LabResult } from "@caretook/data";

import { careGroupService, timelineEntryService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// list_lab_results through /mcp with a real token, and list_timeline's text
// for an entry that has only values. All data is fictional.

const sodium = (value: number): LabResult => ({
  name: "Sodium",
  value,
  unit: "mmol/L",
  low: 135,
  high: 145,
});

type Answer = {
  results: (LabResult & { takenAt: string; entryId: string })[];
  more: boolean;
};

describe("list_lab_results", { timeout: 60_000 }, () => {
  it("gives a test's values newest first with flags, only the group's live ones, to a read grant", async () => {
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
    const add = async (occurredAt: string, results: LabResult[], groupId = group.id) =>
      ok(
        await timelineEntryService.create(owner.ctx, {
          groupId,
          timeZone: "America/Los_Angeles",
          occurredAt,
          kind: "labResults",
          details: { results },
        } as never),
      )!;

    const first = await add("2026-01-05T17:00:00Z", [sodium(131)]);
    const second = await add("2026-02-05T17:00:00Z", [
      sodium(139),
      { name: "Ketones", text: "Negative", rangeText: "Negative" },
    ]);
    const third = await add("2026-03-05T17:00:00Z", [{ ...sodium(150), name: "SODIUM" }]);
    const gone = await add("2026-03-06T17:00:00Z", [sodium(111), { name: "Deleted test", value: 1 }]);
    ok(await timelineEntryService.remove(owner.ctx, gone.id));
    await add("2026-03-07T17:00:00Z", [sodium(122), { name: "Elsewhere test", value: 2 }], other.id);

    const { tokens } = await connectAssistant({ email: owner.user.email, groupId: group.id, scope: "read" });
    const handler = mcpHandler();
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await callTool(handler, tokens.access_token, name, args);
      expect(result.isError, textOf(result)).toBeFalsy();
      return { text: textOf(result), ...(result.structuredContent as unknown as Answer) };
    };

    const all = await call("list_lab_results", { test: " sodium " });
    expect(all.results.map((r) => [r.value, r.flag, r.entryId])).toEqual([
      [150, "high", third.id],
      [139, null, second.id],
      [131, "low", first.id],
    ]);
    expect(all.results[2]!.takenAt).toBe("2026-01-05T09:00:00-08:00");
    expect(all.more).toBe(false);
    expect(all.text).toContain(
      `2026-01-05T09:00:00-08:00 Sodium 131 mmol/L, Low; Normal range 135 to 145 (entry id ${first.id})`,
    );

    const later = await call("list_lab_results", { test: "Sodium", from: "2026-02-01T00:00:00Z" });
    expect(later.results.map((r) => r.value)).toEqual([150, 139]);

    // The test's other names count too, each value under its own; urine's is another test.
    const fourth = await add("2026-03-08T17:00:00Z", [
      { name: "Sodium, Serum", value: 141 },
      { name: "Sodium, Urine", value: 60 },
    ]);
    const otherNames = await call("list_lab_results", { test: "na", from: "2026-03-01T00:00:00Z" });
    expect(otherNames.results.map((r) => [r.name, r.value, r.entryId])).toEqual([
      ["Sodium, Serum", 141, fourth.id],
      ["SODIUM", 150, third.id],
    ]);

    const unknown = await call("list_lab_results", { test: "Chloride" });
    expect(unknown.results).toEqual([]);
    expect(unknown.text).toContain("Tests there are: Sodium, Serum; Sodium, Urine; SODIUM; Ketones.");

    const listed = await call("list_timeline", { from: "2026-01-01T00:00:00Z", kinds: ["labResults"] });
    expect(listed.text).toContain("Sodium 139 mmol/L; Ketones Negative");

    // Past the cap the newest stay, and it says there are more.
    const panel = (from: number) =>
      Array.from({ length: 100 }, (_, i) => ({ name: `Test ${from + i}`, value: i }));
    await add("2026-04-01T17:00:00Z", panel(0));
    await add("2026-04-02T17:00:00Z", panel(100));
    const capped = await call("list_lab_results", {});
    expect(capped.results).toHaveLength(200);
    expect(capped.more).toBe(true);
    expect(capped.results.at(-1)!.name).toBe("Test 99");
    expect(capped.text).toContain("narrow from and to");

    // Too many tests to name: the newest reports' first, then how many are left.
    const many = await call("list_lab_results", { test: "Chloride" });
    const named = Array.from({ length: 50 }, (_, i) => `Test ${100 + i}`).join("; ");
    expect(many.text).toContain(`Tests there are: ${named}; and 154 more.`);
  });
});
