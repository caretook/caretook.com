import type { Tx } from "../db";
import type { GoogleEndedAccess } from "../db/schema";
import type { AppError } from "../errors";
import type { GoogleCalendarClient, GoogleCalendarSession } from "../google";

import { randomUUID } from "node:crypto";
import { and, eq, gt, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, getDb } from "../db";
import {
  googleCalendarConnectionSchema as connection,
  googleEndedAccessSchema as ended,
  googleOauthStateSchema as oauthState,
} from "../db/schema";
import { isError, newError } from "../errors";
import { getGoogleCalendarClient } from "../google";
import { logError } from "../logging";
import { googleTokenKeyConfigured, openGoogleToken, sealGoogleToken } from "../utils/googleToken";

// Ending access at Google. What an ended connection leaves there (a calendar
// to delete, a token to revoke) is a row in google_ended_access, queued in the
// transaction that ends it (`enqueue`), worked once that commits (`runFor`)
// and retried by the calendar cron (`sweep`), with the outbox's claim (`FOR
// UPDATE SKIP LOCKED`) and backoff. A row goes when nothing is left to do,
// when Google refuses its token, or after 7 days whatever happened. It can
// outlive the member's account, so nothing here reads the account.
//
// Per member, every calendar goes before any token, because a revoke ends the
// account's whole grant and would block the rest. No lock is held across a
// Google call, so each check before a revoke is read again at the time, in an
// order where what changes meanwhile is seen by a later one: a connect in
// progress, then the grant, then the member's other calendars, then a connect
// once more. A connect between that last check and the revoke can still lose
// its access (its card then asks to reconnect).

type Opts = { client?: GoogleCalendarClient | null; now?: Date };

/** How long a row, and the sealed token in it, is kept at most. */
export const CLEANUP_KEEP_DAYS = 7;
/** One run claims at most this many rows. */
export const CLEANUP_BATCH_LIMIT = 20;
/** A row left claimed this long (a crashed run) is claimed again. */
export const STALE_CLEANUP_CLAIM_MINUTES = 10;
/** A connect counts as in progress this long after the member came back from Google. */
export const CONNECT_IN_PROGRESS_MINUTES = 5;

const MINUTE_MS = 60_000;
const BACKOFF_BASE_MS = 5 * MINUTE_MS;
const BACKOFF_MAX_MS = 6 * 60 * MINUTE_MS;

/** Wait before the next try after `attempts` failed ones: 5, 10, 20 … minutes, at most 6 h. */
export const cleanupRetryDelayMs = (attempts: number) =>
  Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);

const SYSTEM = SYSTEM_USER.id;
const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "googleConnectionService:db");
const after = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();

// ---------------------------------------------------------------------------
// The grant
// ---------------------------------------------------------------------------

/**
 * Whether the grant of the token whose session `open` gives is also that of a
 * live connection of `userId`'s, in any group: one whose calendar the session
 * can see is of the same Google account, so of the same grant. "unknown" when
 * none is seen to share it and it can't be told of them all. Opens no session
 * when there's none to ask about, and uses no other connection's token.
 */
export const grantUse = async (
  userId: string,
  open: () => Promise<GoogleCalendarSession | AppError>,
  now: Date,
): Promise<"shared" | "unshared" | "unknown"> => {
  const live = await dbFails(() =>
    getDb()
      .select({ calendarId: connection.calendarId })
      .from(connection)
      .where(
        // One Google already refuses has no access left to lose.
        and(eq(connection.userId, userId), isNull(connection.disconnectedAt), isNull(connection.lastError)),
      ),
  );
  if (isError(live)) return "unknown";
  if (!live.length) return "unshared";
  const session = await open();
  if (isError(session)) return "unknown";
  let use: "unshared" | "unknown" = "unshared";
  for (const { calendarId } of live) {
    const seen = await session.listWindow(calendarId, now, new Date(now.getTime() + 60_000));
    if (!isError(seen)) return "shared";
    if (seen.code !== "googleCalendar:notFound") use = "unknown";
  }
  return use;
};

/** Revoke a token nothing here holds any more. A failure is logged, without the token. */
const dropToken = async (client: GoogleCalendarClient, refreshToken: string) => {
  const revoked = await client.revoke(refreshToken);
  if (isError(revoked)) logError("calendars: Google revoke failed", revoked);
};

