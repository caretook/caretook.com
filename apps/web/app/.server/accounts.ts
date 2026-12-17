// The web app's door for apps' pages (server only; see data.ts for why
// .server/): /accounts/<slug>/continue's loader and action. The work is in
// @caretook/api's appContinue.
import type { AppContinuePage, AppContinueRefusal } from "@caretook/api";

import { connectMember, loadAppContinue, submitAppContinue } from "@caretook/api";
import { getAuthUser } from "@caretook/auth";
import { isError, logError } from "@caretook/data";
import { redirect } from "react-router";
import { signInUrl } from "~/lib/core/redirect";

export type { AppContinueApp, AppContinuePage, AppContinueRefusal } from "@caretook/api";

/** The route the continue page's requests are counted on (its `CALL_LIMITS` key). */
const CONTINUE_ROUTE = "/accounts/:slug/continue";

const failed = (event: string, error: Parameters<typeof logError>[1]) => {
  logError(event, error, { procedure: "accounts.continue" });
  return new Response("Something went wrong", { status: 500 });
};

const searchOf = (request: Request) => new URL(request.url).search.replace(/^\?/, "");

/**
 * The signed-in person, or null when signed out; past a rate limit, its
 * Response is thrown. Read live, not from the cookie cache: the consent
 * gives the app a code, so a session ended elsewhere must not.
 */
const personOf = async (request: Request) => {
  const authUser = await connectMember(request, {
    getAuthUser: (headers) => getAuthUser(headers, { live: true }),
    route: CONTINUE_ROUTE,
  });
  if (authUser instanceof Response) throw authUser;
  if (isError(authUser)) throw failed("accounts: session lookup failed", authUser);
  return authUser;
};

/** The terms page's data, or `invalid`; a redirect (to sign in, or on to the app) is thrown. */
export const loadAccountContinue = async (
  request: Request,
  slug: string,
): Promise<Exclude<AppContinuePage, { state: "redirect" }>> => {
  const page = await loadAppContinue({
    authUser: await personOf(request),
    slug,
    search: searchOf(request),
    headers: request.headers,
  });
  if (isError(page)) throw failed("accounts: continue load failed", page);
  if (page.state === "redirect") throw redirect(page.to);
  return page;
};

/** Continue or Cancel: on to the app (thrown), or what to fix. Signed out, sign in first. */
export const submitAccountContinue = async (
  request: Request,
  slug: string,
  form: FormData,
): Promise<{ error: AppContinueRefusal }> => {
  const authUser = await personOf(request);
  if (!authUser) throw redirect(signInUrl(request));
  const outcome = await submitAppContinue({
    authUser,
    slug,
    search: searchOf(request),
    headers: request.headers,
    form,
  });
  if (isError(outcome)) throw failed("accounts: continue submit failed", outcome);
  if ("redirect" in outcome) throw redirect(outcome.redirect);
  return outcome;
};
