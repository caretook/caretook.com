import type { Tokens, ToolResult } from "./testing";

import { getAuth } from "@caretook/auth";
import {
  careGroupMemberService,
  careGroupService,
  connectorGrantService,
  timelineEntryService,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { createRateLimiter } from "../rateLimit";
import {
  authForm,
  authorize,
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  pkce,
  rpc,
  toolRequest,
} from "./testing";

// One member in two care groups, connected once: every call names its
// group, `list_groups` lists them, and what happens to one group (a
// disconnect, the switch, leaving, read only, last use) stays with it,
// while the limit and ending the sessions cover the whole connection. All
// data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

/** Maple House (a Cough logged) and Birch Lane (a Sneeze), each with its own owner and the member as caretaker. */
const world = async () => {
  const member = await createUser("member");
  await enablePasswordSignIn(member.user.id);
  const made = [];
  for (const [name, symptom] of [
    ["Maple House", "Cough"],
    ["Birch Lane", "Sneeze"],
  ] as const) {
    const owner = await createUser("owner");
    const { group } = await createGroup(owner, [{ user: member.user, role: "caretaker" }]);
    ok(
      await careGroupService.update(owner.ctx, {
        filter: byId(group.id),
        data: { name, connectorsEnabled: true },
      }),
    );
    ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "symptom",
        occurredAt: hoursAgo(2),
        timeZone: "America/Los_Angeles",
        details: { name: symptom, severity: 2 },
      }),
    );
    made.push({ owner, id: group.id, name, symptom });
  }
  const [a, b] = made as [(typeof made)[number], (typeof made)[number]];
  const connection = await connectAssistant({
    email: member.user.email,
    groups: [
      { groupId: a.id, scope: "readWrite" },
      { groupId: b.id, scope: "readWrite" },
    ],
  });
  /** The member's live grant in `group`, as its owner sees it. */
  const grantIn = async (group: typeof a) => {
    const [found] = ok(await connectorGrantService.listForGroup(group.owner.ctx, group.id));
    return found;
  };
  return { member, a, b, ...connection, grantIn };
};

const errorCode = (result: ToolResult) =>
  (result.structuredContent as { error?: { code: string } }).error?.code;

/** list_timeline in `group`: its answer as one string. */
const timelineIn = async (token: string, group: string) =>
  JSON.stringify(await callTool(handler, token, "list_timeline", { group }));

const refresh = (clientId: string, tokens: Tokens) =>
  authForm("/oauth2/token", {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: clientId,
  });

