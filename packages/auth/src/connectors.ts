import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import type { ValidatedToken } from "@caretook/data";

import { AsyncLocalStorage } from "node:async_hooks";

import { getOAuthProviderApi, oauthProvider, verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { createAuthEndpoint } from "better-auth/api";
import { isError, staffCan, userModel } from "@caretook/data";
import {
  OAUTH_SCOPES,
  oauthAccessTokenSchema,
  oauthClientAssertionSchema,
  oauthClientResourceSchema,
  oauthClientSchema,
  oauthConsentSchema,
  oauthRefreshTokenSchema,
  oauthResourceSchema,
} from "@caretook/data/schema";

// Connecting a member's own AI assistant: Better Auth's
// OAuth 2.1 provider plugin issues the tokens, and a grant in
// connector_grant (connectorGrantService) says which one group they reach.
//
//   - Authorization code with PKCE (S256 only), dynamic registration for
//     public clients (as Claude and ChatGPT register), rotating refresh
//     tokens (30 days), revocation, and the authorization-server metadata.
//   - Access tokens are opaque (1 hour), stored hashed: revocable at once,
//     and the jwt plugin stays PowerSync's.
//   - The login step and the consent step are both /connect: it sends the
//     member to /sign-in?redirectTo=… first, then shows our consent page
//     (one group, the scope, the consent text).
//   - Registered apps sign people in with OpenID Connect through the same
//     plugin: confidential clients with the identity scopes only, an ID
//     token signed HS256 with the client's secret, and userinfo.
//   - No session-backed client admin over HTTP: registration is the only way
//     in for assistants, and a session on it is refused. Server side, staff
//     who may manage registered apps create, update, rotate and delete those apps'
//     clients (registeredApps.ts, inside `asStaffClientCall`).

/** Our consent page, which is also where the plugin sends a signed-out member. */
export const CONNECT_PAGE = "/connect";

/** BETTER_AUTH_URL when it's unset (local development). */
export const LOCAL_AUTH_ORIGIN = "http://localhost:5173";

/** The MCP endpoint, the protected resource assistants' tokens are issued for. */
export const mcpResourceUrl = (origin: string) => `${origin.replace(/\/$/, "")}/mcp`;

/** The apps' API, the protected resource registered apps' tokens are issued for. */
export const apiResourceUrl = (origin: string) => `${origin.replace(/\/$/, "")}/api/v1`;

// The plugin's endpoints we don't use (client and consent admin, OIDC's
// logout): 404 over HTTP, and discovery leaves the logout endpoint out
// (`servedDiscovery`). `clientPrivileges` refuses the client admin ones
// anyway. Userinfo stays on for registered apps (it needs `openid`, which
// only their clients hold).
export const CONNECTOR_DISABLED_PATHS = [
  "/oauth2/create-client",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/update-client",
  "/oauth2/delete-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/client/rotate-keys",
  "/oauth2/public-client",
  "/oauth2/public-client-prelogin",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
  "/oauth2/end-session",
  "/oauth2/end-session/confirm",
  "/admin/oauth2/create-client",
  "/admin/oauth2/update-client",
  "/admin/oauth2/resources",
];

/** The plugin's discovery documents, under the issuer (`/api/auth`) or at the root. */
const DISCOVERY_PATH = /\/\.well-known\/(openid-configuration|oauth-authorization-server)(\/|$)/;

/**
 * A discovery document as served: the plugin's, without `end_session_endpoint`
 * (OIDC's logout is off, so it would 404). The plugin has no option to drop it.
 */
export const servedDiscovery = async (response: Response) => {
  if (response.status !== 200 || !response.body) return response;
  const document = (await response.json()) as Record<string, unknown>;
  delete document.end_session_endpoint;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(document), { status: response.status, headers });
};

/** The identity scopes a registered app's client holds (OpenID Connect). */
export const APP_IDENTITY_SCOPES = ["openid", "profile", "email"] as const;

/** The scope for the apps' API: the person's groups as the app sees them. */
export const APP_API_SCOPE = "app_groups";

/** Every scope a registered app's client holds: identity, the API's, and refresh tokens. */
export const APP_CLIENT_SCOPES = [...APP_IDENTITY_SCOPES, APP_API_SCOPE, "offline_access"] as const;

/** The scopes only registered apps' clients hold, which an open registration never gets. */
const APP_ONLY_SCOPES: readonly string[] = [...APP_IDENTITY_SCOPES, APP_API_SCOPE];

/**
 * An open registration's body with the apps' scopes (identity and the
 * API's) dropped from its `scope` (none left: the connector scopes), or null
 * when it names none: an
 * assistant asking for every advertised scope still registers, with the
 * connector scopes only. The plugin would refuse the whole registration.
 */
