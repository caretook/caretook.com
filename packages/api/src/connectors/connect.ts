import type { AppError, AuthUser, ConnectorScope, GroupRoleName } from "@caretook/data";
import type { Auth } from "@caretook/auth";
import type { IpLimits, UserLimits } from "../rateLimit";

import { getAuth, isSignedConnectQuery } from "@caretook/auth";
import {
  assistantRequestService,
  careGroupService,
  careRecipientService,
  CONNECTOR_OAUTH_SCOPES,
  connectorGrantService,
  isConnectorScope,
  isEasyRole,
  isOwnerRole,
  isError,
  legalAcceptanceService,
  readOnlyByOwner,
  registeredAppService,
  scopesForRole,
  SYSTEM_USER,
  userModel,
} from "@caretook/data";
import { limitSignedInRoute } from "../rateLimit";

// /connect's server side, framework-free so the OAuth
// integration test drives the same code the page does. Better Auth's OAuth
// plugin sends the member to /connect with a signed authorize request; the
// page shows the client, the groups whose owners turned Assistants on and
// the scopes the member's role allows; Connect records a grant per ticked
// group and tells the plugin, which answers with the client's redirect (and
// a code).

/** What the signed query names: the client, where it goes back to, and the scopes it asked for. */
export type ConnectRequest = { clientId: string; redirectUri: string; scopes: string[]; search: string };

/** A group the member may connect (the switch is on), with the scopes they may pick, narrowest first. */
export type ConnectGroup = {
  id: string;
  name: string;
  recipientName: string | null;
  role: GroupRoleName;
  scopes: readonly ConnectorScope[];
  /** The group's owner is why this member and client can only read here. */
  readOnlyByOwner: boolean;
};

/**
 * A group of the member's whose switch is off, for the "no
 * group allows assistants" state: a member who isn't an owner asks its
 * owners from there. `askedAt` is their last request (null: never, or an owner).
 */
export type OffGroup = {
  id: string;
  name: string;
  recipientName: string | null;
  role: GroupRoleName;
  askedAt: string | null;
};

export type ConnectPage =
  | { state: "invalid" }
  /** The member owes Caretook's terms: they agree first, then come back with the same request. */
  | { state: "terms" }
  | {
      state: "consent";
      /** Whom the page was loaded for; its form and its calls name them. */
      userId: string;
      client: { name: string; redirectHost: string };
      groups: ConnectGroup[];
      /** Filled only when `groups` is empty. */
      offGroups: OffGroup[];
    };

/** Who was connected where, for the success step: `groupName` names every group ("A and B"). */
export type ConnectedTo = { groupName: string; clientName: string };

/**
 * Connect's outcome: where to send the member (the client, with a code or
 * access denied), or what to fix. A connection also says what was connected,
 * so the page shows the success step before it returns.
 */
/**
 * Why Connect connected nothing, as a key under `connectPage.refused` the page
 * words in its own language; `name` is who is signed in now, for `otherUser`.
 */
export type ConnectRefusal =
  | { refused: "otherUser"; name: string }
  | {
      refused:
        | "expired"
        | "termsOwed"
        | "otherUserUnnamed"
        | "chooseGroup"
        | "chooseScope"
        | "tickConsent"
        | "noRead"
        | "invalid";
    };

/** Connect's answer: the client's redirect, a refusal by key, or a service's own message (`error`). */
export type ConnectOutcome =
  { redirect: string; connected?: ConnectedTo } | ConnectRefusal | { error: string };

const hostOf = (uri: string) => {
  try {
    return new URL(uri).host || null;
  } catch {
    return null;
  }
};

/** The authorize request in `search` (without "?"), if the plugin signed it and it's fresh (10 minutes). */
export const signedConnectRequest = async (
  search: string,
  auth: () => Auth = getAuth,
): Promise<ConnectRequest | null> => {
  const params = new URLSearchParams(search);
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  if (!clientId || !redirectUri || !params.get("sig")) return null;
  if (!(await isSignedConnectQuery(search, auth))) return null;
  return { clientId, redirectUri, scopes: (params.get("scope") ?? "").split(" ").filter(Boolean), search };
};

