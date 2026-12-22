import type { VerifiedGroup } from "@caretook/data";
import type { McpConnection } from "./protocol";
import type { Tool, ToolContext } from "./registry";

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { newError } from "@caretook/data";
import { CONNECTOR_CONSENT_VERSION } from "@caretook/data/schema";
import { handleMcp, JSON_RPC, MCP_PROTOCOL_VERSIONS, resolveGroup } from "./protocol";
import { defineTool, READ_ANNOTATIONS, WRITE_ANNOTATIONS } from "./registry";
import { CONNECTOR_TOOLS } from "./tools";

// The MCP module at its edge: a JSON-RPC message in, a reply out. The tools
// here are stand-ins; the real ones run against the database in
// mcp.int.test.ts.

const echo = defineTool({
  name: "echo",
  title: "Echo",
  description: "Says it back.",
  scope: "read",
  input: z.object({ words: z.string().min(1) }),
  annotations: READ_ANNOTATIONS,
  handler: (input) => Promise.resolve({ text: input.words, structured: { words: input.words } }),
});

const refuse = defineTool({
  name: "refuse",
  title: "Refuse",
  description: "Always refused, as a service would.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: () => Promise.resolve(newError({ code: "connectorGrantService:notFound" })),
});

const broken = defineTool({
  name: "broken",
  title: "Broken",
  description: "A server fault.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: () => Promise.resolve(newError({ code: "connectorGrantModel:listLive" })),
});

const add = defineTool({
  name: "add",
  title: "Add",
  description: "Writes.",
  scope: "readWrite",
  input: z.object({}),
  annotations: WRITE_ANNOTATIONS,
  handler: () => Promise.resolve({ text: "Added", structured: {} }),
});

const picture = defineTool({
  name: "picture",
  title: "Picture",
  description: "Words and a picture.",
  scope: "read",
  input: z.object({}),
  annotations: READ_ANNOTATIONS,
  handler: (_input, { files }) =>
    Promise.resolve({
      text: files,
      structured: { files },
      images: [{ mimeType: "image/png", data: "aGk=" }],
    }),
});

const TOOLS: Tool[] = [echo, refuse, broken, add];

const MEMBER_ID = "00000000-0000-4000-8000-000000000001";

const group = (n: number, name: string, scope: ToolContext["scope"], extra: Partial<VerifiedGroup> = {}) => ({
  groupId: `00000000-0000-4000-8000-00000000010${n}`,
  name,
  role: scope === "readWrite" ? ("caretaker" as const) : ("viewer" as const),
  scope,
  readOnlyByOwner: false,
  filesEnabled: false,
  grantId: `00000000-0000-4000-8000-00000000020${n}`,
  consentVersion: CONNECTOR_CONSENT_VERSION,
  ...extra,
});

const connectionOf = (groups: VerifiedGroup[]): McpConnection => ({
  authUser: {
    id: MEMBER_ID,
    roleNames: ["member"],
    groupRoles: Object.fromEntries(groups.map((g) => [g.groupId, g.role])),
  },
  clientName: "Test assistant",
  groups,
  now: new Date("2026-11-20T12:00:00Z"),
});

/** A one-group connection, as most connections are. */
const ctx = (scope: ToolContext["scope"] = "readWrite") => connectionOf([group(1, "Maple House", scope)]);

const send = (message: unknown, scope?: ToolContext["scope"]) => handleMcp(message, ctx(scope), TOOLS);
const request = (id: number | string, method: string, params?: unknown) => ({
  jsonrpc: "2.0",
  id,
  method,
  ...(params === undefined ? {} : { params }),
});

const bodyOf = async (message: unknown, scope?: ToolContext["scope"]) => {
  const reply = await send(message, scope);
  if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
  return reply.body as {
    id: unknown;
    result?: Record<string, unknown>;
    error?: { code: number; message: string; data?: unknown };
  };
};

