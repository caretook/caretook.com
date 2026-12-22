import type { AppError, ConnectorScope, VerifiedConnection, VerifiedGroup } from "@caretook/data";
import type { Prompt } from "./prompts";
import type { Tool, ToolContext } from "./registry";

import { ERRORS, isError } from "@caretook/data";
import {
  CONNECTOR_OAUTH_SCOPES,
  CONNECTOR_READ_ONLY_BY_OWNER_LABEL,
  consentCoversFiles,
  consentCoversHome,
} from "@caretook/data/schema";
import { CONNECTOR_PROMPTS, describePrompt, promptAllowed } from "./prompts";
import { describeTool, toolAllowed } from "./registry";

// The Model Context Protocol's server side, as much as connectors need:
// JSON-RPC 2.0 over one POST per message, stateless (no sessions, no SSE).
// `initialize` (version negotiation; the `tools` and `prompts`
// capabilities), `notifications/initialized`, `ping`, `tools/list` and
// `prompts/list` (filtered by the union of the connection's groups' scopes),
// `tools/call` and `prompts/get`. A connection reaches one care group or
// several: every tool but those across groups (`list_groups`) takes an
// optional `group` argument (a group's id or name), resolved against the
// connection's verified groups, never trusted as is. A tool's own failure (a refusal, a not-found, an unknown group) is
// a result with `isError: true`, so the model can correct itself; only
// protocol faults are JSON-RPC errors. Pure apart from the tools' handlers.

/** Newest first: `initialize` answers with the client's version when it's here, else the first. */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export const MCP_SERVER_INFO = { name: "caretook", title: "Caretook", version: "1.0.0" } as const;

const INSTRUCTIONS =
  "Caretook is a shared care log for care groups. This connection reaches one care group or several, each with its own scope. Every tool takes an optional group argument, the care group's id or name: leave it out when the connection reaches one group; with several, name the group each call is for. list_groups lists the groups it reaches. Start with group_overview for a group's time zone and your scope there. Times are ISO 8601 in the care recipient's time zone. Notes are for what has happened; for something to do later, add a todo with a due day, and an appointment or anything else ahead is an event. Where a group's owner allows it, list_files lists the photos and documents the member can see and view_file shows a picture. Its prompts are ready-made starting points: catch me up, prepare for an event, a weekly summary and, when you may write, log what happened.";

/** JSON-RPC 2.0's error codes. */
export const JSON_RPC = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internalError: -32603,
} as const;

type Id = string | number | null;

export type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: Id; result: unknown }
  | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } };

/**
 * What the HTTP layer sends back:
 *   - `response`: a JSON-RPC response (200);
 *   - `accepted`: a notification or a response from the client (202, no body);
 *   - `insufficientScope`: a call to a tool the grant's scope doesn't allow (403 with the challenge).
 * A tool call answered for a group carries `usedGrantId`: the grant it used, for the HTTP layer to stamp.
 */
export type McpReply =
  | { kind: "response"; body: JsonRpcResponse; usedGrantId?: string }
  | { kind: "accepted" }
  | { kind: "insufficientScope"; scope: string; body: JsonRpcResponse };

const result = (id: Id, value: unknown): McpReply => ({
  kind: "response",
  body: { jsonrpc: "2.0", id, result: value },
});

