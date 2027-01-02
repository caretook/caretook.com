import { tokenStore } from "../native/tokenStore";
import { authClient } from "./auth-client";
import { NETWORK_ANSWER_MS, sessionOutcome, withTimeout } from "./sessionRules";
import { PENDING_KEY, signOutPending } from "./signOutMarks";
import { writeItem } from "./storedItem";

// A sign-out the server hasn't heard about yet (B-290).
// Sign out wipes the device first and then tells the server. A marker is left
// before either (`oweSignOut`), and cleared on the answer: offline, with no answer in time, or with the
// app quit meanwhile (B-5389), it stays, and the app finishes the sign-out the next
// time it reaches the server, before any session check (`requireSession`,
// and the sign-in page's loader and action): until then the session cookie
// could still open the app. Light: the sign-in page imports it; the session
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

/** Whose sign-out it is: the session and the user, each null when unknown. */
type Whose = { sessionId: string | null; userId: string | null };

const known = (id: unknown) => (typeof id === "string" && id !== "" ? id : null);

/** Who the pending sign-out is for (a marker may name neither). */
const pendingFor = (): Whose => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null");
    const marker = parsed as { session?: unknown; user?: unknown } | null;
    return { sessionId: known(marker?.session), userId: known(marker?.user) };
  } catch {
    return { sessionId: null, userId: null };
  }
};

/** Leave the marker; `false` removes it. */
const setPending = (pending: false | Whose) =>
  writeItem(
    PENDING_KEY,
    pending ? JSON.stringify({ at: Date.now(), session: pending.sessionId, user: pending.userId }) : null,
  );

/**
 * A sign-out is on its way: the marker `signOutOnServer` leaves, before the device is wiped, so an app quit
 * meanwhile opens signed out too. One that names nobody waits for `signOutOnServer`: finished from another tab
 * meanwhile, it would end whatever session the cookie holds by then. Returns what takes it back.
 */
export const oweSignOut = (sessionId: string | null, userId: string | null) => {
  // Nothing set, nothing to take back: a marker there is an earlier sign-out's, still owed.
  if (sessionId === null && userId === null) return () => undefined;
  setPending({ sessionId, userId });
  return () => setPending(false);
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
 */
export const signOutOnServer = async (
  sessionId: string | null,
  userId: string | null = null,
): Promise<void> => {
  setPending({ sessionId, userId });
  if ((await tellServer(userId)) !== "unreached") setPending(false);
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
 * - `pending`: still owed (the server couldn't be reached): the caller treats
 *   the device as signed out without asking who is signed in.
 * - `signedOut`: the session is ended (or the cookie holds none): signed out.
 * - `kept`: the cookie holds a newer session than the one being signed out
 *   (a magic-link or invite sign-in, B-730), or someone else's: it stays, and the caller asks
 *   the server as usual.
 */
export type PendingSignOut = "none" | "pending" | "signedOut" | "kept";

/**
 * Finish a pending sign-out, if there is one. With the session it's for on
 * record, first asks whose session the cookie holds: the same one is signed
 * out, another is kept, none needs nothing more. A marker naming no session
 * signs out whatever the cookie holds, bar anyone else's when it names the user. The marker is cleared once that's
 * settled, never offline.
 */
export const finishPendingSignOut = async (): Promise<PendingSignOut> => {
  if (!signOutPending()) return "none";
  const { sessionId, userId } = pendingFor();
  if (sessionId !== null) {
    const holding = await cookieSession();
    if (holding === "unknown") return "pending";
    if (holding.id !== sessionId) {
      setPending(false);
      return holding.id === null ? "signedOut" : "kept";
    }
  }
  const told = await tellServer(userId);
  if (told === "unreached") return "pending";
  setPending(false);
  return told === "kept" ? "kept" : "signedOut";
};

/**
 * `finishPendingSignOut` for someone signing in now. A phone whose keychain
 * still refuses the token on a second read may do so for good, and the sign-out
 * would be owed for ever, with every sign-in refused: the token is given up
 * instead, and nothing is owed. Its session is left to run out on the server,
 * with no one holding its token. One that can't be removed either stays owed:
 * read again later, it would open the app as the person who signed out.
 */
export const finishForSignIn = async (): Promise<PendingSignOut> => {
  const finished = await finishPendingSignOut();
  if (finished !== "pending" || (await tokenStore.readable()) || !(await tokenStore.discard()))
    return finished;
  setPending(false);
  return "signedOut";
};
