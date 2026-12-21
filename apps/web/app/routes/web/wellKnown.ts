// The files that let the phones open our links in the app (store-apps): Apple's
// apple-app-site-association (universal links) and Android's assetlinks.json
// (App Links), served from env on each request: `APPLE_TEAM_ID` (ten
// characters, public: it is in the file) and `ANDROID_CERT_SHA256` (the app's
// signing keys' SHA-256 fingerprints, comma-separated; the debug key's, Play's).
// Unset, or not their shape, there is nothing to serve (404). The paths are
// the app's (lib/native/appLinks.ts): its screens, an invite, an access code.

/** The app's bundle id and Android package. */
export const APP_ID = "com.caretook.app";

type Env = Record<string, string | undefined>;

const TEAM_ID = /^[A-Z0-9]{10}$/;
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** The Apple team id, or null when unset or not one. */
export const appleTeamId = (env: Env = process.env) => {
  const id = env.APPLE_TEAM_ID?.trim();
  return id && TEAM_ID.test(id) ? id : null;
};

/** The Android signing fingerprints (upper case), or null when unset or any isn't one. */
export const androidFingerprints = (env: Env = process.env) => {
  const list = (env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  return list.length > 0 && list.every((value) => FINGERPRINT.test(value)) ? list : null;
};

/** The paths the app opens, as Apple's components. */
const APPLE_COMPONENTS = ["/app", "/app/*", "/invite/*", "/join", "/join/*"].map((path) => ({ "/": path }));

/** apple-app-site-association's body for `teamId`. */
export const appSiteAssociation = (teamId: string) => ({
  applinks: { details: [{ appIDs: [`${teamId}.${APP_ID}`], components: APPLE_COMPONENTS }] },
});

/** assetlinks.json's body for `fingerprints`. */
export const assetLinks = (fingerprints: readonly string[]) => [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: [...fingerprints] },
  },
];

/** A JSON answer the phones' fetchers read (no redirect, short cache), or a 404 for none. */
export const wellKnownJson = (body: unknown) =>
  body === null
    ? new Response(null, { status: 404 })
    : Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
