import type { AuthUser } from "@caretook/data";
import type { RateLimiter } from "../rateLimit";
import type { Tool } from "./registry";
import type { Tokens } from "./testing";

import {
  accountAdminService,
  careGroupService,
  getDb,
  noteDocumentService,
  recordTagService,
  tagService,
  timelineEntrySchema,
  timelineEntryService,
  verificationSchema,
} from "@caretook/data";
import { createAuth, createAuthLimits, getAuth, validateConnectorToken } from "@caretook/auth";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createGroup, createUser, newYDoc, ok, typeParagraph } from "../../../data/test/fixtures";
import { createRateLimiter } from "../rateLimit";
import { MCP_RATE_LIMIT } from "./http";
import { defineTool, WRITE_ANNOTATIONS } from "./registry";
import {
  authForm,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  registerRequest,
  rpc,
  signInCookies,
  TEST_ORIGIN,
  toolRequest,
  toolResultOf,
} from "./testing";
import { CONNECTOR_TOOLS } from "./tools";

// /mcp through its HTTP handler, with tokens from the real OAuth dance.
// Each test makes its own members, group and connection. All data is
// fictional.

/** A stand-in write tool: real ones come with the write slice. */
const addThing = defineTool({
  name: "add_thing",
  title: "Add a thing",
  description: "A stand-in write tool for the scope checks.",
  scope: "readWrite",
  input: z.object({}),
  annotations: WRITE_ANNOTATIONS,
  handler: () => Promise.resolve({ text: "Added", structured: {} }),
});
const TOOLS: Tool[] = [...CONNECTOR_TOOLS, addThing];

const handlerWith = (limit = 60) =>
  mcpHandler({ limiter: createRateLimiter({ limit, windowMs: 60_000 }), tools: TOOLS });

const addNote = async (ctx: { authUser: AuthUser }, groupId: string, text: string, occurredAt: string) => {
  const entry = ok(
    await timelineEntryService.create(ctx, {
      groupId,
      kind: "note",
      title: "Visit",
      occurredAt,
      timeZone: "America/Los_Angeles",
    }),
  )!;
  ok(await noteDocumentService.create(ctx, { id: entry.id, groupId }));
  ok(
    await noteDocumentService.appendUpdate(ctx, {
      id: randomUUID(),
      groupId,
      documentId: entry.id,
      data: typeParagraph(newYDoc(), text),
    }),
  );
  ok(await noteDocumentService.compact(entry.id));
  return entry;
};

const addSymptom = (ctx: { authUser: AuthUser }, groupId: string, occurredAt: string, name = "Cough") =>
  timelineEntryService.create(ctx, {
    groupId,
    kind: "symptom",
    occurredAt,
    timeZone: "America/Los_Angeles",
    details: { name, severity: 2 },
  });

type Who = "owner" | "caretaker" | "viewer";

/**
 * A group with Assistants on: an owner, a caretaker and a viewer. `signIn`
 * names who can sign in (each is a password hash, slow under load).
 */
const world = async ({ signIn = ["owner", "caretaker", "viewer"] }: { signIn?: Who[] } = {}) => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const viewer = await createUser("viewer");
  const members = { owner, caretaker, viewer };
  for (const who of signIn) await enablePasswordSignIn(members[who].user.id);
  const { group } = await createGroup(owner, [
    { user: caretaker.user, role: "caretaker" },
    { user: viewer.user, role: "viewer" },
  ]);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  return { owner, caretaker, viewer, group };
};

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

