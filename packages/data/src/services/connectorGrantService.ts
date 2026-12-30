import type { GroupRoleName } from "../constants";
import type { ConnectorGrant, ConnectorScope, Tx } from "../db";
import type { AuthUser } from "../permissions";
import type { ServiceContext } from "./types";

import { GROUP_MANAGER_ROLES, SYSTEM_USER } from "../constants";
import { withTransaction } from "../db";
import {
  CONNECTOR_CONSENT_VERSION,
  CONNECTOR_OAUTH_SCOPES,
  connectorClientName,
  effectiveScope,
  isConnectorScope,
  readOnlyByOwner,
  scopesForRole,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careGroupModel, connectorGrantModel, userModel } from "../models";
import { isSystemUser } from "../permissions";
import { demoLocked } from "./demoLock";
import * as registeredAppService from "./registeredAppService";

// A member's own AI assistant connected to their care groups.
// The OAuth plugin (packages/auth) issues the tokens; a connection (a member
// and a client) holds one grant per group it reaches, saying what it may do
// there. Every /mcp call goes through `verify`, which rechecks the
// membership, the role and the switch of each group. Every write here is the
// system's, after checking the actor; ending a grant drops its consent and,
// with the connection's last live grant, its tokens, in the same transaction.

export const schemaName = connectorGrantModel.schemaName;

const live = { revokedAt: { type: "isNull" as const } };

/** What a token is, as the OAuth plugin validated it: only an active token gets here. */
export type ValidatedToken = { userId: string; clientId: string; scopes: readonly string[] };
/** Validates an access token through the plugin; null when it's unknown, expired or revoked. */
export type ValidateToken = (token: string) => Promise<ValidatedToken | null>;

/** A grant as the member and the group's managers see it (never a token). */
export type ConnectorGrantView = Pick<
  ConnectorGrant,
  "id" | "userId" | "groupId" | "clientName" | "redirectHost" | "scope" | "consentedAt" | "lastUsedAt"
>;

const toView = (grant: ConnectorGrant): ConnectorGrantView => ({
  id: grant.id,
  userId: grant.userId,
  groupId: grant.groupId,
  clientName: grant.clientName,
  redirectHost: grant.redirectHost,
  scope: grant.scope,
  consentedAt: grant.consentedAt,
  lastUsedAt: grant.lastUsedAt,
});

const hostOf = (uri: string) => {
  try {
    return new URL(uri).host || null;
  } catch {
    return null;
  }
};

/**
 * End grants and what the plugin issued for them, inside `tx`, after they're
 * revoked: for each member and client touched, the consent goes (the next
 * authorize comes back to /connect), and the tokens end only when no live
 * grant is left for them (the other groups keep working).
 */
const endGrants = async (grants: readonly ConnectorGrant[], tx: Tx) => {
  const connections = new Map<string, { userId: string; clientId: string }>();
  for (const grant of grants) {
    connections.set(JSON.stringify([grant.userId, grant.oauthClientId]), {
      userId: grant.userId,
      clientId: grant.oauthClientId,
    });
  }
  for (const { userId, clientId } of connections.values()) {
    const consent = await connectorGrantModel.endConsent(userId, clientId, tx);
    if (consent) return consent;
    const left = await connectorGrantModel.listLive(userId, clientId, tx);
    if (isError(left)) return left;
    if (left.length > 0) continue;
    const ended = await connectorGrantModel.revokeTokens(userId, clientId, tx);
    if (ended) return ended;
  }
  return null;
};

/** A group to connect and the scope asked for it. */
export type GrantGroup = { groupId: string; scope: ConnectorScope };

/** Refuses the actor connecting `groupId` at `scope`: null when allowed. */
const refusal = async (actor: AuthUser, { groupId, scope }: GrantGroup, tx: Tx) => {
  if (!isConnectorScope(scope)) return newError({ code: "connectorGrantService:invalid" });
  const role = await careGroupMemberModel.getRole(groupId, actor.id, { tx });
  if (isError(role)) return role;
  if (!role) return newError({ code: "connectorGrantService:notMember" });
  const group = await careGroupModel.getById(groupId, { authUser: actor, tx });
  if (isError(group)) return group;
  if (!group) return newError({ code: "connectorGrantService:notMember" });
  if (!group.connectorsEnabled) return newError({ code: "connectorGrantService:disabled" });
  if (!scopesForRole(role).includes(scope))
    return newError({ code: "connectorGrantService:scopeNotAllowed" });
  if (!scopesForRole(role, group.connectorsReadOnly).includes(scope))
    return newError({ code: "connectorGrantService:groupReadOnly" });
  return null;
};

