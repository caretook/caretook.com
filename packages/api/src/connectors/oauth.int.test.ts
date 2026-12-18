import type { Auth } from "@caretook/auth";
import type { AuthUser } from "@caretook/data";

import {
  CONNECTOR_LINK_INVALID_TEXT,
  connectorAuthServerMetadata,
  getAuth,
  getAuthUser,
  validateConnectorToken,
  withConnectorAuthorizePage,
} from "@caretook/auth";
import { assistantRequestService, careGroupService, connectorGrantService, isError } from "@caretook/data";
import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { loadConnectPage, submitConnectPage } from "./connect";
import { protectedResourceMetadata } from "./discovery";
import { handleMcp } from "./protocol";
import {
  authForm,
  authorize,
  authRequest,
  connectForm,
  enablePasswordSignIn,
  exchangeCode,
  groupFields,
  pkce,
  redirectOf,
  registerClient,
  signInCookies,
  TEST_ORIGIN,
  TEST_REDIRECT_URI,
  toolRequest,
} from "./testing";
import { CONNECTOR_TOOLS } from "./tools";

// The OAuth dance in process against the app's Better Auth instance: what
// Claude's or ChatGPT's server and the member's browser do, step by step.
// Each test makes its own member, group and client.

/** A member who can sign in, owning a group whose owner turned Assistants on. */
const member = async (label = "connect") => {
  const owner = await createUser(label);
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner);
  ok(
    await careGroupService.update(owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  return { ...owner, email: owner.user.email, group };
};

/** Signed in, sent to /connect: the consent page's search and the member's session. */
const atConsent = async (email: string, scope?: string) => {
  const client = await registerClient();
  const { verifier, challenge } = pkce();
  const cookies = await signInCookies(email);
  const page = await authorize(client.client_id, { challenge, cookies, ...(scope ? { scope } : {}) });
  const authUser = (await getAuthUser(cookies)) as AuthUser;
  return { client, verifier, cookies, page, authUser, search: page.search.slice(1) };
};

const consentTo = async (
  at: Awaited<ReturnType<typeof atConsent>>,
  fields: Parameters<typeof connectForm>[0],
) =>
  submitConnectPage({
    authUser: at.authUser,
    search: at.search,
    headers: at.cookies,
    form: connectForm(fields),
  });

const errorOf = (outcome: unknown) =>
  outcome && typeof outcome === "object" && "error" in outcome ? String(outcome.error) : null;
/** A refusal's key under `connectPage.refused`. */
const refusalOf = (outcome: unknown) =>
  outcome && typeof outcome === "object" && "refused" in outcome ? String(outcome.refused) : null;

const codeFrom = (outcome: unknown) => {
  if (!outcome || typeof outcome !== "object" || !("redirect" in outcome))
    throw new Error(JSON.stringify(outcome));
  const url = new URL(String(outcome.redirect));
  expect(url.origin + url.pathname).toBe(TEST_REDIRECT_URI);
  return url.searchParams.get("code") ?? "";
};

describe("the OAuth dance", () => {
  it("registers a public client: no secret, our scopes", async () => {
    const client = await registerClient("Claude");
    expect(client).toMatchObject({ client_name: "Claude", scope: "group:read group:write offline_access" });
    expect(client).not.toHaveProperty("client_secret");
  });

  it("sends a signed-out member to /connect, which sends them to sign in", async () => {
    const client = await registerClient();
    const page = await authorize(client.client_id, { challenge: pkce().challenge });
    expect(page.pathname).toBe("/connect");
    expect(page.searchParams.get("client_id")).toBe(client.client_id);
    expect(page.searchParams.get("sig")).toBeTruthy();
  });

  it("refuses a plain (non-S256) PKCE challenge", async () => {
    const client = await registerClient();
    const params = new URLSearchParams({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: TEST_REDIRECT_URI,
      code_challenge: "plain-challenge-plain-challenge-plain-challenge-00",
      code_challenge_method: "plain",
    });
    const res = await authRequest(`/oauth2/authorize?${params}`);
    const location = await redirectOf(res);
    expect(location.searchParams.get("error")).toBe("invalid_request");
  });

  it("shows the consent page: the client, its redirect host and the groups that allow assistants", async () => {
    const m = await member();
    const { group: offGroup } = await createGroup(m); // the switch stays off
    const at = await atConsent(m.email);
    const page = ok(await loadConnectPage(at.authUser, at.search));
    expect(page).toEqual({
      state: "consent",
      userId: m.user.id,
      client: { name: "Test Claude", redirectHost: "assistant.example.com" },
      groups: [
        {
          id: m.group.id,
          name: "Test Family",
          recipientName: "Edith Example",
          role: "owner",
          scopes: ["read", "readWrite"],
          readOnlyByOwner: false,
        },
      ],
      offGroups: [],
    });
    expect(JSON.stringify(page)).not.toContain(offGroup.id);
  });

  it("offers only read on a read-only group, naming the owner only for a member who could write", async () => {
    const m = await member("connect-read-only");
    const viewer = await createUser("connect-read-only-viewer");
    await enablePasswordSignIn(viewer.user.id);
    const { group } = await createGroup(m, [{ user: viewer.user, role: "viewer" }]);
    for (const data of [{ connectorsEnabled: true }, { connectorsReadOnly: true }])
      ok(await careGroupService.update(m.ctx, { filter: { id: { type: "eq", value: group.id } }, data }));

    const groupsOf = async (email: string) => {
      const at = await atConsent(email);
      const page = ok(await loadConnectPage(at.authUser, at.search));
      if (page.state !== "consent") throw new Error(page.state);
      return page.groups;
    };
    const mine = await groupsOf(m.email);
    expect(mine.find((g) => g.id === group.id)).toMatchObject({ scopes: ["read"], readOnlyByOwner: true });
    expect(mine.find((g) => g.id === m.group.id)).toMatchObject({
      scopes: ["read", "readWrite"],
      readOnlyByOwner: false,
    });
    expect(await groupsOf(viewer.user.email)).toMatchObject([
      { id: group.id, scopes: ["read"], readOnlyByOwner: false },
    ]);
  });

  it("with no group allowing assistants, lists the groups with the switch off and the member's last ask", async () => {
    const asker = await createUser("connect-off");
    await enablePasswordSignIn(asker.user.id);
    const { group: owned } = await createGroup(asker); // theirs, switch off
    const other = await createUser("connect-off-owner");
    const { group: theirs } = await createGroup(other, [{ user: asker.user, role: "caretaker" }]);
    const asked = ok(await assistantRequestService.request(asker.ctx, theirs.id));
    const at = await atConsent(asker.user.email);
    const page = ok(await loadConnectPage(at.authUser, at.search));
    if (page.state !== "consent") throw new Error(page.state);
    expect(page.groups).toEqual([]);
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect([...page.offGroups].sort(byId)).toEqual(
      [
        { id: owned.id, name: "Test Family", recipientName: "Edith Example", role: "owner", askedAt: null },
        {
          id: theirs.id,
          name: "Test Family",
          recipientName: "Edith Example",
          role: "caretaker",
          askedAt: new Date(asked.request.requestedAt).toISOString(),
        },
      ].sort(byId),
    );
  });

  it("refuses a consent page whose query was tampered with", async () => {
    const m = await member();
    const at = await atConsent(m.email);
    const tampered = at.search.replace(
      /redirect_uri=[^&]+/,
      `redirect_uri=${encodeURIComponent("https://evil.example.com/cb")}`,
    );
    expect(ok(await loadConnectPage(at.authUser, tampered))).toEqual({ state: "invalid" });
    expect(
      refusalOf(
        await consentTo(
          { ...at, search: tampered },
          { ...groupFields([{ groupId: m.group.id, scope: "read" }]), consent: "on" },
        ),
      ),
    ).toBe("expired");
  });

  it("needs the consent ticked, and Cancel connects nothing", async () => {
    const m = await member();
    const at = await atConsent(m.email);
    expect(refusalOf(await consentTo(at, groupFields([{ groupId: m.group.id, scope: "read" }])))).toBe(
      "tickConsent",
    );
    const cancelled = await consentTo(at, { intent: "cancel" });
    expect("redirect" in cancelled && new URL(cancelled.redirect).searchParams.get("error")).toBe(
      "access_denied",
    );
    expect(cancelled).not.toHaveProperty("connected");
    expect(ok(await connectorGrantService.listMine(m.ctx))).toEqual([]);
  });

  it("a page shown to someone else connects nothing, makes no code and keeps the request", async () => {
    const first = await member("connect-first");
    const next = await createUser("connect-next");
    await enablePasswordSignIn(next.user.id);
    const { group } = await createGroup(first, [{ user: next.user, role: "caretaker" }]);
    ok(
      await careGroupService.update(first.ctx, {
        filter: { id: { type: "eq", value: group.id } },
        data: { connectorsEnabled: true },
      }),
    );
    const at = await atConsent(first.user.email);
    expect(ok(await loadConnectPage(at.authUser, at.search))).toMatchObject({ userId: first.user.id });

    // The next person signs in from another tab; this one still shows the first.
    const cookies = await signInCookies(next.user.email);
    const now = { ...at, cookies, authUser: (await getAuthUser(cookies)) as AuthUser };
    const ticked = {
      ...groupFields([{ groupId: group.id, scope: "read" }]),
      consent: "on",
      intent: "connect",
    };
    const consent = vi.spyOn(getAuth().api, "oauth2Consent");
    const refused = await consentTo(now, { ...ticked, forUser: first.user.id });
    expect(refused).not.toHaveProperty("redirect");
    expect(refused).toEqual({ refused: "otherUser", name: next.user.name });
    expect(consent).not.toHaveBeenCalled();
    consent.mockRestore();
    for (const who of [first, next]) expect(ok(await connectorGrantService.listMine(who.ctx))).toEqual([]);

    // A named user loosens nothing: a tampered request is still refused.
    const tampered = { ...now, search: now.search.replace(/state=[^&]+/, "state=other") };
    expect(refusalOf(await consentTo(tampered, { ...ticked, forUser: next.user.id }))).toBe("expired");
    // Cancel acts for no one, whoever is signed in.
    const cancelled = await consentTo(now, { intent: "cancel", forUser: first.user.id });
    expect("redirect" in cancelled && new URL(cancelled.redirect).searchParams.get("error")).toBe(
      "access_denied",
    );

    // The same request, as the page now shows it: theirs to grant, and their id stays here.
    expect(ok(await loadConnectPage(now.authUser, now.search))).toMatchObject({ userId: next.user.id });
    const outcome = await consentTo(now, { ...ticked, forUser: next.user.id });
    expect(codeFrom(outcome)).toBeTruthy();
    expect(JSON.stringify(outcome)).not.toContain(next.user.id);
  });

  it("says what was connected where, for the success step, beside the client's redirect", async () => {
    const m = await member();
    const at = await atConsent(m.email);
    const outcome = await consentTo(at, {
      ...groupFields([{ groupId: m.group.id, scope: "read" }]),
      consent: "on",
      intent: "connect",
    });
    expect(codeFrom(outcome)).toBeTruthy();
    expect(outcome).toMatchObject({ connected: { groupName: m.group.name, clientName: "Test Claude" } });
  });

  it("exchanges the code with PKCE (a wrong verifier is refused), refreshes and revokes", async () => {
    const m = await member();
    const at = await atConsent(m.email);
    const code = codeFrom(
      await consentTo(at, {
        ...groupFields([{ groupId: m.group.id, scope: "readWrite" }]),
        consent: "on",
        intent: "connect",
      }),
    );

    const [grant] = ok(await connectorGrantService.listMine(m.ctx));
    expect(grant).toMatchObject({
      groupId: m.group.id,
      scope: "readWrite",
      clientName: "Test Claude",
      redirectHost: "assistant.example.com",
    });

    const wrong = await exchangeCode(at.client.client_id, code, pkce().verifier);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: "invalid_grant" });

    const res = await exchangeCode(at.client.client_id, code, at.verifier);
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
      expires_in: number;
    };
    expect(tokens).toMatchObject({ scope: "group:read group:write offline_access", expires_in: 3600 });

    const refreshed = await authForm("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: at.client.client_id,
    });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string; refresh_token: string };
    expect(next.refresh_token).not.toBe(tokens.refresh_token);

    // The rotated refresh token stops working.
    const replay = await authForm("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: at.client.client_id,
    });
    expect(replay.status).not.toBe(200);

    // A code works once.
    expect((await exchangeCode(at.client.client_id, code, at.verifier)).status).not.toBe(200);

    // Revocation (a fresh connection: the replay above ended the last one's family).
    const again = await atConsent(m.email);
    const code2 = codeFrom(
      await consentTo(again, { ...groupFields([{ groupId: m.group.id, scope: "read" }]), consent: "on" }),
    );
    const second = (await (await exchangeCode(again.client.client_id, code2, again.verifier)).json()) as {
      refresh_token: string;
      scope: string;
    };
    expect(second.scope).toBe("group:read offline_access");
    const revoked = await authForm("/oauth2/revoke", {
      token: second.refresh_token,
      token_type_hint: "refresh_token",
      client_id: again.client.client_id,
    });
    expect(revoked.status).toBe(200);
    const afterRevoke = await authForm("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: second.refresh_token,
      client_id: again.client.client_id,
    });
    expect(afterRevoke.status).not.toBe(200);
  });

  it("asks again after a disconnect, instead of reusing the old consent", async () => {
    const m = await member();
    const at = await atConsent(m.email);
    codeFrom(
      await consentTo(at, { ...groupFields([{ groupId: m.group.id, scope: "read" }]), consent: "on" }),
    );
    const [grant] = ok(await connectorGrantService.listMine(m.ctx));
    ok(await connectorGrantService.revoke(m.ctx, grant!.id));

    const page = await authorize(at.client.client_id, { challenge: pkce().challenge, cookies: at.cookies });
    expect(page.pathname).toBe("/connect");
  });

  it("serves both metadata documents", async () => {
    const as = (await (
      await connectorAuthServerMetadata(new Request(`${TEST_ORIGIN}/.well-known/oauth-authorization-server`))
    ).json()) as { issuer: string; token_endpoint_auth_methods_supported: string[] };
    expect(as).toMatchObject({
      issuer: `${TEST_ORIGIN}/api/auth`,
      authorization_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/authorize`,
      token_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/token`,
      registration_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/register`,
      revocation_endpoint: `${TEST_ORIGIN}/api/auth/oauth2/revoke`,
      scopes_supported: ["group:read", "group:write", "offline_access"],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
    });
    expect(as.token_endpoint_auth_methods_supported).toContain("none");

    expect(protectedResourceMetadata(TEST_ORIGIN)).toEqual({
      resource: `${TEST_ORIGIN}/mcp`,
      authorization_servers: [as.issuer],
      scopes_supported: ["group:read", "group:write", "offline_access"],
      bearer_methods_supported: ["header"],
      resource_name: "Caretook",
    });
  });

  it("keeps the client admin endpoints off", async () => {
    const m = await member();
    const cookies = await signInCookies(m.email);
    for (const path of ["/oauth2/create-client", "/oauth2/get-clients", "/oauth2/get-consents"]) {
      const res = await authRequest(path, {
        method: path.includes("create") ? "POST" : "GET",
        headers: cookies,
      });
      expect(res.status, path).toBe(404);
    }
  });
});

describe("connecting several groups", () => {
  /** A member with two groups that allow assistants: "Maple House" and "Birch House". */
  const twoGroups = async (label: string) => {
    const m = await member(label);
    const { group: second } = await createGroup(m);
    for (const [id, name] of [
      [m.group.id, "Maple House"],
      [second.id, "Birch House"],
    ] as const)
      ok(
        await careGroupService.update(m.ctx, {
          filter: { id: { type: "eq", value: id } },
          data: { name, connectorsEnabled: true },
        }),
      );
    return { ...m, a: m.group.id, b: second.id };
  };

  /** A token's verified groups, keyed by group. */
  const verifiedGroups = async (accessToken: string) => {
    const verified = ok(await connectorGrantService.verify(accessToken, validateConnectorToken()));
    return { verified, byGroup: new Map(verified.groups.map((g) => [g.groupId, g])) };
  };

  it("makes a grant per group and one token: read in A, write in B", async () => {
    const m = await twoGroups("connect-two");
    const at = await atConsent(m.email);
    const outcome = await consentTo(at, {
      ...groupFields([
        { groupId: m.a, scope: "read" },
        { groupId: m.b, scope: "readWrite" },
      ]),
      consent: "on",
      intent: "connect",
    });
    expect(outcome).toMatchObject({
      connected: { groupName: "Maple House and Birch House", clientName: "Test Claude" },
    });
    const code = codeFrom(outcome);

    const grants = ok(await connectorGrantService.listMine(m.ctx));
    expect(grants.map((g) => [g.groupId, g.scope]).sort()).toEqual(
      [
        [m.a, "read"],
        [m.b, "readWrite"],
      ].sort(),
    );

    const res = await exchangeCode(at.client.client_id, code, at.verifier);
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as { access_token: string; scope: string };
    expect(tokens.scope).toBe("group:read group:write offline_access");

    const { verified, byGroup } = await verifiedGroups(tokens.access_token);
    expect(byGroup.get(m.a)).toMatchObject({ scope: "read", role: "owner" });
    expect(byGroup.get(m.b)).toMatchObject({ scope: "readWrite", role: "owner" });

    // The connection as /mcp hands it to the protocol, each call naming its group.
    const addNote = (groupId: string) =>
      handleMcp(
        toolRequest("add_note", { text: "Ate most of the soup.", group: groupId }),
        { ...verified, now: new Date() },
        CONNECTOR_TOOLS,
      );
    const wrote = await addNote(m.b);
    expect(wrote.kind).toBe("response");
    expect(wrote).not.toHaveProperty("body.error");
    expect(wrote).not.toHaveProperty("body.result.isError");
    expect(wrote).toMatchObject({ usedGrantId: byGroup.get(m.b)!.grantId });
    expect((await addNote(m.a)).kind).toBe("insufficientScope");
  });

  it("names three groups in a list, and asks only to read when every group reads", async () => {
    const m = await twoGroups("connect-three");
    const { group: third } = await createGroup(m);
    ok(
      await careGroupService.update(m.ctx, {
        filter: { id: { type: "eq", value: third.id } },
        data: { name: "Cedar House", connectorsEnabled: true },
      }),
    );
    const at = await atConsent(m.email);
    const outcome = await consentTo(at, {
      ...groupFields([m.a, m.b, third.id].map((groupId) => ({ groupId, scope: "read" as const }))),
      consent: "on",
    });
    expect(outcome).toMatchObject({ connected: { groupName: "Maple House, Birch House and Cedar House" } });
    const res = await exchangeCode(at.client.client_id, codeFrom(outcome), at.verifier);
    expect(((await res.json()) as { scope: string }).scope).toBe("group:read offline_access");
    expect(ok(await connectorGrantService.listMine(m.ctx))).toHaveLength(3);
  });

  it("narrows write to read in every group when the assistant didn't ask to write", async () => {
    const m = await twoGroups("connect-two-read");
    const at = await atConsent(m.email, "group:read offline_access");
    codeFrom(
      await consentTo(at, {
        ...groupFields([
          { groupId: m.a, scope: "readWrite" },
          { groupId: m.b, scope: "readWrite" },
        ]),
        consent: "on",
      }),
    );
    const grants = ok(await connectorGrantService.listMine(m.ctx));
    expect(grants.map((g) => g.scope)).toEqual(["read", "read"]);
  });

  it("refuses no tick, and a ticked group with no scope, granting nothing", async () => {
    const m = await twoGroups("connect-no-tick");
    const at = await atConsent(m.email);
    expect(refusalOf(await consentTo(at, { consent: "on", intent: "connect" }))).toBe("chooseGroup");
    expect(
      refusalOf(
        await consentTo(at, {
          groupId: [m.a, m.b],
          [`scope:${m.a}`]: "read",
          consent: "on",
        }),
      ),
    ).toBe("chooseScope");
    // A scope names its group: a plain one is no answer, even for a lone group.
    expect(refusalOf(await consentTo(at, { groupId: m.a, scope: "read", consent: "on" }))).toBe(
      "chooseScope",
    );
    expect(ok(await connectorGrantService.listMine(m.ctx))).toEqual([]);
  });

  it("refuses the whole list when one group can't be connected", async () => {
    const m = await twoGroups("connect-one-off");
    const { group: off } = await createGroup(m); // the switch stays off
    const at = await atConsent(m.email);
    const outcome = await consentTo(at, {
      ...groupFields([
        { groupId: m.a, scope: "read" },
        { groupId: off.id, scope: "read" },
      ]),
      consent: "on",
    });
    expect(errorOf(outcome)).toBeTruthy();
    expect(ok(await connectorGrantService.listMine(m.ctx))).toEqual([]);
  });

  it("takes every new grant back when the plugin refuses", async () => {
    const m = await twoGroups("connect-refused");
    const at = await atConsent(m.email);
    const refusing = () => {
      const real = getAuth();
      return {
        ...real,
        api: {
          ...real.api,
          oauth2Consent: () => Promise.reject(new Error("the plugin refused")),
        },
      } as unknown as Auth;
    };
    await expect(
      submitConnectPage(
        {
          authUser: at.authUser,
          search: at.search,
          headers: at.cookies,
          form: connectForm({
            ...groupFields([
              { groupId: m.a, scope: "read" },
              { groupId: m.b, scope: "readWrite" },
            ]),
            consent: "on",
          }),
        },
        refusing,
      ),
    ).rejects.toThrow("the plugin refused");
    const grants = await connectorGrantService.listMine(m.ctx);
    expect(isError(grants) ? grants : grants.length).toBe(0);
  });
});

// B-188: claude.ai's browser window, sent to authorize. The shape is the MCP
// client's (scope from our metadata, offline_access with prompt=consent, the
// resource, PKCE), loaded as a page from another site, through the same
// wrapper as /api/auth.
describe("an assistant's browser at authorize", () => {
  const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
  const handle = withConnectorAuthorizePage((request) => getAuth().handler(request));
  const NAVIGATION = {
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
    "sec-fetch-site": "cross-site",
  };

  const authorizeParams = (clientId: string, redirectUri = CLAUDE_CALLBACK) =>
    new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      code_challenge: pkce().challenge,
      code_challenge_method: "S256",
      redirect_uri: redirectUri,
      state: "claude-state",
      scope: "group:read group:write offline_access",
      prompt: "consent",
      resource: `${TEST_ORIGIN}/mcp`,
    });

  const visit = (params: URLSearchParams, headers: Record<string, string> = NAVIGATION, cookies?: Headers) =>
    handle(
      new Request(`${TEST_ORIGIN}/api/auth/oauth2/authorize?${params}`, {
        headers: { ...headers, ...(cookies ? { cookie: cookies.get("cookie") ?? "" } : {}) },
      }),
    );

  const expectConnectPage = (res: Response, clientId: string) => {
    expect(res.status).toBe(302);
    const page = new URL(res.headers.get("location") ?? "", TEST_ORIGIN);
    expect(page.pathname).toBe("/connect");
    expect(page.searchParams.get("client_id")).toBe(clientId);
    expect(page.searchParams.get("redirect_uri")).toBe(CLAUDE_CALLBACK);
    expect(page.searchParams.get("sig")).toBeTruthy();
  };

  it("goes to /connect, signed out and signed in", async () => {
    const m = await member("claude-nav");
    const client = await registerClient("Claude", CLAUDE_CALLBACK);
    expectConnectPage(await visit(authorizeParams(client.client_id)), client.client_id);
    const cookies = await signInCookies(m.email);
    expectConnectPage(await visit(authorizeParams(client.client_id), NAVIGATION, cookies), client.client_id);
  });

  it("shows a page for a client it doesn't know; JSON still answers JSON", async () => {
    const params = authorizeParams("a-client-from-before-a-reset");
    const res = await visit(params);
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain(CONNECTOR_LINK_INVALID_TEXT);

    const json = await visit(params, { accept: "application/json" });
    expect(json.headers.get("content-type")).toContain("application/json");
    const body = (await json.json()) as { url: string };
    expect(new URL(body.url).searchParams.get("error")).toBe("invalid_client");
  });

  it("shows the page for a redirect the client never registered", async () => {
    const client = await registerClient("Claude", CLAUDE_CALLBACK);
    const res = await visit(authorizeParams(client.client_id, "https://claude.ai/somewhere-else"));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain(CONNECTOR_LINK_INVALID_TEXT);
  });

  it("leaves errors it can return to the client alone", async () => {
    const client = await registerClient("Claude", CLAUDE_CALLBACK);
    const params = authorizeParams(client.client_id);
    params.set("scope", "openid");
    const res = await visit(params);
    expect(res.status).toBe(302);
    const back = new URL(res.headers.get("location") ?? "");
    expect(back.origin + back.pathname).toBe(CLAUDE_CALLBACK);
    expect(back.searchParams.get("error")).toBe("invalid_scope");
  });
});
