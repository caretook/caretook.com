import type { AppEndpoint } from "./endpoints";

import { validateAppToken } from "@caretook/auth";
import { careGroupService, newError } from "@caretook/data";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createGroup, ok } from "../../../../data/test/fixtures";
import { createRateLimiter } from "../../rateLimit";
import { connectAssistant, TEST_ORIGIN } from "../../connectors/testing";
import { appSignIn, registerApp, signedIn, type Person, type TestApp } from "../testing";
import { APP_ENDPOINTS, defineEndpoint } from "./endpoints";
import { createAppApiHandler } from "./http";
import { APP_API_IP_LIMIT, APP_API_RATE_LIMIT } from "./limits";

// The apps' API door (/api/v1): who a call acts for (`me`), what refuses it
// and how (401, 403, 404, 405, 400, 429, 500), and the description. Test-only
// rows stand in for calls later tables add: one needing `app_groups`, one
// with a body, one that throws and one returning an error the API doesn't map.

const GROUP_ID = "8f6d2a52-3b0c-4d4e-9a51-1f2e3d4c5b6a";

const TEST_ROWS: AppEndpoint[] = [
  defineEndpoint({
    id: "testGroup",
    method: "GET",
    path: "/test/groups/{groupId}",
    summary: "A row that needs the scope",
    access: "app_groups",
    output: z.object({ id: z.string() }),
    status: 200,
    handler: (_input, { params }) => Promise.resolve({ id: params.groupId!, secret: "dropped" }),
  }),
  defineEndpoint({
    id: "testCreate",
    method: "POST",
    path: "/test/groups",
    summary: "A row with a body",
    access: "app_groups",
    input: z.object({ recipient: z.object({ name: z.string().min(1) }) }),
    output: z.object({ name: z.string() }),
    status: 201,
    handler: (input) => Promise.resolve({ name: input.recipient.name }),
  }),
  defineEndpoint({
    id: "testThrows",
    method: "GET",
    path: "/test/throws",
    summary: "A fault",
    access: "token",
    output: z.object({}),
    status: 200,
    handler: () => Promise.reject(new Error("db password is hunter2")),
  }),
  defineEndpoint({
    id: "testUnmapped",
    method: "GET",
    path: "/test/unmapped",
    summary: "An error the API doesn't map",
    access: "token",
    output: z.object({}),
    status: 200,
    handler: () => Promise.resolve(newError({ code: "registeredAppService:query" })),
  }),
];

const ENDPOINTS = [...APP_ENDPOINTS, ...TEST_ROWS];

/** Every answer the tests saw, for the headers no answer may carry. */
const seen: Response[] = [];

type Handler = ReturnType<typeof createAppApiHandler>;

const makeHandler = (limit = 10_000) =>
  createAppApiHandler({
    validate: validateAppToken(),
    origin: TEST_ORIGIN,
    endpoints: ENDPOINTS,
    limiter: createRateLimiter({ limit, windowMs: 60_000 }),
    ipLimiter: createRateLimiter({ limit: 10_000, windowMs: 60_000 }),
  });

