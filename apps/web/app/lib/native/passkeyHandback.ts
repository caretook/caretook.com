// Passkey sign-in in the app (the server half is
// packages/auth/src/nativeHandback.ts). A passkey can't run on the app's own
// origin, so the app opens the handback page on the web origin in the system
// browser; the person signs in there, and the page sends the app back a
// one-time code over the app's URL scheme. The app redeems it with the secret
// verifier whose hash it gave the page (PKCE), and gets its bearer token.
//
// The return link and its parsing are pure, for the page (web) and the app.

import { APP_BUNDLE_ID } from "@caretook/data/push";

/** The app's URL scheme (Info.plist's CFBundleURLTypes, Android's intent filter): its bundle id. */
export const APP_SCHEME = APP_BUNDLE_ID;

/** The handback page's path on the web origin (web only). */
export const HANDBACK_PAGE = "/native/passkey";

/** Where the page sends the app back to, with its one-time code. */
export const handbackReturnUrl = (code: string) =>
  `${APP_SCHEME}://native/return?code=${encodeURIComponent(code)}`;

/** The code a link the app was opened by carries, if it is the handback's return; else null. */
export const handbackCodeOf = (url: URL): string | null =>
  url.protocol === `${APP_SCHEME}:` && url.host === "native" && url.pathname === "/return"
    ? url.searchParams.get("code") || null
    : null;

/** The navigation state that tells the sign-in page a handback was refused. */
export const HANDBACK_REFUSED = { passkeyHandback: "refused" } as const;

/** Did the sign-in page arrive with a refused handback (`HANDBACK_REFUSED`)? */
export const handbackRefused = (state: unknown) =>
  !!state &&
  typeof state === "object" &&
  (state as { passkeyHandback?: unknown }).passkeyHandback === "refused";

/** The handback page's address for `challenge`, on the web origin `apiOrigin`. */
export const handbackPageUrl = (apiOrigin: string, challenge: string) =>
  `${apiOrigin}${HANDBACK_PAGE}?challenge=${encodeURIComponent(challenge)}`;

/** base64url without padding. */
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** A fresh PKCE verifier (64 characters) and its S256 challenge. */
export async function makeVerifier(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return { verifier, challenge: base64url(digest) };
}

/** How long a started handback waits for its return: the code lives 3 minutes, the person a little longer. */
export const HANDBACK_WAIT_MS = 10 * 60 * 1000;

/** The started handback, kept between leaving for the browser and the return. */
export type Started = { verifier: string; redirectTo: string; at: number };

const KEY = "caretook:passkey-handback";

/** Keep the started handback (session storage: this app's WebView only). */
export const keepStarted = (started: Started, storage: Storage = sessionStorage) =>
  storage.setItem(KEY, JSON.stringify(started));

/**
 * Take the started handback, once: null when there is none, it's older than
 * `HANDBACK_WAIT_MS`, or it can't be read. It is gone afterwards either way,
 * so a second return link finds nothing.
 */
export function takeStarted(now = Date.now(), storage: Storage = sessionStorage): Started | null {
  const raw = storage.getItem(KEY);
  storage.removeItem(KEY);
  try {
    const started = JSON.parse(raw ?? "null") as Partial<Started> | null;
    if (
      !started ||
      typeof started.verifier !== "string" ||
      typeof started.redirectTo !== "string" ||
      typeof started.at !== "number" ||
      now - started.at > HANDBACK_WAIT_MS ||
      now < started.at
    )
      return null;
    return { verifier: started.verifier, redirectTo: started.redirectTo, at: started.at };
  } catch {
    return null;
  }
}
