import type { Tx } from "../db";
import type { GoogleCalendarConnection, GoogleCalendarStatus, GoogleOauthState } from "../db/schema";
import type { AppError } from "../errors";
import type { GoogleCalendarClient, GoogleCalendarSession } from "../google";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { afterCommit, dbMayFail, getDb, txOrDb, withTransaction } from "../db";
import {
  calendarSyncJobSchema,
  careRecipientSchema,
  GOOGLE_OAUTH_STATE_MINUTES,
  googleCalendarConnectionSchema as connection,
  googleEventLinkSchema,
  googleOauthStateSchema as oauthState,
} from "../db/schema";
import { isError, newError } from "../errors";
import {
  getGoogleCalendarClient,
  hashState,
  inCalendarBackground,
  newOauthSecrets,
  oauthStateUsable,
} from "../google";
import { logError } from "../logging";
import { careGroupMemberModel } from "../models";
import { googleTokenKeyConfigured, openGoogleToken, sealGoogleToken } from "../utils/googleToken";
import * as calendarSyncService from "./calendarSyncService";
import { dropToken, endAccess, enqueue, grantUse, runFor } from "./googleCleanupService";
import { lockLive, lockMember } from "./googleRun";

// A member's Google Calendar connection for one care group.
// Connect: `start` stores a state (hashed) and a PKCE verifier
// (sealed) for 10 minutes and gives Google's consent URL; the callback's
// `complete` checks that state is the member's and fresh, seals the refresh
// token (GOOGLE_TOKEN_KEY, the connection id as associated data), makes the
// "Caretook: <recipient>" calendar and queues a full push. `disconnect` stops
// syncing, empties the connection's row of the token, the calendar's id and its
// name, and queues the token to be revoked at Google in the same transaction
// (`googleCleanupService`, worked once that commits and retried by the cron).
// Leaving or being removed from the group disconnects in the removal's
// transaction. The calendar stays in Google as it was, unless the caller asks
// for it to go (`removeCalendar`). One live connection per member and group;
// viewers connect too (their calendar is kept current). No procedure ever
// returns a token.
//
// Connecting, disconnecting and leaving can overlap: each decides with the
// connection's row locked (`googleRun.ts` has the order), and no lock is held
// across a Google call. Revoking any token at Google ends that account's
// whole grant, every other token of ours in it included (its OAuth docs,
// "Token revocation", read 2026-11-30), the member's other groups' too. So:
// - a token a connect can't keep is revoked unless that could stop a live
//   connection (`sharesGrant`: true in doubt);
// - the token of a connection that ended (disconnected, left, removed) is
//   revoked unless another live connection is seen to share its grant; in
//   doubt the cleanup tries again, and revokes on its last try;
// - so is the token of a connect whose member has gone meanwhile, but at once
//   (`endAccess`: revoked in doubt).

type Opts = { client?: GoogleCalendarClient | null; now?: Date };

const SYSTEM = SYSTEM_USER.id;
const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "googleConnectionService:db");
const notMember = () => newError({ code: "googleConnectionService:notMember" });
const badState = () => newError({ code: "googleConnectionService:badState" });

const memberOf = async (ctx: ServiceContext, groupId: string, tx?: Tx) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  return role ? ctx.authUser.id : notMember();
};

/** Google set up here, and somewhere safe to keep its tokens. */
const ready = (client: GoogleCalendarClient | null | undefined) => {
  if (!client) return newError({ code: "googleConnectionService:notConfigured" });
  if (!googleTokenKeyConfigured()) return newError({ code: "googleConnectionService:keyMissing" });
  return client;
};

/** The member's live connection for `groupId`; `locked`, with its row held until `tx` ends (what a disconnect acts on). */
const liveConnection = (userId: string, groupId: string, tx?: Tx, { locked = false } = {}) =>
  dbFails(async () => {
    const rows = txOrDb(tx)
      .select()
      .from(connection)
      .where(
        and(
          eq(connection.userId, userId),
          eq(connection.groupId, groupId),
          isNull(connection.disconnectedAt),
        ),
      );
    const [row] = await (locked ? rows.for("no key update") : rows);
    return row ?? null;
  });

/** Whether Google can be connected in this process (the card's Connect). */
export const configured = (client: GoogleCalendarClient | null = getGoogleCalendarClient()) =>
  !isError(ready(client));

