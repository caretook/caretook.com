// The web app's door for /admin (server only; see data.ts for why .server/).
// Staff pages call the API in-process, as the signed-in staff member, so the
// API's staffProcedure is the one check that matters; this turns anyone
// else away first, and tells pages what the viewer may do.
import type { AuthUser, StaffCapability } from "@caretook/data";

import { needsTwoFactor, requestHeadersOnlyWhereRead, router, staffPasskeyNeedFor } from "@caretook/api";
import { getAuthUser } from "@caretook/auth";
import { isError, isStaff, logError, staffCan, staffCapabilities } from "@caretook/data";
import { getMailConfig, linkBuilder } from "@caretook/notifications";
import { createRouterClient } from "@orpc/server";
import { redirect, redirectDocument } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { accountUrls } from "~/lib/auth/accountUrls";
import { signInUrl } from "~/lib/core/redirect";

// The request's headers let the app procedures act through the sign-in server
// as the staff member; no other procedure gets them.
const apiFor = (authUser: AuthUser, requestHeaders?: Headers) =>
  createRouterClient(router, {
    context: { authUser, requestHeaders },
    interceptors: [requestHeadersOnlyWhereRead],
  });
export type AdminApi = ReturnType<typeof apiFor>;

/**
 * The signed-in staff member (admin or support), an API client acting as
 * them, and their capabilities (so pages render only what they may use).
 * Signed out → sign-in; anyone else, a group's owner included, gets a plain
 * 404, so the pages don't announce themselves. With `capability`, staff
 * without it get the same 404. Staff whose two-factor sign-in is required
 * and off go to Account's Sign-in tab to turn it on. /admin opens only to a session
 * signed in with a passkey (B-3116): staff with none go to the same tab's
 * Passkeys card to add one, and staff with one who signed in another way to
 * sign-in's passkey step, which comes back here. The session is read live, never from the
 * cookie cache (B-140), as staff procedures read it.
 */
export const requireStaff = async (request: Request, capability?: StaffCapability) => {
  const authUser = await getAuthUser(request.headers, { live: true });
  if (isError(authUser)) {
    logError("admin: session lookup failed", authUser);
    throw new Response("Something went wrong", { status: 500 });
  }
  if (!authUser) throw redirect(signInUrl(request));
  if (!isStaff(authUser.roleNames) || (capability && !staffCan(authUser.roleNames, capability)))
    throw new Response("Not found", { status: 404 });
  // A full page load: a tapped notification reuses a window by the address it was loaded at, so one
  // loaded at /admin must not come to show the app.
  if (await needsTwoFactor(authUser)) throw redirectDocument(appUrls.settings("sign-in"));
  const passkey = staffPasskeyNeedFor(authUser);
  if (passkey === "add") throw redirectDocument(`${appUrls.settings("sign-in")}#passkeys-heading`);
  if (passkey === "sign-in") {
    const { pathname, search } = new URL(request.url);
    throw redirectDocument(accountUrls.passkeyStep(pathname + search));
  }
  return {
    authUser,
    api: apiFor(authUser, request.headers),
    capabilities: staffCapabilities(authUser.roleNames),
  };
};

/** Where a code is used: `/join/<code>` on APP_URL, never the request's host. */
export const joinUrl = (code: string) =>
  linkBuilder(getMailConfig().appUrl)(`/join/${encodeURIComponent(code)}`);

export { qrSvg } from "~/lib/core/qrSvg";