/**
 * Connect `clientId` to each of `groups` for the actor, from the consent
 * page. Each group's switch must be on, the actor a member, and `readWrite`
 * needs a writer's role; the first group that fails refuses the whole list
 * (its code), and nothing changes. `redirectUri` is the authorize request's
 * (one the client registered); its host is shown beside the client's name.
 * The member and client's live set is replaced, with its tokens and
 * consent, by one grant per group, each recording the consent version.
 * Returns the new grants, in `groups`' order.
 */
export const grantGroups = async (
  ctx: ServiceContext,
  { clientId, redirectUri, groups }: { clientId: string; redirectUri: string; groups: readonly GrantGroup[] },
) => {
  const locked = demoLocked();
  if (locked) return locked;
  return withTransaction(async (tx) => {
    const actor = ctx.authUser;
    if (!actor || isSystemUser(actor)) return newError({ code: "permissions:unauthenticated" });
    const groupIds = new Set(groups.map((g) => g.groupId));
    if (groups.length === 0 || groupIds.size !== groups.length) {
      return newError({ code: "connectorGrantService:invalid" });
    }
    for (const asked of groups) {
      const refused = await refusal(actor, asked, tx);
      if (refused) return refused;
    }

    const client = await connectorGrantModel.getClient(clientId, tx);
    if (isError(client)) return client;
    const host = hostOf(redirectUri);
    if (!client || client.disabled || !host || !client.redirectUris.includes(redirectUri)) {
      return newError({ code: "connectorGrantService:invalid" });
    }

    const replaced = await connectorGrantModel.revokeForClient(actor.id, clientId, SYSTEM_USER.id, tx);
    if (isError(replaced)) return replaced;
    const ended = await endGrants(replaced, tx);
    if (ended) return ended;

    const consentedAt = new Date().toISOString();
    const views: ConnectorGrantView[] = [];
    for (const { groupId, scope } of groups) {
      const created = await connectorGrantModel.create({
        authUser: SYSTEM_USER,
        tx,
        data: {
          userId: actor.id,
          groupId,
          oauthClientId: clientId,
          clientName: connectorClientName(client.name),
          redirectHost: host,
          scope,
          consentVersion: CONNECTOR_CONSENT_VERSION,
          consentedAt,
        },
      });
      if (isError(created)) return created;
      if (!created) return newError({ code: "baseModel:create:nothingCreated" });
      views.push(toView(created));
    }
    return views;
  }, ctx);
};

/**
 * Connect `clientId` to one group for the actor: `grantGroups` with one
 * group. Returns its grant.
 */
export const grant = async (
  ctx: ServiceContext,
  {
    clientId,
    groupId,
    scope,
    redirectUri,
  }: { clientId: string; groupId: string; scope: ConnectorScope; redirectUri: string },
) => {
  const locked = demoLocked();
  if (locked) return locked;
  const granted = await grantGroups(ctx, { clientId, redirectUri, groups: [{ groupId, scope }] });
  if (isError(granted)) return granted;
  return granted[0] ?? newError({ code: "baseModel:create:nothingCreated" });
};

/** A registered client's name (as we show it) and redirect URIs, for the consent page; null when unknown or disabled. */
export const client = async (clientId: string) => {
  const found = await connectorGrantModel.getClient(clientId);
  if (isError(found)) return found;
  if (!found || found.disabled) return null;
  return {
    clientId: found.clientId,
    name: connectorClientName(found.name),
    redirectUris: found.redirectUris,
  };
};

/** One group a verified connection reaches, as it stands now. */
export type VerifiedGroup = {
  groupId: string;
  /** The group's name, for a call to name its group by. */
  name: string;
  role: GroupRoleName;
  scope: ConnectorScope;
  /** The group's read-only setting is what stops this connection writing. */
  readOnlyByOwner: boolean;
  /** The group's owner lets assistants see files. */
  filesEnabled: boolean;
  grantId: string;
  /** The consent words' version the grant was given under (what it allows to be sent). */
  consentVersion: string;
};