const call = async (
  handler: Handler,
  path: string,
  {
    token,
    method = "GET",
    body,
    ip = "203.0.113.9",
  }: { token?: string; method?: string; body?: string; ip?: string } = {},
) => {
  const res = await handler(
    new Request(`${TEST_ORIGIN}/api/v1${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body,
    }),
    { clientIp: ip },
  );
  seen.push(res.clone());
  return res;
};

const errorOf = async (res: Response) => ((await res.json()) as { error: Record<string, unknown> }).error;

const subOf = (idToken: string) =>
  (JSON.parse(Buffer.from(idToken.split(".")[1]!, "base64url").toString()) as { sub: string }).sub;

describe("the apps' API door", () => {
  let handler: Handler;
  let app: TestApp;
  let person: Person;
  let token: string;
  let idToken: string;

  beforeAll(async () => {
    handler = makeHandler();
    const admin = await signedIn("api-door-admin", "admin");
    app = await registerApp(admin);
    person = await signedIn("api-door-person");
    const tokens = await appSignIn(app, person);
    token = tokens.access_token;
    idToken = tokens.id_token!;
  });

  it("answers me with the four fields, its id the ID token's sub", async () => {
    const res = await call(handler, "/me", { token });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const me = (await res.json()) as Record<string, unknown>;
    expect(me).toEqual({
      id: person.user.id,
      name: person.user.name,
      email: person.user.email,
      picture: null,
    });
    expect(me.id).toBe(subOf(idToken));
  });

  it("refuses no token, a bad one and an assistant's with a 401 and a Bearer challenge", async () => {
    const { group } = await createGroup(person);
    ok(
      await careGroupService.update(person.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    const assistant = await connectAssistant({ email: person.user.email, groupId: group.id, scope: "read" });
    for (const bad of [undefined, "not-a-token", assistant.tokens.access_token]) {
      const res = await call(handler, "/me", { token: bad });
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toMatch(/^Bearer /);
      expect((await errorOf(res)).code).toBe("unauthorized");
    }
  });

  it("lets a token without app_groups read me, and refuses it a call needing the scope", async () => {
    const narrow = (await appSignIn(app, person, { scope: "openid profile email offline_access" }))
      .access_token;
    expect((await call(handler, "/me", { token: narrow })).status).toBe(200);
    const refused = await call(handler, `/test/groups/${GROUP_ID}`, { token: narrow });
    expect(refused.status).toBe(403);
    expect((await errorOf(refused)).code).toBe("insufficientScope");
    expect(refused.headers.get("www-authenticate")).toContain('error="insufficient_scope"');

    const allowed = await call(handler, `/test/groups/${GROUP_ID}`, { token });
    expect(allowed.status).toBe(200);
    // Only the output schema's fields leave.
    expect(await allowed.json()).toEqual({ id: GROUP_ID });
  });

  it("answers an unknown path 404, a wrong method 405 with Allow, and a path id that isn't a UUID 404", async () => {
    expect((await call(handler, "/nothing", { token })).status).toBe(404);
    expect((await call(handler, "/me/more", { token })).status).toBe(404);
    const wrong = await call(handler, "/me", { token, method: "DELETE" });
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get("allow")).toBe("GET");
    expect((await call(handler, "/test/groups/not-a-uuid", { token })).status).toBe(404);
  });

  it("answers bad JSON and bad input 400, naming the field", async () => {
    const badJson = await call(handler, "/test/groups", { token, method: "POST", body: "{nope" });
    expect(badJson.status).toBe(400);
    expect(await errorOf(badJson)).toMatchObject({ code: "badRequest", field: "body" });

    const badInput = await call(handler, "/test/groups", {
      token,
      method: "POST",
      body: JSON.stringify({ recipient: { name: "" } }),
    });
    expect(badInput.status).toBe(400);
    expect(await errorOf(badInput)).toMatchObject({ code: "badRequest", field: "recipient.name" });

    const good = await call(handler, "/test/groups", {
      token,
      method: "POST",
      body: JSON.stringify({ recipient: { name: "Ada" } }),
    });
    expect(good.status).toBe(201);
  });

  it("limits each person through an app, not everyone behind the same address", async () => {
    const limited = makeHandler(2);
    const other = await signedIn("api-door-other");
    const otherToken = (await appSignIn(app, other)).access_token;
    expect((await call(limited, "/me", { token })).status).toBe(200);
    expect((await call(limited, "/me", { token })).status).toBe(200);
    const past = await call(limited, "/me", { token });
    expect(past.status).toBe(429);
    expect(past.headers.get("retry-after")).toBe("60");
    expect((await errorOf(past)).code).toBe("tooManyRequests");
    expect((await call(limited, "/me", { token: otherToken })).status).toBe(200);
  });

  it("answers a fault or an unmapped error with a 500 that tells nothing", async () => {
    for (const path of ["/test/throws", "/test/unmapped"]) {
      const res = await call(handler, path, { token });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: { code: "internal", message: "Something went wrong" } });
    }
  });

  it("describes every row of the table, with its schemas, to anyone", async () => {
    const res = await call(handler, "/openapi.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("public");
    const doc = (await res.json()) as {
      openapi: string;
      info: { description: string };
      paths: Record<string, Record<string, Record<string, unknown>>>;
    };
    expect(doc.openapi).toBe("3.1.0");
    // The limits it states are the ones the handler applies.
    for (const { limit } of [APP_API_RATE_LIMIT, APP_API_IP_LIMIT]) {
      expect(doc.info.description).toContain(`${limit.toLocaleString("en-US")} calls a minute`);
    }
    for (const endpoint of ENDPOINTS) {
      const operation = doc.paths[endpoint.path]?.[endpoint.method.toLowerCase()];
      expect(operation?.operationId).toBe(endpoint.id);
    }
    const create = doc.paths["/test/groups"]!.post!;
    expect(create.requestBody).toMatchObject({
      content: {
        "application/json": {
          schema: { properties: { recipient: { properties: { name: { type: "string" } } } } },
        },
      },
    });
    expect(doc.paths["/me"]!.get!.responses).toMatchObject({
      200: { content: { "application/json": { schema: { required: ["id", "name", "email", "picture"] } } } },
    });
  });

  it("sets no cookie and no CORS header on any answer", () => {
    expect(seen.length).toBeGreaterThan(10);
    for (const res of seen) {
      expect(res.headers.get("set-cookie")).toBeNull();
      const cors: string[] = [];
      res.headers.forEach((_value, name) => {
        if (name.startsWith("access-control-")) cors.push(name);
      });
      expect(cors).toEqual([]);
    }
  });
});
