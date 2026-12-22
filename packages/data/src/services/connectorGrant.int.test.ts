import type { ValidatedToken } from "./connectorGrantService";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  careGroupMemberSchema,
  careGroupSchema,
  CONNECTOR_CONSENT_VERSION,
  connectorGrantSchema,
  oauthAccessTokenSchema,
  oauthClientSchema,
  oauthConsentSchema,
  oauthRefreshTokenSchema,
} from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberModel } from "../models";
import { careGroupMemberService, careGroupService, connectorGrantService, userService } from ".";

// connectorGrantService: a member's assistant bound to its groups. The OAuth
// plugin's own flow is oauth.int.test.ts (packages/api); here the clients
// and tokens are rows, and `validate` stands in for the plugin.

const REDIRECT = "https://assistant.example.com/oauth/callback";
const ALL_SCOPES = ["group:read", "group:write", "offline_access"];

/** A registered client, as dynamic registration leaves it. */
const newClient = async (name = "Test Claude") => {
  const clientId = `client-${randomUUID()}`;
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name,
      redirectUris: [REDIRECT],
      tokenEndpointAuthMethod: "none",
      scopes: ALL_SCOPES,
    });
  return clientId;
};

/** Tokens the plugin issued `userId` for `clientId` (an access and a refresh token, and the consent). */
const issueTokens = async (userId: string, clientId: string) => {
  const later = new Date(Date.now() + 60 * 60 * 1000);
  const [refresh] = await getDb()
    .insert(oauthRefreshTokenSchema)
    .values({
      token: randomUUID(),
      clientId,
      userId,
      expiresAt: later,
      createdAt: new Date(),
      scopes: ALL_SCOPES,
    })
    .returning();
  await getDb().insert(oauthAccessTokenSchema).values({
    token: randomUUID(),
    clientId,
    userId,
    refreshId: refresh!.id,
    expiresAt: later,
    createdAt: new Date(),
    scopes: ALL_SCOPES,
  });
  await getDb()
    .insert(oauthConsentSchema)
    .values({ clientId, userId, scopes: ALL_SCOPES, createdAt: new Date(), updatedAt: new Date() });
};

/** Whether `userId`'s tokens for `clientId` still work, and their consent remains. */
const tokensLive = async (userId: string, clientId: string) => {
  const access = await getDb()
    .select()
    .from(oauthAccessTokenSchema)
    .where(and(eq(oauthAccessTokenSchema.userId, userId), eq(oauthAccessTokenSchema.clientId, clientId)));
  const refresh = await getDb()
    .select()
    .from(oauthRefreshTokenSchema)
    .where(and(eq(oauthRefreshTokenSchema.userId, userId), eq(oauthRefreshTokenSchema.clientId, clientId)));
  const consent = await getDb()
    .select()
    .from(oauthConsentSchema)
    .where(and(eq(oauthConsentSchema.userId, userId), eq(oauthConsentSchema.clientId, clientId)));
  return {
    access: access.some((t) => !t.revoked),
    refresh: refresh.some((t) => !t.revoked),
    consent: consent.length > 0,
  };
};

/** A plugin stand-in: each test's tokens map to who they're for. */
const tokens = new Map<string, ValidatedToken>();
const validate = (token: string) => Promise.resolve(tokens.get(token) ?? null);
const tokenFor = (userId: string, clientId: string, scopes = ALL_SCOPES) => {
  const token = randomUUID();
  tokens.set(token, { userId, clientId, scopes });
  return token;
};

const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

/** A group with the switch on: an owner, an admin, a caretaker and a viewer. */
const world = async () => {
  const { u, group } = await createWorld();
  ok(
    await careGroupService.update(u.owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }),
  );
  return { ...u, group };
};

type World = Awaited<ReturnType<typeof world>>;

