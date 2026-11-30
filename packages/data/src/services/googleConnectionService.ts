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
import { lockLive, lockMember } from "./googleRun";

// A member's Google Calendar connection for one care group.
// Connect: `start` stores a state (hashed) and a PKCE verifier
// (sealed) for 10 minutes and gives Google's consent URL; the callback's
// `complete` checks that state is the member's and fresh, seals the refresh
// token (GOOGLE_TOKEN_KEY, the connection id as associated data), makes the
// "Caretook: <recipient>" calendar and queues a full push. `disconnect`
// forgets the token, revokes it at Google and stops syncing, and leaves the
// calendar in Google as it was. Leaving or being removed from the group
// disconnects in the removal's transaction. One live connection per member
// and group; viewers connect too (their calendar is kept current). No
// procedure ever returns a token.
//
// Connecting, disconnecting and leaving can overlap: each decides with the
// connection's row locked (`googleRun.ts` has the order), and no lock is held
// across a Google call. Revoking any token at Google ends that account's
// whole grant, every other token of ours in it included (its OAuth docs,
// "Token revocation", read 2026-11-30), the member's other groups' too. So:
// - a token a connect can't keep is revoked unless that could stop a live
//   connection (`sharesGrant`: true in doubt);
// - the token of a connection that ended (disconnected, left, removed) is
//   revoked unless another live connection is seen to share its grant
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

/**
 * Whether the grant of the token whose session `open` gives is also that of a
 * live connection of `userId`'s, in any group: one whose calendar the session
 * can see is of the same Google account, so of the same grant. "unknown" when
 * none is seen to share it and it can't be told of them all. Opens no session
 * when there's none to ask about, and uses no other connection's token.
 */
const grantUse = async (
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

/** Whether revoking `session`'s token could stop a live connection of `userId`'s. Also true when it can't be told. */
const sharesGrant = async (userId: string, session: GoogleCalendarSession | AppError, now: Date) =>
  (await grantUse(userId, () => Promise.resolve(session), now)) !== "unshared";

/** Revoke a token nothing here holds any more. A failure is logged, without the token. */
const dropToken = async (client: GoogleCalendarClient, refreshToken: string, recordId?: string) => {
  const revoked = await client.revoke(refreshToken);
  if (isError(revoked)) logError("calendars: Google revoke failed", revoked, recordId ? { recordId } : {});
};

/** A connection's access that ended here, to end at Google too. */
type EndedAccess = { userId: string; refreshToken: string; recordId?: string };

/**
 * Revoke the token of access that has ended, unless another live connection
 * of that member's is seen to share its grant. Call it once the end has
 * committed, with no transaction open: of two that end at once the later to
 * commit sees neither live, so they never both leave the grant standing.
 */
const endAccess = async (
  client: GoogleCalendarClient,
  { userId, refreshToken, recordId }: EndedAccess,
  now: Date,
  open = () => client.refresh(refreshToken),
) => {
  // A throw is no answer. It isn't logged: it could hold the request, token included.
  const use = await grantUse(userId, open, now).catch(() => "unknown" as const);
  if (use !== "shared") await dropToken(client, refreshToken, recordId);
};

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
 * Stop syncing `conn`, read with its row locked, inside `tx`: forget its tokens, its links and waiting
 * jobs, and mark it disconnected; the calendar stays in Google. Returns the
 * refresh token to revoke once this commits (or null).
 */
const forget = async (tx: Tx, conn: GoogleCalendarConnection, by: string) => {
  const db = txOrDb(tx);
  const token = conn.refreshTokenSealed ? openGoogleToken(conn.refreshTokenSealed, conn.id) : null;
  const done = await dbFails(async () => {
    await db
      .update(connection)
      .set({ refreshTokenSealed: null, syncToken: null, disconnectedAt: sql`now()`, updatedBy: by })
      .where(eq(connection.id, conn.id));
    await db.delete(googleEventLinkSchema).where(eq(googleEventLinkSchema.connectionId, conn.id));
    await db.delete(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.connectionId, conn.id));
  });
  return isError(done) ? done : token;
};

/** `endAccess` in the background once `tx` commits (the token is forgotten either way). */
const endAccessAfter = (tx: Tx, client: GoogleCalendarClient, access: EndedAccess, now: Date) =>
  afterCommit(tx, () => inCalendarBackground(() => endAccess(client, access, now)));

/**
 * The actor disconnects Google for `groupId`: the token is forgotten
 * and revoked at Google (`endAccess`), syncing stops, and the calendar stays
 * in Google.
 */
export const disconnect = async (ctx: ServiceContext, groupId: string, opts: Opts = {}) => {
  const client = opts.client === undefined ? getGoogleCalendarClient() : opts.client;
  const userId = await memberOf(ctx, groupId);
  if (isError(userId)) return userId;
  const ended = await withTransaction(async (tx) => {
    const row = await liveConnection(userId, groupId, tx, { locked: true });
    if (isError(row)) return row;
    if (!row) return newError({ code: "googleConnectionService:notConnected" });
    const token = await forget(tx, row, userId);
    return isError(token) ? token : { id: row.id, token };
  }, ctx);
  if (isError(ended)) return ended;
  if (ended.token && client) {
    const access = { userId, refreshToken: ended.token, recordId: ended.id };
    const now = opts.now ?? new Date();
    // Awaited here (the member asked), unlike a removal's, unless the caller's transaction is still open.
    if (ctx.tx) endAccessAfter(ctx.tx, client, access, now);
    else await endAccess(client, access, now);
  }
  return { groupId, connected: false as const };
};

/**
 * A member leaving or removed: their Google connection in `groupId` is
 * disconnected in the removal's transaction, and its token revoked
 * (`endAccess`) once that commits.
 */
export const disconnectForMember = async (
  tx: Tx,
  groupId: string,
  userId: string,
  opts: Pick<Opts, "client"> = {},
) => {
  const row = await liveConnection(userId, groupId, tx, { locked: true });
  if (isError(row)) return row;
  if (!row) return null;
  const token = await forget(tx, row, SYSTEM);
  if (isError(token)) return token;
  const client = opts.client === undefined ? getGoogleCalendarClient() : opts.client;
  if (token && client)
    endAccessAfter(tx, client, { userId, refreshToken: token, recordId: row.id }, new Date());
  return null;
};