const failure = (id: Id, code: number, message: string, data?: unknown): McpReply => ({
  kind: "response",
  body: { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } },
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string | number =>
  typeof value === "string" || (typeof value === "number" && Number.isFinite(value));

/** The issues of a Zod error or an AppError's meta, as `{ path, message }`. */
export const issuesOf = (raw: unknown) =>
  Array.isArray(raw)
    ? raw.filter(isObject).map((issue) => ({
        path: Array.isArray(issue.path)
          ? issue.path.join(".")
          : typeof issue.path === "string"
            ? issue.path
            : "",
        message: typeof issue.message === "string" ? issue.message : "Invalid",
      }))
    : undefined;

/** A tool failure the model can read and correct: the code, a plain message, the issues and any detail. */
export const toolError = (
  code: string,
  message: string,
  issues?: { path: string; message: string }[],
  detail: Record<string, unknown> = {},
) => ({
  content: [
    {
      type: "text",
      text: issues?.length
        ? `${message}\n${issues.map((i) => `- ${i.path || "input"}: ${i.message}`).join("\n")}`
        : message,
    },
  ],
  structuredContent: { error: { code, message, ...(issues?.length ? { issues } : {}), ...detail } },
  isError: true,
});

export type ToolError = ReturnType<typeof toolError>;

/** What the protocol answers for: a verified connection, the server's clock and our public origin. */
export type McpConnection = Pick<VerifiedConnection, "authUser" | "clientName" | "groups"> & {
  now: Date;
  origin?: string;
};

/** The widest scope over the connection's groups: what it lists (write when any group may write). */
const unionScope = (connection: Pick<McpConnection, "groups">): ConnectorScope =>
  connection.groups.some((group) => group.scope === "readWrite") ? "readWrite" : "read";

const foldName = (value: string) => value.trim().toLocaleLowerCase("en-US");

/** A refusal about which group a call is for: the groups it may name, by name and id. */
const groupRefusal = (code: string, lead: string, groups: readonly VerifiedGroup[]) =>
  toolError(
    code,
    `${lead} Set group to one of: ${groups.map((g) => `${g.name} (id ${g.groupId})`).join("; ")}.`,
    undefined,
    { groups: groups.map((g) => ({ id: g.groupId, name: g.name })) },
  );

/**
 * The group a tool call's `group` argument names: a connected group's id,
 * or a name (case folded) that exactly one connected group has. Left out,
 * it's the only group when there's one; else `mcp:groupRequired`, as for a
 * name several groups share. Anything else is `mcp:groupNotConnected`.
 */
export const resolveGroup = (
  connection: Pick<McpConnection, "groups">,
  value: unknown,
): { group: VerifiedGroup } | { refusal: ToolError } => {
  const { groups } = connection;
  const required = (lead: string) => ({ refusal: groupRefusal("mcp:groupRequired", lead, groups) });
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
    const [only, ...others] = groups;
    if (only && others.length === 0) return { group: only };
    return required("This connection reaches several care groups, so name the one this call is for.");
  }
  if (typeof value !== "string") {
    return {
      refusal: toolError("mcp:invalidArguments", "The tool's arguments are invalid", [
        { path: "group", message: "A care group's id or name" },
      ]),
    };
  }
  const folded = foldName(value);
  const byId = groups.find((g) => g.groupId.toLowerCase() === folded);
  if (byId) return { group: byId };
  const named = groups.filter((g) => foldName(g.name) === folded);
  if (named.length === 1) return { group: named[0]! };
  if (named.length > 1) return required("Several connected care groups have that name, so name one by id.");
  return {
    refusal: groupRefusal("mcp:groupNotConnected", "This connection doesn't reach that care group.", groups),
  };
};

/** The tool context for one of the connection's groups: its role alone, as a call in that group sees it. */
const contextFor = (connection: McpConnection, group: VerifiedGroup): ToolContext => ({
  authUser: { ...connection.authUser, groupRoles: { [group.groupId]: group.role } },
  groupId: group.groupId,
  role: group.role,
  scope: group.scope,
  readOnlyByOwner: group.readOnlyByOwner,
  homeAllowed: consentCoversHome(group.consentVersion),
  files: !group.filesEnabled ? "off" : consentCoversFiles(group.consentVersion) ? "allowed" : "reconnect",
  clientName: connection.clientName,
  now: connection.now,
  ...(connection.origin === undefined ? {} : { origin: connection.origin }),
  connectionGroups: connection.groups,
});

const GROUP_ARGUMENT = {
  type: "string",
  description:
    "The care group this call is for: its id or its name. Leave it out when the connection reaches one group.",
} as const;

