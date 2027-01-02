// The app's passkey sign-in on the web origin (./passkeyHandback.ts has the how
// and why). `startPasskeySignIn` is the sign-in page's button in the app. An
// iPhone's goes through Apple's sign-in window (ios/App/App/PasskeySession.swift),
// which answers with the way back, so it finishes in the same call; an Android
// phone's leaves for the system browser, and `finishPasskeySignIn` runs when
// the app is opened by the return link (./useAppLinks.ts).

import { authClient } from "../auth/auth-client";
import { unreached } from "../auth/authMessages";
import { forUser } from "../auth/forUser";
import { sessionChanged } from "../auth/sessionEpoch";
import { withTimeout } from "../auth/sessionRules";
import { SIGN_IN_ANSWER_MS } from "../auth/signInLimit";
import {
  dropStarted,
  handbackCodeOf,
  handbackPageUrl,
  keepStarted,
  makeVerifier,
  takeStarted,
} from "./passkeyHandback";
import { nativePlatform, openExternal } from "./platform";

/** Apple's sign-in window, the app's own plugin. */
type PasskeySessionPlugin = {
  /** iOS 17.4 or later: its https way back starts there. */
  available(): Promise<{ available: boolean }>;
  /** Open `url` and wait for the way back, or for the person to close the window. */
  start(options: { url: string }): Promise<{ url: string } | { cancelled: true }>;
};

/** Once: registering a plugin twice warns. The plugin in an object, never bare: it's a proxy (./tokenStore.ts). */
let session: Promise<{ PasskeySession: PasskeySessionPlugin }> | undefined;
const loadSession = () =>
  (session ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    PasskeySession: registerPlugin<PasskeySessionPlugin>("PasskeySession"),
  })));

/** Is this the app on a phone, whose origin can't use passkeys itself? */
export const onPhone = () => nativePlatform() !== "web";

/** The redeem on its way, if one is. */
let redeeming: AbortController | undefined;

/** Forget a handback still out, and end one being redeemed: neither signs anybody in after this. */
export const dropPasskeySignIn = () => {
  redeeming?.abort();
  takeStarted();
};

/** Can this phone sign in with a passkey in the app? An iPhone only with Apple's window (iOS 17.4 or later). */
export async function passkeySignInAvailable(): Promise<boolean> {
  if (nativePlatform() !== "ios") return true;
  try {
    return (await (await loadSession()).PasskeySession.available()).available;
  } catch (error) {
    console.error("Passkey sign-in: couldn't ask for Apple's sign-in window", error);
    return false;
  }
}

/** What a way back came to: signed in (go to `redirectTo`), refused, or not the handback's link. */
export type Finished = { ok: true; redirectTo: string } | { ok: false; refused: boolean };

/**
 * Open the handback page, keeping the verifier for the way back. On an iPhone
 * resolves with how it ended, `cancelled` when the person closed the window;
 * on Android with `left`: the return link finishes it. `userId`: someone signed
 * in already, asked for their own passkey: the browser's session may be another
 * account's, which the server then refuses, and the app keeps the session it has.
 */
export async function startPasskeySignIn(
  redirectTo: string,
  apiOrigin: string,
  { userId }: { userId?: string } = {},
): Promise<Finished | "cancelled" | "left"> {
  const { verifier, challenge } = await makeVerifier();
  keepStarted({ verifier, redirectTo, at: Date.now(), ...(userId ? { userId } : {}) });
  const page = handbackPageUrl(apiOrigin, challenge);
  if (nativePlatform() !== "ios") {
    await openExternal(page);
    return "left";
  }
  try {
    const answer = await (await loadSession()).PasskeySession.start({ url: page });
    if ("url" in answer) return await finishPasskeySignIn(new URL(answer.url), apiOrigin);
    dropStarted(verifier);
    return "cancelled";
  } catch (error) {
    dropStarted(verifier);
    console.error("Passkey sign-in: Apple's sign-in window failed", error);
    return { ok: false, refused: true };
  }
}

/**
 * The way back `url`: with a handback started on this device, its code and
 * the kept verifier for the session (the bearer token is kept by the auth
 * client). A link with no handback started here, an old one, or a code the
 * server refuses signs nobody in.
 */
export async function finishPasskeySignIn(url: URL, apiOrigin: string): Promise<Finished> {
  const code = handbackCodeOf(url, apiOrigin);
  if (!code) return { ok: false, refused: false };
  const started = takeStarted();
  if (!started) return { ok: false, refused: true };
  // One at a time: a second try's way back ends the first's, or Not now and a sign-out would miss that one.
  redeeming?.abort();
  const mine = (redeeming = new AbortController());
  let late = false;
  const asked = authClient
    .$fetch("/native-handback/redeem", {
      method: "POST",
      // Ended before its answer is read, it leaves the app's token as it is.
      signal: mine.signal,
      body: { code, verifier: started.verifier },
      // Refused unless both this app's session and the browser's are theirs: the app keeps the one it has.
      ...(started.userId && forUser(started.userId)),
    })
    .catch((thrown: unknown) => (mine.signal.aborted ? { error: null } : unreached(thrown)));
  const { error } = await withTimeout(asked, SIGN_IN_ANSWER_MS, () => {
    // Called off: an answer coming later signs nobody in on a page that has gone on.
    late = !mine.signal.aborted;
    mine.abort();
    return unreached(new TypeError("No answer in time"));
  });
  // Dropped: the person went on, so there's nothing to say either.
  if (mine.signal.aborted && !late) return { ok: false, refused: false };
  if (error) return { ok: false, refused: true };
  sessionChanged();
  return { ok: true, redirectTo: started.redirectTo };
}