describe("/mcp", () => {
  it("answers no token, or a bad one, with 401 and the resource metadata pointer", async () => {
    const handler = handlerWith();
    const none = await mcpPost(handler, null, rpc("ping"));
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="group:read group:write offline_access"`,
    );
    const bad = await mcpPost(handler, "not-a-real-token", rpc("ping"));
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toMatch(/^Bearer error="invalid_token", resource_metadata="/);
  });

  it("answers GET with 405 (no SSE stream) and refuses a browser on another origin", async () => {
    const handler = handlerWith();
    const get = await handler(new Request(`${TEST_ORIGIN}/mcp`));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    const w = await world();
    const { tokens } = await connectAssistant({ email: w.owner.user.email, groupId: w.group.id });
    const res = await handler(
      new Request(`${TEST_ORIGIN}/mcp`, {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.access_token}`, origin: "https://evil.example.com" },
        body: JSON.stringify(rpc("ping")),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("initializes, takes notifications and lists tools by scope", async () => {
    const handler = handlerWith();
    const w = await world();
    const writer = await connectAssistant({ email: w.caretaker.user.email, groupId: w.group.id });
    const reader = await connectAssistant({ email: w.viewer.user.email, groupId: w.group.id, scope: "read" });

    const init = (await (
      await mcpPost(
        handler,
        writer.tokens.access_token,
        rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {} }),
      )
    ).json()) as { result: { protocolVersion: string } };
    expect(init.result.protocolVersion).toBe("2025-06-18");
    const notified = await mcpPost(handler, writer.tokens.access_token, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(notified.status).toBe(202);

    const names = async (token: string) =>
      (
        (await (await mcpPost(handler, token, rpc("tools/list"))).json()) as {
          result: { tools: { name: string }[] };
        }
      ).result.tools.map((t) => t.name);
    // Every tool for a writer; the reads only for a reader.
    expect(await names(writer.tokens.access_token)).toEqual(TOOLS.map((t) => t.name));
    expect(await names(reader.tokens.access_token)).toEqual(
      TOOLS.filter((t) => t.scope === "read").map((t) => t.name),
    );
    expect(await names(reader.tokens.access_token)).toEqual(
      expect.arrayContaining(["group_overview", "list_timeline"]),
    );
    // The plan ahead right after today's doses, for both grants.
    // The past days right after the plan ahead.
    for (const listed of [await names(writer.tokens.access_token), await names(reader.tokens.access_token)]) {
      expect(listed[listed.indexOf("todays_doses") + 1]).toBe("dose_schedule");
      expect(listed[listed.indexOf("dose_schedule") + 1]).toBe("past_doses");
    }
    // add_provider at the end of the writes, for a writer only.
    const written = await names(writer.tokens.access_token);
    expect(written[written.indexOf("resolve_condition") + 1]).toBe("add_provider");
    expect(await names(reader.tokens.access_token)).not.toContain("add_provider");
    // add_medication right after it, for a writer only.
    expect(written[written.indexOf("add_provider") + 1]).toBe("add_medication");
    expect(await names(reader.tokens.access_token)).not.toContain("add_medication");
    // log_past_doses right after give_pass, for a writer only.
    expect(written[written.indexOf("give_pass") + 1]).toBe("log_past_doses");
    expect(await names(reader.tokens.access_token)).not.toContain("log_past_doses");

    const refused = await mcpPost(handler, reader.tokens.access_token, toolRequest("add_thing"));
    expect(refused.status).toBe(403);
    expect(refused.headers.get("www-authenticate")).toMatch(/^Bearer error="insufficient_scope", /);
    expect(
      (await toolResultOf(await mcpPost(handler, writer.tokens.access_token, toolRequest("add_thing"))))
        .content[0]?.text,
    ).toBe("Added");
  });

  it("advertises prompts, lists them by scope and gets one with its arguments", async () => {
    const handler = handlerWith();
    const w = await world();
    const writer = await connectAssistant({ email: w.caretaker.user.email, groupId: w.group.id });
    const reader = await connectAssistant({ email: w.viewer.user.email, groupId: w.group.id, scope: "read" });

    const init = (await (
      await mcpPost(handler, reader.tokens.access_token, rpc("initialize", { protocolVersion: "2025-11-25" }))
    ).json()) as { result: { capabilities: Record<string, unknown> } };
    expect(init.result.capabilities.prompts).toEqual({ listChanged: false });

    const names = async (token: string) =>
      (
        (await (await mcpPost(handler, token, rpc("prompts/list"))).json()) as {
          result: { prompts: { name: string }[] };
        }
      ).result.prompts.map((p) => p.name);
    expect(await names(writer.tokens.access_token)).toEqual([
      "catch_me_up",
      "prepare_for_event",
      "weekly_summary",
      "log_what_happened",
    ]);
    expect(await names(reader.tokens.access_token)).toEqual([
      "catch_me_up",
      "prepare_for_event",
      "weekly_summary",
    ]);
    // Event everywhere (B-583): the old name has no alias.
    expect(await names(writer.tokens.access_token)).not.toContain("prepare_for_appointment");
    const old = (await (
      await mcpPost(
        handler,
        writer.tokens.access_token,
        rpc("prompts/get", { name: "prepare_for_appointment" }),
      )
    ).json()) as { error?: { code: number } };
    expect(old.error).toBeDefined();

    const got = await mcpPost(
      handler,
      writer.tokens.access_token,
      rpc("prompts/get", { name: "log_what_happened", arguments: { account: "Walked to the mailbox." } }),
    );
    expect(got.status).toBe(200);
    const body = (await got.json()) as {
      result: { messages: { role: string; content: { text: string } }[] };
    };
    expect(body.result.messages[0]?.role).toBe("user");
    expect(body.result.messages[0]?.content.text).toContain("Walked to the mailbox.");

    const missing = (await (
      await mcpPost(handler, writer.tokens.access_token, rpc("prompts/get", { name: "log_what_happened" }))
    ).json()) as { error: { code: number } };
    expect(missing.error.code).toBe(-32602);
    const readerLog = (await (
      await mcpPost(
        handler,
        reader.tokens.access_token,
        rpc("prompts/get", { name: "log_what_happened", arguments: { account: "Slept well." } }),
      )
    ).json()) as { error: { code: number } };
    expect(readerLog.error.code).toBe(-32602);
  });

  it("group_overview: the group, recipient, zone, the member's scope and members' names and roles", async () => {
    const handler = handlerWith();
    const w = await world();
    const { tokens } = await connectAssistant({
      email: w.viewer.user.email,
      groupId: w.group.id,
      scope: "read",
    });
    const result = await toolResultOf(
      await mcpPost(handler, tokens.access_token, toolRequest("group_overview")),
    );
    expect(result.structuredContent).toEqual({
      group: { id: w.group.id, name: "Test Family" },
      recipient: { preferredName: "Edith Example" },
      timeZone: "America/Los_Angeles",
      you: { role: "viewer", canAddEntries: false, groupReadOnly: false },
      units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
      members: [
        { id: w.owner.user.id, name: "owner", role: "owner" },
        { id: w.caretaker.user.id, name: "caretaker", role: "caretaker" },
        { id: w.viewer.user.id, name: "viewer", role: "viewer" },
      ],
    });
    expect(result.content[0]?.text).toMatch(/Time zone: America\/Los_Angeles/);
  });

  it("group_overview: the text says the group's id and each member's, after their names", async () => {
    const handler = handlerWith();
    const w = await world();
    const { tokens } = await connectAssistant({
      email: w.viewer.user.email,
      groupId: w.group.id,
      scope: "read",
    });
    const text = (
      await toolResultOf(await mcpPost(handler, tokens.access_token, toolRequest("group_overview")))
    ).content[0]?.text;
    const lines = text?.split("\n") ?? [];
    expect(lines[0]).toBe(
      `Test Family for Edith Example (id ${w.group.id}). Time zone: America/Los_Angeles.`,
    );
    expect(lines.find((l) => l.startsWith("Members: "))).toBe(
      `Members: owner (owner) (id ${w.owner.user.id}); caretaker (caretaker) (id ${w.caretaker.user.id}); viewer (viewer) (id ${w.viewer.user.id}).`,
    );
  });

  it("group_overview: the owner's text reads 'an owner'", async () => {
    const handler = handlerWith();
    const w = await world();
    const { tokens } = await connectAssistant({
      email: w.owner.user.email,
      groupId: w.group.id,
      scope: "read",
    });
    const result = await toolResultOf(
      await mcpPost(handler, tokens.access_token, toolRequest("group_overview")),
    );
    expect(result.content[0]?.text).toContain("You are an owner;");
  });

  // Its own timeout (the end of the test): even with its entries made in one
  // insert and one password hash, a sign-in and ten /mcp calls ran past
  // Vitest's 5 s with the machine loaded (B-394; under 1 s otherwise).
  it("list_timeline: the group's entries in the recipient's zone, with note text, paged at 50", async () => {
    const handler = handlerWith();
    const w = await world({ signIn: ["owner"] });
    const { group: other } = await createGroup(w.owner);
    await addNote(w.owner.ctx, w.group.id, "Ate well and walked to the mailbox", "2026-11-10T03:30:00.000Z");
    // Older than the default window (90 days): only an explicit `from` reaches it.
    ok(await addSymptom(w.owner.ctx, w.group.id, "2026-01-05T18:00:00.000Z", "Long ago"));
    ok(await addSymptom(w.owner.ctx, other.id, hoursAgo(1), "Not this group"));
    // 55 of the caretaker's symptoms, to cross the page of 50: one through the
    // service, the rest as copies of its row in one insert (fewer round trips
    // to the shared test Postgres: B-394).
    const symptom = ok(await addSymptom(w.caretaker.ctx, w.group.id, hoursAgo(2)))!;
    await getDb()
      .insert(timelineEntrySchema)
      .values(
        Array.from({ length: 54 }, (_, i) => ({
          id: randomUUID(),
          groupId: symptom.groupId,
          recipientId: symptom.recipientId,
          kind: symptom.kind,
          occurredAt: hoursAgo(i + 3),
          timeZone: symptom.timeZone,
          details: symptom.details,
          createdBy: symptom.createdBy,
          updatedBy: symptom.updatedBy,
        })),
      );

    const { tokens } = await connectAssistant({
      email: w.owner.user.email,
      groupId: w.group.id,
      scope: "read",
    });
    const first = await toolResultOf(
      await mcpPost(handler, tokens.access_token, toolRequest("list_timeline")),
    );
    const page = first.structuredContent as {
      entries: {
        kind: string;
        occurredAt: string;
        text: string | null;
        author: { name: string | null };
        details: unknown;
      }[];
      nextCursor: string | null;
    };
    expect(page.entries).toHaveLength(50);
    expect(page.nextCursor).toBeTruthy();
    expect(page.entries[0]).toMatchObject({
      kind: "symptom",
      author: { name: "caretaker" },
      details: { name: "Cough" },
    });
    expect(page.entries[0]?.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-0[78]:00$/);

    const second = await toolResultOf(
      await mcpPost(handler, tokens.access_token, toolRequest("list_timeline", { cursor: page.nextCursor })),
    );
    const rest = second.structuredContent as typeof page;
    // The other 5 symptoms, then the note (10 days ago, inside the default 90).
    expect(rest.entries.map((e) => e.kind)).toEqual([
      "symptom",
      "symptom",
      "symptom",
      "symptom",
      "symptom",
      "note",
    ]);
    expect(rest.nextCursor).toBeNull();

    // An older range: the note, with its document's text, in Pacific time.
    const notes = await toolResultOf(
      await mcpPost(
        handler,
        tokens.access_token,
        toolRequest("list_timeline", { from: "2026-11-01T00:00:00-08:00", kinds: ["note"] }),
      ),
    );
    expect((notes.structuredContent as typeof page).entries).toEqual([
      expect.objectContaining({
        kind: "note",
        occurredAt: "2026-11-09T19:30:00-08:00",
        text: "Ate well and walked to the mailbox",
      }),
    ]);
    expect(notes.content[0]?.text).toContain("Ate well and walked to the mailbox");

    // By author; and nothing from the other group, ever.
    const byOwner = await toolResultOf(
      await mcpPost(
        handler,
        tokens.access_token,
        toolRequest("list_timeline", { authorId: w.owner.user.id, from: "2026-01-01T00:00:00Z" }),
      ),
    );
    expect((byOwner.structuredContent as typeof page).entries.map((e) => e.kind)).toEqual([
      "note",
      "symptom",
    ]);
    expect(JSON.stringify([first, second])).not.toContain("Long ago");
    expect(JSON.stringify([first, second, notes, byOwner])).not.toContain("Not this group");

    // Bad arguments are the model's to fix.
    const bad = await toolResultOf(
      await mcpPost(handler, tokens.access_token, toolRequest("list_timeline", { limit: 500 })),
    );
    expect(bad).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "mcp:invalidArguments" } },
    });
  }, 20_000);

  it("never returns an email or a phone number", async () => {
    const handler = handlerWith();
    const w = await world();
    const note = await addNote(w.caretaker.ctx, w.group.id, "Called the pharmacy", hoursAgo(3));
    const tag = ok(await tagService.create(w.caretaker.ctx, { groupId: w.group.id, name: "Pharmacy" }))!;
    ok(
      await recordTagService.link(w.caretaker.ctx, { groupId: w.group.id, tagId: tag.id, entryId: note.id }),
    );
    const { tokens } = await connectAssistant({ email: w.caretaker.user.email, groupId: w.group.id });
    const answers = [
      await (await mcpPost(handler, tokens.access_token, toolRequest("group_overview"))).text(),
      await (await mcpPost(handler, tokens.access_token, toolRequest("list_timeline"))).text(),
      await (await mcpPost(handler, tokens.access_token, toolRequest("list_tags"))).text(),
      await (
        await mcpPost(handler, tokens.access_token, toolRequest("tagged_items", { tag: "pharmacy" }))
      ).text(),
    ].join("\n");
    // tools/list names add_provider's phones and address inputs: no fields of data, but no emails either.
    const outputs = [
      answers,
      await (await mcpPost(handler, tokens.access_token, rpc("tools/list"))).text(),
    ].join("\n");
    for (const who of [w.owner, w.caretaker, w.viewer]) expect(outputs).not.toContain(who.user.email);
    expect(answers).not.toMatch(/"(email|phones?|address)"\s*:/i);
    expect(outputs).not.toMatch(/"email"\s*:/i);
    expect(outputs).not.toContain("@example.com");
  });

  it("allows 60 calls a minute per connection, then 429 with Retry-After", async () => {
    // 60 calls through the whole stack (each verifies its token in the
    // database) timed out under load (B-582). The first and the 60th go
    // through /mcp; the 58 between are counted straight into the limiter
    // under the key /mcp used, the connection's. The sliding window itself
    // is rateLimit.int.test.ts's.
    const keys: string[] = [];
    const counting = createRateLimiter({ limit: MCP_RATE_LIMIT, windowMs: 60_000 });
    const limiter: RateLimiter = {
      hit: (key, now, limit) => {
        keys.push(key);
        return counting.hit(key, now, limit);
      },
      reset: counting.reset,
    };
    const handler = mcpHandler({ limiter, tools: TOOLS });
    const w = await world({ signIn: ["owner"] });
    const { tokens } = await connectAssistant({ email: w.owner.user.email, groupId: w.group.id });
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"))).status).toBe(200);
    expect(keys).toHaveLength(1);
    const [key] = keys as [string];
    for (let i = 0; i < MCP_RATE_LIMIT - 2; i++) expect(await counting.hit(key)).toBe(true);
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"))).status).toBe(200);
    const over = await mcpPost(handler, tokens.access_token, rpc("ping"));
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
  });

  it("limits each client IP before the token is verified: past it, 429 with Retry-After", async () => {
    const validate = vi.fn(validateConnectorToken());
    const handler = mcpHandler({
      validate,
      ipLimiter: createRateLimiter({ limit: 1, windowMs: 60_000 }),
      tools: TOOLS,
    });
    const w = await world({ signIn: ["owner"] });
    const { tokens } = await connectAssistant({ email: w.owner.user.email, groupId: w.group.id });
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"), "198.51.100.10")).status).toBe(200);
    expect(validate).toHaveBeenCalledTimes(1);
    const over = await mcpPost(handler, tokens.access_token, rpc("ping"), "198.51.100.10");
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
    expect(validate).toHaveBeenCalledTimes(1);
    // Another address has its own count.
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"), "198.51.100.11")).status).toBe(200);
  });

  describe("in production", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it("refuses a request without a client IP (400, logged) before verifying its token", async () => {
      const validate = vi.fn(validateConnectorToken());
      const handler = mcpHandler({ validate, tools: TOOLS });
      vi.stubEnv("NODE_ENV", "production");
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      expect((await mcpPost(handler, "any-token", rpc("ping"))).status).toBe(400);
      expect(validate).not.toHaveBeenCalled();
      expect(String(logged.mock.calls[0]?.[0])).toMatch(/no client IP.*procedure=mcp/);
    });
  });

  it("limits client registration (/oauth2/register) per client IP: past it, 429 with Retry-After", async () => {
    const auth = createAuth({
      limits: createAuthLimits({ enabled: true, limits: { connectorRegisterIp: 2 } }),
    });
    const ip = `198.51.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
    const register = (from: string) =>
      auth.handler(registerRequest("Test Claude", undefined, { "x-forwarded-for": from }));
    for (let i = 0; i < 2; i++) expect([200, 201]).toContain((await register(ip)).status);
    const over = await register(ip);
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
    expect([200, 201]).toContain((await register(`${ip.split(".").slice(0, 3).join(".")}.0`)).status);
  });

  it("stops working when the owner turns Assistants off", async () => {
    const handler = handlerWith();
    const w = await world();
    const { tokens } = await connectAssistant({ email: w.caretaker.user.email, groupId: w.group.id });
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"))).status).toBe(200);
    ok(
      await careGroupService.update(w.owner.ctx, {
        filter: { id: { type: "eq", value: w.group.id } },
        data: { connectorsEnabled: false },
      }),
    );
    expect((await mcpPost(handler, tokens.access_token, rpc("ping"))).status).toBe(401);
  });
});

// Ending sessions ends the assistants too (B-329): a password reset, "sign
// out everywhere" (Better Auth's own paths, through its after hook) and
// staff's sign-out-all and disable (raw deletes in accountAdminService).
// Signing one device out leaves them.
describe("/mcp after the account's sessions end", () => {
  const connected = async () => {
    const w = await world({ signIn: ["caretaker"] });
    const { clientId, tokens, cookies } = await connectAssistant({
      email: w.caretaker.user.email,
      groupId: w.group.id,
    });
    return { w, clientId, tokens, cookies };
  };

  /** Whether the assistant's access token works at /mcp, and its refresh token at /oauth2/token. */
  const assistantWorks = async ({ clientId, tokens }: { clientId: string; tokens: Tokens }) => {
    const mcp = await mcpPost(handlerWith(), tokens.access_token, rpc("ping"));
    const refreshed = await authForm("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: clientId,
    });
    return { mcp: mcp.status === 200, refresh: refreshed.status === 200 };
  };
  const refused = { mcp: false, refresh: false };

  it("a password reset disconnects it", async () => {
    const c = await connected();
    const token = randomUUID();
    await getDb()
      .insert(verificationSchema)
      .values({
        identifier: `reset-password:${token}`,
        value: c.w.caretaker.user.id,
        expiresAt: new Date(Date.now() + 60_000),
      });
    const res = await getAuth().api.resetPassword({
      body: { token, newPassword: "a brand new passphrase" },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    expect(await assistantWorks(c)).toEqual(refused);
  });

  it("the Devices page's sign out everywhere disconnects it, and signing out everywhere does too", async () => {
    const c = await connected();
    const devices = await signInCookies(c.w.caretaker.user.email);
    const res = await getAuth().api.revokeOtherSessions({ headers: devices, asResponse: true });
    expect(res.status).toBe(200);
    expect(await assistantWorks(c)).toEqual(refused);

    const again = await connected();
    const all = await getAuth().api.revokeSessions({ headers: again.cookies, asResponse: true });
    expect(all.status).toBe(200);
    expect(await assistantWorks(again)).toEqual(refused);
  });

  it("staff signing every session out, or disabling the account, disconnects it", async () => {
    const admin = await createUser("staff", "admin");
    const c = await connected();
    ok(
      await accountAdminService.revokeAllSessions(admin.ctx, {
        userId: c.w.caretaker.user.id,
        reason: "Lost phone",
      }),
    );
    expect(await assistantWorks(c)).toEqual(refused);

    const d = await connected();
    ok(await accountAdminService.disable(admin.ctx, { userId: d.w.caretaker.user.id, reason: "Abuse" }));
    expect(await assistantWorks(d)).toEqual(refused);
  });

  it("signing one device out leaves it working", async () => {
    const c = await connected();
    const other = await signInCookies(c.w.caretaker.user.email);
    const otherToken = (await getAuth().api.getSession({ headers: other }))!.session.token;
    const res = await getAuth().api.revokeSession({
      headers: c.cookies,
      body: { token: otherToken },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    expect(
      await getAuth().api.getSession({ headers: other, query: { disableCookieCache: true } }),
    ).toBeNull();
    expect(await assistantWorks(c)).toEqual({ mcp: true, refresh: true });
  });

  it("signing out the device that connected it keeps the connection: its refresh token still works", async () => {
    const c = await connected();
    const other = await signInCookies(c.w.caretaker.user.email);
    const consenting = (await getAuth().api.getSession({ headers: c.cookies }))!.session.token;
    const res = await getAuth().api.revokeSession({
      headers: other,
      body: { token: consenting },
      asResponse: true,
    });
    expect(res.status).toBe(200);
    // The plugin ends the access token bound to that session (back-channel
    // logout); the offline_access refresh token, and so the connection, stay.
    const refreshed = await authForm("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: c.tokens.refresh_token,
      client_id: c.clientId,
    });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as Tokens;
    expect((await mcpPost(handlerWith(), next.access_token, rpc("ping"))).status).toBe(200);
  });
});