const asksToWrite = (scopes: readonly string[]) => scopes.includes(CONNECTOR_OAUTH_SCOPES.write);

/**
 * What the page offers in a group: the role's scopes under the group's
 * read-only setting, write only if the client asked for it. The owner is the
 * reason only when this member and client could write with the setting off.
 */
export const connectChoices = (
  role: GroupRoleName,
  groupReadOnly: boolean,
  requested: readonly string[],
) => ({
  scopes: scopesForRole(role, groupReadOnly).filter((s) => s === "read" || asksToWrite(requested)),
  readOnlyByOwner: readOnlyByOwner("readWrite", role, groupReadOnly, asksToWrite(requested)),
});

/** The OAuth scopes to accept for a grant of `scope`: only ones the client asked for. */
export const acceptedOAuthScopes = (scope: ConnectorScope, requested: readonly string[]) => {
  const wanted: string[] = [CONNECTOR_OAUTH_SCOPES.read, CONNECTOR_OAUTH_SCOPES.offline];
  if (scope === "readWrite") wanted.push(CONNECTOR_OAUTH_SCOPES.write);
  return requested.filter((s) => wanted.includes(s));
};

/** The member's groups, each with its role and the recipient's name. */
const memberGroups = async (authUser: AuthUser) => {
  const groups = await careGroupService.list({ authUser }, { paginate: { page: 1, limit: 100 } });
  if (isError(groups)) return groups;
  const recipients = groups.data.length
    ? await careRecipientService.list(
        { authUser },
        { filter: { groupId: { type: "inArray", value: groups.data.map((g) => g.id) } } },
      )
    : { data: [] };
  if (isError(recipients)) return recipients;
  return groups.data.flatMap((group) => {
    const role = authUser.groupRoles?.[group.id];
    // The easy roles never connect an assistant: their groups aren't offered.
    if (!role || isEasyRole(role)) return [];
    const recipient = recipients.data.find((r) => r.groupId === group.id);
    return [
      {
        id: group.id,
        name: group.name,
        recipientName: recipient ? recipient.preferredName || recipient.name : null,
        role,
        enabled: group.connectorsEnabled,
        groupReadOnly: group.connectorsReadOnly,
      },
    ];
  });
};

type MemberGroup = Exclude<Awaited<ReturnType<typeof memberGroups>>, AppError>[number];

const eligibleGroups = (groups: MemberGroup[], requested: readonly string[]) =>
  groups
    .filter((g) => g.enabled)
    .map(({ enabled: _enabled, groupReadOnly, ...group }): ConnectGroup => ({
      ...group,
      ...connectChoices(group.role, groupReadOnly, requested),
    }));

/** The groups with the switch off, with the member's last request to each one's owners. */
const offGroups = async (authUser: AuthUser, groups: MemberGroup[]) => {
  const off: OffGroup[] = [];
  for (const { enabled, groupReadOnly: _groupReadOnly, ...group } of groups) {
    if (enabled) continue;
    let askedAt: string | null = null;
    if (!isOwnerRole(group.role)) {
      const last = await assistantRequestService.latest({ authUser }, group.id);
      if (isError(last)) return last;
      askedAt = last ? new Date(last.requestedAt).toISOString() : null;
    }
    off.push({ ...group, askedAt });
  }
  return off;
};

/** The web route the member check counts requests on. */
const CONNECT_ROUTE = "/connect";

/**
 * The signed-in member for a /connect request (or another signed-in web route's, by `route`): counted on the per-IP
 * signed-in ceiling before the session is read, and on the member's
 * per-user default once it is. Resolves to the member, null when signed
 * out, the session reader's error, or the Response to answer with (a 429
 * with `retry-after`, or production's 400 for no client IP). The session
 * reader is injected (the web app reads it live); the limits are the
 * process's unless given.
 */