/** A failed connect's token, its own sign-in state, and whether to revoke when a shared grant can't be ruled out. */
export type FailedConnect = { userId: string; stateId: string; refreshToken: string; inDoubt: boolean };

/**
 * Revoke the token of a connect that failed, unless a live connection of the
 * member's shares its grant, another connect of theirs is in progress, or one
 * of their rows still has a calendar to delete. Nothing is stored, so what
 * isn't revoked here isn't tried again. Call it with no transaction open. The
 * checks go in the order of a row's (`endGrant`); one that can't be made
 * holds the revoke back.
 */
export const endAccess = async (
  client: GoogleCalendarClient,
  { userId, stateId, refreshToken, inDoubt }: FailedConnect,
  now: Date,
  open: () => Promise<GoogleCalendarSession | AppError>,
) => {
  if (await connecting(userId, now, stateId)) return;
  // A throw is no answer. It isn't logged: it could hold the request, token included.
  const use = await grantUse(userId, open, now).catch(() => "unknown" as const);
  if (use === "shared" || (use === "unknown" && !inDoubt)) return;
  if (await calendarsLeft(userId, now)) return;
  if (await connecting(userId, now, stateId)) return;
  await dropToken(client, refreshToken);
};

// ---------------------------------------------------------------------------
// Queueing
// ---------------------------------------------------------------------------

/**
 * Queue what an ended connection leaves at Google, in the transaction that
 * ends it and as its last write: its token to revoke and, given `calendarId`,
 * its calendar to delete first. It locks nothing but its own new row. Once
 * `tx` commits, call `runFor`; the cron does what that misses.
 */
export const enqueue = async (
  tx: Tx,
  { userId, refreshToken, calendarId }: { userId: string; refreshToken: string; calendarId?: string | null },
  { now = new Date() }: { now?: Date } = {},
): Promise<{ id: string } | AppError> => {
  const id = randomUUID();
  const sealed = sealGoogleToken(refreshToken, id);
  if (!sealed) return newError({ code: "googleConnectionService:keyMissing" });
  const saved = await dbFails(() =>
    tx.insert(ended).values({
      id,
      userId,
      refreshTokenSealed: sealed,
      calendarId: calendarId || null,
      nextAttemptAt: now.toISOString(),
      // Its connection has ended, so its access shouldn't outlast the row.
      revokeInDoubt: true,
      expiresAt: after(now, CLEANUP_KEEP_DAYS * 24 * 60 * MINUTE_MS),
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    }),
  );
  return isError(saved) ? saved : { id };
};

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

export type CleanupSummary = {
  claimed: number;
  /** Rows with nothing left to do: revoked, shared with a live connection, or a token that no longer works. */
  finished: number;
  /** Rows to try again later, after a failure or in doubt. */
  retried: number;
  /** Rows waiting for a connect in progress or another calendar's delete. */
  held: number;
};

const noWork = (): CleanupSummary => ({ claimed: 0, finished: 0, retried: 0, held: 0 });

/** How one row's work went. */
type Outcome = "finished" | "held" | AppError;

/** A claimed row, its token opened, and the one session a run needs of it. */
type Work = { row: GoogleEndedAccess; token: string; open: () => Promise<GoogleCalendarSession | AppError> };

const failed = () => newError({ code: "googleCalendar:failed" });
/** A throw is a failed call. It isn't kept: it could hold the request, token included. */
const called = <T>(run: () => Promise<T>) => run().catch(failed);
const refused = (result: unknown) => isError(result) && result.code === "googleCalendar:revoked";

/**
 * Claim rows (waiting and due, or stuck claimed) so concurrent runs never take
 * the same one: any member's due ones, or all of `userId`'s waiting ones, due
 * or not (a member's own act is worth a try at once).
 */
const claim = (now: Date, userId?: string) => {
  const db = getDb();
  const due = or(
    and(isNull(ended.claimedAt), userId ? undefined : lte(ended.nextAttemptAt, now.toISOString())),
    lte(ended.claimedAt, after(now, -STALE_CLEANUP_CLAIM_MINUTES * MINUTE_MS)),
  );
  const candidates = db
    .select({ id: ended.id })
    .from(ended)
    .where(and(due, gt(ended.expiresAt, now.toISOString()), userId ? eq(ended.userId, userId) : undefined))
    .orderBy(ended.nextAttemptAt)
    .limit(CLEANUP_BATCH_LIMIT)
    .for("update", { skipLocked: true });
  return (
    db
      .update(ended)
      .set({ claimedAt: now.toISOString(), attempts: sql`${ended.attempts} + 1`, updatedBy: SYSTEM })
      // An array, not IN: a plan that reruns an IN subquery locks past the limit.
      .where(sql`${ended.id} = ANY(ARRAY(${candidates}))`)
      .returning()
  );
};

