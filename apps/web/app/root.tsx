import { common } from "@caretook/data/i18n";
import { lazy, Suspense, useEffect } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useMatches,
} from "react-router";

import type { Route } from "./+types/root";

import stylesheet from "./app.css?url";
import fontSans from "./fonts/AtkinsonHyperlegibleNext-Variable.woff2?url";
import { AskToJoin, type AskToJoinDialog } from "./lib/auth/askToJoin";
import { useDocumentCsp } from "./lib/security-headers/csp";
import { BUILD_APP_ENV, robotsMeta } from "./lib/marketing/noindex";
import { APP_VERSION_META, useAppVersion } from "./lib/app-shell/appVersion";
import { THEME_SCRIPT } from "./lib/app-shell/theme";
import { documentLanguage } from "./lib/i18n/documentLanguage";
import { useLanguage, useText } from "./lib/i18n/useText";
// Not the folder's index, which would bring the logo with its words into every page's first load.
import { AppLoading } from "./components/brand/AppLoading";
import { AppKit } from "./components/ui/AppKit";
import { SupportHelp } from "./components/support";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
  // The upright face (B-415), by the same hashed URL app.css's @font-face uses,
  // so the text's first paint doesn't wait for the stylesheet to find it.
  { rel: "preload", href: fontSans, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
  // The draft brand icons (public/), for every page in both targets.
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "icon", href: "/icons/icon-32.png", type: "image/png", sizes: "32x32" },
  { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
  // Installable from any page, marketing or app.
  { rel: "manifest", href: "/site.webmanifest" },
];

// Staging's builds ask search engines to stay away from every page.
const ROBOTS = robotsMeta(BUILD_APP_ENV);

export function Layout({ children }: { children: React.ReactNode }) {
  // The server's nonce and policy (entry.server.tsx). In the browser there's
  // neither, and the nonce is "": browsers hide a nonce attribute's value, so
  // "" is what hydration finds there.
  const { nonce = "", policy } = useDocumentCsp();
  const version = useAppVersion();
  // A switch of language renders this again, so the route's title follows it.
  const lang = documentLanguage(
    useLanguage(),
    useMatches().map(({ id }) => id),
  );
  // Hydration leaves the attribute as it was sent, and a page sent by the
  // service worker or as a file may have been made in another language.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    // The theme script sets data-theme before hydration (and lang can differ), so React mustn't flag it.
    <html lang={lang} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {/* Here, not in `meta`: a route's own meta replaces root's. */}
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Caretook" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        {ROBOTS && <meta name={ROBOTS.name} content={ROBOTS.content} />}
        {/* The CSP for pages served as files (prerendered, native); before any script. */}
        {policy && <meta httpEquiv="Content-Security-Policy" content={policy} />}
        {version && <meta name={APP_VERSION_META} content={version} />}
        {/* Applies the saved theme before first paint (both targets; app-shell slice 2).
            The CSP allows it by its hash (THEME_SCRIPT_HASH). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        {/* No nonce on links: stylesheets and module preloads are allowed by
            'self', and an explicit "" keeps React Router from adding one
            (browsers don't hide it there, so hydration would differ). */}
        <Links nonce="" />
      </head>
      <body className="min-h-dvh bg-base-200 text-base-content">
        {/* The kit's words, error text and locale, for every page. */}
        <AppKit>{children}</AppKit>
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

/**
 * The store app's links it is opened by (lib/native): loaded in the native build
 * only, so the web's root chunk carries none of it (a static import would stay).
 */
const AppLinks =
  import.meta.env.BUILD_TARGET === "native"
    ? lazy(() => import("./lib/native/useAppLinks").then(({ AppLinks }) => ({ default: AppLinks })))
    : null;

/** The website's waitlist dialog, for the app's sign-in (`WaysIn`): on the web the site's header opens it. */
const Waitlist =
  import.meta.env.BUILD_TARGET === "native"
    ? lazy(() =>
        import("./routes/marketing/home/WaitlistDialog").then(({ WaitlistDialog }) => ({
          default: WaitlistDialog,
        })),
      )
    : null;
const askToJoin: AskToJoinDialog = (page) => (
  <Suspense fallback={null}>{Waitlist && <Waitlist {...page} />}</Suspense>
);

export default function App() {
  if (import.meta.env.BUILD_TARGET !== "native" || !AppLinks) return <Outlet />;
  return (
    <>
      <Suspense fallback={null}>
        <AppLinks />
      </Suspense>
      <AskToJoin value={askToJoin}>
        <Outlet />
      </AskToJoin>
    </>
  );
}

// Shown while the app starts (both targets: the server's /app page, the
// native SPA's file): the /app layout's session check and database open
// (B-806). The only HydrateFallback (AGENTS.md).
export function HydrateFallback() {
  return <AppLoading />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  // Only `common`: it is in the root group, and a signed-out page shows this too.
  const t = useText(common);
  let message: string = t("errorPage.title");
  let details: string = t("errorPage.unexpected");
  const missing = isRouteErrorResponse(error) && error.status === 404;
  if (missing) {
    message = t("errorPage.notFoundTitle");
    details = t("errorPage.notFound");
  } else if (isRouteErrorResponse(error)) {
    details = error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
  }
  return (
    <main className="mx-auto max-w-xl p-page">
      <h1 className="text-2xl font-semibold">{message}</h1>
      <p className="mt-2">{details}</p>
      {!missing && <SupportHelp className="mt-2" />}
    </main>
  );
}