const connect = async (
  who: World["owner"],
  groupId: string,
  scope: "read" | "readWrite" = "readWrite",
  clientId?: string,
) => {
  const client = clientId ?? (await newClient());
  const grant = await connectorGrantService.grant(who.ctx, {
    clientId: client,
    groupId,
    scope,
    redirectUri: REDIRECT,
  });
  return { clientId: client, grant };
};

const codeOf = (value: unknown) => (isError(value) ? value.code : "ok");

/** Connect one client to several groups at once (a fresh client unless given). */
const connectGroups = async (
  who: World["owner"],
  groups: { groupId: string; scope: "read" | "readWrite" }[],
  clientId?: string,
) => {
  const client = clientId ?? (await newClient());
  const granted = await connectorGrantService.grantGroups(who.ctx, {
    clientId: client,
    redirectUri: REDIRECT,
    groups,
  });
  return { clientId: client, granted };
};

/** A second group with the switch on, the caretaker a caretaker in it too. */
const secondGroup = async (w: World) => {
  const { group } = await createGroup(w.owner, [{ user: w.caretaker.user, role: "caretaker" }]);
  ok(
    await careGroupService.update(w.owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }),
  );
  return group;
};

const membershipOf = async (groupId: string, userId: string) =>
  ok(
    await careGroupMemberModel.get({
      ...system,
      filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
    }),
  )!;

const ended = { access: false, refresh: false, consent: false };
const live = { access: true, refresh: true, consent: true };

describe("connectorGrantService.grant", () => {
  it("records the grant, the client's name and host, and the consent version", async () => {
    const w = await world();
    const { clientId, grant } = await connect(
      w.caretaker,
      w.group.id,
      "readWrite",
      await newClient("  Claude  "),
    );
    expect(ok(grant)).toMatchObject({
      userId: w.caretaker.user.id,
      groupId: w.group.id,
      clientName: "Claude",
      redirectHost: "assistant.example.com",
      scope: "readWrite",
      lastUsedAt: null,
    });
    const [row] = await getDb()
      .select()
      .from(connectorGrantSchema)
      .where(eq(connectorGrantSchema.oauthClientId, clientId));
    expect(row).toMatchObject({ consentVersion: CONNECTOR_CONSENT_VERSION, revokedAt: null });
    expect(row?.consentedAt).toBeTruthy();
  });

  it("is refused when the switch is off, for a non-member, and for a viewer asking to write", async () => {
    const w = await world();
    const { group: off } = await createGroup(w.owner);
    expect(codeOf((await connect(w.owner, off.id)).grant)).toBe("connectorGrantService:disabled");
    const stranger = await createUser("stranger");
    expect(codeOf((await connect(stranger, w.group.id, "read")).grant)).toBe(
      "connectorGrantService:notMember",
    );
    expect(codeOf((await connect(w.viewer, w.group.id, "readWrite")).grant)).toBe(
      "connectorGrantService:scopeNotAllowed",
    );
    expect(codeOf((await connect(w.viewer, w.group.id, "read")).grant)).toBe("ok");
  });

  it("refuses a redirect the client didn't register, and an unknown client", async () => {
    const w = await world();
    const clientId = await newClient();
    const wrong = await connectorGrantService.grant(w.owner.ctx, {
      clientId,
      groupId: w.group.id,
      scope: "read",
      redirectUri: "https://evil.example.com/cb",
    });
    expect(codeOf(wrong)).toBe("connectorGrantService:invalid");
    const unknown = await connectorGrantService.grant(w.owner.ctx, {
      clientId: "no-such-client",
      groupId: w.group.id,
      scope: "read",
      redirectUri: REDIRECT,
    });
    expect(codeOf(unknown)).toBe("connectorGrantService:invalid");
  });

  it("replaces a live grant for the same client, ending its tokens", async () => {
    const w = await world();
    const { clientId, grant: first } = await connect(w.owner, w.group.id);
    await issueTokens(w.owner.user.id, clientId);
    const { grant: second } = await connect(w.owner, w.group.id, "read", clientId);
    expect(ok(second).id).not.toBe(ok(first).id);
    expect(ok(await connectorGrantService.listMine(w.owner.ctx)).map((g) => g.id)).toEqual([ok(second).id]);
    expect(await tokensLive(w.owner.user.id, clientId)).toEqual({
      access: false,
      refresh: false,
      consent: false,
    });
  });
});

