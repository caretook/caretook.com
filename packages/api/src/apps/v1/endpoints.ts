import type { AppCaller, AppError } from "@caretook/data";

import { APP_API_SCOPE } from "@caretook/auth";
import { isError, newError, userService } from "@caretook/data";
import { z } from "zod";
import { APP_API_IP_LIMIT, APP_API_RATE_LIMIT, perMinute } from "./limits";

// The apps' API (v1), as one table: each row's method, path, the access it
// needs, its input and output as Zod schemas, its success status and its
// handler. The handler (http.ts) routes and checks by it, and
// `openApiDocument` describes it, so the two can't drift. Within v1 a
// change only adds (a field, a call); a breaking one is v2, beside it.

/** The API's version prefix, under our origin. */
export const APP_API_BASE = "/api/v1";

/**
 * What a call needs: `public`, nothing (the description); `token`, any valid
 * app token for the API; `app_groups`, a token holding that scope.
 */
export type AppEndpointAccess = "public" | "token" | typeof APP_API_SCOPE;

/** What a handler gets: the caller (null only for `public` rows), the path's ids, the table served, our origin. */
export type AppCallContext = {
  caller: AppCaller | null;
  params: Readonly<Record<string, string>>;
  endpoints: readonly AppEndpoint[];
  origin: string;
};

/** One row of the table. Path ids are written `{name}` and are always UUIDs. */
export type AppEndpoint<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> = {
  /** A stable name: the OpenAPI `operationId`, and the endpoint in logs. */
  id: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  summary: string;
  description?: string;
  access: AppEndpointAccess;
  /** The JSON body's schema; none: the body is ignored. */
  input?: I;
  /** The answer's schema (unknown fields are dropped); null with a 204. */
  output: O | null;
  status: 200 | 201 | 204;
  /** `Cache-Control` on a success; else `no-store`. */
  cacheControl?: string;
  handler: (input: z.output<I>, ctx: AppCallContext) => Promise<z.input<O> | AppError | null>;
};

/** Keeps a row's input and output types through to its handler. */
export const defineEndpoint = <I extends z.ZodType = z.ZodUndefined, O extends z.ZodType = z.ZodType>(
  endpoint: AppEndpoint<I, O>,
) => endpoint as unknown as AppEndpoint;

/** The caller of a row that needs a token (the handler never runs one without it). */
export const callerOf = (ctx: AppCallContext) => {
  if (!ctx.caller) throw new Error("app API: a token row ran without a caller");
  return ctx.caller;
};

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

/** Every failure's body. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string().describe("Stable and the API's own; new codes may be added within v1."),
    message: z.string().describe("For developers, in English; never shown to people as is."),
    field: z.string().optional().describe("With a 400: the input field that's wrong (dotted path)."),
  }),
});

const meSchema = z.object({
  id: z.string().describe("The person's id: the same among a group's members and as the ID token's `sub`."),
  name: z.string().nullable().describe("The name on the account; null when it has none."),
  email: z.string(),
  picture: z.string().nullable().describe("The profile picture's URL; null when the account has none."),
});

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

export const APP_ENDPOINTS: readonly AppEndpoint[] = [
  defineEndpoint({
    id: "getOpenApi",
    method: "GET",
    path: "/openapi.json",
    summary: "This description (OpenAPI 3.1)",
    access: "public",
    output: z.record(z.string(), z.unknown()),
    status: 200,
    cacheControl: "public, max-age=300",
    handler: (_input, { endpoints, origin }) => Promise.resolve(openApiDocument(endpoints, origin)),
  }),
  defineEndpoint({
    id: "getMe",
    method: "GET",
    path: "/me",
    summary: "The person the token is for",
    access: "token",
    output: meSchema,
    status: 200,
    handler: async (_input, ctx) => {
      const { authUser } = callerOf(ctx);
      const user = await userService.getWholeById({ authUser }, authUser.id);
      if (isError(user)) return user;
      // Deleted since the token was checked: the token no longer works.
      if (!user) return newError({ code: "appCallerService:invalidToken" });
      return { id: user.id, name: user.name, email: user.email, picture: user.image || null };
    },
  }),
];

// ---------------------------------------------------------------------------
// The description
// ---------------------------------------------------------------------------

/** The `{name}`s in a path. */
export const pathParams = (path: string) => [...path.matchAll(/\{([A-Za-z]+)\}/g)].map((m) => m[1]!);