/** Record how a claimed row's work went: it goes, or waits for its next try. */
const settle = async (row: GoogleEndedAccess, outcome: Outcome, now: Date, summary: CleanupSummary) => {
  const { id, attempts } = row;
  if (outcome === "finished") summary.finished++;
  else if (outcome === "held") summary.held++;
  else {
    summary.retried++;
    logError("calendars: a Google cleanup failed", outcome, { recordId: id, attempts });
  }
  const saved = await dbFails(async () => {
    if (outcome === "finished") {
      await getDb().delete(ended).where(eq(ended.id, id));
      return;
    }
    const held = outcome === "held";
    await getDb()
      .update(ended)
      .set({
        claimedAt: null,
        // Waiting on something else is no failed try.
        attempts: held ? Math.max(0, attempts - 1) : attempts,
        nextAttemptAt: after(now, held ? BACKOFF_BASE_MS : cleanupRetryDelayMs(attempts)),
        updatedBy: SYSTEM,
      })
      // Not one another run has claimed since (this one was stuck).
      .where(and(eq(ended.id, id), eq(ended.claimedAt, row.claimedAt!)));
  });
  if (isError(saved))
    logError("calendars: couldn't settle a Google cleanup", saved, { recordId: id, attempts });
};

/** Delete the row's calendar, if it has one, and forget its id. Null when there's none left to delete. */
const deleteCalendar = async ({ row, open }: Work): Promise<Outcome | null> => {
  const { calendarId } = row;
  if (!calendarId) return null;
  const session = await open();
  if (refused(session)) return "finished";
  if (isError(session)) return session;
  const deleted = await called(() => session.deleteCalendar(calendarId));
  if (refused(deleted)) return "finished";
  if (isError(deleted)) return deleted;
  const saved = await dbFails(() =>
    getDb().update(ended).set({ calendarId: null, updatedBy: SYSTEM }).where(eq(ended.id, row.id)),
  );
  return isError(saved) ? saved : null;
};

/**
 * Whether the member has a connect in progress (other than that of the state
 * `except`): back from Google, its access perhaps of the same grant.
 */
const connecting = async (userId: string, now: Date, except?: string) => {
  const rows = await dbFails(() =>
    getDb()
      .select({ id: oauthState.id })
      .from(oauthState)
      .where(
        and(
          eq(oauthState.userId, userId),
          gt(oauthState.takenAt, after(now, -CONNECT_IN_PROGRESS_MINUTES * MINUTE_MS)),
          except ? ne(oauthState.id, except) : undefined,
        ),
      )
      .limit(1),
  );
  return isError(rows) ? rows : rows.length > 0;
};

/** Whether any of the member's rows still has a calendar to delete. */
const calendarsLeft = async (userId: string, now: Date) => {
  const rows = await dbFails(() =>
    getDb()
      .select({ id: ended.id })
      .from(ended)
      .where(
        and(eq(ended.userId, userId), isNotNull(ended.calendarId), gt(ended.expiresAt, now.toISOString())),
      )
      .limit(1),
  );
  return isError(rows) ? rows : rows.length > 0;
};

/** Revoke the row's token, unless something says it must wait or a live connection shares its grant. */
const endGrant = async (
  client: GoogleCalendarClient,
  { row, token, open }: Work,
  now: Date,
): Promise<Outcome> => {
  const before = await connecting(row.userId, now);
  if (before) return isError(before) ? before : "held";

  let tokenRefused = false;
  const opened = async () => {
    const session = await open();
    tokenRefused = refused(session);
    return session;
  };
  const use = await grantUse(row.userId, opened, now).catch(() => "unknown" as const);
  if (tokenRefused || use === "shared") return "finished";
  if (use === "unknown") {
    const lastTry = after(now, cleanupRetryDelayMs(row.attempts)) >= new Date(row.expiresAt).toISOString();
    if (!lastTry || !row.revokeInDoubt) return failed();
  }

  // Read after the grant: a connection of the same grant that was live before
  // it and has ended since is seen here, by the calendar it queued.
  const left = await calendarsLeft(row.userId, now);
  if (left) return isError(left) ? left : "held";
  const since = await connecting(row.userId, now);
  if (since) return isError(since) ? since : "held";

  const revoked = await called(() => client.revoke(token));
  if (!isError(revoked)) return "finished";
  // Google won't revoke a token whose grant has ended already (another row's revoke).
  return refused(revoked) || refused(await called(() => client.refresh(token))) ? "finished" : revoked;
};