describe("connectorGrantService.grantGroups", () => {
  it("makes one live grant per group, each with its scope", async () => {
    const w = await world();
    const second = await secondGroup(w);
    const { clientId, granted } = await connectGroups(w.caretaker, [
      { groupId: w.group.id, scope: "readWrite" },
      { groupId: second.id, scope: "read" },
    ]);
    expect(ok(granted).map((g) => [g.groupId, g.scope])).toEqual([
      [w.group.id, "readWrite"],
      [second.id, "read"],
    ]);
    const rows = await getDb()
      .select()
      .from(connectorGrantSchema)
      .where(eq(connectorGrantSchema.oauthClientId, clientId));
    expect(rows.filter((r) => !r.revokedAt)).toHaveLength(2);
  });

  it("refuses the whole list when one group fails, and keeps the old set", async () => {
    const w = await world();
    const second = await secondGroup(w);
    // Other owners start these: each account may start only a few groups.
    const { group: off } = await createGroup(w.admin, [{ user: w.caretaker.user, role: "caretaker" }]);
    const { group: notMine } = await createGroup(w.viewer);
    ok(
      await careGroupService.update(w.viewer.ctx, {
        filter: byId(notMine.id),
        data: { connectorsEnabled: true },
      }),
    );
    const viewerIn = await createGroup(w.admin, [{ user: w.caretaker.user, role: "viewer" }]);
    ok(
      await careGroupService.update(w.admin.ctx, {
        filter: byId(viewerIn.group.id),
        data: { connectorsEnabled: true },
      }),
    );

    const { clientId, granted } = await connectGroups(w.caretaker, [{ groupId: w.group.id, scope: "read" }]);
    await issueTokens(w.caretaker.user.id, clientId);
    const old = ok(granted).map((g) => g.id);

    for (const [bad, code] of [
      [{ groupId: off.id, scope: "read" }, "connectorGrantService:disabled"],
      [{ groupId: notMine.id, scope: "read" }, "connectorGrantService:notMember"],
      [{ groupId: viewerIn.group.id, scope: "readWrite" }, "connectorGrantService:scopeNotAllowed"],
    ] as const) {
      const refused = await connectGroups(
        w.caretaker,
        [{ groupId: second.id, scope: "readWrite" }, bad],
        clientId,
      );
      expect(codeOf(refused.granted)).toBe(code);
      expect(ok(await connectorGrantService.listMine(w.caretaker.ctx)).map((g) => g.id)).toEqual(old);
      expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual(live);
    }
  });

  it("refuses an empty list and a group named twice", async () => {
    const w = await world();
    expect(codeOf((await connectGroups(w.caretaker, [])).granted)).toBe("connectorGrantService:invalid");
    const twice = { groupId: w.group.id, scope: "read" } as const;
    expect(codeOf((await connectGroups(w.caretaker, [twice, twice])).granted)).toBe(
      "connectorGrantService:invalid",
    );
  });

  it("granting again replaces the set and ends the old tokens", async () => {
    const w = await world();
    const second = await secondGroup(w);
    const { clientId } = await connectGroups(w.caretaker, [
      { groupId: w.group.id, scope: "readWrite" },
      { groupId: second.id, scope: "readWrite" },
    ]);
    await issueTokens(w.caretaker.user.id, clientId);
    const { granted } = await connectGroups(w.caretaker, [{ groupId: second.id, scope: "read" }], clientId);
    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx)).map((g) => g.id)).toEqual(
      ok(granted).map((g) => g.id),
    );
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual(ended);
  });
});

