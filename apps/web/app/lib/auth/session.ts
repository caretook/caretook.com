import type { PushSpared } from "../native/pushMark";
import type { SyncDb } from "../sync";
import type { OwedSignOut } from "./signOutMarks";

import { createContext, redirect } from "react-router";
import { appUrls } from "../app-shell/appUrls";
import { accountUrls } from "./accountUrls";
import { authClient } from "./auth-client";
import { inTurn } from "./deviceTurn";
import { forgetUserData } from "./forgetUserData";
import { dropKeptChanges, markChangesKept, readChangesKept } from "./keptChanges";
import { copyOwner, expireKept, OWNER_KEY, readKept, USER_KEY, writeKept } from "./keptMark";
import { KEPT_COPY_LIMIT_MS, localCopyFate } from "./localCopyRules";
import {
  confirmedSessionId,
  owedSignOut,
  rememberSessionId,
  signOutPending,
  writeOwed,
} from "./signOutMarks";
import { signInUrl } from "../core/redirect";
import { sessionEpoch } from "./sessionEpoch";
import { tokenStore } from "../native/tokenStore";
import {
  askSession,
  NETWORK_ANSWER_MS,
  offlineAllowed,
  RECHECK_MS,
  sessionFreshness,
  shouldRecheck,
  TokenUnreadable,
  withoutAnswer,
  withTimeout,
} from "./sessionRules";
import { readItem, readTime, writeItem } from "./storedItem";
import { closeSync, countWaiting, openSync } from "../sync";
import { waitingCount } from "../documents/deviceFiles";

// The signed-in user and their local database, for /app clientLoaders.
//
// The /app layout's middleware calls `requireSession` once per navigation
// and puts the result in `sessionContext`; every /app loader, action and
// middleware below it reads it from there (`context.get(sessionContext)`)
// rather than checking again. Concurrent calls share one in-flight check.
//
// A session the server confirmed within 15 minutes (`sessionFreshness`) is
// fresh: navigation goes ahead with it at once, and a background recheck
// (once its confirmation is a minute old, `shouldRecheck`) keeps it fresh or
// ends it. The fresh path needs a session this page has already checked, so
// the first navigation of every page load, and the first after a sign-in
// (`sessionChanged` in `sessionEpoch.ts`), always waits for the server (at most
// `NETWORK_ANSWER_MS`, through `askSession`).

/**
 * `image`, `role` and `twoFactorEnabled` are optional: users cached before
 * they were added have none. `role` is the global role (admin, support,
 * member), for the account menu's Admin item only; the server checks it again
 * on every staff request. `twoFactorEnabled` says whether sign-in asks for an
 * authenticator code, for the account page's two-factor card.
 */
export type SessionUser = {
  id: string;
  name: string | null;
  email: string;
  image?: string | null;
  role?: string | null;
  twoFactorEnabled?: boolean;
};

/** The session this page last checked, for the fresh path. */
let known: (Session & { epoch: number }) | null = null;

/** The last signed-in user, so the app still opens when the device is offline. */
const cachedUser = (): SessionUser | null => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null") as SessionUser | null;
  } catch {
    return null;
  }
};

/**
 * The signed-in user as this page has them, where storage didn't take it
 * (blocked or full): it holds while storage still says what it did then
 * (`over`), so a sign-out or another tab's word ends it.
 */
let unstored: { user: SessionUser; over: string | null } | null = null;

const tellUser = (user: SessionUser) => {
  const over = readItem(USER_KEY);
  unstored = over === JSON.stringify(user) ? null : { user, over };
  for (const listener of userListeners) listener();
};

/** The signed-in user as this page last learned, whether or not storage took it (null for none). */
export const pageSessionUser = (): SessionUser | null => {
  if (unstored && unstored.over !== readItem(USER_KEY)) unstored = null;
  return unstored?.user ?? cachedUser();
};

/** The cached user with what storage refused of theirs: null where nothing is cached, whatever this page knows. */
const cachedAsChanged = () => {
  const cached = cachedUser();
  const page = pageSessionUser();
  return cached && page?.id === cached.id ? page : cached;
};