/** What a verified token may do: whom it acts for, through which client, and in which groups now. */
export type VerifiedConnection = {
  /** The member, as a plain member: staff powers never reach a connector. */
  authUser: AuthUser;
  clientName: string;
  /** The connection (the member and the client), for counting its calls. */
  connectionKey: string;
  /** Each live grant whose group still passes the checks, oldest consent first; never empty. */
  groups: VerifiedGroup[];
};

/**
 * The only way into /mcp. Validates `accessToken` through the plugin
 * (`validate`), loads the connection's live grants, then rechecks on every
 * call that the account is enabled and, per group, that the member still
 * belongs to it and its switch is on, narrowing each grant's scope to the
 * member's current role, the group's read-only setting and the token's own
 * scopes. A group that fails is left out; none left, or any other refusal,
 * is `invalidToken`: the assistant has to reconnect. A registered app's
 * token is always `invalidToken`, whatever its scopes: apps never reach a
 * care group. It doesn't stamp
 * `last_used_at`: `touchGrant` does, for the grant a call used.
 */
export const verify = async (accessToken: string, validate: ValidateToken) => {
  const refused = () => newError({ code: "connectorGrantService:invalidToken" });
  const token = await validate(accessToken);
  if (!token) return refused();
  if (!token.scopes.includes(CONNECTOR_OAUTH_SCOPES.read)) return refused();
  // A registered app's client has a `reference_id`: its grants, if any, aren't listed.
  const found = await connectorGrantModel.listLiveForAssistant(token.userId, token.clientId);
  if (isError(found)) return found;
  const first = found[0];
  if (!first) return refused();

  const user = await userModel.getWholeById(token.userId, { authUser: SYSTEM_USER });
  if (isError(user)) return user;
  if (!user || user.disabledAt) return refused();

  const tokenCanWrite = token.scopes.includes(CONNECTOR_OAUTH_SCOPES.write);
  const groups: VerifiedGroup[] = [];
  for (const grant of found) {
    const role = await careGroupMemberModel.getRole(grant.groupId, grant.userId);
    if (isError(role)) return role;
    if (!role) continue;
    const group = await careGroupModel.getById(grant.groupId, { authUser: SYSTEM_USER });
    if (isError(group)) return group;
    if (!group?.connectorsEnabled) continue;
    const allowed = effectiveScope(grant.scope, role, group.connectorsReadOnly);
    if (!allowed) continue;
    groups.push({
      groupId: grant.groupId,
      name: group.name,
      role,
      scope: allowed === "readWrite" && tokenCanWrite ? "readWrite" : "read",
      readOnlyByOwner: readOnlyByOwner(grant.scope, role, group.connectorsReadOnly, tokenCanWrite),
      filesEnabled: group.connectorsFilesEnabled,
      grantId: grant.id,
      consentVersion: grant.consentVersion,
    });
  }
  if (groups.length === 0) return refused();

  return {
    authUser: {
      id: token.userId,
      roleNames: ["member"],
      groupRoles: Object.fromEntries(groups.map((g) => [g.groupId, g.role])),
    },
    clientName: first.clientName,
    connectionKey: JSON.stringify([token.userId, token.clientId]),
    groups,
  } satisfies VerifiedConnection;
};

/** Stamp a grant's `last_used_at` (the one a call used), at most once a minute. */
export const touchGrant = (grantId: string) => connectorGrantModel.touch(grantId);

/**
 * Disconnect grant `grantId`: the member's own, or any in a group the actor
 * owns or administers. Its consent goes, and its tokens stop working when it
 * was the connection's last live grant, in the same transaction.
 */
export const revoke = (ctx: ServiceContext, grantId: string) =>
  withTransaction(async (tx) => {
    const visible = await connectorGrantModel.getById(grantId, { ...ctx, tx });
    if (isError(visible)) return visible;
    if (!visible || visible.revokedAt) return newError({ code: "connectorGrantService:notFound" });

    const revoked = await connectorGrantModel.revoke(grantId, { authUser: ctx.authUser, tx });
    if (isError(revoked)) return revoked;
    if (!revoked) return newError({ code: "connectorGrantService:notAllowed" });

    const ended = await endGrants([revoked], tx);
    if (ended) return ended;
    return toView(revoked);
  }, ctx);

/** A connection as the lists show it: whether the group's owner is why it can only read. */
export type ConnectorConnectionView = ConnectorGrantView & { readOnlyByOwner: boolean };