describe("ending one group's grant of several", () => {
  /** The caretaker's client connected to both groups, with tokens. */
  const connectedTwice = async () => {
    const w = await world();
    const second = await secondGroup(w);
    const { clientId, granted } = await connectGroups(w.caretaker, [
      { groupId: w.group.id, scope: "readWrite" },
      { groupId: second.id, scope: "readWrite" },
    ]);
    await issueTokens(w.caretaker.user.id, clientId);
    const [here, there] = ok(granted);
    return { w, second, clientId, here: here!, there: there! };
  };
  const liveIds = async (w: World) =>
    ok(await connectorGrantService.listMine(w.caretaker.ctx))
      .map((g) => g.id)
      .sort();

  it("revoking one leaves the tokens and drops the consent; revoking the last ends the tokens", async () => {
    const { w, clientId, here, there } = await connectedTwice();
    ok(await connectorGrantService.revoke(w.caretaker.ctx, here.id));
    expect(await liveIds(w)).toEqual([there.id]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual({ ...live, consent: false });

    ok(await connectorGrantService.revoke(w.caretaker.ctx, there.id));
    expect(await liveIds(w)).toEqual([]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual(ended);
  });

  it("the switch going off ends only that group's grant", async () => {
    const { w, second, clientId, here } = await connectedTwice();
    ok(
      await careGroupService.update(w.owner.ctx, {
        filter: byId(second.id),
        data: { connectorsEnabled: false },
      }),
    );
    expect(await liveIds(w)).toEqual([here.id]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual({ ...live, consent: false });
  });

  it("leaving a group ends only that group's grant", async () => {
    const { w, clientId, there } = await connectedTwice();
    ok(await careGroupMemberService.leave(w.caretaker.ctx, w.group.id));
    expect(await liveIds(w)).toEqual([there.id]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual({ ...live, consent: false });
  });

  it("revokeAllForUser ends both and the tokens", async () => {
    const { w, clientId } = await connectedTwice();
    expect(ok(await connectorGrantService.revokeAllForUser(w.caretaker.user.id))).toEqual({ count: 2 });
    expect(await liveIds(w)).toEqual([]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual(ended);
  });
});

describe("connectorGrantService.verify", () => {
  it("answers whom a call is for and its group, as a plain member, without stamping; touchGrant stamps", async () => {
    const w = await world();
    const { clientId, grant } = await connect(w.caretaker, w.group.id);
    const verified = ok(
      await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate),
    );
    const { connectionKey, ...rest } = verified;
    expect(connectionKey).toBeTruthy();
    expect(rest).toEqual({
      authUser: { id: w.caretaker.user.id, roleNames: ["member"], groupRoles: { [w.group.id]: "caretaker" } },
      clientName: "Test Claude",
      groups: [
        {
          groupId: w.group.id,
          name: w.group.name,
          role: "caretaker",
          scope: "readWrite",
          readOnlyByOwner: false,
          filesEnabled: false,
          grantId: ok(grant).id,
          consentVersion: CONNECTOR_CONSENT_VERSION,
        },
      ],
    });
    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx))[0]?.lastUsedAt).toBeNull();
    expect(await connectorGrantService.touchGrant(ok(grant).id)).toBeNull();
    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx))[0]?.lastUsedAt).toBeTruthy();
  });

  it("lists every group of the connection, one key per member and client", async () => {
    const w = await world();
    const second = await secondGroup(w);
    const { clientId, granted } = await connectGroups(w.caretaker, [
      { groupId: w.group.id, scope: "readWrite" },
      { groupId: second.id, scope: "read" },
    ]);
    const verified = ok(
      await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate),
    );
    const byGroup = (a: { groupId: string }, b: { groupId: string }) => a.groupId.localeCompare(b.groupId);
    const names: Record<string, string> = { [w.group.id]: w.group.name, [second.id]: second.name };
    expect([...verified.groups].sort(byGroup)).toEqual(
      [...ok(granted)].sort(byGroup).map((g) => ({
        groupId: g.groupId,
        name: names[g.groupId],
        role: "caretaker",
        scope: g.scope,
        readOnlyByOwner: false,
        filesEnabled: false,
        grantId: g.id,
        consentVersion: CONNECTOR_CONSENT_VERSION,
      })),
    );
    expect(verified.authUser.groupRoles).toEqual({ [w.group.id]: "caretaker", [second.id]: "caretaker" });
    const again = ok(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate));
    expect(again.connectionKey).toBe(verified.connectionKey);
    const { clientId: other } = await connect(w.caretaker, w.group.id);
    const elsewhere = ok(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, other), validate));
    expect(elsewhere.connectionKey).not.toBe(verified.connectionKey);
  });

  it("drops a group whose switch is off or that the member left, and refuses when none is left", async () => {
    const w = await world();
    const second = await secondGroup(w);
    const third = await secondGroup(w);
    const { clientId } = await connectGroups(w.caretaker, [
      { groupId: w.group.id, scope: "read" },
      { groupId: second.id, scope: "read" },
      { groupId: third.id, scope: "read" },
    ]);
    const groupsNow = async () =>
      ok(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate))
        .groups.map((g) => g.groupId)
        .sort();
    // Switched off by hand, leaving the grant live: verify alone keeps it out.
    await getDb()
      .update(careGroupSchema)
      .set({ connectorsEnabled: false })
      .where(eq(careGroupSchema.id, second.id));
    expect(await groupsNow()).toEqual([w.group.id, third.id].sort());
    // Membership removed by hand, leaving the grant live.
    await getDb()
      .delete(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.id, (await membershipOf(third.id, w.caretaker.user.id)).id));
    expect(await groupsNow()).toEqual([w.group.id]);
    await getDb()
      .update(careGroupSchema)
      .set({ connectorsEnabled: false })
      .where(eq(careGroupSchema.id, w.group.id));
    expect(
      codeOf(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate)),
    ).toBe("connectorGrantService:invalidToken");
  });

  it("never carries staff powers through a connector", async () => {
    const staff = await createUser("staff", "admin");
    const { group } = await createGroup(staff);
    ok(
      await careGroupService.update(staff.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }),
    );
    const { clientId } = await connect(staff, group.id);
    const verified = ok(await connectorGrantService.verify(tokenFor(staff.user.id, clientId), validate));
    expect(verified.authUser.roleNames).toEqual(["member"]);
    expect(verified.authUser.groupRoles).toEqual({ [group.id]: "owner" });
  });

  it("refuses an unknown or expired token, and a token whose grant was revoked", async () => {
    const w = await world();
    const { clientId, grant } = await connect(w.owner, w.group.id);
    expect(codeOf(await connectorGrantService.verify("expired-or-unknown", validate))).toBe(
      "connectorGrantService:invalidToken",
    );
    const token = tokenFor(w.owner.user.id, clientId);
    ok(await connectorGrantService.revoke(w.owner.ctx, ok(grant).id));
    expect(codeOf(await connectorGrantService.verify(token, validate))).toBe(
      "connectorGrantService:invalidToken",
    );
  });

  it("refuses a removed member and a group switched off", async () => {
    const w = await world();
    const { clientId: caretakerClient } = await connect(w.caretaker, w.group.id);
    const { clientId: ownerClient } = await connect(w.owner, w.group.id);
    const membership = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: {
          groupId: { type: "eq", value: w.group.id },
          userId: { type: "eq", value: w.caretaker.user.id },
        },
      }),
    );
    ok(await careGroupMemberService.remove(w.owner.ctx, membership!.id));
    expect(
      codeOf(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, caretakerClient), validate)),
    ).toBe("connectorGrantService:invalidToken");

    ok(
      await careGroupService.update(w.owner.ctx, {
        filter: byId(w.group.id),
        data: { connectorsEnabled: false },
      }),
    );
    expect(codeOf(await connectorGrantService.verify(tokenFor(w.owner.user.id, ownerClient), validate))).toBe(
      "connectorGrantService:invalidToken",
    );
  });

  it("makes a demoted caretaker read only, and a token without group:write too", async () => {
    const w = await world();
    const { clientId } = await connect(w.caretaker, w.group.id);
    const readOnlyToken = tokenFor(w.caretaker.user.id, clientId, ["group:read", "offline_access"]);
    expect(ok(await connectorGrantService.verify(readOnlyToken, validate)).groups[0]?.scope).toBe("read");

    const membership = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: {
          groupId: { type: "eq", value: w.group.id },
          userId: { type: "eq", value: w.caretaker.user.id },
        },
      }),
    );
    ok(await careGroupMemberService.updateRole(w.owner.ctx, { id: membership!.id, role: "viewer" }));
    const verified = ok(
      await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate),
    );
    expect(verified.groups).toMatchObject([{ role: "viewer", scope: "read" }]);
  });
});