describe("a tool's pictures", () => {
  const contentOf = async (tool: Tool, args = {}) => {
    const reply = await handleMcp(request(1, "tools/call", { name: tool.name, arguments: args }), ctx(), [
      tool,
    ]);
    return reply.kind === "response" && "result" in reply.body
      ? (reply.body.result as { content: unknown }).content
      : null;
  };

  it("come as image blocks after the text; an answer without any is its text alone", async () => {
    expect(await contentOf(picture)).toEqual([
      { type: "text", text: "off" },
      { type: "image", data: "aGk=", mimeType: "image/png" },
    ]);
    expect(await contentOf(echo, { words: "hello" })).toEqual([{ type: "text", text: "hello" }]);
  });

  it("may be sent only where the owner allows files and the consent named them", async () => {
    const filesFor = async (extra: Partial<VerifiedGroup>) => {
      const reply = await handleMcp(
        request(1, "tools/call", { name: "picture" }),
        connectionOf([group(1, "Maple House", "read", extra)]),
        [picture],
      );
      return reply.kind === "response" && "result" in reply.body
        ? (reply.body.result as { structuredContent: { files: string } }).structuredContent.files
        : null;
    };
    expect(await filesFor({ filesEnabled: true })).toBe("allowed");
    expect(await filesFor({ filesEnabled: true, consentVersion: "2026-12-19" })).toBe("reconnect");
    expect(await filesFor({ filesEnabled: false, consentVersion: "2026-12-19" })).toBe("off");
  });
});