/** Storage unavailable: offline starts go to sign-in instead (so too for `confirmNow`). */
const cacheUser = (user: SessionUser) => {
  writeItem(USER_KEY, JSON.stringify(user));
  tellUser(user);
};

const userListeners = new Set<() => void>();

// Another tab can take the user out and put the same words back between two looks at storage: its events end
// `unstored` too. One that brings the very words it was set over is only late.
if (typeof window !== "undefined")
  window.addEventListener?.("storage", ({ key, newValue }) => {
    if (!unstored || (key !== null && key !== USER_KEY) || newValue === unstored.over) return;
    unstored = null;
    for (const listener of userListeners) listener();
  });

/** Call `listener` each time this page learns or changes the signed-in user; returns the unsubscribe. */
export const onSessionUser = (listener: () => void) => {
  userListeners.add(listener);
  return () => void userListeners.delete(listener);
};

const CONFIRMED_PREFIX = "caretook:session-confirmed:";

/** When the server last confirmed this user's session on this device (ms), or null. */
const lastConfirmed = (userId: string) => readTime(CONFIRMED_PREFIX + userId);

const confirmNow = (userId: string) => writeItem(CONFIRMED_PREFIX + userId, String(Date.now()));

/** Forget the cached user and when their session was last confirmed, all but what's `next`'s by now. */
const forgetSessionUser = (next?: string | null) => {
  unstored = null;
  try {
    if (!next) localStorage.removeItem(USER_KEY);
    for (const key of Object.keys(localStorage))
      if (key.startsWith(CONFIRMED_PREFIX) && key !== CONFIRMED_PREFIX + next) localStorage.removeItem(key);
  } catch {
    // Nothing cached.
  }
  if (!next) rememberSessionId(null);
};

/**
 * Who has signed in on this device, another tab's check says, since this was
 * called: someone other than `userId`. Null for nobody. A wipe that's nobody's
 * in particular (`userId` null) names them only if nobody was cached at the
 * call: else the same person's own check could look like someone new. Told by
 * the session too: the device may have held a copy of theirs all along.
 */
export const signedInSince = (userId: string | null) => {
  const before = confirmedSessionId();
  const tells = userId !== null || cachedUser() === null;
  const since = () => {
    const next = cachedUser()?.id ?? null;
    return tells && next !== userId && confirmedSessionId() !== before ? next : null;
  };
  return Object.assign(since, { whose: [userId, readItem(OWNER_KEY)] });
};

type Since = ReturnType<typeof signedInSince>;

/** Whose copy the wipe under way is of (`clear` in sync/client.ts asks): the person, and the owner as it was decided. */
export const wiping: { whose?: Since["whose"] } = {};

/** Forget all the device keeps under `userId`'s name: whoever is here now isn't them, so no wipe comes. */
export const forgetOnly = (userId: string) => {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("caretook:") && key.split(":").includes(userId)) localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing is kept.
  }
};

/** The user's global role: an additional field the client's types don't know about. */
const roleOf = (user: object) => {
  const role = (user as { role?: unknown }).role;
  return typeof role === "string" ? role : null;
};

/** Whether sign-in asks for a second factor: the two-factor plugin's field. */
const twoFactorOf = (user: object) => (user as { twoFactorEnabled?: unknown }).twoFactorEnabled === true;

/** Close the local database: cleared, or (`keep`) as it is. A failure (`failed`, or `unloaded`) never stops what comes after. */
const closeLocal = (...how: Parameters<typeof closeSync>) =>
  closeSync(...how).catch((e: unknown) => {
    console.error("Couldn't close local data", e);
    return "failed" as const;
  });

/** How long a wipe waits for the device's files to go before returning without them. */
export const FILE_WIPE_WAIT_MS = 5_000;

/** Wait for the device file wipe `files`, at most `FILE_WIPE_WAIT_MS`; past that it carries on in the background. Resolves whether they're gone. */
const awaitFileWipe = async (files: Promise<boolean>) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), FILE_WIPE_WAIT_MS);
  });
  const done = await Promise.race([files, limit]);
  clearTimeout(timer);
  if (done === "late") console.error("The device file wipe is still running; going on without it");
  return done !== "late" && done !== false;
};

