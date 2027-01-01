// The files that let the phones open our links in the app: Apple's
// apple-app-site-association (universal links) and Android's assetlinks.json
// (App Links), served from env on each request: `APPLE_TEAM_ID` (ten
// characters, public: it is in the file) and `ANDROID_CERT_SHA256` (the app's
// signing keys' SHA-256 fingerprints, comma-separated; the debug key's, Play's).
// Each stands alone: unset, or not its shape, its file is a 404. The paths are
// the app's (`APP_LINK_PATHS`): its screens, an invite, an access code, the
// emailed sign-in and reset links.

import { APP_LINK_PATHS } from "@caretook/data/domain";
import { APP_BUNDLE_ID } from "@caretook/data/push";

export { androidFingerprints, appleTeamId } from "~/.server/deployEnv";

/** The paths the app opens, as Apple's components. */
const APPLE_COMPONENTS = APP_LINK_PATHS.map((path) => ({ "/": path }));

/**
 * apple-app-site-association's body for `teamId`: the links the app opens, and
 * (`webcredentials`) the domain tied to the app, which Apple's sign-in window
 * asks before it hands our https way back to it (lib/native/passkeyHandback).
 */
export const appSiteAssociation = (teamId: string) => ({
  applinks: { details: [{ appIDs: [`${teamId}.${APP_BUNDLE_ID}`], components: APPLE_COMPONENTS }] },
  webcredentials: { apps: [`${teamId}.${APP_BUNDLE_ID}`] },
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