/**
 * Begin connecting `groupId`'s calendar for the actor: Google's consent URL,
 * with a state and PKCE kept for 10 minutes. Members only.
 */
export const start = async (ctx: ServiceContext, groupId: string, opts: Opts = {}) => {
  const client = ready(opts.client === undefined ? getGoogleCalendarClient() : opts.client);
  if (isError(client)) return client;
  const userId = await memberOf(ctx, groupId);
  if (isError(userId)) return userId;
  const now = opts.now ?? new Date();
  const { state, codeVerifier, codeChallenge } = newOauthSecrets();
  const id = randomUUID();
  const sealed = sealGoogleToken(codeVerifier, id);
  if (!sealed) return newError({ code: "googleConnectionService:keyMissing" });
  const saved = await dbFails(async () => {
    const db = getDb();
    // Old, unused Connects go as new ones start.
    await db.delete(oauthState).where(lt(oauthState.expiresAt, now.toISOString()));
    await db.insert(oauthState).values({
      id,
      userId,
      groupId,
      stateHash: hashState(state),
      codeVerifierSealed: sealed,
      expiresAt: new Date(now.getTime() + GOOGLE_OAUTH_STATE_MINUTES * 60_000).toISOString(),
      createdBy: userId,
      updatedBy: userId,
    });
  });
  if (isError(saved)) return saved;
  return { url: client.authUrl({ state, codeChallenge }), groupId };
};

/** The group a callback's state was made for (to send the member back there), if it's still known. */
export const stateGroup = async (state: string) => {
  const rows = await dbFails(() =>
    getDb()
      .select({ groupId: oauthState.groupId })
      .from(oauthState)
      .where(eq(oauthState.stateHash, hashState(state))),
  );
  return isError(rows) ? null : (rows[0]?.groupId ?? null);
};

/** Whether revoking `session`'s token could stop a live connection of `userId`'s. Also true when it can't be told. */
const sharesGrant = async (userId: string, session: GoogleCalendarSession | AppError, now: Date) =>
  (await grantUse(userId, () => Promise.resolve(session), now)) !== "unshared";

/**
 * Keep the connect's token, in one transaction that decides under the lock:
 * the member is still in the group, and the connection it began with is still
 * live (`existing`) or there's still none. A disconnect since then refuses
 * it, rather than make a fresh connection: it was the member's last word, and
 * its revoke may have ended the new token's access too. The loser of two
 * first connects is refused as well.
 */
const keep = (
  ctx: ServiceContext,
  existing: GoogleCalendarConnection | null,
  made: Pick<
    GoogleCalendarConnection,
    "id" | "userId" | "groupId" | "calendarId" | "calendarName" | "refreshTokenSealed"
  >,
) =>
  withTransaction(async (tx) => {
    const role = await lockMember(tx, made);
    if (isError(role)) return role;
    if (!role) return notMember();
    if (existing) {
      const live = await lockLive(tx, existing.id);
      if (isError(live)) return live;
      if (!live) return badState();
    }
    const written = await dbFails(async () =>
      existing
        ? tx
            .update(connection)
            .set({
              refreshTokenSealed: made.refreshTokenSealed,
              lastError: null,
              lastErrorAt: null,
              updatedBy: made.userId,
            })
            .where(eq(connection.id, made.id))
            .returning({ id: connection.id })
        : tx
            .insert(connection)
            .values({ ...made, createdBy: made.userId, updatedBy: made.userId })
            .onConflictDoNothing({
              target: [connection.userId, connection.groupId],
              where: sql`${connection.disconnectedAt} IS NULL`,
            })
            .returning({ id: connection.id }),
    );
    if (isError(written)) return written;
    if (!written.length) return badState();
    const queued = await calendarSyncService.enqueue(tx, { connectionId: made.id }, "connect");
    return queued ?? { id: made.id };
  }, ctx);

/** The calendar a connect pushes to: the one it has, or a new "Caretook: <recipient>". */
const calendarOf = async (
  session: GoogleCalendarSession,
  existing: GoogleCalendarConnection | null,
  groupId: string,
) => {
  if (existing) return { calendarId: existing.calendarId, calendarName: existing.calendarName };
  const recipients = await dbFails(() =>
    getDb()
      .select({
        name: careRecipientSchema.name,
        preferredName: careRecipientSchema.preferredName,
        timeZone: careRecipientSchema.timeZone,
      })
      .from(careRecipientSchema)
      .where(eq(careRecipientSchema.groupId, groupId)),
  );
  if (isError(recipients)) return recipients;
  const recipient = recipients[0];
  const calendarName = `Caretook: ${recipient?.preferredName?.trim() || recipient?.name || "care group"}`;
  const made = await session.createCalendar({
    summary: calendarName,
    timeZone: recipient?.timeZone ?? "UTC",
  });
  return isError(made) ? made : { calendarId: made.id, calendarName };
};

