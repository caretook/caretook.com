// The files that let the phones open our links in the app: Apple's
// apple-app-site-association (universal links) and Android's assetlinks.json
// (App Links), served from env on each request: `APPLE_TEAM_ID` (ten
// characters, public: it is in the file) and `ANDROID_CERT_SHA256` (the app's
// signing keys' SHA-256 fingerprints, comma-separated; the debug key's, Play's).
// Unset, or not their shape, there is nothing to serve (404). The paths are
// the app's (lib/native/appLinks.ts): its screens, an invite, an access code.

import { APP_BUNDLE_ID } from "@caretook/data/push";
import { APP_LINK_PATHS } from "~/lib/native/appLinks";

export { androidFingerprints, appleTeamId } from "~/.server/deployEnv";

/** The paths the app opens, as Apple's components. */
const APPLE_COMPONENTS = APP_LINK_PATHS.map((path) => ({ "/": path }));

/** apple-app-site-association's body for `teamId`. */
export const appSiteAssociation = (teamId: string) => ({
  applinks: { details: [{ appIDs: [`${teamId}.${APP_BUNDLE_ID}`], components: APPLE_COMPONENTS }] },
});

/** assetlinks.json's body for `fingerprints`. */
export const assetLinks = (fingerprints: readonly string[]) => [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: APP_BUNDLE_ID,
      sha256_cert_fingerprints: [...fingerprints],
    },
  },
];

/** A JSON answer the phones' fetchers read (no redirect, short cache), or a 404 for none. */
export const wellKnownJson = (body: unknown) =>
  body === null
    ? new Response(null, { status: 404 })
    : Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