/** Adds `readOnlyByOwner` from each grant, its member's current role and its group's setting. */
const withReadOnlyByOwner = async (ctx: ServiceContext, grants: readonly ConnectorGrant[]) => {
  const readOnly = new Map<string, boolean>();
  const views: ConnectorConnectionView[] = [];
  for (const found of grants) {
    if (!readOnly.has(found.groupId)) {
      const group = await careGroupModel.getById(found.groupId, { authUser: SYSTEM_USER, tx: ctx.tx });
      if (isError(group)) return group;
      readOnly.set(found.groupId, group?.connectorsReadOnly ?? false);
    }
    const role = await careGroupMemberModel.getRole(found.groupId, found.userId, { tx: ctx.tx });
    if (isError(role)) return role;
    views.push({
      ...toView(found),
      readOnlyByOwner: readOnlyByOwner(found.scope, role, readOnly.get(found.groupId) ?? false),
    });
  }
  return views;
};

/** The actor's live connections, every group (Settings → Devices). */
export const listMine = async (ctx: ServiceContext) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const res = await connectorGrantModel.list({
    ...ctx,
    filter: { userId: { type: "eq", value: ctx.authUser.id }, ...live },
    orderBy: [{ field: "consentedAt", direction: "desc" }],
  });
  if (isError(res)) return res;
  return withReadOnlyByOwner(ctx, res.data);
};

/** Every member's live connections to `groupId`: its owners and admins only (the Assistants page). */
export const listForGroup = async (ctx: ServiceContext, groupId: string) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  if (!isSystemUser(ctx.authUser)) {
    const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, ctx);
    if (isError(role)) return role;
    if (!role) return newError({ code: "connectorGrantService:notMember" });
    if (!GROUP_MANAGER_ROLES.some((manager) => manager === role)) {
      return newError({ code: "connectorGrantService:notAllowed" });
    }
  }
  const res = await connectorGrantModel.list({
    ...ctx,
    filter: { groupId: { type: "eq", value: groupId }, ...live },
    orderBy: [{ field: "consentedAt", direction: "desc" }],
  });
  if (isError(res)) return res;
  return withReadOnlyByOwner(ctx, res.data);
};

/**
 * A member left or was removed: their grants for the group end with the
 * membership (their other groups' stay). Runs as the system inside the
 * caller's transaction.
 */
export const revokeForMember = async (tx: Tx, groupId: string, userId: string) => {
  const revoked = await connectorGrantModel.revokeForMember(groupId, userId, SYSTEM_USER.id, tx);
  if (isError(revoked)) return revoked;
  return endGrants(revoked, tx);
};

/** The group's switch went off: every member's grant for it ends. Inside the caller's transaction. */
export const revokeForGroup = async (tx: Tx, groupId: string) => {
  const revoked = await connectorGrantModel.revokeForGroup(groupId, SYSTEM_USER.id, tx);
  if (isError(revoked)) return revoked;
  const ended = await endGrants(revoked, tx);
  return ended ?? { count: revoked.length };
};

/** Every live grant of the account ends, in every group and client, with their tokens and consent; how many. */
export const revokeAssistantsForUser = async (tx: Tx, userId: string) => {
  const revoked = await connectorGrantModel.revokeForUser(userId, SYSTEM_USER.id, tx);
  if (isError(revoked)) return revoked;
  const ended = await endGrants(revoked, tx);
  return ended ?? { count: revoked.length };
};

/** The account's tokens for every registered app end: the app asks them to sign in again. */
export const endAppSignIns = async (tx: Tx, userId: string) => {
  const apps = await registeredAppService.clientIds(tx);
  if (isError(apps)) return apps;
  for (const clientId of apps) {
    const failed = await connectorGrantModel.revokeTokens(userId, clientId, tx);
    if (failed) return failed;
  }
  return null;
};

/**
 * The account's sessions ended everywhere (a password reset, "sign out
 * everywhere", staff's sign-out-all or disable): its assistants go
 * (`revokeAssistantsForUser`), and its sign-ins to registered apps
 * (`endAppSignIns`). Runs as the system, inside `tx` when given
 * (staff's transactions), else its own. Returns how many grants ended.
 */
export const revokeAllForUser = (userId: string, tx?: Tx) =>
  withTransaction(
    async (inner) => {
      const assistants = await revokeAssistantsForUser(inner, userId);
      if (isError(assistants)) return assistants;
      return (await endAppSignIns(inner, userId)) ?? assistants;
    },
    tx ? { tx } : {},
  );
