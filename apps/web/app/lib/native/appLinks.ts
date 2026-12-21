// The links that open the app: the universal links and App Links
// on our web origin that the app can show itself (apple-app-site-association
// and assetlinks.json name the same paths: routes/web/wellKnown.ts), and the
// passkey handback's return (./passkeyHandback.ts). Everything else stays in
// the browser.

/**
 * The app's bundle id and Android package, which is its URL scheme too. The
 * server's copy is `APP_BUNDLE_ID` (the APNs topic); a test holds them equal.
 * capacitor.config.ts names it for the CLI.
 */
export const APP_ID = "com.caretook.app";

/**
 * The paths the app opens, the one list: exact paths, and `/*` for everything
 * under a folder. apple-app-site-association takes them as its components
 * (routes/web/wellKnown.ts); the Android manifest's App Links filter names the
 * same ones by hand (`path`, `pathPrefix`; appLinks.test.ts compares them).
 */
export const APP_LINK_PATHS = ["/app", "/app/*", "/invite/*", "/join", "/join/*"] as const;

/** Is `path` one the app opens (`/app` and under it, `/invite/…`, `/join` and under it)? */
export const isAppLinkPath = (path: string) =>
  APP_LINK_PATHS.some((pattern) =>
    pattern.endsWith("/*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern,
  );

/** Where in the app a universal link or App Link goes (its path, query and hash), or null for any other link. */
export const appLinkTarget = (url: URL): string | null =>
  url.protocol === "https:" && isAppLinkPath(url.pathname) ? `${url.pathname}${url.search}${url.hash}` : null;
