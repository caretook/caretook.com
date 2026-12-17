import type { AppError, AuthUser } from "@caretook/data";
import type { Auth } from "@caretook/auth";

import { APP_CLIENT_SCOPES, getAuth } from "@caretook/auth";
import { isError, registeredAppService } from "@caretook/data";
import { signedConnectRequest } from "../connectors/connect";

// /accounts/<slug>/continue's server side, framework-free so its integration
// test drives the same code the page does. /connect sends a registered app's
// signed authorize request here. With the app's current terms accepted, the
// plugin's consent for the identity scopes is given at once and the person
// goes on to the app with a code; without, the page asks the app's terms (its
// links and one checkbox), and Continue records the acceptance and the
// consent. Cancel answers the app with access denied. Apps get identity only:
// nothing here reaches a care group, a grant or care data.

/** The app as the terms page shows it. */
export type AppContinueApp = {
  slug: string;
  name: string;
  hasLogo: boolean;
  termsUrl: string;
  privacyUrl: string;
};

export type AppContinuePage =
  | { state: "invalid" }
  /** Where to go instead of a page: sign-in, or on to the app (with a code). */
  | { state: "redirect"; to: string }
  | {
      state: "terms";
      /** Whom the page was loaded for; its form names them. */
      userId: string;
      app: AppContinueApp;
    };

/** Why Continue didn't go on: the request expired or the app is off, no tick, or another account now. */
export type AppContinueRefusal = "invalid" | "notTicked" | "otherUser";

export type AppContinueOutcome = { redirect: string } | { error: AppContinueRefusal };

/** The continue page's own address for `slug`, with the signed query. */
export const appContinuePath = (slug: string, search: string) =>
  `/accounts/${encodeURIComponent(slug)}/continue?${search}`;

/**
 * The signed request and its app, when the plugin signed it, it's fresh, its
 * client is the app at `slug`, and the app is on. Null otherwise.
 */
const appRequest = async (slug: string, search: string, auth: () => Auth) => {
  const signed = await signedConnectRequest(search, auth);
  if (!signed) return null;
  const app = await registeredAppService.byClientId(signed.clientId);
  if (isError(app)) return app;
  if (!app?.enabled || app.slug !== slug) return null;
  return { signed, app };
};

type AppRequest = Exclude<Awaited<ReturnType<typeof appRequest>>, AppError | null>;

/** The plugin's answer for the request: consent to the identity scopes it asked for, or deny it. */
const consent = async (request: AppRequest, accept: boolean, headers: Headers, auth: () => Auth) => {
  const identity = request.signed.scopes.filter((s) => (APP_CLIENT_SCOPES as readonly string[]).includes(s));
  const body =
    accept && identity.length
      ? { accept, scope: identity.join(" "), oauth_query: request.signed.search }
      : { accept, oauth_query: request.signed.search };
  return (await auth().api.oauth2Consent({ body, headers })).url;
};

/**
 * The continue page for `authUser` (null: signed out, sent to the app's
 * sign-in and back here). With the app's current terms accepted, it consents
 * and sends them on to the app; otherwise the terms page. `invalid` for a
 * query the plugin didn't sign, an expired one, another app's, or a
 * turned-off app's. `headers` are the person's request's (their session).
 */
export const loadAppContinue = async (
  {
    authUser,
    slug,
    search,
    headers,
  }: { authUser: AuthUser | null; slug: string; search: string; headers: Headers },
  auth: () => Auth = getAuth,
): Promise<AppContinuePage | AppError> => {
  const request = await appRequest(slug, search, auth);
  if (isError(request)) return request;
  if (!request) return { state: "invalid" };
  if (!authUser) {
    const params = new URLSearchParams({ redirectTo: appContinuePath(slug, search) });
    return { state: "redirect", to: `/sign-in?${params.toString()}` };
  }
  const current = await registeredAppService.hasCurrentTerms(authUser.id, request.app.id);
  if (isError(current)) return current;
  if (current) return { state: "redirect", to: await consent(request, true, headers, auth) };
  const { app } = request;
  return {
    state: "terms",
    userId: authUser.id,
    app: {
      slug: app.slug,
      name: app.name,
      hasLogo: app.hasLogo,
      termsUrl: app.termsUrl,
      privacyUrl: app.privacyUrl,
    },
  };
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * Continue, or cancel. Continue with the box ticked records the app's
 * current terms for the signed-in person (unless already recorded), then the
 * plugin's consent, which answers with the app's redirect and a code. Cancel
 * answers with access denied and records nothing. The form's `forUser` is
 * whom the page was shown to: under anyone else's session nothing is
 * recorded (a form without one is its session's).
 */
export const submitAppContinue = async (
  {
    authUser,
    slug,
    search,
    headers,
    form,
  }: { authUser: AuthUser; slug: string; search: string; headers: Headers; form: FormData },
  auth: () => Auth = getAuth,
): Promise<AppContinueOutcome | AppError> => {
  const request = await appRequest(slug, search, auth);
  if (isError(request)) return request;
  if (!request) return { error: "invalid" };
  if (field(form, "intent") === "cancel") return { redirect: await consent(request, false, headers, auth) };

  const forUser = form.get("forUser");
  if (forUser !== null && forUser !== authUser.id) return { error: "otherUser" };
  if (field(form, "accept") !== "on") return { error: "notTicked" };

  const current = await registeredAppService.hasCurrentTerms(authUser.id, request.app.id);
  if (isError(current)) return current;
  if (!current) {
    const accepted = await registeredAppService.acceptTerms(authUser.id, request.app.id);
    if (isError(accepted)) {
      // Turned off between the check and the write.
      if (accepted.code === "registeredAppService:disabled") return { error: "invalid" };
      return accepted;
    }
  }
  return { redirect: await consent(request, true, headers, auth) };
};