describe("connectorGrantService.verify's queries", () => {
  /** The statements `run` sends to the database. */
  const statements = async (run: () => Promise<unknown>) => {
    const query = vi.spyOn(getDb().$client, "query");
    try {
      await run();
      return query.mock.calls.map(([sent]) =>
        typeof sent === "string" ? sent : (sent as { text: string }).text,
      );
    } finally {
      query.mockRestore();
    }
  };

  it("looks up no registered app for an assistant's token, and still refuses an app's token with a grant", async () => {
    const w = await world();
    const { clientId } = await connect(w.caretaker, w.group.id);
    const token = tokenFor(w.caretaker.user.id, clientId);
    let verified: unknown;
    const sent = await statements(async () => {
      verified = await connectorGrantService.verify(token, validate);
    });
    expect(codeOf(verified)).toBe("ok");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((text) => text.includes('"registered_app"'))).toEqual([]);

    // An app's client (the plugin gives it a reference) holding group scopes and a live grant.
    const appClient = await newClient("Harbor Notes");
    await getDb()
      .update(oauthClientSchema)
      .set({ referenceId: "registered-apps" })
      .where(eq(oauthClientSchema.clientId, appClient));
    await getDb().insert(connectorGrantSchema).values({
      userId: w.caretaker.user.id,
      groupId: w.group.id,
      oauthClientId: appClient,
      clientName: "Harbor Notes",
      redirectHost: "harbor.example.com",
      scope: "readWrite",
      consentVersion: CONNECTOR_CONSENT_VERSION,
      consentedAt: "2026-01-01T00:00:00.000Z",
      createdBy: system.authUser.id,
      updatedBy: system.authUser.id,
    });
    expect(
      codeOf(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, appClient), validate)),
    ).toBe("connectorGrantService:invalidToken");
  });
});