export const connectorRegistrationBody = (path: string, body: unknown) => {
  if (path !== "/oauth2/register" || !body || typeof body !== "object") return null;
  const scope = (body as Record<string, unknown>).scope;
  if (typeof scope !== "string") return null;
  const asked = scope.split(" ").filter(Boolean);
  const kept = asked.filter((s) => !APP_ONLY_SCOPES.includes(s));
  if (kept.length === asked.length) return null;
  return { ...body, scope: (kept.length ? kept : OAUTH_SCOPES).join(" ") };
};

type ClaimsInfo = {
  user: {
    name?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    image?: string | null;
  };
  scopes: readonly string[];
};

/**
 * A registered app's claims about the person, the same in the ID token and
 * at userinfo (both need `openid`, which only apps' clients hold): always
 * `name`, `email` and `email_verified`, whichever identity scopes the app
 * asked for, and `picture` only when the account has one. `sub` (the user
 * id) is the plugin's.
 */
export const appIdentityClaims = ({ user }: ClaimsInfo) => ({
  name: user.name ?? undefined,
  email: user.email ?? undefined,
  email_verified: user.emailVerified === true,
  picture: user.image || undefined,
});

/** The one owner of every registered app's client, so any staff member who may manage apps manages each. */
export const APP_CLIENT_REFERENCE = "registered-apps";

/**
 * The client actions staff may take, server side only (the paths stay off over
 * HTTP). `delete` only takes back a client whose issue failed part way.
 */
const STAFF_CLIENT_ACTIONS: readonly string[] = ["create", "update", "rotate", "delete"];

/**
 * Set only around registeredApps.ts's own calls into the plugin, so a staff
 * action is never allowed over HTTP: a staff member's cookie on
 * `/oauth2/register` (which asks for `create`) is refused, as any member's is.
 */
const staffClientCall = new AsyncLocalStorage<true>();

/** Run `call` as a server-side staff client action (create, update, rotate, delete, and linking a client to the API). */
export const asStaffClientCall = <T>(call: () => Promise<T>) => staffClientCall.run(true, call);

/** Whether the account behind live session `sessionId`, read through the user model, may manage registered apps. */
const mayManageApps = async (userId: string, sessionId: string) => {
  const facts = await userModel.getAuthFacts(userId, sessionId);
  return Boolean(facts && !isError(facts) && !facts.disabledAt && staffCan(facts.roleNames, "apps.manage"));
};

/** The OAuth provider plugin, configured for connectors and registered apps. `origin` is BETTER_AUTH_URL. */
export const connectorOAuthProvider = (origin: string) => {
  const resource = mcpResourceUrl(origin);
  const api = apiResourceUrl(origin);
  const plugin = oauthProvider({
    // The identity scopes are only for registered apps' clients, which staff
    // make server side: assistants register with the connector scopes alone
    // (identity scopes asked for are dropped first, in auth.ts's before
    // hook, by `connectorRegistrationBody`). Discovery is the plugin's OpenID
    // Connect metadata (ID tokens signed HS256 with the client's secret,
    // opaque access tokens), and advertises only the connector scopes: an
    // assistant may copy them into its authorize, and would get
    // `invalid_scope` for an identity one. Apps are told their scopes.
    scopes: [...OAUTH_SCOPES, ...APP_ONLY_SCOPES],
    advertisedMetadata: { scopes_supported: [...OAUTH_SCOPES] },
    clientRegistrationDefaultScopes: [...OAUTH_SCOPES],
    clientRegistrationAllowedScopes: [...OAUTH_SCOPES],
    customIdTokenClaims: appIdentityClaims,
    customUserInfoClaims: appIdentityClaims,
    loginPage: CONNECT_PAGE,
    consentPage: CONNECT_PAGE,
    grantTypes: ["authorization_code", "refresh_token"],
    allowDynamicClientRegistration: true,
    allowUnauthenticatedClientRegistration: true,
    // A client that omits application_type is native when its redirect is
    // loopback or a custom scheme (desktop clients), else web.
    clientRegistrationDefaultApplicationType: "infer",
    accessTokenExpiresIn: 60 * 60,
    refreshTokenExpiresIn: 30 * 24 * 60 * 60,
    disableJwtPlugin: true,
    // Two protected resources: /mcp for assistants, /api/v1 for registered
    // apps. A client reaches only the resources it's linked to: open
    // registration links /mcp alone; staff's server-side calls link an app's
    // client to /api/v1 (`resourcePrivileges`).
    resources: [
      { identifier: resource, name: "Caretook" },
      { identifier: api, name: "Caretook API", allowedScopes: [...APP_CLIENT_SCOPES] },
    ],
    clientRegistrationDefaultResources: [resource],
    clientPrivileges: async ({ action, user, session }) =>
      staffClientCall.getStore() === true &&
      !!user &&
      !!session &&
      STAFF_CLIENT_ACTIONS.includes(action) &&
      (await mayManageApps(user.id, session.id)),
    clientReference: () => APP_CLIENT_REFERENCE,
    // One resource action, linking a client to the API, inside a staff
    // client call by a session that may manage apps; nothing else.
    resourcePrivileges: async ({ action, resourceId, user, session }) =>
      staffClientCall.getStore() === true &&
      action === "link" &&
      resourceId === api &&
      !!user &&
      !!session &&
      (await mayManageApps(user.id, session.id)),
  });
  // The plugin answers its discovery paths under the issuer itself, before
  // any endpoint or response hook runs: its answer is trimmed here.
  const onRequest = plugin.onRequest;
  return {
    ...plugin,
    onRequest: async (request: Request, ctx: Parameters<typeof onRequest>[1]) => {
      const result = await onRequest(request, ctx);
      return result && "response" in result && DISCOVERY_PATH.test(new URL(request.url).pathname)
        ? { response: await servedDiscovery(result.response) }
        : result;
    },
  };
};

