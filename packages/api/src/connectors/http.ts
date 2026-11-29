import type { ValidateToken } from "@caretook/data";
import type { RateLimiter } from "../rateLimit";
import type { Prompt } from "./prompts";
import type { Tool } from "./registry";

import { clientIpKey, CONNECTOR_IP_LIMIT } from "@caretook/auth";
import { connectorGrantService, isError, logError } from "@caretook/data";
import { OAUTH_SCOPES } from "@caretook/data/schema";
import { createRateLimiter, defaultStore } from "../rateLimit";
import { CONNECTOR_PROMPTS } from "./prompts";
import { handleMcp, JSON_RPC } from "./protocol";
import { CONNECTOR_TOOLS } from "./tools";

// The /mcp endpoint over HTTP (MCP's Streamable HTTP, stateless): POST one
// JSON-RPC message, get one JSON answer. GET is 405 (no SSE streams), and
// there's no CORS: assistants call it server to server.
//
//   - No bearer token, or one that no longer reaches the group, is a 401
//     with the RFC 9728 `resource_metadata` pointer, so the client starts
//     the OAuth flow (or reconnects).
//   - A call to a write tool on a read-only connection is a 403
//     `insufficient_scope`, unless the group's owner set read only: then
//     it's an `mcp:groupReadOnly` tool result (re-authorizing can't help).
//   - Per client IP (`clientIpKey`, CONNECTOR_IP_LIMIT) before the token is
//     looked at, so no one causes database work past it; then 60 calls a
//     minute per connection, the member and the client over all its care
//     groups (a looping assistant can't hammer the database). Past either,
//     429 with Retry-After. In production a request without a client IP is
//     a 400 (logged).
//   - A tool call stamps `last_used_at` on the grant of the group it named
//     (the protocol's `usedGrantId`); a refused or limited call stamps none.
//   - Logs follow the api rules: codes, the tool (`procedure`) and the
//     actor, never arguments or results.

/** Calls a connection may make in a minute. */
export const MCP_RATE_LIMIT = 60;
const MINUTE_MS = 60_000;

export type McpHandlerOptions = {
  /** Where the protected-resource metadata is (`${APP_URL}/.well-known/oauth-protected-resource/mcp`). */
  resourceMetadataUrl: string;
  /** Validates an access token through the OAuth plugin (`validateConnectorToken()`). */
  validate: ValidateToken;
  /** Origins a browser may call from (an Origin header from anywhere else is refused). */
  allowedOrigins?: readonly string[];
  /** Per connection (the member and the client). */
  limiter?: RateLimiter;
  /** Per client IP, before the token is verified. */
  ipLimiter?: RateLimiter;
  tools?: readonly Tool[];
  prompts?: readonly Prompt[];
  now?: () => Date;
  /** Our public origin, for links in tool answers: the resource metadata's, unless given. */
  appOrigin?: string;
};

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

const rpcError = (code: number, message: string) => ({ jsonrpc: "2.0", id: null, error: { code, message } });

/** The bearer token in `Authorization`, if there's exactly one. */
const bearerToken = (request: Request) => {
  const match = /^Bearer\s+([^\s,]+)\s*$/i.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
};

/** The tool a message calls, for logs (a plain name only). */
const toolNameOf = (message: unknown) => {
  const name = (message as { params?: { name?: unknown } } | null)?.params?.name;
  return typeof name === "string" && /^[a-z_]{1,64}$/.test(name) ? `mcp.${name}` : "mcp";
};

export const createMcpHandler = ({
  resourceMetadataUrl,
  validate,
  allowedOrigins = [],
  limiter = createRateLimiter({
    limit: MCP_RATE_LIMIT,
    windowMs: MINUTE_MS,
    store: defaultStore("connector"),
  }),
  ipLimiter = createRateLimiter({ ...CONNECTOR_IP_LIMIT, store: defaultStore("connector-ip") }),
  tools = CONNECTOR_TOOLS,
  prompts = CONNECTOR_PROMPTS,
  now = () => new Date(),
  appOrigin = new URL(resourceMetadataUrl).origin,
}: McpHandlerOptions) => {
  const challenge = (extra = "") =>
    `Bearer ${extra}resource_metadata="${resourceMetadataUrl}", scope="${OAUTH_SCOPES.join(" ")}"`;
  const unauthorized = (invalid: boolean) =>
    json(rpcError(JSON_RPC.invalidRequest, "Unauthorized"), 401, {
      "www-authenticate": challenge(invalid ? 'error="invalid_token", ' : ""),
    });

  const tooMany = () =>
    json(rpcError(JSON_RPC.invalidRequest, "Too many requests: wait a minute"), 429, {
      "retry-after": "60",
    });

  /** `clientIp` is the caller's address as the mount point trusts it (only for the limit; never stored). */
  return async (request: Request, { clientIp }: { clientIp?: string | null } = {}): Promise<Response> => {
    if (request.method !== "POST") {
      return json(rpcError(JSON_RPC.invalidRequest, "Method not allowed: POST one JSON-RPC message"), 405, {
        allow: "POST",
      });
    }
    const origin = request.headers.get("origin");
    if (origin && !allowedOrigins.includes(origin))
      return json(rpcError(JSON_RPC.invalidRequest, "Forbidden"), 403);

    const ipKey = clientIpKey(clientIp, "mcp");
    if (ipKey === null) return json(rpcError(JSON_RPC.invalidRequest, "Bad request"), 400);
    if (!(await ipLimiter.hit(ipKey))) return tooMany();

    const token = bearerToken(request);
    if (!token) return unauthorized(false);

    const verified = await connectorGrantService.verify(token, validate);
    if (isError(verified)) {
      if (verified.code === "connectorGrantService:invalidToken") return unauthorized(true);
      logError("mcp: verify failed", verified, { procedure: "mcp" });
      return json(rpcError(JSON_RPC.internalError, "Something went wrong"), 500);
    }
    const fields = { actorId: verified.authUser.id };
    if (!(await limiter.hit(verified.connectionKey))) return tooMany();

    let message: unknown;
    try {
      message = await request.json();
    } catch {
      return json(rpcError(JSON_RPC.parseError, "Parse error: the body must be one JSON-RPC message"), 400);
    }

    try {
      const connection = {
        authUser: verified.authUser,
        clientName: verified.clientName,
        groups: verified.groups,
        now: now(),
        origin: appOrigin,
      };
      const reply = await handleMcp(message, connection, tools, prompts);
      if (reply.kind === "response" && reply.usedGrantId) {
        // The call has run (a write may be saved), so a failed stamp is logged, never answered as a fault.
        const touched = await connectorGrantService.touchGrant(reply.usedGrantId);
        if (touched) logError("mcp: touch failed", touched, { procedure: toolNameOf(message), ...fields });
      }
      if (reply.kind === "accepted") return new Response(null, { status: 202 });
      if (reply.kind === "insufficientScope") {
        return json(reply.body, 403, { "www-authenticate": challenge('error="insufficient_scope", ') });
      }
      return json(reply.body, 200);
    } catch (error) {
      logError("mcp: tool failed", error, { procedure: toolNameOf(message), ...fields });
      const id = (message as { id?: unknown } | null)?.id;
      return json(
        {
          jsonrpc: "2.0",
          id: typeof id === "string" || typeof id === "number" ? id : null,
          error: { code: JSON_RPC.internalError, message: "Something went wrong" },
        },
        500,
      );
    }
  };
};
