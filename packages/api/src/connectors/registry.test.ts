import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineTool, describeTool, READ_ANNOTATIONS } from "./registry";
import { zonedIso } from "./time";
import { CONNECTOR_TOOLS } from "./tools";

// Every registered tool, as tools/list sends it: a plain name, an object
// input schema the clients can read, and the annotations that make Claude
// and ChatGPT ask before a write.

describe("the connector tools", () => {
  const described = CONNECTOR_TOOLS.map(describeTool);

  it("have unique, plain names", () => {
    const names = described.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z][a-z_]{2,40}$/);
  });

  it("name the todo tools, and no task tool", () => {
    const names = described.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["add_todo", "list_todos"]));
    expect(names.filter((n) => /task/.test(n))).toEqual([]);
    expect(JSON.stringify(described)).not.toMatch(/task/i);
  });

  it("say med time, the app's word, while give_pass keeps its name and passId (B-695)", () => {
    const give = described.find((t) => t.name === "give_pass");
    expect(give?.title).toBe("Give a med time");
    expect(give?.description).toMatch(/^Mark a med time /);
    const input = give?.inputSchema as { properties: Record<string, { description?: string }> };
    expect(input.properties.passId?.description).toBe("The med time's id.");
    expect(described.find((t) => t.name === "todays_doses")?.description).toContain("each med time");
    // What a member's AI reads: no "pass" for a med time ("pass nextCursor back" is the verb).
    const prose = JSON.stringify(described)
      .replaceAll(/\b\w+_\w+\b|\bpassId\b/g, "")
      .replaceAll(/\bpass nextCursor\b/gi, "");
    expect(prose).not.toMatch(/\bpass(es|'s)?\b|medication round/i);
  });

  it("say contact, the app's word, for the list, while its tools, kinds and fields keep provider", () => {
    const names = described.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(["list_providers", "add_provider", "update_provider", "remove_provider"]),
    );
    expect(described.find((t) => t.name === "list_providers")?.description).toContain("provider fields");
    // The only bare "provider" left names a kind a tool takes, or what those fields hold.
    const prose = JSON.stringify(described.map(({ title, description }) => [title, description])).replaceAll(
      /\b\w+_\w+\b|provider fields|provider for a contact|provider \(as /g,
      "",
    );
    expect(prose).not.toMatch(/\bproviders?\b/i);
  });

  it("describe their inputs as JSON Schema objects", () => {
    for (const tool of described) {
      expect(tool.inputSchema).toMatchObject({ type: "object" });
      expect(tool.inputSchema).not.toHaveProperty("$schema");
      expect(tool.description.length).toBeGreaterThan(40);
    }
  });

  it("mark reads read-only and writes not read-only, destructive unless a write only adds", () => {
    // A write named any other way counts as destructive, so a new tool is labelled safely by default.
    const onlyAdds = /^(add|log|give|append|tag|restore|import|mark)_/;
    for (const tool of CONNECTOR_TOOLS) {
      if (tool.scope === "read") expect(tool.annotations).toMatchObject({ readOnlyHint: true });
      else
        expect(tool.annotations, tool.name).toEqual({
          readOnlyHint: false,
          destructiveHint: !onlyAdds.test(tool.name),
          idempotentHint: false,
          openWorldHint: false,
        });
    }
  });

  it("describe a tool by its listedInput when it has one, else by its input", () => {
    const plain = defineTool({
      name: "plain_tool",
      title: "Plain",
      description: "A tool for this test.",
      scope: "read",
      input: z.object({ checked: z.string() }),
      annotations: READ_ANNOTATIONS,
      handler: () => Promise.resolve({ text: "", structured: {} }),
    });
    const listed = { ...plain, listedInput: z.object({ shown: z.number() }) };
    expect(describeTool(plain).inputSchema).toMatchObject({ properties: { checked: { type: "string" } } });
    expect(describeTool(listed).inputSchema).toMatchObject({ properties: { shown: { type: "number" } } });
    expect(describeTool(listed).inputSchema).not.toHaveProperty("properties.checked");
  });

  it("emit group_overview and list_timeline's inputs", () => {
    expect(described.find((t) => t.name === "group_overview")?.inputSchema).toEqual({
      type: "object",
      properties: {},
    });
    const timeline = described.find((t) => t.name === "list_timeline")?.inputSchema as {
      properties: Record<string, Record<string, unknown>>;
      required?: string[];
    };
    expect(Object.keys(timeline.properties)).toEqual([
      "from",
      "to",
      "kinds",
      "authorId",
      "eventId",
      "cursor",
      "limit",
    ]);
    expect(timeline.properties.eventId).toMatchObject({ type: "string", format: "uuid" });
    expect(timeline.required ?? []).toEqual([]);
    expect(timeline.properties.limit).toMatchObject({ type: "integer", minimum: 1, maximum: 50 });
    expect(timeline.properties.from).toMatchObject({ type: "string", format: "date-time" });
    expect(timeline.properties.kinds).toMatchObject({ type: "array" });
    expect((timeline.properties.kinds?.items as { enum: string[] }).enum).toEqual(
      expect.arrayContaining(["note", "vital"]),
    );
    // No tool takes a group: it's always the grant's.
    for (const tool of described) expect(JSON.stringify(tool.inputSchema)).not.toMatch(/groupId/);
  });
});

describe("zonedIso", () => {
  it("writes an instant in the recipient's zone with its offset", () => {
    expect(zonedIso("2026-11-21T04:05:00.000Z", "America/Los_Angeles")).toBe("2026-11-20T20:05:00-08:00");
    expect(zonedIso("2026-07-01T12:00:00Z", "America/Los_Angeles")).toBe("2026-07-01T05:00:00-07:00");
    expect(zonedIso("2026-07-01T12:00:00Z", "Asia/Kolkata")).toBe("2026-07-01T17:30:00+05:30");
    expect(zonedIso("2026-07-01T12:00:00Z", "UTC")).toBe("2026-07-01T12:00:00+00:00");
  });
});