const bodyString = (body: unknown, key: string) => {
  const value = body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" ? value : "";
};

/** A Standard Schema for `{ [key]: string }` bodies (this package has no zod of its own). */
const stringBody = <K extends string>(key: K) => ({
  "~standard": {
    version: 1 as const,
    vendor: "caretook",
    validate: (value: unknown) =>
      bodyString(value, key)
        ? { value: value as Record<K, string> }
        : { issues: [{ message: `${key} is required` }] },
    types: undefined as unknown as { input: Record<K, string>; output: Record<K, string> },
  },
});

/**
 * `token` as the plugin validated it, when it's active and `audienceOk`
 * accepts its audience (the resources it names; none: an empty list).
 */
const activeToken = async (
  ctx: GenericEndpointContext,
  token: string,
  audienceOk: (audience: readonly string[]) => boolean,
): Promise<{ active: false } | ({ active: true } & ValidatedToken)> => {
  const plugin = ctx.context.getPlugin("oauth-provider");
  if (!token || !plugin) return { active: false };
  let payload: Awaited<ReturnType<ReturnType<typeof getOAuthProviderApi>["requireActiveAccessToken"]>>;
  try {
    payload = await getOAuthProviderApi(ctx, plugin.options).requireActiveAccessToken(token);
  } catch (error) {
    // An unknown, expired or revoked token is the plugin's APIError.
    if (error && typeof error === "object" && "status" in error) return { active: false };
    throw error;
  }
  const audience = payload.aud === undefined ? [] : [payload.aud].flat().map(String);
  if (!audienceOk(audience)) return { active: false };
  const userId = typeof payload.sub === "string" ? payload.sub : "";
  const clientId = typeof payload.client_id === "string" ? payload.client_id : "";
  if (!userId || !clientId) return { active: false };
  const scopes = typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [];
  return { active: true, userId, clientId, scopes };
};

/**
 * Three server-only endpoints over the plugin (never served over HTTP):
 * validating a connector's access token for /mcp (one naming no resource
 * counts as /mcp's), a registered app's for the API (it must name
 * /api/v1), and checking the signed query the plugin sent to /connect
 * before the page shows it.
 */
export const connectorTokens = (origin: string) =>
  ({
    id: "caretook-connectors",
    endpoints: {
      verifyConnectorToken: createAuthEndpoint(
        "/connector/verify-token",
        { method: "POST", body: stringBody("token"), metadata: { SERVER_ONLY: true } },
        async (ctx): Promise<{ active: false } | ({ active: true } & ValidatedToken)> =>
          activeToken(ctx, bodyString(ctx.body, "token"), (audience) =>
            audience.length === 0 ? true : audience.includes(mcpResourceUrl(origin)),
          ),
      ),
      verifyAppToken: createAuthEndpoint(
        "/app/verify-token",
        { method: "POST", body: stringBody("token"), metadata: { SERVER_ONLY: true } },
        async (ctx): Promise<{ active: false } | ({ active: true } & ValidatedToken)> =>
          activeToken(ctx, bodyString(ctx.body, "token"), (audience) =>
            audience.includes(apiResourceUrl(origin)),
          ),
      ),
      checkConnectorQuery: createAuthEndpoint(
        "/connector/check-query",
        { method: "POST", body: stringBody("query"), metadata: { SERVER_ONLY: true } },
        async (ctx) => ({
          valid: await verifyOAuthQueryParams(bodyString(ctx.body, "query"), ctx.context.secret),
        }),
      ),
    },
  }) satisfies BetterAuthPlugin;

/** The plugin's models (Better Auth's names) → our tables (db/schema/auth/oauth.ts). */
export const connectorAuthSchema = {
  oauthClient: oauthClientSchema,
  oauthResource: oauthResourceSchema,
  oauthClientResource: oauthClientResourceSchema,
  oauthRefreshToken: oauthRefreshTokenSchema,
  oauthAccessToken: oauthAccessTokenSchema,
  oauthConsent: oauthConsentSchema,
  oauthClientAssertion: oauthClientAssertionSchema,
};