/**
 * Wipe the device, sparing the unsent settings changes of the one person (`spare`, none for null) they're kept for,
 * and (`filesWaiting`) their files waiting to upload; `push` says whose reminders on a phone outlast it.
 * `signedInSince`, asked once the copy is closed, says who else signed in meanwhile: what's theirs stays.
 * Returns once the device's files are wiped too, or after `FILE_WIPE_WAIT_MS`: whether the copy was someone else's by
 * then (`taken`, left alone), whether nothing is left to wipe (`done`), and whether the copy is there still only
 * because the code that wipes it couldn't be loaded (`unloaded`).
 */
const wipe = async (
  spare: string | null,
  signedInSince?: Since,
  { filesWaiting = false, push }: { filesWaiting?: boolean; push?: PushSpared } = {},
) => {
  known = null;
  wiping.whose = signedInSince?.whose;
  const wiped = await closeLocal();
  delete wiping.whose;
  const next = signedInSince?.();
  // Marked before the user goes, so another tab never finds the changes with neither.
  const of = next ?? (spare !== null && (markChangesKept(spare) || filesWaiting) && spare);
  forgetSessionUser(next);
  const gone = await awaitFileWipe(
    forgetUserData({ ...(of && { keepPending: { of } }), ...(push && { push }) }),
  );
  const unloaded = wiped === "unloaded";
  return { taken: wiped === false, done: wiped !== "failed" && !unloaded && gone, unloaded };
};

/**
 * Wipe this device's copy: stop syncing, empty the local database (vacuumed,
 * so no freed page keeps a deleted row) and drop its search index, and forget
 * the cached user and the forget list (`forgetUserData`). Sign-out (an account
 * deletion's too) goes through here, in the device's turn. Changes not uploaded yet,
 * and unsent settings changes, are lost. Resolves whether it's all gone: false when a part failed, or still runs.
 */
export const wipeDevice = async (signedInSince?: Since) => (await wipe(null, signedInSince)).done;

/** The sign-out owed is of someone whose place another has taken: the copy and the cached user are theirs. */
const takenSince = ({ sessionId, userId, owner }: OwedSignOut) => {
  const signedIn = ![null, sessionId].includes(confirmedSessionId());
  if (userId === null) return signedIn;
  return [copyOwner(), cachedUser()?.id].some((id) => id && id !== userId && (signedIn || id !== owner));
};

/**
 * The wipe of a sign-out cut short (the app quit) or failed (B-5599), done again in the device's turn, which needs no
 * server. `done` when nothing is owed here any more; until then nobody may be signed in. `unloaded` when its code
 * can't be had, which a connection or a reload mends, and a wipe that `failed` may not be mended by.
 */
export const finishOwedWipe = async (): Promise<"done" | "failed" | "unloaded"> => {
  if (!owedSignOut()?.wipe) return "done";
  return inTurn(async () => {
    // Another tab, the one signing out itself, may have done it meanwhile.
    const owed = owedSignOut();
    if (!owed?.wipe) return "done";
    if (takenSince(owed)) {
      if (owed.userId) forgetOnly(owed.userId);
    } else {
      const { done, unloaded } = await wipe(null, signedInSince(owed.userId));
      if (!done) return unloaded ? "unloaded" : "failed";
    }
    // Unless another tab, past its wait for the turn, settled it meanwhile.
    const left = owedSignOut();
    if (left?.wipe && left.sessionId === owed.sessionId && left.userId === owed.userId)
      writeOwed(left.told ? null : { ...left, wipe: false });
    return "done";
  });
};

/** How long a kept copy whose wipe failed waits for its next try. */
const WIPE_AGAIN_MS = 24 * 60 * 60 * 1000;

/**
 * A kept copy's limit: the same wipe, in the device's turn, if it's still
 * `expired` by then and nobody but its owner has signed in. Resolves whether
 * it wiped all of it: not a copy someone else opened meanwhile, nor one with a
 * part left, which stays marked, to be tried again a day later: a wipe that
 * fails for good doesn't slow each start. The owner's paused reminders wait on
 * for their sign-in.
 */