describe("handleMcp", () => {
  it("initializes with the client's version when it's one we speak", async () => {
    const body = await bodyOf(request(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {} }));
    expect(body).toMatchObject({
      id: 1,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: "caretook" },
      },
    });
    expect(Object.keys(body.result!.capabilities as object)).toEqual(["tools", "prompts"]);
    expect(body.result?.instructions).toMatch(/prompts/);
  });

  it("answers an unknown version with our newest", async () => {
    const body = await bodyOf(request(1, "initialize", { protocolVersion: "1999-01-01" }));
    expect(body.result?.protocolVersion).toBe(MCP_PROTOCOL_VERSIONS[0]);
  });

  it("accepts notifications without a reply, notifications/initialized included", async () => {
    expect(await send({ jsonrpc: "2.0", method: "notifications/initialized" })).toEqual({ kind: "accepted" });
    expect(await send({ jsonrpc: "2.0", method: "notifications/whatever", params: {} })).toEqual({
      kind: "accepted",
    });
  });

  it("accepts a client's response without a reply", async () => {
    expect(await send({ jsonrpc: "2.0", id: 7, result: {} })).toEqual({ kind: "accepted" });
  });

  it("answers ping with an empty result", async () => {
    expect(await bodyOf(request("p", "ping"))).toEqual({ jsonrpc: "2.0", id: "p", result: {} });
  });

  it("lists every tool for a read-and-write grant, with JSON Schema inputs and annotations", async () => {
    const body = await bodyOf(request(2, "tools/list"));
    const tools = body.result?.tools as { name: string; inputSchema: unknown; annotations: unknown }[];
    expect(tools.map((t) => t.name)).toEqual(["echo", "refuse", "broken", "add"]);
    expect(tools[0]).toMatchObject({
      inputSchema: {
        type: "object",
        properties: { words: { type: "string", minLength: 1 }, group: { type: "string" } },
        required: ["words"],
      },
      annotations: { readOnlyHint: true },
    });
    expect(tools[3]?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });
  });

  it("leaves write tools out of a read-only grant's list", async () => {
    const body = await bodyOf(request(2, "tools/list"), "read");
    expect((body.result?.tools as { name: string }[]).map((t) => t.name)).toEqual([
      "echo",
      "refuse",
      "broken",
    ]);
  });

  it("lists the connector's dose_schedule after todays_doses, for read and write grants", async () => {
    for (const scope of ["read", "readWrite"] as const) {
      const reply = await handleMcp(request(2, "tools/list"), ctx(scope), CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const { result } = reply.body as { result?: { tools: { name: string }[] } };
      const names = (result?.tools ?? []).map((t) => t.name);
      expect(names[names.indexOf("todays_doses") + 1], scope).toBe("dose_schedule");
    }
  });

  it("lists the connector's add_provider at the end of the writes, for write grants only", async () => {
    const namesFor = async (scope: "read" | "readWrite") => {
      const reply = await handleMcp(request(2, "tools/list"), ctx(scope), CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const { result } = reply.body as { result?: { tools: { name: string }[] } };
      return (result?.tools ?? []).map((t) => t.name);
    };
    expect(await namesFor("read")).not.toContain("add_provider");
    const names = await namesFor("readWrite");
    expect(names[names.indexOf("resolve_condition") + 1]).toBe("add_provider");
  });

  it("lists the connector's add_medication right after add_provider, for write grants only", async () => {
    const namesFor = async (scope: "read" | "readWrite") => {
      const reply = await handleMcp(request(2, "tools/list"), ctx(scope), CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const { result } = reply.body as { result?: { tools: { name: string }[] } };
      return (result?.tools ?? []).map((t) => t.name);
    };
    expect(await namesFor("read")).not.toContain("add_medication");
    const names = await namesFor("readWrite");
    expect(names[names.indexOf("add_provider") + 1]).toBe("add_medication");
  });

  it("lists the connector's past_doses right after dose_schedule, for read and write grants", async () => {
    for (const scope of ["read", "readWrite"] as const) {
      const reply = await handleMcp(request(2, "tools/list"), ctx(scope), CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const { result } = reply.body as { result?: { tools: { name: string }[] } };
      const names = (result?.tools ?? []).map((t) => t.name);
      expect(names[names.indexOf("dose_schedule") + 1], scope).toBe("past_doses");
    }
  });

  it("lists the connector's log_past_doses right after give_pass, for write grants only", async () => {
    const namesFor = async (scope: "read" | "readWrite") => {
      const reply = await handleMcp(request(2, "tools/list"), ctx(scope), CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const { result } = reply.body as { result?: { tools: { name: string }[] } };
      return (result?.tools ?? []).map((t) => t.name);
    };
    expect(await namesFor("read")).not.toContain("log_past_doses");
    const names = await namesFor("readWrite");
    expect(names[names.indexOf("give_pass") + 1]).toBe("log_past_doses");
  });

  it("calls a tool: its text as content, its data as structuredContent", async () => {
    const body = await bodyOf(request(3, "tools/call", { name: "echo", arguments: { words: "hello" } }));
    expect(body.result).toEqual({
      content: [{ type: "text", text: "hello" }],
      structuredContent: { words: "hello" },
    });
  });

  it("answers invalid arguments with an isError result carrying the issues", async () => {
    const body = await bodyOf(request(3, "tools/call", { name: "echo", arguments: { words: "" } }));
    expect(body.result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "mcp:invalidArguments", issues: [{ path: "words" }] } },
    });
  });

  it("answers a refusal with an isError result: the code and a plain message", async () => {
    const body = await bodyOf(request(4, "tools/call", { name: "refuse" }));
    expect(body.result).toEqual({
      content: [{ type: "text", text: "Connection not found" }],
      structuredContent: {
        error: { code: "connectorGrantService:notFound", message: "Connection not found" },
      },
      isError: true,
    });
  });

  it("throws a server fault for the HTTP layer to log, never showing it", async () => {
    await expect(send(request(5, "tools/call", { name: "broken" }))).rejects.toMatchObject({
      code: "connectorGrantModel:listLive",
    });
  });

  it("refuses a write tool on a read-only grant as insufficient scope", async () => {
    const reply = await send(request(6, "tools/call", { name: "add" }), "read");
    expect(reply).toMatchObject({ kind: "insufficientScope", scope: "group:write" });
  });

  it("answers an unknown tool and bad params as invalid params", async () => {
    for (const params of [{ name: "nope" }, {}, { name: "echo", arguments: "words" }]) {
      const body = await bodyOf(request(7, "tools/call", params));
      expect(body.error?.code).toBe(JSON_RPC.invalidParams);
    }
    expect((await bodyOf(request(7, "tools/list", "all"))).error?.code).toBe(JSON_RPC.invalidParams);
  });

  it("answers an unknown method as method not found", async () => {
    const body = await bodyOf(request(8, "resources/list"));
    expect(body).toMatchObject({ id: 8, error: { code: JSON_RPC.methodNotFound } });
  });

  it("refuses a batch (MCP 2025-06-18 dropped them) and anything that isn't JSON-RPC 2.0", async () => {
    const batch = await bodyOf([request(1, "ping"), request(2, "ping")]);
    expect(batch).toMatchObject({ id: null, error: { code: JSON_RPC.invalidRequest } });
    for (const message of [
      null,
      "ping",
      { id: 1, method: "ping" },
      { jsonrpc: "2.0", id: {}, method: "ping" },
    ]) {
      expect((await bodyOf(message)).error?.code).toBe(JSON_RPC.invalidRequest);
    }
  });
});

