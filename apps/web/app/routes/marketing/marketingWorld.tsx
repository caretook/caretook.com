import { useEffect } from "react";
import { ScrollRestoration, useLocation, useNavigate } from "react-router";

import type { DeviceOptions, RouteModule } from "../../../test/device";

import { renderWithDevice } from "../../../test/device";
import * as about from "./about/route";
import * as accessibility from "./accessibility/route";
import * as contact from "./contact/route";
import * as deleteAccount from "./delete-account/route";
import * as faq from "./faq/route";
import * as features from "./features/route";
import * as healthDataPrivacy from "./health-data-privacy/route";
import * as home from "./home/route";
import * as layout from "./layout/route";
import { ErrorBoundary } from "../../root";
import * as privacy from "./privacy/route";
import { MARKETING_LINKS } from "./site/pages";
import * as support from "./support/route";
import * as terms from "./terms/route";
import * as video from "./video/route";

// The marketing site on the test device: the real layout (skip link, header,
// footer) around each page, as routes/marketing/routes.ts nests them. The
// layout's server loader only gives the canonical origin, for meta tags.

export const SITE_URL = "https://caretook.test";

const PAGES: [string, RouteModule][] = [
  ["/", home],
  ["/features", features],
  ["/faq", faq],
  ["/about", about],
  ["/contact", contact],
  ["/privacy", privacy],
  ["/terms", terms],
  ["/health-data-privacy", healthDataPrivacy],
  ["/delete-account", deleteAccount],
  ["/support", support],
  ["/video", video],
];

/** The translated pages, each its own module again at its Spanish address, under an id naming the language (routes.ts). */
const SPANISH: [string, string, RouteModule][] = [
  ["home", "/es", home],
  ["features", "/es/features", features],
  ["faq", "/es/faq", faq],
  ["about", "/es/about", about],
  ["contact", "/es/contact", contact],
  ["accessibility", "/es/accessibility", accessibility],
  ["privacy", "/es/privacy", privacy],
  ["terms", "/es/terms", terms],
  ["health-data-privacy", "/es/health-data-privacy", healthDataPrivacy],
  ["delete-account", "/es/delete-account", deleteAccount],
  ["support", "/es/support", support],
  ["video", "/es/video", video],
];

/** Where the site's links leave it (sign-in, access codes): a stand-in page each, so `location()` follows. */
const OUTSIDE: [string, RouteModule][] = [
  [MARKETING_LINKS.signIn, { default: () => <p>Sign-in stand-in</p> }],
  [MARKETING_LINKS.join, { default: () => <p>Join stand-in</p> }],
];

let navigate: ReturnType<typeof useNavigate> | undefined;
let currentAddress = "";
function AddressProbe() {
  const go = useNavigate();
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    navigate = go;
    currentAddress = pathname + search + hash;
  }, [go, pathname, search, hash]);
  return null;
}
/** Back, as the browser's button does it (the test device's history is in memory). */
export const goBack = () => navigate?.(-1);
/** Go to an address on the site, with no link pressed. */
export const goTo = (address: string) => navigate?.(address);
/** Where the site is: the path, the query and the hash. */
export const address = () => currentAddress;

/** The layout, with the address in reach of a test, and root.tsx's error page, which catches its pages' errors there. */
const probedLayout: RouteModule = {
  ...layout,
  ErrorBoundary,
  default: () => (
    <>
      <AddressProbe />
      <layout.default />
    </>
  ),
};

/** The layout with root.tsx's `ScrollRestoration` after it, as there: it does the scroll to a hash. */
const scrollingLayout: RouteModule = {
  ...layout,
  ErrorBoundary,
  default: () => (
    <>
      <AddressProbe />
      <layout.default />
      <ScrollRestoration />
    </>
  ),
};

/** A page's server loader, as it answers for the site's support link: Support's is a 404 without one. */
const pageData = (module: RouteModule, supportLink: string | null) =>
  module === support ? () => support.supportPage(supportLink) : undefined;

/**
 * Open a marketing page at `url` (a path, with any search). The device is offline unless `api` answers;
 * `scrolls` adds the site's scrolling between pages and to hashes; `supportLink` is the site's
 * `SUPPORT_PAYMENT_LINK` (none by default).
 */
export const openMarketing = (
  url: string,
  {
    scrolls,
    supportLink = null,
    ...options
  }: Omit<DeviceOptions, "route" | "url" | "element"> & {
    scrolls?: boolean;
    supportLink?: string | null;
  } = {},
) =>
  renderWithDevice({
    ...options,
    route: [
      {
        id: "marketing",
        path: "/",
        module: scrolls ? scrollingLayout : probedLayout,
        loaderData: { siteUrl: SITE_URL, supportLink },
        children: [
          ...PAGES.map(([path, module]) => ({ path, module, loaderData: pageData(module, supportLink) })),
          ...SPANISH.map(([id, path, module]) => ({
            id: `es/${id}`,
            path,
            module,
            loaderData: pageData(module, supportLink),
          })),
        ],
      },
      ...OUTSIDE.map(([path, module]) => ({ path, module })),
    ],
    url,
  });

/** Whether the page scrolls sideways at the current width. */
export const scrollsSideways = () => document.documentElement.scrollWidth > window.innerWidth;
