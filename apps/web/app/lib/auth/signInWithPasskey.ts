// Signing in with a passkey the person picks: the one way to do it, for the
// sign-in page's buttons, its passkey step (/admin's) and the ask after
// another sign-in (/passkey-offer). In the app, whose origin can't use
// passkeys, a browser window does it on the web origin and hands the session
// back (lib/native/passkeySignIn, loaded only there).

import type { PlainAuthMessage } from "./authMessages";

import { authClient } from "./auth-client";
import { passkeyFailureKey, passkeyUserId, unreached } from "./authMessages";
import { onlyInTurn } from "./deviceTurn";
import { forUser } from "./forUser";
import { passkeysSupported } from "./passkeyDevice";
import { sessionChanged } from "./sessionEpoch";
import { SIGN_IN_ANSWER_MS } from "./signInLimit";
import { onSignedOut } from "./signedOutTabs";
import { signOutPending } from "./signOutMarks";

/** The app's half, on a phone; null in a browser (a native build opened in one, too). */
const inTheApp = async () => {
  // The build's own fact first, so a web build leaves the app's half out.
  if (import.meta.env.BUILD_TARGET !== "native") return null;
  const native = await import("../native/passkeySignIn");
  return native.onPhone() ? native : null;
};

/** The person went on another way: an app sign-in left open in the phone's browser signs nobody in later. */
export const dropPasskeySignIn = async () => (await inTheApp())?.dropPasskeySignIn();

/**
 * Whether sign-in shows its passkey button: always on the web, where a press
 * says when the browser can't; in the app where its window can hand the sign-in back.
 */
export const passkeyOffered = async () => (await inTheApp())?.passkeySignInAvailable() ?? true;

/** Whether a passkey can really be used on this device: what the ask needs, which shows nothing else to do. */
export const passkeyUsable = async () => (await inTheApp())?.passkeySignInAvailable() ?? passkeysSupported();

export type PasskeySignIn =
  | { ok: true; redirectTo: string }
  | {
      ok: false;
      error?: PlainAuthMessage;
      /** The app's handback came back refused. */
      refused?: boolean;
      /** The person closed the app's sign-in window. */
      cancelled?: boolean;
    };

/**
 * Signs in with a passkey: signed in, going to `redirectTo`, or why not. An
 * iPhone's window answers here; an Android phone leaves for its browser, with
 * nothing to say (`ok: false` alone): the page stays as it is until the app is
 * opened by the return link.
 *
 * `userId`: someone signed in, whose own passkey it must be. The server is told
 * (`forUser`): it makes no session for another account's passkey, nor once
 * this device's session is someone else's. `signal` ends the web request
 * when the person goes on without it, or its late answer would sign them in
 * again (the app's: `dropPasskeySignIn`), and so does a sign-out in another tab. The two never
 * overlap: the request takes the sign-out's turn (deviceTurn.ts), so after one
 * the server refuses it, `userId` being signed in no more. `fetch` replaces the web request's.
 */
export async function signInWithPasskey(
  redirectTo: string,
  {
    userId,
    signal,
    fetch: send = (input, init) => fetch(input, init),
  }: { userId?: string; signal?: AbortSignal; fetch?: typeof fetch } = {},
): Promise<PasskeySignIn> {
  const native = await inTheApp();
  if (native) {
    if (!(await native.passkeySignInAvailable())) return { ok: false, error: "passkeyUnsupported" };
    const finished = await native.startPasskeySignIn(redirectTo, import.meta.env.VITE_API_ORIGIN ?? "", {
      userId,
    });
    if (finished === "cancelled") return { ok: false, cancelled: true };
    if (finished === "left") return { ok: false };
    if (!finished.ok) return { ok: false, refused: true };
    return { ok: true, redirectTo: finished.redirectTo };
  }
  if (!passkeysSupported()) return { ok: false, error: "passkeyUnsupported" };
  const ended = new AbortController();
  const end = () => ended.abort();
  if (signal?.aborted) end();
  signal?.addEventListener("abort", end);
  const stopListening = onSignedOut(userId, end);
  // From the verify request's start: before it, the person is choosing a passkey.
  let limit: ReturnType<typeof setTimeout> | undefined;
  let late = false;
  const { data, error } = await authClient.signIn
    .passkey({
      fetchOptions: {
        ...(userId && forUser(userId)),
        signal: ended.signal,
        // The verify request alone: the plugin's first one takes none of these options.
        customFetchImpl: (input, init) =>
          onlyInTurn(() => {
            // Signed out meanwhile with the server not reached, which would still know the session.
            if (userId && signOutPending()) end();
            ended.signal.throwIfAborted();
            limit = setTimeout(() => {
              late = !ended.signal.aborted;
              end();
            }, SIGN_IN_ANSWER_MS);
            return send(input, init);
          }, ended.signal),
      },
    })
    .catch(unreached)
    .finally(() => {
      clearTimeout(limit);
      stopListening();
      signal?.removeEventListener("abort", end);
    });
  if (late) return { ok: false, error: "offline" };
  if (ended.signal.aborted) return { ok: false, error: "passkeyCancelled" };
  if (error || !passkeyUserId(data)) return { ok: false, error: passkeyFailureKey(error) ?? "passkeyFailed" };
  sessionChanged();
  return { ok: true, redirectTo };
}