export const wipeKept = (expired: () => boolean): Promise<boolean> => {
  // An owner unknown isn't whoever signs in.
  const owner = readItem(OWNER_KEY);
  const since = signedInSince(owner ?? "unknown");
  return inTurn(async () => {
    if (!expired() || since() !== null) return false;
    // A wipe that failed before left the file `leaving` its owner.
    const whose = copyOwner();
    const keptAt = readKept();
    const { taken, done } = await wipe(null, since, whose ? { push: { keepFor: whose } } : {});
    if (taken) return false;
    // Its owner may have signed in and opened it in another tab meanwhile: the mark is gone then, and the file has
    // an owner. Gone with neither, the rows went and a part is left.
    const owned = readItem(OWNER_KEY);
    const keptNow = readKept();
    const reopened = keptNow === null && owned !== null && owned === copyOwner();
    // Kept anew since, that session ended too: its own mark stands, and the changes waiting have all their time.
    const keptAnew = keptNow !== null && !Object.is(keptNow, keptAt);
    if (!done && !reopened && !keptAnew && since() === null)
      writeKept(Date.now() - KEPT_COPY_LIMIT_MS + WIPE_AGAIN_MS);
    return done;
  });
};

/**
 * Keep the local copy for its owner (B-290), `userId` the one whose session ended: close the database without
 * clearing it, keeping its owner and when it was kept, and forget everything
 * else cached (the user, settings, groups, searches) except their unsent
 * settings changes. Nothing shows until someone signs in: the owner's
 * sign-in reopens it and uploads, anyone else's wipes it first. With someone
 * else signed in by the time it's closed (`signedInSince`), only `userId`'s own
 * leftovers go: the rest is the next person's, and their open wipes the copy.
 */
const keepForOwner = async (userId: string | null, signedInSince: Since) => {
  known = null;
  await closeLocal({ keep: true, userId });
  if (signedInSince() !== null) {
    if (userId) forgetOnly(userId);
    return;
  }
  forgetSessionUser();
  // Its file wipe goes on in the background.
  void forgetUserData({ keepPending: true, ...(userId && { push: { pauseFor: userId } }) });
};

/**
 * The server says this device's session has ended (signed out elsewhere,
 * expired, revoked): with changes waiting to upload the copy is kept for its
 * owner, else wiped (`localCopyFate`), all but that person's own unsent
 * settings changes (keptChanges.ts) and files waiting to upload (`deviceFiles`); their reminders on a phone are paused. In the device's turn: `taken`, with their
 * own leftovers alone forgotten, if someone else has signed in before it came.
 * Resolves which.
 */
export const endSession = (): Promise<"keep" | "wipe" | "taken"> => {
  // Read first: another tab ending the same session may forget the user meanwhile.
  const userId = cachedUser()?.id ?? null;
  const since = signedInSince(userId);
  return inTurn(async () => {
    if (userId && since() !== null) {
      forgetOnly(userId);
      return "taken";
    }
    const waiting = await countWaiting().catch((e: unknown) => {
      console.error("Couldn't count the changes waiting to upload", e);
      return 0;
    });
    // Their files waiting to upload stay through a wipe; not counted, they're kept all the same.
    const filesWaiting = userId
      ? await waitingCount(userId).then(
          (n) => n > 0,
          (e: unknown) => {
            console.error("Couldn't count the files waiting to upload", e);
            return true;
          },
        )
      : false;
    const fate = localCopyFate({ reason: "sessionEnded", waiting }) === "keep" ? "keep" : "wipe";
    await (fate === "keep"
      ? keepForOwner(userId, since)
      : wipe(userId, since, { filesWaiting, ...(userId && { push: { pauseFor: userId } }) }));
    return fate;
  });
};

type Resolved = SessionUser | "signedOut" | "offlineTooLong" | "rateLimited" | "unverified";

/** One get-session request, with the retry-after header of a 429. None (`TokenUnreadable`) while a phone's keychain can't be read. */
const getSession = async () => {
  if (!(await tokenStore.readable())) throw new TokenUnreadable();
  let retryAfter: string | null = null;
  const answer = await authClient.getSession({
    // Always the live session, never Better Auth's cookie cache, so a revoked
    // session is noticed at the next check (B-140 turns the cache on for /rpc).
    query: { disableCookieCache: true },
    fetchOptions: {
      onError: ({ response }) => {
        retryAfter = response.headers.get("X-Retry-After") ?? response.headers.get("Retry-After");
      },
    },
  });
  return { ...answer, retryAfter };
};

