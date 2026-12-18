// The web app's door for connectors (server only; see data.ts for why
// .server/): /connect's loader and action, /mcp, and the discovery
// documents. Members' own AI assistants; the work is in
// @caretook/api's connectors module.
import type { ConnectedTo, ConnectPage, ConnectRefusal } from "@caretook/api";

import {
  appSignInUrl,
  connectMember,
  createMcpHandler,
  loadConnectPage,
  protectedResourceMetadata as resourceMetadata,
  resourceMetadataUrl,
  submitConnectPage,
} from "@caretook/api";
import {
  allowedOrigins,
  clientIpOf,
  connectorAuthServerMetadata,
  connectorOpenIdConfiguration,
  getAuthConfig,
  getAuthUser,
  validateConnectorToken,
} from "@caretook/auth";
import { isError, logError } from "@caretook/data";
import { redirect } from "react-router";
import { accountUrls } from "~/lib/auth/accountUrls";
import { signInUrl } from "~/lib/core/redirect";

export type { ConnectGroup, ConnectPage, ConnectRefusal, OffGroup } from "@caretook/api";

/** The success step's data: who was connected where, and the client's redirect (with its code). */
export type ConnectSuccessData = ConnectedTo & { redirect: string };

/** Our public origin (BETTER_AUTH_URL, which deploys keep equal to APP_URL). */
const origin = () => (getAuthConfig().baseURL ?? "http://localhost:5173").replace(/\/$/, "");

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

/** RFC 9728's protected-resource metadata for /mcp: where to get a token, and what for. */
export const protectedResourceMetadata = () =>
  Response.json(resourceMetadata(origin()), { headers: { "cache-control": "public, max-age=300" } });

/** RFC 8414's authorization-server metadata (the plugin's), at the root as well as under the issuer. */
export const authorizationServerMetadata = (request: Request) => connectorAuthServerMetadata(request);

/** OpenID Connect's discovery document (the plugin's), at the root as well as under the issuer. */
export const openIdConfiguration = (request: Request) => connectorOpenIdConfiguration(request);

// ---------------------------------------------------------------------------
// /mcp
// ---------------------------------------------------------------------------

let mcp: ReturnType<typeof createMcpHandler> | undefined;

export const handleMcpRequest = (request: Request) => {
  mcp ??= createMcpHandler({
    resourceMetadataUrl: resourceMetadataUrl(origin()),
    validate: validateConnectorToken(),
    allowedOrigins: [origin(), ...allowedOrigins()],
  });
  return mcp(request, { clientIp: clientIpOf(request.headers) });
};

// ---------------------------------------------------------------------------
// /connect
// ---------------------------------------------------------------------------

const failed = (event: string, error: Parameters<typeof logError>[1]) => {
  logError(event, error, { procedure: "connect" });
  return new Response("Something went wrong", { status: 500 });
};

const searchOf = (request: Request) => new URL(request.url).search.replace(/^\?/, "");

/** Sign-in for someone signed out: a registered app's request comes back to its continue page, any other here. */
const signInFor = async (request: Request) => {
  const forApp = await appSignInUrl(searchOf(request));
  if (isError(forApp)) throw failed("connect: app lookup failed", forApp);
  return forApp ?? signInUrl(request);
};

/**
 * The signed-in member, or a redirect to sign in and come back; past a
 * rate limit, its Response as is. Read live, not from the 3-minute cookie
 * cache (B-140): consent mints 30-day tokens, so a session ended elsewhere
 * must not still grant one.
 */
const requireMember = async (request: Request) => {
  const authUser = await connectMember(request, {
    getAuthUser: (headers) => getAuthUser(headers, { live: true }),
  });
  if (authUser instanceof Response) throw authUser;
  if (isError(authUser)) throw failed("connect: session lookup failed", authUser);
  if (!authUser) throw redirect(await signInFor(request));
  return authUser;
};

/**
 * The consent page's data; signed out, sign in first and come back. A
 * registered app's request goes to its continue page; someone who owes
 * Caretook's terms agrees to them first and comes back to the same address.
 */
export const loadConnect = async (request: Request): Promise<Exclude<ConnectPage, { state: "terms" }>> => {
  const page = await loadConnectPage(await requireMember(request), searchOf(request));
  if (isError(page)) throw failed("connect: load failed", page);
  if (page.state === "redirect") throw redirect(page.to);
  if (page.state === "terms") {
    const { pathname, search } = new URL(request.url);
    throw redirect(accountUrls.agree(pathname + search));
  }
  return page;
};

/**
 * Connect or cancel. Cancel goes straight back to the assistant; Connect
 * answers with the success step's data (the page returns to the assistant
 * from there); a refusal comes back with what to fix: a key the page words
 * in its language, or a service's own message.
 */
export const submitConnect = async (
  request: Request,
  form: FormData,
): Promise<ConnectRefusal | { error: string } | { connected: ConnectSuccessData }> => {
  const authUser = await requireMember(request);
  const outcome = await submitConnectPage({
    authUser,
    search: searchOf(request),
    headers: request.headers,
    form,
  });
  if (isError(outcome)) throw failed("connect: submit failed", outcome);
  if (!("redirect" in outcome)) return outcome;
  if (outcome.connected) return { connected: { ...outcome.connected, redirect: outcome.redirect } };
  throw redirect(outcome.redirect);
};
