import type { AppError, AuthUser, GoogleCalendarClient } from "@caretook/data";

import { googleConnectionService, isError, logError } from "@caretook/data";
import type { IpLimits, UserLimits } from "../rateLimit";

import { z } from "zod";
import { limitSignedInRoute } from "../rateLimit";

// Connecting Google Calendar: the web-only
// `/api/google/connect` (a plain link from the Google card: it sends the
// member on to Google's consent page) and `/api/google/callback` (where
// Google sends them back). Both end on a redirect: to Google, or back to
// the group's Calendar & reminders page with `?google=<outcome>`. A GET
// navigation, not a form post, so `form-action 'self'` doesn't block the
// redirect to Google. The state is the member's own, single use, for 10
// minutes; a bad or expired one is refused. Each counts as a signed-in
// call: per IP before the state or session is read, then per user.

/** What the settings page is told, in `?google=`. */
export const GOOGLE_OUTCOMES = [
  "connected",
  "expired",
  "denied",
  "unavailable",
  "otherAccount",
  "failed",
] as const;
export type GoogleOutcome = (typeof GOOGLE_OUTCOMES)[number];

type Deps = {
  getAuthUser: (headers: Headers) => Promise<AuthUser | null | AppError>;
  client?: GoogleCalendarClient | null;
  now?: Date;
  /** The limits to count on (tests); the process's otherwise. */
  ipLimits?: IpLimits;
  userLimits?: UserLimits;
};

const CONNECT_ROUTE = "/api/google/connect";
const CALLBACK_ROUTE = "/api/google/callback";

const groupIdZ = z.uuid();
const settingsPath = (groupId: string) => `/app/groups/${groupId}/settings/calendar`;

const redirectTo = (location: string) =>
  new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

const back = (groupId: string | null, outcome: GoogleOutcome) =>
  redirectTo(groupId ? `${settingsPath(groupId)}?google=${outcome}` : `/app?google=${outcome}`);

/**
 * Google isn't set up here, or the demo locks it: not a failure, nothing
 * logged; the page tells it as news (info), not an error.
 */
const unavailableHere = (code: string) =>
  code === "googleConnectionService:notConfigured" || code === "demo:locked";

const signIn = (path: string) => redirectTo(`/sign-in?redirectTo=${encodeURIComponent(path)}`);

const actor = async (request: Request, deps: Deps) => {
  const authUser = await deps.getAuthUser(request.headers);
  if (isError(authUser)) {
    logError("calendars: Google connect couldn't read the session", authUser);
    return null;
  }
  return authUser;
};

/**
 * `GET /api/google/connect?groupId=…&forUser=…`: on to Google's consent page,
 * for a member of the group. `forUser` is whom the page with the link was
 * loaded for: under anyone else's session it's refused, so a tab still
 * showing one person never connects the next one's calendar. It only
 * refuses, never grants, and goes nowhere else; a link without one is its
 * session's.
 */
export const handleGoogleConnect = async (request: Request, deps: Deps) => {
  const limits = { ipLimits: deps.ipLimits, userLimits: deps.userLimits };
  const ipRefused = await limitSignedInRoute(request, CONNECT_ROUTE, limits);
  if (ipRefused) return ipRefused;
  const params = new URL(request.url).searchParams;
  const forUser = params.get("forUser");
  const parsed = groupIdZ.safeParse(params.get("groupId"));
  if (!parsed.success) return new Response(null, { status: 404 });
  const groupId = parsed.data;
  const authUser = await actor(request, deps);
  if (!authUser) return signIn(settingsPath(groupId));
  const userRefused = await limitSignedInRoute(request, CONNECT_ROUTE, { ...limits, authUser });
  if (userRefused) return userRefused;
  if (forUser !== null && forUser !== authUser.id) return back(groupId, "expired");
  const started = await googleConnectionService.start({ authUser }, groupId, {
    ...(deps.client !== undefined && { client: deps.client }),
    now: deps.now,
  });
  if (isError(started)) {
    if (started.code === "googleConnectionService:notMember") return new Response(null, { status: 404 });
    if (unavailableHere(started.code)) return back(groupId, "unavailable");
    logError("calendars: Google connect failed", started, { groupId });
    return back(groupId, "failed");
  }
  return redirectTo(started.url);
};

/** `GET /api/google/callback?code=…&state=…` (or `?error=…`): finish connecting, then back to the page. */
export const handleGoogleCallback = async (request: Request, deps: Deps) => {
  const limits = { ipLimits: deps.ipLimits, userLimits: deps.userLimits };
  const ipRefused = await limitSignedInRoute(request, CALLBACK_ROUTE, limits);
  if (ipRefused) return ipRefused;
  const params = new URL(request.url).searchParams;
  const state = params.get("state") ?? "";
  const code = params.get("code") ?? "";
  // Read before `complete` uses the state up: where to send the member back.
  const groupId = state ? await googleConnectionService.stateGroup(state) : null;
  if (params.get("error")) return back(groupId, "denied");
  if (!state || !code) return back(groupId, "expired");
  const authUser = await actor(request, deps);
  if (!authUser) return back(groupId, "expired");
  const userRefused = await limitSignedInRoute(request, CALLBACK_ROUTE, { ...limits, authUser });
  if (userRefused) return userRefused;
  const done = await googleConnectionService.complete(
    { authUser },
    { code, state },
    {
      ...(deps.client !== undefined && { client: deps.client }),
      now: deps.now,
    },
  );
  if (!isError(done)) return back(done.groupId, "connected");
  if (done.code === "googleConnectionService:badState" || done.code === "googleConnectionService:notMember")
    return back(groupId, "expired");
  if (done.code === "googleConnectionService:otherAccount") return back(groupId, "otherAccount");
  if (unavailableHere(done.code)) return back(groupId, "unavailable");
  logError("calendars: Google callback failed", done, { groupId: groupId ?? undefined });
  return back(groupId, "failed");
};
