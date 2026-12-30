// Passkey sign-in in the app (the server half is
// packages/auth/src/nativeHandback.ts). A passkey can't run on the app's own
// origin, so the app opens the handback page on the web origin (an iPhone in
// Apple's sign-in window, an Android phone in the system browser); the person
// signs in there, and the page sends the app back a one-time code. The app
// redeems it with the secret verifier whose hash it gave the page (PKCE), and
// gets its bearer token.
//
// The way back names our app and no other (`handbackReturnUrl`): anyone can
// open the page with a challenge of their own, so a code another app could
// catch would sign its maker in as whoever they lured there.
//
// The return link and its parsing are pure, for the page (web) and the app.

import { base64url, sha256 } from "@caretook/auth/pkce";
import { APP_BUNDLE_ID } from "@caretook/data/push";

/** The app's URL scheme (Android's intent filter; an iPhone's window on a dev server): its bundle id. */
export const APP_SCHEME = APP_BUNDLE_ID;

/** The handback page's path on the web origin (web only). */
export const HANDBACK_PAGE = "/native/passkey";

/** The https way back's path, a page of its own too (web only, routes/account/native-return). */
export const HANDBACK_RETURN = "/native/return";

/** Is this browser an Android phone's? */
export const isAndroid = (userAgent: string) => /\bAndroid\b/i.test(userAgent);

/**
 * Where the page (on `origin`) sends the app back to, with its one-time code:
 * - Android: an intent link naming our package, which Android gives no other app;
 * - else our own https address: Apple's sign-in window hands it only to the app
 *   tied to our domain, and anywhere else it is a page of ours;
 * - else, the page itself not on https (a dev server), the app's scheme, which
 *   any app can claim: never on a deployed site.
 */
export const handbackReturnUrl = (
  code: string,
  { origin, android }: { origin: string; android: boolean },
) => {
  const back = `native/return?code=${encodeURIComponent(code)}`;
  if (android) return `intent://${back}#Intent;scheme=${APP_SCHEME};package=${APP_BUNDLE_ID};end`;
  return new URL(origin).protocol === "https:" ? `${origin}/${back}` : `${APP_SCHEME}://${back}`;
};

/** The code a link back to the app carries, if it is the handback's return (from `apiOrigin`, if https); else null. */
export const handbackCodeOf = (url: URL, apiOrigin: string): string | null => {
  const scheme = url.protocol === `${APP_SCHEME}:` && url.host === "native" && url.pathname === "/return";
  const https = url.protocol === "https:" && url.origin === apiOrigin && url.pathname === HANDBACK_RETURN;
  return scheme || https ? url.searchParams.get("code") || null : null;
};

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

/** A fresh PKCE verifier (64 characters) and its S256 challenge. */
export async function makeVerifier(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  return { verifier, challenge: await sha256(verifier) };
}

/** Forget the handback started with `verifier`, not one started since. */
export const dropStarted = (verifier: string, storage: Storage = sessionStorage) => {
  const started = takeStarted(undefined, storage);
  if (started && started.verifier !== verifier) keepStarted(started, storage);
};

/** How long a started handback waits for its return: the code lives 3 minutes, the person a little longer. */
export const HANDBACK_WAIT_MS = 10 * 60 * 1000;

/** The started handback, kept between leaving for the browser and the return. */
export type Started = {
  verifier: string;
  redirectTo: string;
  at: number;
  /** Asked of someone signed in: only their session is taken back, and only while the app's is theirs. */
  userId?: string;
};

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
    return {
      verifier: started.verifier,
      redirectTo: started.redirectTo,
      at: started.at,
      ...(typeof started.userId === "string" ? { userId: started.userId } : {}),
    };
  } catch {
    return null;
  }
}