describe("handleMcp's group argument", () => {
  // A read and a write that answer with the context they ran in.
  const seen: ToolContext[] = [];
  const whoami = defineTool({
    name: "whoami",
    title: "Who am I",
    description: "Says where it ran.",
    scope: "read",
    input: z.strictObject({}),
    annotations: READ_ANNOTATIONS,
    handler: (_input, context) => {
      seen.push(context);
      return Promise.resolve({ text: context.groupId, structured: { groupId: context.groupId } });
    },
  });
  const write = defineTool({ ...add, name: "write", handler: whoami.handler });
  const everywhere = defineTool({ ...whoami, name: "everywhere", acrossGroups: true });
  const registry = [whoami, write, echo, everywhere];

  const maple = group(1, "Maple House", "readWrite");
  const birch = group(2, "Birch Lane", "read");
  const lockedOak = group(3, "Oak Court", "read", { role: "owner", readOnlyByOwner: true });
  const twoGroups = connectionOf([maple, birch]);

  const call = async (connection: McpConnection, name: string, args: Record<string, unknown> = {}) => {
    seen.length = 0;
    return handleMcp(request(3, "tools/call", { name, arguments: args }), connection, registry);
  };
  type Result = {
    content: { text: string }[];
    structuredContent: { groupId?: string; error?: { code: string; groups?: unknown } };
    isError?: boolean;
  };
  const resultOf = (reply: Awaited<ReturnType<typeof call>>) => {
    if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
    return (reply.body as { result: Result }).result;
  };

  it("one group: left out, the call runs there, narrowed to that group, its grant used", async () => {
    const connection = connectionOf([maple]);
    const reply = await call(connection, "whoami");
    expect(resultOf(reply).structuredContent).toEqual({ groupId: maple.groupId });
    expect(reply).toMatchObject({ usedGrantId: maple.grantId });
    expect(seen[0]).toMatchObject({
      groupId: maple.groupId,
      role: "caretaker",
      scope: "readWrite",
      readOnlyByOwner: false,
      clientName: "Test assistant",
      authUser: { id: MEMBER_ID, roleNames: ["member"], groupRoles: { [maple.groupId]: "caretaker" } },
    });
  });

  it("two groups: by id, or by name in another case; the group argument never reaches the tool", async () => {
    const byId = await call(twoGroups, "whoami", { group: birch.groupId });
    expect(resultOf(byId).structuredContent).toEqual({ groupId: birch.groupId });
    expect(byId).toMatchObject({ usedGrantId: birch.grantId });
    expect(seen[0]?.authUser.groupRoles).toEqual({ [birch.groupId]: "viewer" });
    expect(seen[0]).toMatchObject({ groupId: birch.groupId, role: "viewer", scope: "read" });

    const byName = await call(twoGroups, "whoami", { group: "  maple HOUSE " });
    expect(resultOf(byName).structuredContent).toEqual({ groupId: maple.groupId });
    expect(byName).toMatchObject({ usedGrantId: maple.grantId });
    expect(seen[0]?.authUser.groupRoles).toEqual({ [maple.groupId]: "caretaker" });

    const echoed = await call(twoGroups, "echo", { words: "hi", group: birch.groupId });
    expect(resultOf(echoed).structuredContent).toEqual({ words: "hi" });
  });

  it("two groups, none named: mcp:groupRequired naming each group by name and id; no grant used", async () => {
    const reply = await call(twoGroups, "whoami");
    const refused = resultOf(reply);
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent.error).toMatchObject({
      code: "mcp:groupRequired",
      groups: [
        { id: maple.groupId, name: "Maple House" },
        { id: birch.groupId, name: "Birch Lane" },
      ],
    });
    for (const g of [maple, birch]) {
      expect(refused.content[0]?.text).toContain(g.name);
      expect(refused.content[0]?.text).toContain(g.groupId);
    }
    expect(reply).not.toHaveProperty("usedGrantId");
    expect(seen).toEqual([]);
  });

  it("a name two groups share: mcp:groupRequired naming them", async () => {
    const twin = group(4, "maple house", "read");
    const refused = resultOf(await call(connectionOf([maple, twin]), "whoami", { group: "Maple House" }));
    expect(refused.structuredContent.error).toMatchObject({ code: "mcp:groupRequired" });
    expect(refused.content[0]?.text).toContain(maple.groupId);
    expect(refused.content[0]?.text).toContain(twin.groupId);
    expect(seen).toEqual([]);
  });

  it("a group not on the connection: mcp:groupNotConnected naming the connected groups", async () => {
    for (const connection of [twoGroups, connectionOf([maple])]) {
      for (const named of [lockedOak.groupId, "Oak Court"]) {
        const reply = await call(connection, "whoami", { group: named });
        const refused = resultOf(reply);
        expect(refused.isError).toBe(true);
        expect(refused.structuredContent.error).toMatchObject({
          code: "mcp:groupNotConnected",
          groups: connection.groups.map((g) => ({ id: g.groupId, name: g.name })),
        });
        expect(refused.content[0]?.text).toContain(maple.groupId);
        expect(reply).not.toHaveProperty("usedGrantId");
      }
    }
    expect(seen).toEqual([]);
  });

  it("a group that isn't a string is an invalid argument", async () => {
    const refused = resultOf(await call(twoGroups, "whoami", { group: 42 }));
    expect(refused.structuredContent.error).toMatchObject({ code: "mcp:invalidArguments" });
  });

  it("a write named at a read group gets the 403 challenge, though another group may write", async () => {
    const reply = await call(twoGroups, "write", { group: birch.groupId });
    expect(reply).toMatchObject({ kind: "insufficientScope", scope: "group:write" });
    expect(reply).not.toHaveProperty("usedGrantId");
    expect(seen).toEqual([]);

    const allowed = await call(twoGroups, "write", { group: maple.groupId });
    expect(resultOf(allowed).structuredContent).toEqual({ groupId: maple.groupId });
  });

  it("a write named at a group its owner made read only: mcp:groupReadOnly, not the challenge", async () => {
    const reply = await call(connectionOf([maple, lockedOak]), "write", { group: "oak court" });
    expect(resultOf(reply).structuredContent.error).toMatchObject({ code: "mcp:groupReadOnly" });
    expect(reply).toMatchObject({ usedGrantId: lockedOak.grantId });
    expect(seen).toEqual([]);
  });

  it("a tool across groups: runs with none named, sees every group, stamps no grant, takes no group", async () => {
    const reply = await call(twoGroups, "everywhere");
    expect(resultOf(reply).isError).toBeFalsy();
    expect(reply).not.toHaveProperty("usedGrantId");
    expect(seen[0]?.connectionGroups).toEqual([maple, birch]);
    // A group sent anyway is dropped, even one the connection doesn't reach.
    expect(resultOf(await call(twoGroups, "everywhere", { group: "Nowhere" })).isError).toBeFalsy();

    const listed = await handleMcp(request(2, "tools/list"), twoGroups, registry);
    if (listed.kind !== "response") throw new Error(`expected a response, got ${listed.kind}`);
    const tools = (listed.body as { result: { tools: { name: string; inputSchema: unknown }[] } }).result
      .tools;
    const schemaOf = (name: string) =>
      tools.find((t) => t.name === name)?.inputSchema as { properties: Record<string, unknown> };
    expect(schemaOf("everywhere").properties).not.toHaveProperty("group");
    expect(schemaOf("whoami").properties).toHaveProperty("group");
  });

  it("lists writes when any group may write, and every tool with an optional group", async () => {
    const namesFor = async (connection: McpConnection) => {
      const reply = await handleMcp(request(2, "tools/list"), connection, CONNECTOR_TOOLS);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      const tools = (reply.body as { result: { tools: { name: string; inputSchema: unknown }[] } }).result
        .tools;
      for (const tool of tools) {
        // list_groups answers for every group, so it takes none.
        if (tool.name === "list_groups") continue;
        const schema = tool.inputSchema as { properties: Record<string, unknown>; required?: string[] };
        expect(schema.properties.group, tool.name).toMatchObject({ type: "string" });
        expect(schema.required ?? [], tool.name).not.toContain("group");
      }
      return tools.map((t) => t.name);
    };
    const readOnly = await namesFor(connectionOf([birch, lockedOak]));
    expect(readOnly).not.toContain("add_note");
    const mixed = await namesFor(twoGroups);
    expect(mixed).toContain("add_note");
    expect(mixed).toEqual(await namesFor(connectionOf([maple])));
  });

  it("lists and gets the writing prompt when any group may write", async () => {
    const promptsFor = async (connection: McpConnection) => {
      const reply = await handleMcp(request(2, "prompts/list"), connection, registry);
      if (reply.kind !== "response") throw new Error(`expected a response, got ${reply.kind}`);
      return (reply.body as { result: { prompts: { name: string }[] } }).result.prompts.map((p) => p.name);
    };
    expect(await promptsFor(connectionOf([birch]))).not.toContain("log_what_happened");
    expect(await promptsFor(twoGroups)).toContain("log_what_happened");
    const got = await handleMcp(
      request(9, "prompts/get", { name: "log_what_happened", arguments: { account: "Slept well" } }),
      twoGroups,
      registry,
    );
    expect(got).toMatchObject({ kind: "response", body: { result: { messages: [{ role: "user" }] } } });
  });

  it("resolveGroup matches an id in any case, and never by position", () => {
    expect(resolveGroup(twoGroups, birch.groupId.toUpperCase())).toEqual({ group: birch });
    expect(resolveGroup(connectionOf([birch, maple]), "Maple House")).toEqual({ group: maple });
    expect(resolveGroup(twoGroups, "   ")).toMatchObject({
      refusal: { structuredContent: { error: { code: "mcp:groupRequired" } } },
    });
  });
});