/**
 * Ask the server (once more after a 429, `askSession`). With no answer to go
 * on (offline, a rate limit, a server error, a keychain that can't be read), the last signed-in user carries
 * on with their local data, but only within 3 days of the last confirmed
 * check (`offlineAllowed`); past that, sign-in, with the local copy kept so
 * unsynced changes still upload after. With nobody cached, a rate limit
 * sends sign-in a "try again in a moment" (B-130), anything else plain
 * sign-in. The server still checks the session before accepting any upload,
 * and PowerSync before sending any data. When the server says there's no
 * session, the device's copy is wiped, or kept for its owner when changes
 * wait to upload (`endSession`). A sign-out still owed to the server
 * (`pendingSignOut.ts`) is finished first, the device's wipe before all (`finishOwedWipe`, offline too), and the answer is signed out
 * without asking, unless the cookie holds a newer session than the one
 * being signed out (a magic-link or invite sign-in, B-730): that one is asked
 * about as usual. An answer that is no longer the newest is dropped and asked
 * for again: it would put the previous person back, or end the next one's
 * session (so too when the next one signs in before `endSession`'s turn comes).
 */
const resolveUser = async (): Promise<Resolved> => {
  if (signOutPending()) {
    // Before the code below, which offline may not load. Not done, nothing opens.
    if ((await finishOwedWipe()) !== "done") return "signedOut";
    // Loaded only when owed. Finishing needs the server, so code that can't be
    // fetched (or comes too late, or fails into staleChunk.ts's reload) is the
    // same as a server that can't be reached: still owed, and signed out.
    const code = import("./pendingSignOut").catch(() => undefined);
    const loaded = await withTimeout(code, NETWORK_ANSWER_MS, () => undefined);
    const finished = loaded ? await loaded.finishPendingSignOut() : "pending";
    if (finished === "pending" || finished === "signedOut") return "signedOut";
  }
  const epoch = sessionEpoch();
  const before = cachedUser()?.id;
  const answer = await askSession(getSession);
  // Someone signed in, on this page or another, while the server answered for whoever was before.
  if (epoch !== sessionEpoch() || before !== cachedUser()?.id) return resolveUser();
  if (answer.kind === "ok") {
    const { user, session } = answer.data;
    // Better Auth doesn't sign in an unconfirmed address; this guards the rest.
    if (!user.emailVerified) return "unverified";
    confirmNow(user.id);
    // Beside the confirmation: an offline sign-out names this session (B-730).
    rememberSessionId(session.id);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image ?? null,
      role: roleOf(user),
      twoFactorEnabled: twoFactorOf(user),
    };
  }
  if (answer.kind === "signedOut") {
    if (cachedUser() && (await endSession()) === "taken") return resolveUser();
    return "signedOut";
  }
  const cached = cachedAsChanged();
  return withoutAnswer(answer.kind, cached, cached && lastConfirmed(cached.id), Date.now());
};

/** Whose frame this page shows, while `frames` says the /app layout is up (its error page counts). */
let shown: string | null = null;
let frames = 0;

/** What the held copy does as a frame mounts (`holdCopy` sets it): its owner may have changed since it opened. */
export const frameUp = { check: () => undefined as void };

/**
 * The /app layout says whose it is while it's on screen; its error page, with
 * no user of its own, stands in for the frame it replaced. Returns the release.
 */
export const holdPage = (userId?: string) => {
  frames++;
  if (userId !== undefined) {
    shown = userId;
    frameUp.check();
  }
  return () => {
    frames--;
  };
};

/** The load that replaces this page: a property, so tests can stub it (`window.location`'s can't be). */
export const pageLoad = { replace: (url: string) => window.location.replace(url) };

/** How long leaving the page waits for the local database to close. */
export const CLOSE_WAIT_MS = 1_000;

