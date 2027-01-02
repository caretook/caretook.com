import { tokenStore } from "../native/tokenStore";
import { authClient } from "./auth-client";
import { NETWORK_ANSWER_MS, sessionOutcome, withTimeout } from "./sessionRules";
import { copyOwner } from "./keptMark";
import type { OwedSignOut } from "./signOutMarks";
import { owedSignOut, writeOwed } from "./signOutMarks";

// A sign-out the server hasn't heard about yet (B-290).
// Sign out wipes the device first and then tells the server. A marker is left
// before either (`oweSignOut`), and cleared on the answer: offline, with no answer in time, or with the
// app quit meanwhile (B-5389), it stays, and the app finishes the sign-out the next
// time it reaches the server, before any session check (`requireSession`,
// and the sign-in page's loader and action): until then the session cookie
// could still open the app. The marker says too whether the device is still to be
// wiped (B-5599): cut short or failed, the wipe is done again before anything else
// (`finishOwedWipe`), and until it is, nobody is signed in. Light: the sign-in page imports it; the session
// check loads it only when a sign-out is owed (signOutMarks.ts says).
//
// The marker names the session being signed out (B-730): each confirmed
// session check records its id (`rememberSessionId`), and an offline sign-out
// writes it into the marker. A sign-in made meanwhile through a magic link or
// an invite (which never pass the sign-in page's guard) replaces the cookie's
// session, and finishing must not end that newer one.
//
// Where the caller knows whose sign-out it is, the call and the marker name
// the user too: the server never ends anyone else's session, whoever the
// cookie is by then (a marker naming no session, or a sign-in just after the
// check of whose it is).

export { confirmedSessionId } from "./signOutMarks";

/**
 * A sign-out is on its way: the marker `signOutOnServer` leaves, before the device is wiped, so an app quit
 * meanwhile opens signed out too. One that names nobody waits for `signOutOnServer`: finished from another tab
 * meanwhile, it would end whatever session the cookie holds by then. Returns what takes it back.
 */
export const oweSignOut = (sessionId: string | null, userId: string | null) => {
  // Nothing set, nothing to take back: a marker there is an earlier sign-out's, still owed.
  if (sessionId === null && userId === null) return () => undefined;
  writeOwed({ sessionId, userId, owner: copyOwner(), wipe: true });
  return () => writeOwed(null);
};

/**
 * Ask the server to end this device's session. `ended` once the server has
 * answered with anything but a server error (a 4xx means there's no session
 * left to end); `kept` when the session isn't `userId`'s, whom the call names
 * (a 401: a sign-out with no session isn't one); `unreached` offline, on a 5xx, or with no answer in `NETWORK_ANSWER_MS`.
 * Once ended, the native app forgets its bearer token; until then (offline) it
 * keeps it, which finishing the sign-out later needs. A token that can't be read
 * just now is `unreached` too: the call would go without it, and end nothing.
 */
const tellServer = async (userId: string | null): Promise<"ended" | "kept" | "unreached"> => {
  const late = new AbortController();
  // Called off at its limit: an answer after it must not clear the token of someone who signed in since.
  const told = await withTimeout(askServer(userId, late.signal), NETWORK_ANSWER_MS, () => {
    late.abort();
    return "unreached" as const;
  });
  if (told === "ended") await tokenStore.clear();
  return told;
};

const askServer = async (
  userId: string | null,
  signal: AbortSignal,
): Promise<"ended" | "kept" | "unreached"> => {
  if (!(await tokenStore.readable()) || signal.aborted) return "unreached";
  try {
    const { error } = await authClient.signOut({
      // forUser.ts's header: importing it would add a chunk to the app shell's list.
      fetchOptions: { signal, ...(userId !== null && { headers: { "x-caretook-user": userId } }) },
    });
    if (!error) return "ended";
    if (userId !== null && error.status === 401) return "kept";
    return typeof error.status === "number" && error.status >= 400 && error.status < 500
      ? "ended"
      : "unreached";
  } catch {
    // fetch's TypeError: no connection.
    return "unreached";
  }
};

/**
 * Sign-out's server half: leave the marker, tell the server, and clear it on the answer; without one it is finished
 * later, naming `sessionId` (`confirmedSessionId()`, read before the wipe) and
 * the user, when known. Someone else's session is left alone, and nothing is owed.
 * Not `wiped` (the device's wipe failed), it stays owed whatever the server says.
 */
export const signOutOnServer = async (
  sessionId: string | null,
  userId: string | null = null,
  wiped = true,
): Promise<void> => {
  const owed = { sessionId, userId, owner: owedSignOut()?.owner, wipe: !wiped };
  writeOwed(owed);
  if ((await tellServer(userId)) !== "unreached") writeOwed(wiped ? null : { ...owed, told: true });
};

/** Whose session the cookie holds now: `{ id, userId, email }` (each `null` for none), or `unknown` with no answer (or a phone's token that can't be read). */
export const cookieSession = async (): Promise<
  { id: string | null; userId: string | null; email: string | null } | "unknown"