const jsonSchema = (schema: z.ZodType, io: "input" | "output") => {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
    target: "draft-2020-12",
  });
  return rest;
};

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
});

const SECURITY_SCHEME = "caretook";

const DESCRIPTION = [
  "Caretook's API for registered apps, called server to server with a person's access token:",
  "`Authorization: Bearer <access token>`, JSON both ways, no cookies, no CORS.",
  "",
  `Tokens come from Caretook's sign-in (OpenID Connect, authorization code with PKCE). Ask for the resource \`<origin>${APP_API_BASE}\`, the scope \`${APP_API_SCOPE}\` for calls that need it, and \`offline_access\` for a refresh token (refresh tokens rotate). An ended token is a 401: refresh once, then send the person to sign in again.`,
  "",
  "Within v1 changes only add: new fields and calls. Ignore what you don't know.",
  "",
  `Limits: ${perMinute(APP_API_RATE_LIMIT)} per person and app, ${perMinute(APP_API_IP_LIMIT)} per address. Past one, a 429 with \`Retry-After\`.`,
].join("\n");

/** The OpenAPI 3.1 description of `endpoints`, served from `origin`. */
export const openApiDocument = (endpoints: readonly AppEndpoint[], origin: string) => {
  const base = origin.replace(/\/$/, "");
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of endpoints) {
    const params = pathParams(endpoint.path);
    const needsToken = endpoint.access !== "public";
    const responses: Record<string, unknown> = {
      [endpoint.status]: endpoint.output
        ? {
            description: endpoint.summary,
            content: { "application/json": { schema: jsonSchema(endpoint.output, "output") } },
          }
        : { description: endpoint.summary },
    };
    if (endpoint.input) responses[400] = errorResponse("Bad input: `field` names it");
    if (needsToken) {
      responses[401] = errorResponse("No token, or one that's invalid, expired or revoked");
      responses[429] = errorResponse("Past a limit: wait `Retry-After` seconds");
    }
    if (endpoint.access === APP_API_SCOPE) {
      responses[403] = errorResponse(
        `The token lacks the \`${APP_API_SCOPE}\` scope, or the call isn't allowed`,
      );
    }
    if (params.length) responses[404] = errorResponse("Unknown, or out of the caller's reach");
    responses[500] = errorResponse("Something went wrong on our side");

    paths[endpoint.path] ??= {};
    paths[endpoint.path]![endpoint.method.toLowerCase()] = {
      operationId: endpoint.id,
      summary: endpoint.summary,
      ...(endpoint.description ? { description: endpoint.description } : {}),
      security: needsToken
        ? [{ [SECURITY_SCHEME]: endpoint.access === APP_API_SCOPE ? [APP_API_SCOPE] : [] }]
        : [],
      ...(params.length
        ? {
            parameters: params.map((name) => ({
              name,
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            })),
          }
        : {}),
      ...(endpoint.input
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: jsonSchema(endpoint.input, "input") } },
            },
          }
        : {}),
      responses,
    };
  }

  return {
    openapi: "3.1.0",
    info: { title: "Caretook API", version: "1", description: DESCRIPTION },
    servers: [{ url: `${base}${APP_API_BASE}` }],
    paths,
    components: {
      schemas: { Error: jsonSchema(apiErrorSchema, "output") },
      securitySchemes: {
        [SECURITY_SCHEME]: {
          type: "oauth2",
          description: `Caretook's sign-in. Name the resource \`${base}${APP_API_BASE}\` in the authorization and token requests.`,
          flows: {
            authorizationCode: {
              authorizationUrl: `${base}/api/auth/oauth2/authorize`,
              tokenUrl: `${base}/api/auth/oauth2/token`,
              refreshUrl: `${base}/api/auth/oauth2/token`,
              scopes: {
                openid: "Sign-in (OpenID Connect)",
                profile: "The person's name and picture",
                email: "The person's email address",
                [APP_API_SCOPE]: "The person's care groups as the app sees them",
                offline_access: "A refresh token",
              },
            },
          },
        },
      },
    },
  };
};