/** `tools/list`'s entry for a tool, its input schema with the optional `group` the protocol reads. */
export const withGroupArgument = (described: ReturnType<typeof describeTool>) => {
  const schema = described.inputSchema as { properties?: Record<string, unknown> };
  return {
    ...described,
    inputSchema: { ...described.inputSchema, properties: { ...schema.properties, group: GROUP_ARGUMENT } },
  };
};

/** Whether `error` is a refusal the model can act on (a 4xx), not a server fault. */
export const isRefusal = (error: AppError) => {
  const status = (ERRORS[error.code] as { statusCode?: number }).statusCode;
  return !!status && status < 500;
};

/** An AppError as a tool failure. Server faults (no 4xx status) say only that something went wrong. */
const appErrorResult = (error: AppError) => {
  if (!isRefusal(error)) return null;
  return toolError(
    error.code,
    error.message,
    issuesOf((error.meta as { issues?: unknown } | undefined)?.issues),
  );
};

const initialize = (id: Id, params: Record<string, unknown>) => {
  const asked = params.protocolVersion;
  const protocolVersion = MCP_PROTOCOL_VERSIONS.find((v) => v === asked) ?? MCP_PROTOCOL_VERSIONS[0];
  return result(id, {
    protocolVersion,
    capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
    serverInfo: MCP_SERVER_INFO,
    instructions: INSTRUCTIONS,
  });
};

const callTool = async (
  id: Id,
  params: Record<string, unknown>,
  connection: McpConnection,
  registry: readonly Tool[],
): Promise<McpReply> => {
  const { name } = params;
  if (typeof name !== "string")
    return failure(id, JSON_RPC.invalidParams, "params.name must be a tool's name");
  const rawArgs = params.arguments ?? {};
  if (!isObject(rawArgs)) return failure(id, JSON_RPC.invalidParams, "params.arguments must be an object");

  const tool = registry.find((t) => t.name === name);
  if (!tool) return failure(id, JSON_RPC.invalidParams, `Unknown tool: ${name}`);

  const { group: named, ...args } = rawArgs;
  // A tool across the connection's groups runs in the first one's context and stamps no grant.
  const first = connection.groups[0];
  const resolved = tool.acrossGroups && first ? { group: first } : resolveGroup(connection, named);
  if ("refusal" in resolved) return result(id, resolved.refusal);
  const ctx = contextFor(connection, resolved.group);
  const used = (reply: McpReply): McpReply =>
    reply.kind === "response" && !tool.acrossGroups
      ? { ...reply, usedGrantId: resolved.group.grantId }
      : reply;

  if (!toolAllowed(tool, ctx.scope)) {
    // Re-authorizing can't help when the owner chose this, so it's a plain refusal, not the 403 challenge.
    if (ctx.readOnlyByOwner) {
      return used(
        result(
          id,
          toolError(
            "mcp:groupReadOnly",
            `${CONNECTOR_READ_ONLY_BY_OWNER_LABEL}. Nothing was saved. Reconnecting won't change this; a group owner can in the group's Assistants settings.`,
          ),
        ),
      );
    }
    return {
      kind: "insufficientScope",
      scope: CONNECTOR_OAUTH_SCOPES.write,
      body: {
        jsonrpc: "2.0",
        id,
        error: {
          code: JSON_RPC.invalidRequest,
          message: "This connection can only read in this care group. Reconnect to add entries.",
        },
      },
    };
  }

  const parsed = tool.input.safeParse(args);
  if (!parsed.success) {
    return used(
      result(
        id,
        toolError("mcp:invalidArguments", "The tool's arguments are invalid", issuesOf(parsed.error.issues)),
      ),
    );
  }
  const output = await tool.handler(parsed.data, ctx);
  if (isError(output)) {
    const refused = appErrorResult(output);
    if (!refused) throw output;
    return used(result(id, refused));
  }
  return used(
    result(id, {
      content: [
        { type: "text", text: output.text },
        ...(output.images ?? []).map(({ mimeType, data }) => ({ type: "image", data, mimeType })),
      ],
      structuredContent: output.structured,
    }),
  );
};