/** One member's claimed rows: first every calendar, then every token. */
const runMember = async (
  client: GoogleCalendarClient,
  rows: GoogleEndedAccess[],
  now: Date,
  summary: CleanupSummary,
) => {
  const tokens: Work[] = [];
  for (const row of rows) {
    const token = openGoogleToken(row.refreshTokenSealed, row.id);
    if (!token) {
      // Sealed with another key: nothing here can reach Google with it.
      logError(
        "calendars: a Google cleanup's token doesn't open",
        newError({ code: "googleConnectionService:keyMissing" }),
        { recordId: row.id },
      );
      await settle(row, "finished", now, summary);
      continue;
    }
    let session: Promise<GoogleCalendarSession | AppError> | undefined;
    const work: Work = { row, token, open: () => (session ??= called(() => client.refresh(token))) };
    const outcome = await deleteCalendar(work);
    if (outcome) await settle(row, outcome, now, summary);
    else tokens.push(work);
  }
  for (const work of tokens) await settle(work.row, await endGrant(client, work, now), now, summary);
};

const run = async (
  client: GoogleCalendarClient,
  now: Date,
  userId?: string,
): Promise<CleanupSummary | AppError> => {
  const summary = noWork();
  const claimed = await dbFails(() => claim(now, userId));
  if (isError(claimed)) return claimed;
  summary.claimed = claimed.length;
  for (const member of new Set(claimed.map((row) => row.userId))) {
    const rows = claimed.filter((row) => row.userId === member);
    await runMember(client, rows, now, summary);
  }
  return summary;
};

/** Google set up here, and the key its tokens are sealed with. */
const usable = (client: GoogleCalendarClient | null) => (googleTokenKeyConfigured() ? client : null);

/**
 * Work the member's waiting rows now. Call it once what queued them has
 * committed, with no transaction open. Null when Google isn't set up here.
 */
export const runFor = async (
  userId: string,
  { client = getGoogleCalendarClient(), now = new Date() }: Opts = {},
): Promise<CleanupSummary | null | AppError> => {
  const google = usable(client);
  return google ? run(google, now, userId) : null;
};

/** Drop the rows past their 7 days, done or not. */
const expire = async (now: Date) => {
  const gone = await dbFails(() =>
    getDb()
      .delete(ended)
      .where(lte(ended.expiresAt, now.toISOString()))
      .returning({ id: ended.id, attempts: ended.attempts }),
  );
  if (isError(gone)) return gone;
  for (const { id, attempts } of gone)
    logError("calendars: a Google cleanup expired unfinished", failed(), { recordId: id, attempts });
  return gone.length;
};

/** Drop the expired Google sign-in states, but one taken just now: its connect is in progress. */
export const purgeStates = async (now: Date) => {
  const gone = await dbFails(() =>
    getDb()
      .delete(oauthState)
      .where(
        and(
          lte(oauthState.expiresAt, now.toISOString()),
          or(
            isNull(oauthState.takenAt),
            lte(oauthState.takenAt, after(now, -CONNECT_IN_PROGRESS_MINUTES * MINUTE_MS)),
          ),
        ),
      )
      .returning({ id: oauthState.id }),
  );
  return isError(gone) ? gone : gone.length;
};

/**
 * The calendar cron's `googleCleanup` step: drop expired sign-in states and
 * rows past their 7 days (Google set up here or not), then work what's due.
 */
export const sweep = async ({ client = getGoogleCalendarClient(), now = new Date() }: Opts = {}) => {
  const states = await purgeStates(now);
  const expired = await expire(now);
  const google = usable(client);
  const ran = google ? await run(google, now) : noWork();
  if (isError(states)) return states;
  if (isError(expired)) return expired;
  if (isError(ran)) return ran;
  return { configured: !!google, states, expired, ...ran };
};