> => {
  const ask = async () =>
    (await tokenStore.readable()) ? authClient.getSession({ query: { disableCookieCache: true } }) : null;
  const answer = await withTimeout(
    ask().catch(() => null),
    NETWORK_ANSWER_MS,
    () => null,
  );
  if (!answer) return "unknown";
  const outcome = sessionOutcome(answer);
  if (outcome.kind === "ok") {
    const { session, user } = outcome.data;
    return { id: session.id, userId: user.id, email: user.email };
  }
  return outcome.kind === "signedOut" ? { id: null, userId: null, email: null } : "unknown";
};

/**
 * What finishing a pending sign-out came to:
 * - `none`: nothing was pending.
 * - `pending`: still owed (the server couldn't be reached, or the device wiped): the caller treats
 *   the device as signed out without asking who is signed in.
 * - `signedOut`: the session is ended (or the cookie holds none): signed out.
 * - `kept`: the cookie holds a newer session than the one being signed out
 *   (a magic-link or invite sign-in, B-730), or someone else's: it stays, and the caller asks
 *   the server as usual.
 */
export type PendingSignOut = "none" | "pending" | "signedOut" | "kept";

/**
 * The device's wipe, where it's still owed. Its code is loaded only then: `unloaded` when it can't be had (offline, or
 * an old page after a deploy), which a connection or a reload mends, and a wipe that `failed` may not be mended by.
 */
const wipeOwed = async (): Promise<"done" | "failed" | "unloaded"> => {
  if (!owedSignOut()?.wipe) return "done";
  const code = await import("./session").catch((e: unknown) => {
    console.error("Couldn't load what finishes a sign-out's wipe", e);
    return null;
  });
  if (!code) return "unloaded";
  try {
    return (await code.finishOwedWipe()) ? "done" : "failed";
  } catch (e) {
    console.error("Couldn't finish a sign-out's wipe", e);
    return "failed";
  }
};

/** The server's half is settled: nothing is owed any more, but the device's wipe where that's still to do. */
const settled = () => {
  const left = owedSignOut();
  writeOwed(left?.wipe ? { ...left, told: true } : null);
};

/**
 * Finish a pending sign-out, if there is one: the device's wipe first, then the server's half, which
 * a wipe that fails doesn't hold up: an app deleted to be rid of the copy leaves its token on an iPhone. With the session it's for on
 * record, first asks whose session the cookie holds: the same one is signed
 * out, another is kept, none needs nothing more. A marker naming no session
 * signs out whatever the cookie holds, bar anyone else's when it names the user. The marker is cleared once that's
 * settled, never offline.
 */
export const finishPendingSignOut = async (): Promise<PendingSignOut> => (await finishBoth()).finished;

/** `finishPendingSignOut`, and what came of the device's wipe. */
const finishBoth = async () => {
  const wipe = await wipeOwed();
  // Read after the wipe: another tab may have finished it all meanwhile.
  const owed = owedSignOut();
  if (!owed) return { wipe, finished: "none" as const };
  const told = owed.told ? "signedOut" : await finishOnServer(owed);
  return { wipe, finished: wipe === "done" ? told : ("pending" as const) };
};

/** The server's half of `finishPendingSignOut`. */
const finishOnServer = async ({ sessionId, userId }: OwedSignOut): Promise<PendingSignOut> => {
  if (sessionId !== null) {
    const holding = await cookieSession();
    if (holding === "unknown") return "pending";
    if (holding.id !== sessionId) {
      settled();
      return holding.id === null ? "signedOut" : "kept";
    }
  }
  const told = await tellServer(userId);
  if (told === "unreached") return "pending";
  settled();
  return told === "kept" ? "kept" : "signedOut";
};

/**
 * `finishPendingSignOut` for someone signing in now. A phone whose keychain
 * still refuses the token on a second read may do so for good, and the sign-out
 * would be owed for ever, with every sign-in refused: the token is given up
 * instead, and nothing is owed. Its session is left to run out on the server,
 * with no one holding its token. One that can't be removed either stays owed:
 * read again later, it would open the app as the person who signed out.
 * `unwiped`: all that's still owed is the device's wipe, which failed again. One whose code couldn't be loaded is
 * `pending`: nobody need clear or reinstall anything for it.
 */
export const finishForSignIn = async (): Promise<PendingSignOut | "unwiped"> => {
  const { wipe, finished } = await finishBoth();
  if (finished !== "pending") return finished;
  if (!owedSignOut()?.told) {
    if ((await tokenStore.readable()) || !(await tokenStore.discard())) return finished;
    settled();
  }
  if (!owedSignOut()) return "signedOut";
  return wipe === "unloaded" ? "pending" : "unwiped";
};

/** What a sign-in says while an earlier sign-out is owed, or null to go on. `inApp`: whether it's the phone app asking. */
export const signInRefusal = async (
  inApp: boolean,
): Promise<"offline" | "unwipedApp" | "unwipedBrowser" | null> => {
  const finished = await finishForSignIn();
  if (finished === "unwiped") return inApp ? "unwipedApp" : "unwipedBrowser";
  return finished === "pending" ? "offline" : null;
};