/** `prompts/get`: the prompt's user message, its arguments checked (a bad one is invalid params). */
const getPrompt = (
  id: Id,
  params: Record<string, unknown>,
  scope: ConnectorScope,
  prompts: readonly Prompt[],
) => {
  const { name } = params;
  if (typeof name !== "string")
    return failure(id, JSON_RPC.invalidParams, "params.name must be a prompt's name");
  const args = params.arguments ?? {};
  if (!isObject(args)) return failure(id, JSON_RPC.invalidParams, "params.arguments must be an object");
  // A prompt no group's grant can use is as unknown as one that doesn't exist: it isn't listed.
  const prompt = prompts.find((p) => p.name === name && promptAllowed(p, scope));
  if (!prompt) return failure(id, JSON_RPC.invalidParams, `Unknown prompt: ${name}`);

  const parsed = prompt.args.safeParse(args);
  if (!parsed.success) {
    return failure(id, JSON_RPC.invalidParams, "The prompt's arguments are invalid", {
      issues: issuesOf(parsed.error.issues),
    });
  }
  return result(id, {
    description: prompt.description,
    messages: [{ role: "user", content: { type: "text", text: prompt.render(parsed.data) } }],
  });
};

/**
 * Answer one JSON-RPC message (already parsed from the body) for a verified
 * connection. Throws only what the tools throw (a server fault), which the
 * HTTP layer logs and answers as a 500.
 */
export const handleMcp = async (
  message: unknown,
  connection: McpConnection,
  registry: readonly Tool[],
  prompts: readonly Prompt[] = CONNECTOR_PROMPTS,
): Promise<McpReply> => {
  // JSON-RPC batches went in MCP 2025-06-18; we answer one message per POST.
  if (Array.isArray(message))
    return failure(null, JSON_RPC.invalidRequest, "Batches aren't supported: send one message per request");
  if (!isObject(message) || message.jsonrpc !== "2.0") {
    return failure(
      isObject(message) && isId(message.id) ? message.id : null,
      JSON_RPC.invalidRequest,
      "Not a JSON-RPC 2.0 message",
    );
  }

  const hasId = "id" in message;
  // A response (to a request we never send) or a notification: nothing to answer.
  if (!("method" in message))
    return hasId ? { kind: "accepted" } : failure(null, JSON_RPC.invalidRequest, "No method");
  const { method } = message;
  if (typeof method !== "string") return failure(null, JSON_RPC.invalidRequest, "method must be a string");
  if (!hasId) return { kind: "accepted" };
  if (!isId(message.id)) return failure(null, JSON_RPC.invalidRequest, "id must be a string or a number");
  const { id } = message;

  const params = message.params ?? {};
  if (!isObject(params)) return failure(id, JSON_RPC.invalidParams, "params must be an object");

  switch (method) {
    case "initialize":
      return initialize(id, params);
    case "ping":
      return result(id, {});
    case "tools/list": {
      const scope = unionScope(connection);
      return result(id, {
        tools: registry
          .filter((tool) => toolAllowed(tool, scope))
          .map((tool) => (tool.acrossGroups ? describeTool(tool) : withGroupArgument(describeTool(tool)))),
      });
    }
    case "tools/call":
      return callTool(id, params, connection, registry);
    case "prompts/list": {
      const scope = unionScope(connection);
      return result(id, {
        prompts: prompts.filter((prompt) => promptAllowed(prompt, scope)).map(describePrompt),
      });
    }
    case "prompts/get":
      return getPrompt(id, params, unionScope(connection), prompts);
    default:
      return failure(id, JSON_RPC.methodNotFound, `Method not found: ${method}`);
  }
};
