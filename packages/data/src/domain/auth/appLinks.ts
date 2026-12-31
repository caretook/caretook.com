// The links that open the installed app, and which address a sign-in email's
// link has. Pure: the app, the site's link files and the emails all read it.

import { PASSKEY_OFFER_PATH } from "./passkeyOffer";

/** The sign-in email's link, as the app opens it. */
export const SIGN_IN_LINK_PATH = "/sign-in-link";

/** The same page at an address the app doesn't open, for a sign-in headed where the app has no page. */
export const SIGN_IN_LINK_WEB_PATH = "/sign-in-link/web";

/** The reset email's page, and where a reset is asked for. */
export const RESET_PASSWORD_PATH = "/reset-password";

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

const probeOrigin = "https://caretook.invalid";

/**
 * The page a sign-in email links to, for a sign-in headed to `next`: the one
 * the app opens when the app has `next` too, else the browser's (`/admin`,
 * `/connect`, `/accounts/…`), or the app would sign in with nothing to show.
 * Told by the page after the passkey offer, where `next` is the offer.
 */
export const signInLinkPath = (next: string) => {
  let to = new URL(next, probeOrigin);
  if (to.pathname === PASSKEY_OFFER_PATH) to = new URL(to.searchParams.get("next") ?? "/app", probeOrigin);
  return to.origin === probeOrigin && isAppLinkPath(to.pathname) ? SIGN_IN_LINK_PATH : SIGN_IN_LINK_WEB_PATH;
};