describe("the easy roles (easy roles PRD)", () => {
  it("refuses an Easy helper's and an Easy viewer's authorisation, read only included", async () => {
    const w = await world();
    for (const role of ["easy_helper", "easy_viewer"] as const) {
      const who = await createUser(role);
      ok(await careGroupMemberService.create(system, { groupId: w.group.id, userId: who.user.id, role }));
      for (const scope of ["read", "readWrite"] as const)
        expect(codeOf((await connect(who, w.group.id, scope)).grant)).toBe(
          "connectorGrantService:scopeNotAllowed",
        );
    }
  });

  it("cuts a connected caretaker off when they become an Easy helper", async () => {
    const w = await world();
    const { clientId } = await connect(w.caretaker, w.group.id);
    ok(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate));

    const membership = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: {
          groupId: { type: "eq", value: w.group.id },
          userId: { type: "eq", value: w.caretaker.user.id },
        },
      }),
    );
    ok(await careGroupMemberService.updateRole(w.owner.ctx, { id: membership!.id, role: "easy_helper" }));
    expect(
      codeOf(await connectorGrantService.verify(tokenFor(w.caretaker.user.id, clientId), validate)),
    ).toBe("connectorGrantService:invalidToken");
  });
});

describe("listing and revoking", () => {
  it("lists a member's own connections, and the group's for its owners and admins only", async () => {
    const w = await world();
    const { grant: mine } = await connect(w.caretaker, w.group.id);
    const { grant: viewers } = await connect(w.viewer, w.group.id, "read");
    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx)).map((g) => g.id)).toEqual([ok(mine).id]);

    for (const manager of [w.owner, w.admin]) {
      const ids = ok(await connectorGrantService.listForGroup(manager.ctx, w.group.id)).map((g) => g.id);
      expect(ids.sort()).toEqual([ok(mine).id, ok(viewers).id].sort());
    }
    expect(codeOf(await connectorGrantService.listForGroup(w.caretaker.ctx, w.group.id))).toBe(
      "connectorGrantService:notAllowed",
    );
    const stranger = await createUser("stranger");
    expect(codeOf(await connectorGrantService.listForGroup(stranger.ctx, w.group.id))).toBe(
      "connectorGrantService:notMember",
    );
    // Never a token.
    expect(JSON.stringify(ok(await connectorGrantService.listMine(w.caretaker.ctx)))).not.toMatch(/token/i);
  });

  it("lets the member, an owner or an admin revoke, not another caretaker; tokens and consent go with it", async () => {
    const w = await world();
    const other = await createUser("other");
    ok(
      await careGroupMemberService.create(system, {
        groupId: w.group.id,
        userId: other.user.id,
        role: "caretaker",
      }),
    );

    for (const revoker of [w.caretaker, w.owner, w.admin]) {
      const { clientId, grant } = await connect(w.caretaker, w.group.id);
      await issueTokens(w.caretaker.user.id, clientId);
      expect(codeOf(await connectorGrantService.revoke(other.ctx, ok(grant).id))).toBe(
        "connectorGrantService:notFound",
      );
      expect(ok(await connectorGrantService.revoke(revoker.ctx, ok(grant).id))).toMatchObject({
        id: ok(grant).id,
      });
      expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual({
        access: false,
        refresh: false,
        consent: false,
      });
      expect(codeOf(await connectorGrantService.revoke(revoker.ctx, ok(grant).id))).toBe(
        "connectorGrantService:notFound",
      );
    }
  });
});