/**
 * This page shows one person (`userId`) and the session is now another's: blank it and
 * load /app afresh. Nothing of the first person's goes over, unsaved text
 * least of all. So the page hides at once, its database closes before
 * anything can write what's typed into a file that may be the second's by
 * now, and the load is of home with no history state (a quick entry's draft
 * waits there) instead of the address. Uncleared: the next page's `open`
 * decides what becomes of the file. The new page starts with nobody shown, so
 * it can't come here again for the same change.
 */
const leavePage = async (userId: string | null) => {
  if (document.body.hidden) return;
  known = null;
  document.body.hidden = true;
  document.title = "Caretook";
  await withTimeout(closeLocal({ keep: true, userId }), CLOSE_WAIT_MS, () => undefined);
  pageLoad.replace(appUrls.home());
};

/** Leave the page if it shows someone other than `userId`, whose the session is now; with no frame up, nothing. */
export const leaveFor = (userId: string) => {
  const leaves = frames > 0 && shown !== null && shown !== userId;
  if (leaves) void leavePage(shown);
  return leaves;
};

type Checked = Session | Exclude<Resolved, SessionUser> | "left";

/** Session work under way: checks, rechecks and asks after a refused sync, until each settles. */
const underWay = new Set<Promise<unknown>>();

const tracked = <T>(work: Promise<T>): Promise<T> => {
  underWay.add(work);
  const done = () => void underWay.delete(work);
  work.then(done, done);
  return work;
};

/**
 * Resolves once no session check, recheck or ask is under way, counting any
 * that starts while it waits. The test device waits on it before it closes
 * (test/device.tsx), so a check a test started ends on that test's own
 * answers, storage and database, never on the next test's.
 */
export const sessionChecksDone = async () => {
  while (underWay.size > 0) await Promise.allSettled([...underWay]);
};

let inflight: Promise<Checked> | null = null;

const check = () =>
  (inflight ??= tracked(
    (async function ask(): Promise<Checked> {
      // Taken before asking, so a sign-in during the request isn't credited to it.
      const epoch = sessionEpoch();
      // A copy kept past its limit goes before anything else (B-290).
      await expireKept(wipeKept).catch((e: unknown) => console.error("Couldn't expire the kept copy", e));
      const user = await resolveUser();
      if (typeof user === "string") {
        known = null;
        return user;
      }
      // Someone else's changes kept after their session ended go before anything
      // is read or sent, even if the database then can't open.
      if (readChangesKept() !== null) dropKeptChanges(user.id);
      cacheUser(user);
      if (leaveFor(user.id)) return "left";
      // Cached first, then the wait, which needn't keep the turn: a wipe that
      // begins later sees whose the device is, and one under way is over before
      // the file opens. It may have signed this very person out: ask again.
      const cached = readItem(USER_KEY);
      await inTurn(() => undefined);
      if (readItem(USER_KEY) !== cached) return ask();
      const session = { user, db: await openSync(user.id) };
      known = { ...session, epoch };
      return session;
    })().finally(() => {
      inflight = null;
    }),
  ));

/**
 * A background recheck's answer, from wherever the user is now: signed out
 * (the device is wiped or kept already, by `resolveUser`) is a full navigation to
 * sign-in, unverified to verify-email, and someone else's session a full load of the app (`leavePage`).
 * A rate limit or no answer does nothing: the next navigation, or a refused
 * sync (`askAfterRefusal`), asks again.
 *
 * "Now" is where the navigation that asked (`going`) is headed while it's
 * still loading: the address bar changes only once its loaders are done, and
 * an answer that comes first would send sign-in back to the page the user was
 * leaving (B-869). Once the address has moved on, it's the address.
 */
const recheck = (userId: string, going: string) => {
  const from = window.location.href;
  const here = () => (window.location.href === from ? going : window.location.href);
  return tracked(
    check().then(
      (session) => {
        if (session === "signedOut") window.location.assign(signInUrl(new Request(here())));
        else if (session === "unverified") window.location.assign(accountUrls.verifyEmail());
        else if (typeof session !== "string" && session.user.id !== userId) void leavePage(userId);
      },
      (e: unknown) => console.error("Couldn't recheck the session", e),
    ),
  );
};