describe("a connection to two care groups", () => {
  it("lists both groups first thing, with no contact details", async () => {
    const w = await world();
    const token = w.tokens.access_token;
    const tools = (await (await mcpPost(handler, token, rpc("tools/list"))).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(tools.result.tools[0]?.name).toBe("list_groups");

    const listed = await callTool(handler, token, "list_groups");
    expect(listed.isError).toBeFalsy();
    expect(listed.structuredContent).toEqual({
      groups: [
        {
          id: w.a.id,
          name: "Maple House",
          recipient: { preferredName: "Pat Example" },
          scope: "readWrite",
          readOnlyByOwner: false,
        },
        {
          id: w.b.id,
          name: "Birch Lane",
          recipient: { preferredName: "Pat Example" },
          scope: "readWrite",
          readOnlyByOwner: false,
        },
      ],
    });
    expect(listed.content[0]?.text).toMatch(/2 care groups[\s\S]*Maple House[\s\S]*Birch Lane/);
    const answer = JSON.stringify(listed);
    for (const email of [w.member.user.email, w.a.owner.user.email, w.b.owner.user.email])
      expect(answer).not.toContain(email);
    expect(answer).not.toMatch(/"(email|phones?|address)"\s*:/i);
    expect(answer).not.toContain("@");
  });

  it("reads each group only when named: its own data, never the other's", async () => {
    const w = await world();
    const token = w.tokens.access_token;
    const maple = await timelineIn(token, "maple house");
    expect(maple).toContain("Cough");
    expect(maple).not.toContain("Sneeze");
    const birch = await timelineIn(token, w.b.id);
    expect(birch).toContain("Sneeze");
    expect(birch).not.toContain("Cough");
    expect(
      JSON.stringify(await callTool(handler, token, "group_overview", { group: "Birch Lane" })),
    ).toContain("Birch Lane");

    expect(errorCode(await callTool(handler, token, "list_timeline"))).toBe("mcp:groupRequired");
  });

  it("an owner disconnecting one group leaves the other working, a refresh too, and asks again on reconnect", async () => {
    const w = await world();
    const grant = await w.grantIn(w.a);
    ok(await connectorGrantService.revoke(w.a.owner.ctx, grant!.id));

    const token = w.tokens.access_token;
    expect(errorCode(await callTool(handler, token, "list_timeline", { group: w.a.id }))).toBe(
      "mcp:groupNotConnected",
    );
    expect(await timelineIn(token, w.b.id)).toContain("Sneeze");
    const listed = await callTool(handler, token, "list_groups");
    expect((listed.structuredContent.groups as { id: string }[]).map((g) => g.id)).toEqual([w.b.id]);

    const refreshed = await refresh(w.clientId, w.tokens);
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as Tokens;
    expect(await timelineIn(next.access_token, w.b.id)).toContain("Sneeze");

    const page = await authorize(w.clientId, { challenge: pkce().challenge, cookies: w.cookies });
    expect(page.pathname).toBe("/connect");
  });

  it.each([
    {
      change: "the switch turned off",
      apply: (w: Awaited<ReturnType<typeof world>>) =>
        careGroupService.update(w.a.owner.ctx, { filter: byId(w.a.id), data: { connectorsEnabled: false } }),
    },
    {
      change: "the member leaving",
      apply: (w: Awaited<ReturnType<typeof world>>) => careGroupMemberService.leave(w.member.ctx, w.a.id),
    },
  ])("$change in one group ends only that group", async ({ apply }) => {
    const w = await world();
    ok(await apply(w));
    const token = w.tokens.access_token;
    expect(errorCode(await callTool(handler, token, "list_timeline", { group: w.a.id }))).toBe(
      "mcp:groupNotConnected",
    );
    expect(await timelineIn(token, w.b.id)).toContain("Sneeze");
    expect(await w.grantIn(w.b)).toBeTruthy();
  });

  it("one group's read-only setting stops writes there only", async () => {
    const w = await world();
    ok(
      await careGroupService.update(w.a.owner.ctx, {
        filter: byId(w.a.id),
        data: { connectorsReadOnly: true },
      }),
    );
    const token = w.tokens.access_token;
    const note = { text: "Walked to the mailbox and back." };
    expect(errorCode(await callTool(handler, token, "add_note", { ...note, group: w.a.id }))).toBe(
      "mcp:groupReadOnly",
    );
    expect((await callTool(handler, token, "add_note", { ...note, group: w.b.id })).isError).toBeFalsy();
    expect(await timelineIn(token, w.a.id)).toContain("Cough");

    const listed = await callTool(handler, token, "list_groups");
    expect(listed.structuredContent.groups).toMatchObject([
      { id: w.a.id, scope: "read", readOnlyByOwner: true },
      { id: w.b.id, scope: "readWrite", readOnlyByOwner: false },
    ]);
  });

  it("ends the token once both groups are disconnected: 401, and no refresh", async () => {
    const w = await world();
    for (const group of [w.a, w.b]) {
      const grant = await w.grantIn(group);
      ok(await connectorGrantService.revoke(group.owner.ctx, grant!.id));
    }
    expect((await mcpPost(handler, w.tokens.access_token, rpc("ping"))).status).toBe(401);
    expect((await refresh(w.clientId, w.tokens)).status).not.toBe(200);
  });

  it("stamps last use on the grant of the group a call named only", async () => {
    const w = await world();
    const lastUsed = async () =>
      Object.fromEntries(
        ok(await connectorGrantService.listMine(w.member.ctx)).map((g) => [g.groupId, g.lastUsedAt]),
      );
    expect(await lastUsed()).toEqual({ [w.a.id]: null, [w.b.id]: null });

    await callTool(handler, w.tokens.access_token, "list_groups");
    expect(await lastUsed()).toEqual({ [w.a.id]: null, [w.b.id]: null });

    await callTool(handler, w.tokens.access_token, "group_overview", { group: w.b.id });
    const after = await lastUsed();
    expect(after[w.a.id]).toBeNull();
    expect(after[w.b.id]).toBeInstanceOf(Date);
  });

  it("counts both groups' calls toward the one limit", async () => {
    const w = await world();
    const limited = mcpHandler({ limiter: createRateLimiter({ limit: 2, windowMs: 60_000 }) });
    const token = w.tokens.access_token;
    const inA = await mcpPost(limited, token, toolRequest("group_overview", { group: w.a.id }));
    expect(inA.status).toBe(200);
    const inB = await mcpPost(limited, token, toolRequest("group_overview", { group: w.b.id }));
    expect(inB.status).toBe(200);
    const over = await mcpPost(limited, token, toolRequest("group_overview", { group: w.b.id }));
    expect(over.status).toBe(429);
  });

  it("signing out everywhere ends both groups", async () => {
    const w = await world();
    const res = await getAuth().api.revokeSessions({ headers: w.cookies, asResponse: true });
    expect(res.status).toBe(200);
    expect((await mcpPost(handler, w.tokens.access_token, rpc("ping"))).status).toBe(401);
    expect((await refresh(w.clientId, w.tokens)).status).not.toBe(200);
    expect(ok(await connectorGrantService.listMine(w.member.ctx))).toEqual([]);
  });
});