/** The rest of a connect, once Google gave its session. Returns the error that keeps it from holding the token. */
const connectWith = async (
  ctx: ServiceContext,
  { userId, groupId }: Pick<GoogleOauthState, "userId" | "groupId">,
  existing: GoogleCalendarConnection | null,
  session: GoogleCalendarSession,
  refreshToken: string,
) => {
  const calendar = await calendarOf(session, existing, groupId);
  if (isError(calendar)) return calendar;
  const id = existing?.id ?? randomUUID();
  const sealed = sealGoogleToken(refreshToken, id);
  if (!sealed) return newError({ code: "googleConnectionService:keyMissing" });
  const kept = await keep(ctx, existing, { id, userId, groupId, ...calendar, refreshTokenSealed: sealed });
  return isError(kept) ? kept : { groupId, connectionId: id, calendarName: calendar.calendarName };
};

/**
 * Finish connecting, from Google's callback: the state must be the actor's
 * and under 10 minutes old (it's used once either way). Seals the refresh
 * token, makes the calendar (or keeps the one a live connection has, when
 * reconnecting after an error) and queues a full push. A connect that can't
 * finish revokes the token Google just gave it (`dropToken`). One that
 * replaces a live connection's token leaves the old one alone: revoking it
 * would end the new one with it, and the disconnect's revoke ends both.
 */
export const complete = async (
  ctx: ServiceContext,
  { code, state }: { code: string; state: string },
  opts: Opts = {},
) => {
  const client = ready(opts.client === undefined ? getGoogleCalendarClient() : opts.client);
  if (isError(client)) return client;
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const now = opts.now ?? new Date();

  const taken = await dbFails(() =>
    getDb()
      .delete(oauthState)
      .where(eq(oauthState.stateHash, hashState(state)))
      .returning(),
  );
  if (isError(taken)) return taken;
  const pending = taken[0];
  if (!pending || !oauthStateUsable(pending, ctx.authUser.id, now)) return badState();
  const userId = await memberOf(ctx, pending.groupId);
  if (isError(userId)) return userId;
  const codeVerifier = openGoogleToken(pending.codeVerifierSealed, pending.id);
  if (!codeVerifier) return badState();
  // Read before Google is asked, so `keep` sees a disconnect during any of its calls.
  const existing = await liveConnection(userId, pending.groupId);
  if (isError(existing)) return existing;

  const tokens = await client.exchangeCode({ code, codeVerifier });
  if (isError(tokens)) return tokens;
  const { refreshToken } = tokens;
  if (!refreshToken) return newError({ code: "googleConnectionService:noRefreshToken" });
  const session = await client.refresh(refreshToken);
  const done: Awaited<ReturnType<typeof connectWith>> = isError(session)
    ? session
    : await connectWith(ctx, pending, existing, session, refreshToken);
  if (!isError(done)) return done;
  // A member who's gone holds nothing here: theirs ends as a removal's does.
  if (done.code === "googleConnectionService:notMember")
    await endAccess(client, { userId, refreshToken }, now, () => Promise.resolve(session));
  else if (!(await sharesGrant(userId, session, now))) await dropToken(client, refreshToken);
  return done;
};

const statusOf = (row: GoogleCalendarConnection | null, isConfigured: boolean): GoogleCalendarStatus =>
  row
    ? {
        connected: true,
        configured: isConfigured,
        calendarName: row.calendarName,
        lastPushedAt: row.lastPushedAt ? new Date(row.lastPushedAt).toISOString() : null,
        lastPulledAt: row.lastPulledAt ? new Date(row.lastPulledAt).toISOString() : null,
        error: row.lastError,
      }
    : { connected: false, configured: isConfigured };

/** The actor's connection for `groupId`, as the card shows it: never a token. Members only. */
export const status = async (ctx: ServiceContext, groupId: string, opts: Opts = {}) => {
  const userId = await memberOf(ctx, groupId);
  if (isError(userId)) return userId;
  const row = await liveConnection(userId, groupId);
  if (isError(row)) return row;
  return statusOf(row, configured(opts.client === undefined ? getGoogleCalendarClient() : opts.client));
};

