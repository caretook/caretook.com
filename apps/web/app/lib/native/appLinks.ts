// The links that open the app (store-apps): the universal links and App Links
// on our web origin that the app can show itself (apple-app-site-association
// and assetlinks.json name the same paths: routes/web/wellKnown.ts), and the
// passkey handback's return (./passkeyHandback.ts). Everything else stays in
// the browser.

/** Is `path` one the app opens (`/app` and under it, `/invite/…`, `/join` and under it)? */
export const isAppLinkPath = (path: string) =>
  path === "/app" ||
  path.startsWith("/app/") ||
  path.startsWith("/invite/") ||
  path === "/join" ||
  path.startsWith("/join/");

/** Where in the app a universal link or App Link goes (its path, query and hash), or null for any other link. */
export const appLinkTarget = (url: URL): string | null =>
  url.protocol === "https:" && isAppLinkPath(url.pathname) ? `${url.pathname}${url.search}${url.hash}` : null;
