import type { TimelineEntryKind } from "@caretook/data";

import { careGroupService, SYSTEM_USER, timelineEntryService, userModel } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// What list_timeline's text says for vitals, symptoms, nutrition and paperwork, through
// /mcp with real tokens. All data is fictional.

describe("list_timeline text", { timeout: 60_000 }, () => {
  it("has vitals' numbers in the member's units, symptoms' severity, what was eaten and drunk, and a paper's title and summary", async () => {
    const owner = await createUser("owner");
    const viewer = await createUser("viewer");
    const { group } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
    ok(
      await careGroupService.update(owner.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    ok(
      await userModel.update({
        authUser: SYSTEM_USER,
        filter: { id: { type: "eq", value: viewer.user.id } },
        data: { preferences: { units: { temperature: "c" } } },
      }),
    );
    const add = async (
      kind: TimelineEntryKind,
      details: Record<string, unknown>,
      extra: Record<string, unknown> = {},
    ) =>
      ok(
        await timelineEntryService.create(owner.ctx, {
          groupId: group.id,
          timeZone: "America/Los_Angeles",
          occurredAt: "2026-03-02T17:00:00Z",
          kind,
          details,
          ...extra,
        } as never),
      )!;
    const vital = await add("vital", {
      readings: [
        { type: "bloodPressure", systolic: 128, diastolic: 82 },
        { type: "temperature", value: 37 },
      ],
    });
    const rated = await add("symptom", { name: "Headache", severity: 6 });
    const unrated = await add("symptom", { name: "Nausea" });
    const food = await add("nutrition", { item: "food", portion: "half", energy: 300 }, { title: "Oatmeal" });
    const drink = await add(
      "nutrition",
      { item: "drink", volume: 240, energy: 110 },
      { title: "Apple juice" },
    );
    const label = { nutrients: { protein: 12, sodium: 480 }, serving: "1 bowl", servings: 2 };
    const labelled = await add("nutrition", { item: "food", portion: "all", ...label }, { title: "Soup" });
    const paper = await add(
      "paperwork",
      { summary: "Home after two nights." },
      { title: "Discharge papers" },
    );

    const handler = mcpHandler();
    const linesFor = async (who: typeof owner) => {
      await enablePasswordSignIn(who.user.id);
      const { tokens } = await connectAssistant({ email: who.user.email, groupId: group.id, scope: "read" });
      const lines = textOf(
        await callTool(handler, tokens.access_token, "list_timeline", { from: "2026-03-01T00:00:00Z" }),
      ).split("\n");
      // Each entry's line, from its kind to the author.
      return (entry: { id: string }) =>
        lines.find((l) => l.includes(entry.id))?.replace(/^- \S+ (.*?) \(.*$/, "$1");
    };

    const fahrenheit = await linesFor(owner);
    expect(fahrenheit(vital)).toBe("vital BP 128/82 mmHg, Temp 98.6 °F");
    expect(fahrenheit(rated)).toBe("symptom Headache, severity 6/10");
    expect(fahrenheit(unrated)).toBe("symptom Nausea");
    expect(fahrenheit(food)).toBe("nutrition Oatmeal: Ate half · 300 kcal");
    expect(fahrenheit(drink)).toBe("nutrition Apple juice: 240 mL · 110 kcal");
    expect(fahrenheit(labelled)).toBe(
      "nutrition Soup: Ate all · Servings: 2 × 1 bowl · Sodium 480 mg · Protein 12 g",
    );
    expect(fahrenheit(paper)).toBe("paperwork Discharge papers: Home after two nights.");

    const celsius = await linesFor(viewer);
    expect(celsius(vital)).toBe("vital BP 128/82 mmHg, Temp 37 °C");
  });
});
