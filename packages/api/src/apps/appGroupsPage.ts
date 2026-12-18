import type { AppError, AuthUser } from "@caretook/data";
import type { IpLimits, UserLimits } from "../rateLimit";

import { allowedOrigins, getAuthConfig, getAuthUser } from "@caretook/auth";
import { appGroupService, isError, registeredAppService } from "@caretook/data";
import { appSignInPath, connectMember } from "../connectors/connect";
import { needsTwoFactor } from "../procedures";

// /accounts/<slug>/groups's server side, framework-free so its integration
// test drives the same code the page does. A person turns a registered app on
// or off for the care groups they own or administer; until it's on, the app
// can't tell a group exists. Turning on waits for two-factor sign-in as a
// manager's work does; turning off never does. Signed out, the app's sign-in
// page and back here; an unknown or turned-off app is not found. Done goes to
// the app's home address, never to one from the link. Every request is
// counted per IP before the session is read, and per person after it
// (`connectMember`); a post must come from our own origin.

/** The route the page's requests are counted on (its `CALL_LIMITS` key). */
export const APP_GROUPS_ROUTE = "/accounts/:slug/groups";

/** The page's own path for `slug`. */
export const appGroupsPath = (slug: string) => `/accounts/${encodeURIComponent(slug)}/groups`;

/** The app as the page shows it. */
export type AppGroupsApp = { slug: string; name: string; hasLogo: boolean; homeUrl: string };

/** A group the person manages, and whether the app is on for it. */
export type AppGroupsItem = { id: string; name: string; on: boolean };

export type AppGroupsPage =
  | { state: "notFound" }
  /** Where to go instead of the page: sign-in, then back here. */
  | { state: "redirect"; to: string }
  | { state: "groups"; userId: string; app: AppGroupsApp; groups: AppGroupsItem[] };

/**
 * Why a switch didn't move: `twoFactor` (turning on waits for two-factor
 * sign-in), `notFound` (not a group they manage, or the app is gone),
 * `otherUser` (another account's session now), `invalid` (a malformed form).
 */
export type AppGroupsRefusal = "twoFactor" | "notFound" | "otherUser" | "invalid";

export type AppGroupsOutcome =
  | { ok: true; groupId: string; on: boolean }
  | { ok: false; groupId: string; error: AppGroupsRefusal }
  /** The request is answered with this instead (a 429, a 400 for no client IP, or 403 for another origin). */
  | { response: Response }
  | { redirect: string };

type PageArgs = {
  request: Request;
  slug: string;
  /** The session reader (the web app reads it live: a session ended elsewhere turns nothing on). */
  readAuthUser?: (headers: Headers) => Promise<AuthUser | null | AppError>;
  ipLimits?: IpLimits;
  userLimits?: UserLimits;
};

const liveSession = (headers: Headers) => getAuthUser(headers, { live: true });

/** The app at `slug` when it exists and is on; null otherwise. */
const liveApp = async (slug: string) => {
  const app = await registeredAppService.publicBySlug(slug);
  if (isError(app)) return app;
  return app?.enabled ? app : null;
};

/** The person, counted before and after the session read (`connectMember`); a Response past a limit. */
const personOf = ({ request, readAuthUser = liveSession, ipLimits, userLimits }: PageArgs) =>
  connectMember(request, { getAuthUser: readAuthUser, ipLimits, userLimits, route: APP_GROUPS_ROUTE });

/** Our own origin (`BETTER_AUTH_URL`), with the origins trusted to call us (the native app's, when on). */
const ourOrigins = () => {
  const base = getAuthConfig().baseURL;
  const own = base ? [new URL(base).origin] : [];
  return [...own, ...allowedOrigins()];
};

/**
 * Whether a post came from one of our origins: its `Origin`, else its
 * `Referer`'s. Neither, or `null`, is refused: a cross-site form can't be
 * told from one without them.
 */
export const postedFromOurOrigin = (request: Request) => {
  const origin = request.headers.get("origin");
  let from: string | null = origin && origin !== "null" ? origin : null;
  if (!from) {
    const referer = request.headers.get("referer");
    if (referer && URL.canParse(referer)) from = new URL(referer).origin;
  }
  return from !== null && ourOrigins().includes(from);
};

/**
 * The page for the request's person: the groups they own or administer, each
 * with the app on or off. `notFound` for an unknown or turned-off app;
 * signed out, a redirect to the app's sign-in and back.
 */
export const loadAppGroups = async (args: PageArgs): Promise<AppGroupsPage | AppError | Response> => {
  const authUser = await personOf(args);
  if (authUser instanceof Response || isError(authUser)) return authUser;
  const app = await liveApp(args.slug);
  if (isError(app)) return app;
  if (!app) return { state: "notFound" };
  if (!authUser) return { state: "redirect", to: appSignInPath(appGroupsPath(app.slug)) };
  const groups = await appGroupService.managed({ authUser }, { appId: app.id });
  if (isError(groups)) return groups.code === "appGroupService:notFound" ? { state: "notFound" } : groups;
  return {
    state: "groups",
    userId: authUser.id,
    app: { slug: app.slug, name: app.name, hasLogo: app.hasLogo, homeUrl: app.homeUrl },
    groups,
  };
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One switch: the form's `groupId` and `intent` (`on` or `off`). Turning on
 * first asks for two-factor sign-in as a manager's work does. A group they
 * don't own or administer, or a gone app, is `notFound`. The form's
 * `forUser` is whom the page was shown to: under anyone else's session
 * nothing changes. Signed out, sign in first.
 */
export const submitAppGroups = async (
  args: PageArgs & { form: FormData },
): Promise<AppGroupsOutcome | AppError> => {
  const { request, slug, form } = args;
  if (!postedFromOurOrigin(request)) return { response: new Response("Forbidden", { status: 403 }) };
  const authUser = await personOf(args);
  if (authUser instanceof Response) return { response: authUser };
  if (isError(authUser)) return authUser;
  if (!authUser) return { redirect: appSignInPath(appGroupsPath(slug)) };

  const groupId = field(form, "groupId");
  const intent = field(form, "intent");
  if (!UUID.test(groupId) || (intent !== "on" && intent !== "off"))
    return { ok: false, groupId, error: "invalid" };
  const forUser = form.get("forUser");
  if (forUser !== null && forUser !== authUser.id) return { ok: false, groupId, error: "otherUser" };

  const app = await liveApp(slug);
  if (isError(app)) return app;
  if (!app) return { ok: false, groupId, error: "notFound" };
  const on = intent === "on";
  if (on && (await needsTwoFactor(authUser, { asManager: true })))
    return { ok: false, groupId, error: "twoFactor" };

  const target = { appId: app.id, groupId };
  const turned = on
    ? await appGroupService.turnOn({ authUser }, target)
    : await appGroupService.turnOff({ authUser }, target);
  if (isError(turned)) {
    // Out of their reach, or only a caretaker or viewer there: alike, not found.
    if (turned.code === "appGroupService:notFound" || turned.code === "appGroupService:managersOnly")
      return { ok: false, groupId, error: "notFound" };
    return turned;
  }
  return { ok: true, groupId, on };
};