describe("the group switch and memberships", () => {
  it("is owners' only; off revokes every grant, and on restores none", async () => {
    const w = await world();
    const set = (who: World["owner"], on: boolean) =>
      careGroupService.update(who.ctx, { filter: byId(w.group.id), data: { connectorsEnabled: on } });
    expect(codeOf(await set(w.admin, false))).toBe("careGroupService:connectorsOwnerOnly");
    expect(codeOf(await set(w.caretaker, false))).toBe("careGroupService:connectorsOwnerOnly");

    const { clientId } = await connect(w.caretaker, w.group.id);
    await issueTokens(w.caretaker.user.id, clientId);
    await connect(w.viewer, w.group.id, "read");
    ok(await set(w.owner, false));
    expect(ok(await connectorGrantService.listForGroup(w.owner.ctx, w.group.id))).toEqual([]);
    expect(await tokensLive(w.caretaker.user.id, clientId)).toEqual({
      access: false,
      refresh: false,
      consent: false,
    });

    ok(await set(w.owner, true));
    expect(ok(await connectorGrantService.listForGroup(w.owner.ctx, w.group.id))).toEqual([]);
    // Admins still rename the group as before.
    ok(await careGroupService.update(w.admin.ctx, { filter: byId(w.group.id), data: { name: "Renamed" } }));
  });

  it("ends a member's connections to the group when they leave or are removed, not to other groups", async () => {
    const w = await world();
    const { group: second } = await createGroup(w.owner, [{ user: w.caretaker.user, role: "caretaker" }]);
    ok(
      await careGroupService.update(w.owner.ctx, {
        filter: byId(second.id),
        data: { connectorsEnabled: true },
      }),
    );
    await connect(w.caretaker, w.group.id);
    const { grant: elsewhere } = await connect(w.caretaker, second.id);
    ok(await careGroupMemberService.leave(w.caretaker.ctx, w.group.id));
    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx)).map((g) => g.id)).toEqual([
      ok(elsewhere).id,
    ]);

    const { clientId } = await connect(w.viewer, w.group.id, "read");
    await issueTokens(w.viewer.user.id, clientId);
    const membership = ok(
      await careGroupMemberModel.get({
        ...system,
        filter: {
          groupId: { type: "eq", value: w.group.id },
          userId: { type: "eq", value: w.viewer.user.id },
        },
      }),
    );
    ok(await careGroupMemberService.remove(w.admin.ctx, membership!.id));
    expect(ok(await connectorGrantService.listMine(w.viewer.ctx))).toEqual([]);
    expect(await tokensLive(w.viewer.user.id, clientId)).toEqual({
      access: false,
      refresh: false,
      consent: false,
    });
  });

  it("deletes every connection with the account", async () => {
    const w = await world();
    const { clientId } = await connect(w.viewer, w.group.id, "read");
    await issueTokens(w.viewer.user.id, clientId);
    ok(await userService.remove(system, { filter: byId(w.viewer.user.id) }));
    const left = await getDb()
      .select()
      .from(connectorGrantSchema)
      .where(eq(connectorGrantSchema.userId, w.viewer.user.id));
    expect(left).toEqual([]);
    const access = await getDb()
      .select()
      .from(oauthAccessTokenSchema)
      .where(eq(oauthAccessTokenSchema.userId, w.viewer.user.id));
    expect(access).toEqual([]);
  });
});