/** The session at once when it's fresh (rechecking it in the background when due), else null. */
const freshSession = (request: Request): Session | null => {
  if (!known || known.epoch !== sessionEpoch() || cachedUser()?.id !== known.user.id) return null;
  const confirmed = lastConfirmed(known.user.id);
  const now = Date.now();
  if (sessionFreshness(confirmed, now) !== "fresh") return null;
  if (shouldRecheck(confirmed, now)) void recheck(known.user.id, request.url);
  return { user: known.user, db: known.db };
};

/** The user and their open local database, or a redirect to sign-in. */
export const requireSession = async (request: Request): Promise<Session> => {
  const fresh = freshSession(request);
  if (fresh) return fresh;
  const session = await check();
  // Never answered: no loader or action goes on as the second person in the first one's page.
  if (session === "left") return new Promise<never>(() => undefined);
  if (session === "unverified") throw redirect(accountUrls.verifyEmail());
  if (session === "offlineTooLong") throw redirect(signInUrl(request, { reason: "offline" }));
  if (session === "rateLimited") throw redirect(signInUrl(request, { reason: "rate-limited" }));
  if (session === "signedOut") throw redirect(signInUrl(request));
  return session;
};

/**
 * Ask the server about this device's session now, not when a recheck falls
 * due, and answer as a background recheck does. After a password change,
 * which replaces this device's session with a new one: the session id
 * remembered for an offline sign-out becomes the new session's. A check
 * already under way started before the change, so this one waits it out and
 * asks again.
 */
export const checkSessionNow = (userId: string) =>
  tracked(
    (async () => {
      await inflight?.catch(() => undefined);
      await recheck(userId, window.location.href);
    })(),
  );

/** When a refused sync may ask again (`performance.now`): never while it's asking. */
let askFrom = 0;

/**
 * The server refused the sync or an upload of `userId`'s copy as signed out:
 * ask about the session, unless a check is under way, this page shows no frame
 * of theirs, or someone else is signed in by now. Only "signed out" goes on to
 * the recheck, which decides. Someone else's session refuses an upload too, and
 * there the page and its unsent changes wait for a check of its own. An answer
 * with a session holds for `RECHECK_MS`; with none, the next refusal asks.
 */
export const askAfterRefusal = async (userId: string) => {
  const theirs = () => frames > 0 && shown === userId && (cachedUser()?.id ?? userId) === userId;
  if (inflight || performance.now() < askFrom || !theirs()) return;
  askFrom = Infinity;
  await tracked(
    (async () => {
      const { kind } = await askSession(getSession).catch(() => ({ kind: "unknown" }));
      if (kind === "signedOut" && theirs()) await recheck(userId, window.location.href);
      askFrom = kind === "ok" ? performance.now() + RECHECK_MS : 0;
    })(),
  );
};

/**
 * A change the server has taken to the signed-in user's own name, email or
 * two-factor setting:
 * merged into the session this page knows and the cached user, so the next
 * navigation (or a revalidation) shows it without a fresh session check, and
 * an offline start shows it too. Nothing changes for nobody signed in.
 */
export const updateSessionUser = (
  changes: Partial<Pick<SessionUser, "name" | "email" | "twoFactorEnabled">>,
) => {
  if (known) known = { ...known, user: { ...known.user, ...changes } };
  const cached = cachedAsChanged();
  if (cached && (!known || cached.id === known.user.id)) cacheUser({ ...cached, ...changes });
  // Nothing cached: storage is blocked, or another tab signed out, whose word a write would undo.
  else if (!cached && known) tellUser(known.user);
};

/** The cached signed-in user, the one an offline start opens with (null for none). */
export const cachedSessionUser = (): SessionUser | null => cachedUser();

/** The same, only while the device may carry on as them without the server's answer (`offlineAllowed`). */
export const offlineSessionUser = (): SessionUser | null => {
  const cached = cachedUser();
  return cached && offlineAllowed(lastConfirmed(cached.id), Date.now()) ? cached : null;
};

/** Cache `user` as the signed-in user, as a confirmed session check does. */
export const cacheSessionUser = (user: SessionUser) => cacheUser(user);

/** What `requireSession` resolves to. */
export type Session = { user: SessionUser; db: SyncDb };

/** The session for everything under /app, set by the /app layout's middleware. */
export const sessionContext = createContext<Session>();