export const connectMember = async (
  request: Request,
  {
    getAuthUser,
    ipLimits,
    userLimits,
    route = CONNECT_ROUTE,
  }: {
    getAuthUser: (headers: Headers) => Promise<AuthUser | null | AppError>;
    ipLimits?: IpLimits;
    userLimits?: UserLimits;
    /** The route the requests are counted on (its `CALL_LIMITS` key); /connect unless given. */
    route?: string;
  },
): Promise<AuthUser | null | AppError | Response> => {
  const limits = { ipLimits, userLimits };
  const ipRefused = await limitSignedInRoute(request, route, limits);
  if (ipRefused) return ipRefused;
  const authUser = await getAuthUser(request.headers);
  if (!authUser || isError(authUser)) return authUser;
  const userRefused = await limitSignedInRoute(request, route, { ...limits, authUser });
  return userRefused ?? authUser;
};

/** Where /connect sends a person instead of showing its page. */
export type ConnectRedirect = { state: "redirect"; to: string };

/** A registered app's continue page for `slug`, with the signed query (without "?"). */
export const appContinuePath = (slug: string, search: string) =>
  `/accounts/${encodeURIComponent(slug)}/continue?${search}`;

/** Sign-in, then back to `continuePath`: the sign-in page carries the app's name and logo from it. */
export const appSignInPath = (continuePath: string) =>
  `/sign-in?${new URLSearchParams({ redirectTo: continuePath }).toString()}`;

/**
 * A registered app's request, which never shows the consent page: its
 * continue page with the same signed query, or `invalid` when the app is
 * turned off. Null for anything else (an assistant's request).
 */
const appRequestRoute = async (
  signed: ConnectRequest,
): Promise<ConnectRedirect | { state: "invalid" } | null | AppError> => {
  const app = await registeredAppService.byClientId(signed.clientId);
  if (isError(app) || !app) return app;
  if (!app.enabled) return { state: "invalid" };
  return { state: "redirect", to: appContinuePath(app.slug, signed.search) };
};

/**
 * Where /connect sends someone signed out when the request is a registered
 * app's: sign-in, then the app's continue page with the same signed query.
 * Null for any other request (the web app's own sign-in, back to /connect),
 * an unsigned or expired one, or a turned-off app's (refused once signed in).
 */
export const appSignInUrl = async (search: string, auth: () => Auth = getAuth) => {
  const signed = await signedConnectRequest(search, auth);
  if (!signed) return null;
  const route = await appRequestRoute(signed);
  if (isError(route)) return route;
  if (route?.state !== "redirect") return null;
  return appSignInPath(route.to);
};

/**
 * The consent page for a signed-in member; `invalid` for a query the plugin
 * didn't sign, an expired one, or a turned-off app's; `terms` while the
 * member owes Caretook's terms. A registered app's request goes to the app's
 * continue page instead, owed or not (that page asks for the app's terms).
 */
