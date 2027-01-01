// Where in the app a link the phone opened it with goes: the universal links
// and App Links on our web origin (their paths: @caretook/data's domain/auth/appLinks.ts).
// The passkey handback's return is ./passkeyHandback.ts's.

import { isAppLinkPath, SIGN_IN_LINK_PATH } from "@caretook/data/domain";
import { accountUrls } from "../auth/accountUrls";

/** The two emailed links' pages: each link holds a one-time token. */
export const isEmailedLinkPath = (path: string) =>
  path === SIGN_IN_LINK_PATH || path === accountUrls.resetPassword();

/**
 * Where in the app a universal link or App Link goes (its path, query and
 * hash), or null for any other link. Both sites' links open any build, but a
 * build talks to one (`apiOrigin`): another site's emailed link would find its
 * token unknown here, so it goes to the page that offers a new one, its token
 * left behind.
 */
export const appLinkTarget = (url: URL, apiOrigin: string): string | null => {
  if (url.protocol !== "https:" || !isAppLinkPath(url.pathname)) return null;
  if (isEmailedLinkPath(url.pathname) && url.origin !== apiOrigin)
    return url.pathname === SIGN_IN_LINK_PATH ? accountUrls.magicLinkError() : accountUrls.resetPassword();
  return `${url.pathname}${url.search}${url.hash}`;
};