describe("handleMcp's prompts (the real ones)", () => {
  type PromptReply = {
    description: string;
    messages: { role: string; content: { type: string; text: string } }[];
  };
  const get = async (name: string, args?: Record<string, unknown>, scope?: ToolContext["scope"]) =>
    bodyOf(request(9, "prompts/get", { name, ...(args ? { arguments: args } : {}) }), scope);
  const textOf = async (name: string, args?: Record<string, unknown>) => {
    const body = await get(name, args);
    const reply = body.result as PromptReply;
    expect(reply.messages).toHaveLength(1);
    expect(reply.messages[0]).toMatchObject({ role: "user", content: { type: "text" } });
    return reply.messages[0]!.content.text;
  };

  it("lists the four for a read-and-write grant, with MCP arguments", async () => {
    const body = await bodyOf(request(2, "prompts/list"));
    const prompts = body.result?.prompts as {
      name: string;
      title: string;
      arguments: { name: string; description?: string; required: boolean }[];
    }[];
    expect(prompts.map((p) => p.name)).toEqual([
      "catch_me_up",
      "prepare_for_event",
      "weekly_summary",
      "log_what_happened",
    ]);
    expect(prompts[0]).toMatchObject({
      title: "Catch me up",
      arguments: [{ name: "since", required: false }],
    });
    expect(prompts[0]?.arguments[0]?.description).toMatch(/start of today/);
    expect(prompts[1]?.arguments).toMatchObject([{ name: "event", required: false }]);
    expect(prompts[2]?.arguments).toEqual([]);
    expect(prompts[3]?.arguments).toMatchObject([{ name: "account", required: true }]);
  });

  it("say todos, never tasks: the list, every prompt's text and the server instructions", async () => {
    const init = await bodyOf(request(1, "initialize", { protocolVersion: "2025-11-25" }));
    expect(init.result?.instructions).not.toMatch(/task/i);
    const listed = await bodyOf(request(2, "prompts/list"));
    expect(JSON.stringify(listed.result)).not.toMatch(/task/i);
    for (const name of ["catch_me_up", "prepare_for_event", "weekly_summary"]) {
      expect(await textOf(name)).not.toMatch(/task/i);
    }
    const logging = await textOf("log_what_happened", { account: "Called the pharmacy." });
    expect(logging).not.toMatch(/task/i);
    expect(logging).toContain("add_todo");
  });

  it("leaves logging out of a read-only grant's list, and won't get it", async () => {
    const body = await bodyOf(request(2, "prompts/list"), "read");
    expect((body.result?.prompts as { name: string }[]).map((p) => p.name)).toEqual([
      "catch_me_up",
      "prepare_for_event",
      "weekly_summary",
    ]);
    const refused = await get("log_what_happened", { account: "Slept well" }, "read");
    expect(refused.error?.code).toBe(JSON_RPC.invalidParams);
  });

  it("catch_me_up: since the start of today by default, or the time given; names the tools", async () => {
    const plain = await textOf("catch_me_up");
    expect(plain).toContain("since the start of today");
    for (const tool of ["group_overview", "list_timeline", "todays_doses", "upcoming"])
      expect(plain).toContain(tool);
    expect(await textOf("catch_me_up", { since: "yesterday at 6pm" })).toContain('since "yesterday at 6pm"');
    expect(await textOf("catch_me_up", { since: "  " })).toContain("since the start of today");
  });

  it("prepare_for_event: the next one by default, or the one named", async () => {
    const next = await textOf("prepare_for_event");
    expect(next).toContain("the next event");
    for (const tool of ["upcoming", "list_timeline", "latest_vitals", "list_medications"])
      expect(next).toContain(tool);
    expect(await textOf("prepare_for_event", { event: "Dr. Lark on Tuesday" })).toContain(
      'the event "Dr. Lark on Tuesday"',
    );
  });

  it("weekly_summary: the last 7 days, no arguments needed", async () => {
    const text = await textOf("weekly_summary");
    expect(text).toContain("last 7 days");
    expect(text).toContain("list_timeline");
  });

  it("log_what_happened: the account, the write tools, and one call per entry to confirm", async () => {
    const text = await textOf("log_what_happened", { account: "BP 128/82 at 9am, gave her morning pills." });
    expect(text).toContain("BP 128/82 at 9am, gave her morning pills.");
    for (const tool of ["log_vitals", "log_dose", "log_symptom", "add_note"]) expect(text).toContain(tool);
    expect(text).toMatch(/confirm each/);
  });

  it("answers a missing or invalid argument, an unknown prompt and bad params as invalid params", async () => {
    for (const args of [undefined, {}, { account: "" }, { account: 42 }, { account: "x".repeat(5001) }]) {
      expect((await get("log_what_happened", args)).error?.code).toBe(JSON_RPC.invalidParams);
    }
    const missing = await get("log_what_happened");
    expect(missing.error).toMatchObject({ data: { issues: [{ path: "account" }] } });
    expect((await get("catch_me_up", { since: "x".repeat(101) })).error?.code).toBe(JSON_RPC.invalidParams);
    expect((await get("nope")).error?.code).toBe(JSON_RPC.invalidParams);
    expect((await bodyOf(request(9, "prompts/get", {}))).error?.code).toBe(JSON_RPC.invalidParams);
    expect(
      (await bodyOf(request(9, "prompts/get", { name: "weekly_summary", arguments: "all" }))).error?.code,
    ).toBe(JSON_RPC.invalidParams);
  });
});