export const loadConnectPage = async (
  authUser: AuthUser,
  search: string,
  auth: () => Auth = getAuth,
): Promise<ConnectPage | ConnectRedirect | AppError> => {
  const signed = await signedConnectRequest(search, auth);
  if (!signed) return { state: "invalid" };
  const route = await appRequestRoute(signed);
  if (isError(route)) return route;
  if (route) return route;
  const owes = await legalAcceptanceService.owesTerms(authUser.id);
  if (isError(owes)) return owes;
  if (owes) return { state: "terms" };
  const client = await connectorGrantService.client(signed.clientId);
  if (isError(client)) return client;
  const host = hostOf(signed.redirectUri);
  if (!client || !host) return { state: "invalid" };
  const mine = await memberGroups(authUser);
  if (isError(mine)) return mine;
  const groups = eligibleGroups(mine, signed.scopes);
  const off = groups.length ? [] : await offGroups(authUser, mine);
  if (isError(off)) return off;
  return {
    state: "consent",
    userId: authUser.id,
    client: { name: client.name, redirectHost: host },
    groups,
    offGroups: off,
  };
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** Names for a sentence: "A", "A and B", "A, B and C". */
export const joinedNames = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * The ticked groups (each a repeated `groupId`) and the scope picked for
 * each (`scope:<groupId>`).
 */
const tickedGroups = (form: FormData) => {
  const ids = [
    ...new Set(form.getAll("groupId").filter((v): v is string => typeof v === "string" && v !== "")),
  ];
  return ids.map((groupId) => ({
    groupId,
    scope: field(form, `scope:${groupId}`),
  }));
};

/**
 * Connect, or cancel. Connecting records a grant for each ticked group (its
 * scope, the consent version), then the plugin's consent for the union of
 * their OAuth scopes, which answers with the client's redirect and a code.
 * Cancelling answers with access denied and connects nothing; while the
 * member owes Caretook's terms, Connect is refused. The form's
 * `forUser` is whom the page was shown to: under anyone else's session
 * Connect is refused before any grant or code, and the page loads again for
 * them with the same request. It only refuses, never grants; a form without
 * one is its session's. `headers` are the member's request's (their session).
 */
export const submitConnectPage = async (
  {
    authUser,
    search,
    headers,
    form,
  }: { authUser: AuthUser; search: string; headers: Headers; form: FormData },
  auth: () => Auth = getAuth,
): Promise<ConnectOutcome | AppError> => {
  const signed = await signedConnectRequest(search, auth);
  if (!signed) return { refused: "expired" };
  const consent = (body: { accept: boolean; scope?: string }) =>
    auth().api.oauth2Consent({ body: { ...body, oauth_query: signed.search }, headers });

  if (field(form, "intent") === "cancel") return { redirect: (await consent({ accept: false })).url };

  // Nothing is connected before Caretook's terms are agreed to.
  const owes = await legalAcceptanceService.owesTerms(authUser.id);
  if (isError(owes)) return owes;
  if (owes) return { refused: "termsOwed" };

  // A page shown to someone else: they ticked and agreed, not whoever is signed in now.
  const forUser = form.get("forUser");
  if (forUser !== null && forUser !== authUser.id) {
    const me = await userModel.getWholeById(authUser.id, { authUser: SYSTEM_USER });
    if (isError(me)) return me;
    return me?.name ? { refused: "otherUser", name: me.name } : { refused: "otherUserUnnamed" };
  }

  const asked = tickedGroups(form);
  if (!asked.length) return { refused: "chooseGroup" };
  const picked: { groupId: string; scope: ConnectorScope }[] = [];
  for (const { groupId, scope } of asked) {
    if (!isConnectorScope(scope)) return { refused: "chooseScope" };
    picked.push({ groupId, scope });
  }
  if (field(form, "consent") !== "on") return { refused: "tickConsent" };

  const accepted = acceptedOAuthScopes(
    picked.some((g) => g.scope === "readWrite") ? "readWrite" : "read",
    signed.scopes,
  );
  if (!accepted.includes(CONNECTOR_OAUTH_SCOPES.read)) return { refused: "noRead" };
  const mayWrite = accepted.includes(CONNECTOR_OAUTH_SCOPES.write);
  const granted = await connectorGrantService.grantGroups(
    { authUser },
    {
      clientId: signed.clientId,
      redirectUri: signed.redirectUri,
      groups: picked.map(({ groupId, scope }) => ({
        groupId,
        scope: scope === "readWrite" && mayWrite ? "readWrite" : "read",
      })),
    },
  );
  if (isError(granted)) {
    if (granted.code === "connectorGrantService:invalid") return { refused: "invalid" };
    if (String(granted.code).startsWith("connectorGrantService:")) return { error: granted.message };
    return granted;
  }

  let redirect: string;
  try {
    redirect = (await consent({ accept: true, scope: accepted.join(" ") })).url;
  } catch (error) {
    // The plugin refused: nothing reaches a group without its tokens, but take every grant back.
    for (const grant of granted) await connectorGrantService.revoke({ authUser }, grant.id);
    throw error;
  }
  const names: string[] = [];
  for (const { groupId } of picked) {
    const group = await careGroupService.getById({ authUser }, groupId);
    if (isError(group)) return group;
    names.push(group?.name ?? "your care group");
  }
  return {
    redirect,
    connected: { groupName: joinedNames(names), clientName: granted[0]?.clientName ?? "" },
  };
};
