// The links that open the installed app, and which address a sign-in email's
// link has. Pure: the app, the site's link files and the emails all read it.

import { probeOrigin } from "../core/probeOrigin";
import { safePath } from "../core/safePath";
import { PASSKEY_OFFER_PATH } from "./passkeyOffer";

/** The sign-in email's link, as the app opens it. */
export const SIGN_IN_LINK_PATH = "/sign-in-link";

/** The same page at an address the app doesn't open, for a sign-in headed where the app has no page. */
export const SIGN_IN_LINK_WEB_PATH = "/sign-in-link/web";

/** The reset email's page, and where a reset is asked for. */
export const RESET_PASSWORD_PATH = "/reset-password";

/** Caretook's terms, asked of an account that owes them, then on to its `redirectTo`. */
export const AGREE_PATH = "/agree";

/**
 * The paths the app opens, the one list: exact paths, and `/*` for everything
 * under a folder. apple-app-site-association takes them as its components
 * (apps/web routes/web/wellKnown.ts); the Android manifest's App Links filter
 * names the same ones by hand (`path`, `pathPrefix`; lib/native/appLinks.test.ts
 * compares them).
 */
export const APP_LINK_PATHS = [
  "/app",
  "/app/*",
  "/invite/*",
  "/join",
  "/join/*",
  SIGN_IN_LINK_PATH,
  RESET_PASSWORD_PATH,
] as const;

/** Is `path` one the app opens (`/app` and under it, `/invite/…`, `/join` and under it, the two emailed links)? */
export const isAppLinkPath = (path: string) =>
  APP_LINK_PATHS.some((pattern) =>
    pattern.endsWith("/*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern,
  );

/** The pages both the app and the browser have that only lead on, and the search param that says where. */
const LEADS_ON = new Map([
  [PASSKEY_OFFER_PATH, "next"],
  [AGREE_PATH, "redirectTo"],
]);

/** The path `next` ends up at, past the pages that lead on; as on those pages, the app's home for no address or an unsafe one. */
const destination = (next: string | null): string => {
  const to = new URL(safePath(next, "/app"), probeOrigin);
  const param = LEADS_ON.get(to.pathname);
  return param ? destination(to.searchParams.get(param)) : to.pathname;
};

/**
 * The page a sign-in email links to, for a sign-in headed to `next`: the one
 * the app opens when the app has `next` too, else the browser's (`/admin`,
 * `/connect`, `/accounts/…`), or the app would sign in with nothing to show.
 * Told by the page after the passkey offer and the terms, where `next` is one of them.
 */
export const signInLinkPath = (next: string) =>
  isAppLinkPath(destination(next)) ? SIGN_IN_LINK_PATH : SIGN_IN_LINK_WEB_PATH;