describe("connectorGrantService.revokeAllForUser", () => {
  it("ends every live grant of the account, in every group, with tokens and consent, and no one else's", async () => {
    const w = await world();
    const { group: second } = await createGroup(w.owner, [{ user: w.caretaker.user, role: "caretaker" }]);
    ok(
      await careGroupService.update(w.owner.ctx, {
        filter: byId(second.id),
        data: { connectorsEnabled: true },
      }),
    );
    const here = await connect(w.caretaker, w.group.id);
    const there = await connect(w.caretaker, second.id);
    await issueTokens(w.caretaker.user.id, here.clientId);
    await issueTokens(w.caretaker.user.id, there.clientId);
    const theirs = await connect(w.viewer, w.group.id, "read");
    await issueTokens(w.viewer.user.id, theirs.clientId);

    expect(ok(await connectorGrantService.revokeAllForUser(w.caretaker.user.id))).toEqual({ count: 2 });

    expect(ok(await connectorGrantService.listMine(w.caretaker.ctx))).toEqual([]);
    const ended = { access: false, refresh: false, consent: false };
    expect(await tokensLive(w.caretaker.user.id, here.clientId)).toEqual(ended);
    expect(await tokensLive(w.caretaker.user.id, there.clientId)).toEqual(ended);
    expect(ok(await connectorGrantService.listMine(w.viewer.ctx)).map((g) => g.id)).toEqual([
      ok(theirs.grant).id,
    ]);
    expect(await tokensLive(w.viewer.user.id, theirs.clientId)).toEqual({
      access: true,
      refresh: true,
      consent: true,
    });
    // Nothing left: a second call ends none.
    expect(ok(await connectorGrantService.revokeAllForUser(w.caretaker.user.id))).toEqual({ count: 0 });
  });
});