/**
 * Stop syncing `conn`, read with its row locked, inside `tx`: empty it of its
 * tokens and its calendar's id and name, drop its links and waiting jobs, and
 * mark it disconnected. Given a client and a token that opens, queue what's
 * left to do at Google (with `removeCalendar`, deleting the calendar first) as
 * the last write; whether it did, for a `cleanUp` once this commits.
 */
const forget = async (
  tx: Tx,
  conn: GoogleCalendarConnection,
  {
    by,
    client,
    now,
    removeCalendar = false,
  }: { by: string; client: GoogleCalendarClient | null; now: Date; removeCalendar?: boolean },
): Promise<{ queued: boolean } | AppError> => {
  const done = await dbFails(async () => {
    await tx
      .update(connection)
      .set({
        refreshTokenSealed: null,
        syncToken: null,
        calendarId: "",
        calendarName: "",
        disconnectedAt: sql`now()`,
        updatedBy: by,
      })
      .where(eq(connection.id, conn.id));
    await tx.delete(googleEventLinkSchema).where(eq(googleEventLinkSchema.connectionId, conn.id));
    await tx.delete(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.connectionId, conn.id));
  });
  if (isError(done)) return done;
  const refreshToken = conn.refreshTokenSealed ? openGoogleToken(conn.refreshTokenSealed, conn.id) : null;
  if (!client || !refreshToken) return { queued: false };
  const calendarId = removeCalendar ? conn.calendarId : null;
  const queued = await enqueue(tx, { userId: conn.userId, refreshToken, calendarId }, { now });
  return isError(queued) ? queued : { queued: true };
};

/** Work what `forget` queued, once that has committed. A failure is only logged: the cron tries again. */
const cleanUp = async (client: GoogleCalendarClient, userId: string, now: Date) => {
  const ran = await runFor(userId, { client, now });
  if (isError(ran)) logError("calendars: a Google cleanup didn't start", ran);
};

/** `cleanUp` in the background once `tx` commits. */
const cleanUpAfter = (tx: Tx, client: GoogleCalendarClient, userId: string, now: Date) =>
  afterCommit(tx, () => inCalendarBackground(() => cleanUp(client, userId, now)));

/**
 * The actor disconnects Google for `groupId`: syncing stops, the token is
 * forgotten here and queued to be revoked at Google, and the calendar stays
 * in Google.
 */
export const disconnect = async (ctx: ServiceContext, groupId: string, opts: Opts = {}) => {
  const client = opts.client === undefined ? getGoogleCalendarClient() : opts.client;
  const now = opts.now ?? new Date();
  const userId = await memberOf(ctx, groupId);
  if (isError(userId)) return userId;
  const ended = await withTransaction(async (tx) => {
    const row = await liveConnection(userId, groupId, tx, { locked: true });
    if (isError(row)) return row;
    if (!row) return newError({ code: "googleConnectionService:notConnected" });
    return forget(tx, row, { by: userId, client, now });
  }, ctx);
  if (isError(ended)) return ended;
  if (ended.queued && client) {
    // Awaited here (the member asked), unlike a removal's, unless the caller's transaction is still open.
    if (ctx.tx) cleanUpAfter(ctx.tx, client, userId, now);
    else await cleanUp(client, userId, now);
  }
  return { groupId, connected: false as const };
};

/**
 * A member leaving or removed: their Google connection in `groupId` is
 * disconnected in the removal's transaction, and its token revoked once that
 * commits. With `removeCalendar` its calendar is deleted at Google too.
 */
export const disconnectForMember = async (
  tx: Tx,
  groupId: string,
  userId: string,
  { removeCalendar = false, ...opts }: Pick<Opts, "client"> & { removeCalendar?: boolean } = {},
) => {
  const client = opts.client === undefined ? getGoogleCalendarClient() : opts.client;
  const now = new Date();
  const row = await liveConnection(userId, groupId, tx, { locked: true });
  if (isError(row)) return row;
  if (!row) return null;
  const ended = await forget(tx, row, { by: SYSTEM, client, now, removeCalendar });
  if (isError(ended)) return ended;
  if (ended.queued && client) cleanUpAfter(tx, client, userId, now);
  return null;
};
