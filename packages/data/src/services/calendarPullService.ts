import type { GroupRoleName } from "../constants/roles";
import type { Tx } from "../db";
import type { GoogleCalendarConnection, GoogleConnectionError, GoogleEventLink } from "../db/schema";
import type { AppError } from "../errors";
import type { GoogleCalendarClient, GoogleCalendarSession, GoogleChangeAction, GoogleEvent } from "../google";
import type { ServiceContext } from "./types";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, getDb, withTransaction } from "../db";
import {
  careRecipientSchema,
  googleCalendarConnectionSchema as connection,
  googleEventLinkSchema as link,
  timelineEntrySchema,
} from "../db/schema";
import { ERRORS } from "../errors/constants";
import { isError, newError } from "../errors";
import { eventUid, getGoogleCalendarClient, interpretGoogleChange } from "../google";
import { logError } from "../logging";
import { openGoogleToken } from "../utils/googleToken";
import * as calendarSyncService from "./calendarSyncService";
import type { Ended } from "./googleRun";
import { ENDED, lockLive, lockMember, recordStop, runState, whileLive } from "./googleRun";
import * as noteDocumentService from "./noteDocumentService";
import * as todoService from "./todoService";
import * as timelineEntryService from "./timelineEntryService";
import type { CalendarItem } from "../domain/calendars/calendarItems";
import { googleWindow } from "../domain/calendars/calendarItems";

// Pulling members' changes back from Google Calendar.
// The calendar cron's `googlePull` step (`pullDue`) takes each live
// connection at most every 5 minutes, lists what changed in its calendar
// since the stored sync token (all of it when there is none, or when Google
// asks for a full sync), and turns each change into one action
// (`interpretGoogleChange`, pure). Actions are applied through the services
// as the connecting member, so RBAC is the usual SQL and the audits name
// them. What their role can't do, or a service refuses, is overwritten: the
// event's pushed hash is cleared and the connection queued, so the next push
// puts Caretook's version back. A passing failure (the database, Google)
// leaves the sync token as it was, so the next pull sees the same changes.
//
// Once a day a pull also catches up: it lists the Google horizon
// and runs the same planner over events with no link and none of our uid, so
// one that was too far off when the change list showed it still arrives. The
// change list owns linked events, and the catch-up never touches the sync token.

/** A connection is pulled at most this often. */
export const PULL_EVERY_MINUTES = 5;
/** One sweep pulls at most this many connections. */
export const PULL_BATCH_LIMIT = 20;
/** A connection catches up at most this often. */
export const CATCH_UP_EVERY_HOURS = 24;
/** A cancelled appointment's reason when it was deleted in Google. */
export const DELETED_IN_GOOGLE_REASON = "Deleted in Google Calendar";

const SYSTEM = SYSTEM_USER.id;
const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "calendarSyncService:db");

/** A refusal (a 4xx: a role, a rule, a row that's gone) is overwritten; anything else is a passing failure. */
const isRefusal = (error: AppError) => {
  const status = (ERRORS[error.code] as { statusCode?: number } | undefined)?.statusCode;
  return status !== undefined && status >= 400 && status < 500;
};

export type PullResult =
  | {
      status: "pulled";
      changes: number;
      applied: number;
      overwritten: number;
      ignored: number;
      /** Google asked for a full sync (or there was no token yet), so the whole calendar was listed. */
      fullSync: boolean;
    }
  | { status: "stopped"; error: GoogleConnectionError }
  /**
   * The member has disconnected or left the group, or their account is
   * disabled: nothing is applied, or nothing more when it happens mid-run.
   * (Also a run whose old token failed on a connection reconnected since.)
   */
  | { status: "skipped" };

const skipped: PullResult = { status: "skipped" };

/** Whether the pull may go on: the connection live, its account enabled and the member in the group. */
const mayGoOn = async (conn: GoogleCalendarConnection) => {
  const state = await runState(conn);
  return isError(state) ? state : !!state?.role;
};

/** The connecting member as the services see them, in `tx`: their role in this group only. */
const contextOf = (conn: GoogleCalendarConnection, role: GroupRoleName, tx: Tx) => ({
  authUser: { id: conn.userId, roleNames: ["member" as const], groupRoles: { [conn.groupId]: role } },
  tx,
});

/** Make the next push write this event again (or, with no item behind it, delete it). The connection is locked. */
const overwrite = (
  tx: Tx,
  conn: GoogleCalendarConnection,
  existing: GoogleEventLink | null,
  change: GoogleEvent,
) =>
  dbFails(() =>
    existing
      ? tx.update(link).set({ pushedHash: "", updatedBy: SYSTEM }).where(eq(link.id, existing.id))
      : // A refused new event (a viewer's): a link to no item, which the push deletes.
        tx
          .insert(link)
          .values({
            connectionId: conn.id,
            itemUid: `google:${change.id}`,
            googleEventId: change.id,
            etag: change.etag,
            pushedHash: "",
            createdBy: SYSTEM,
            updatedBy: SYSTEM,
          })
          .onConflictDoNothing(),
  );

/** A Google-made event as a new appointment with an empty document, in one savepoint. `takeChange` links it. */
const createAppointment = (
  ctx: ServiceContext,
  conn: GoogleCalendarConnection,
  action: Extract<GoogleChangeAction, { type: "createAppointment" }>,
) =>
  withTransaction(async (tx: Tx) => {
    const id = randomUUID();
    const inTx = { ...ctx, tx };
    const entry = await timelineEntryService.create(inTx, {
      id,
      groupId: conn.groupId,
      kind: "event",
      title: action.title,
      occurredAt: action.occurredAt,
      timeZone: action.timeZone,
      allDay: action.allDay,
      endsAt: action.endsAt,
      details: null,
    });
    if (isError(entry) || !entry) return entry;
    const document = await noteDocumentService.create(inTx, { id, groupId: conn.groupId });
    return isError(document) ? document : entry;
  }, ctx);

/** Apply one action as the member, in their context's transaction. Null (nothing written) counts as refused. */
const apply = (
  ctx: ServiceContext,
  conn: GoogleCalendarConnection,
  action: Exclude<GoogleChangeAction, { type: "ignore" | "overwrite" }>,
  now: Date,
): Promise<{ id: string } | null | undefined | AppError> => {
  switch (action.type) {
    case "updateEntry":
      return timelineEntryService.update(ctx, action.entryId, action.patch, { now });
    case "cancelEntry":
      return timelineEntryService.update(
        ctx,
        action.entryId,
        {
          cancelledAt: now.toISOString(),
          cancelReason: DELETED_IN_GOOGLE_REASON,
          ...(action.seriesDetached && { seriesDetached: true }),
        },
        { now },
      );
    case "updateTodo":
      return todoService.update(ctx, action.todoId, { dueOn: action.dueOn, dueTime: action.dueTime });
    case "createAppointment":
      return createAppointment(ctx, conn, action);
  }
};

/**
 * Take one change, in a transaction that holds the member's account and
 * membership from its start and the connection before it commits: planned
 * from their role as it is now, then applied, or marked to be overwritten
 * when the role or a service refuses it. `ENDED` when the member is gone or
 * disabled, or the connection disconnected: nothing of it stays written.
 */
const takeChange = async (
  conn: GoogleCalendarConnection,
  plan: (role: GroupRoleName) => GoogleChangeAction,
  found: GoogleEventLink | null,
  change: GoogleEvent,
  now: Date,
): Promise<"applied" | "overwritten" | "ignored" | Ended | AppError> => {
  let disconnected = false;
  const taken = await withTransaction(async (tx) => {
    const role = await lockMember(tx, conn);
    if (isError(role)) return role;
    if (!role) return ENDED;
    const action = plan(role);
    if (action.type === "ignore") return "ignored";

    let written: { id: string } | null = null;
    if (action.type !== "overwrite") {
      // A refusal undoes only its own savepoint.
      const done = await apply(contextOf(conn, role, tx), conn, action, now);
      if (isError(done) && !isRefusal(done)) return done;
      written = done && !isError(done) ? done : null;
    }
    const live = await lockLive(tx, conn.id);
    if (isError(live)) return live;
    if (!live) {
      disconnected = true;
      // An error, to roll back what was just applied.
      return newError({ code: "googleConnectionService:notConnected" });
    }
    if (!written) {
      const marked = await overwrite(tx, conn, found, change);
      return isError(marked) ? marked : "overwritten";
    }
    if (action.type === "createAppointment") {
      const { id } = written;
      // Google's id stays the event's: the next push tags it with our uid and text.
      const linked = await dbFails(() =>
        tx.insert(link).values({
          connectionId: conn.id,
          itemUid: `entry:${id}`,
          googleEventId: action.googleEventId,
          etag: change.etag,
          pushedHash: "",
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      );
      if (isError(linked)) return linked;
    }
    return "applied";
  });
  return disconnected ? ENDED : taken;
};

/** Queue the connection's push, which puts Caretook's version back ("daily": a refresh of this one connection). */
const queuePush = (conn: GoogleCalendarConnection) =>
  whileLive(conn, (tx) => calendarSyncService.enqueue(tx, { connectionId: conn.id }, "daily"));

const catchUpDue = (conn: GoogleCalendarConnection, now: Date) =>
  !conn.lastCatchUpAt ||
  now.getTime() - new Date(conn.lastCatchUpAt).getTime() >= CATCH_UP_EVERY_HOURS * 3_600_000;

/**
 * List the Google horizon and take the events Caretook doesn't know yet,
 * adding what it did to `counts`. The time is recorded only when it finishes;
 * a failure is returned, and the next pull runs it again (what it took is
 * linked by then, so nothing is taken twice).
 * `ENDED` when the run must stop, as `takeChange` says.
 */
const catchUp = async (
  session: GoogleCalendarSession,
  conn: GoogleCalendarConnection,
  timeZone: string,
  counts: { applied: number; overwritten: number },
  now: Date,
): Promise<AppError | Ended | null> => {
  const { from, to } = googleWindow(now);
  const goOn = await mayGoOn(conn);
  if (isError(goOn)) return goOn;
  if (!goOn) return ENDED;
  const listed = await session.listWindow(conn.calendarId, from, to);
  if (isError(listed)) return listed;
  // Read after the change list ran, so what it just took counts as linked.
  const links = await dbFails(() =>
    getDb().select({ googleEventId: link.googleEventId }).from(link).where(eq(link.connectionId, conn.id)),
  );
  if (isError(links)) return links;
  const known = new Set(links.map((l) => l.googleEventId));

  let failure: AppError | null = null;
  let overwritten = 0;
  for (const change of listed) {
    if (known.has(change.id) || eventUid(change)) continue;
    known.add(change.id);
    const plan = (role: GroupRoleName) =>
      interpretGoogleChange({ change, link: null, item: null, role, now, timeZone });
    // Ignored for every role: no transaction for it.
    if (plan("owner").type === "ignore" && plan("viewer").type === "ignore") continue;
    const outcome = await takeChange(conn, plan, null, change, now);
    if (outcome === ENDED) return ENDED;
    if (isError(outcome)) {
      failure = outcome;
      break;
    }
    if (outcome === "applied") counts.applied++;
    else if (outcome === "overwritten") overwritten++;
  }
  counts.overwritten += overwritten;
  if (overwritten) {
    const queued = await queuePush(conn);
    if (queued) return queued;
  }
  if (failure) return failure;
  const saved = await whileLive(conn, (tx) =>
    dbFails(() =>
      tx
        .update(connection)
        .set({ lastCatchUpAt: now.toISOString(), updatedBy: SYSTEM })
        .where(eq(connection.id, conn.id)),
    ),
  );
  return isError(saved) || saved === ENDED ? saved : null;
};

/** The group's items now, by uid, and the recipient's zone. */
const groupState = async (groupId: string, now: Date) => {
  const items = await calendarSyncService.groupItems(groupId, now);
  if (isError(items)) return items;
  const recipients = await dbFails(() =>
    getDb()
      .select({ timeZone: careRecipientSchema.timeZone })
      .from(careRecipientSchema)
      .where(eq(careRecipientSchema.groupId, groupId)),
  );
  if (isError(recipients)) return recipients;
  return {
    items: new Map<string, CalendarItem>(items.map((item) => [item.uid, item])),
    timeZone: recipients[0]?.timeZone ?? "UTC",
  };
};

/**
 * Who created the entries behind `items`, by entry id. Read here rather than
 * carried on a `CalendarItem`, which the feed, the push and devices share.
 */
const creators = async (items: readonly CalendarItem[]): Promise<Map<string, string | null> | AppError> => {
  const ids = items.filter((item) => item.source.type === "entry").map((item) => item.source.id);
  if (!ids.length) return new Map();
  const rows = await dbFails(() =>
    getDb()
      .select({ id: timelineEntrySchema.id, createdBy: timelineEntrySchema.createdBy })
      .from(timelineEntrySchema)
      .where(inArray(timelineEntrySchema.id, ids)),
  );
  return isError(rows) ? rows : new Map(rows.map((row) => [row.id, row.createdBy]));
};

/**
 * Pull one connection now: list Google's changes since its sync token,
 * apply them as the member, and keep Google's new token. A refused token or
 * a missing calendar stops the connection (recorded); a passing failure is
 * returned and the token kept, so the next pull tries the same changes.
 */
export const pullConnection = async (
  conn: GoogleCalendarConnection,
  { client, now = new Date() }: { client: GoogleCalendarClient; now?: Date },
): Promise<PullResult | AppError> => {
  const result = await runPull(conn, client, now);
  if (!isError(result)) return result === ENDED ? skipped : result;
  // A failure on a connection that went away meanwhile isn't one.
  return (await mayGoOn(conn)) === false ? skipped : result;
};

const runPull = async (
  conn: GoogleCalendarConnection,
  client: GoogleCalendarClient,
  now: Date,
): Promise<PullResult | Ended | AppError> => {
  const start = await mayGoOn(conn);
  if (isError(start)) return start;
  if (!start) return ENDED;

  const token = conn.refreshTokenSealed ? openGoogleToken(conn.refreshTokenSealed, conn.id) : null;
  if (!token) return recordStop(conn, "revoked", now);
  const session = await client.refresh(token);
  if (isError(session))
    return session.code === "googleCalendar:revoked" ? recordStop(conn, "revoked", now) : session;

  const stopFor = (error: AppError) =>
    error.code === "googleCalendar:revoked"
      ? recordStop(conn, "revoked", now)
      : error.code === "googleCalendar:notFound"
        ? recordStop(conn, "calendarGone", now)
        : error;

  let fullSync = !conn.syncToken;
  const refreshed = await mayGoOn(conn);
  if (isError(refreshed)) return refreshed;
  if (!refreshed) return ENDED;
  let listed = await session.listChanges(conn.calendarId, conn.syncToken);
  if (!isError(listed) && listed.fullSyncRequired) {
    const again = await mayGoOn(conn);
    if (isError(again)) return again;
    if (!again) return ENDED;
    fullSync = true;
    listed = await session.listChanges(conn.calendarId, null);
  }
  if (isError(listed)) return stopFor(listed);
  // Google asked for a full sync twice in a row: try again next time.
  if (listed.fullSyncRequired)
    return { status: "pulled", changes: 0, applied: 0, overwritten: 0, ignored: 0, fullSync };

  const state = await groupState(conn.groupId, now);
  if (isError(state)) return state;
  const links = await dbFails(() => getDb().select().from(link).where(eq(link.connectionId, conn.id)));
  if (isError(links)) return links;
  const byEvent = new Map(links.map((l) => [l.googleEventId, l]));
  const byUid = new Map(links.map((l) => [l.itemUid, l]));

  const found = (change: GoogleEvent) => {
    const uid = eventUid(change);
    return byEvent.get(change.id) ?? (uid ? byUid.get(uid) : undefined) ?? null;
  };
  const createdBy = await creators(
    listed.events.flatMap((change) => state.items.get(found(change)?.itemUid ?? "") ?? []),
  );
  if (isError(createdBy)) return createdBy;

  const result = {
    status: "pulled" as const,
    changes: listed.events.length,
    applied: 0,
    overwritten: 0,
    ignored: 0,
    fullSync,
  };
  let failure: AppError | null = null;
  for (const change of listed.events) {
    const existing = found(change);
    const item = existing ? (state.items.get(existing.itemUid) ?? null) : null;
    const plan = (role: GroupRoleName) =>
      interpretGoogleChange({
        change,
        link: existing,
        item,
        role,
        userId: conn.userId,
        createdBy: item && createdBy.get(item.source.id),
        now,
        timeZone: state.timeZone,
      });
    // Nothing to apply or put back whoever they are now: no transaction for it.
    if (plan("owner").type === "ignore" && plan("viewer").type === "ignore") {
      result.ignored++;
      continue;
    }
    const outcome = await takeChange(conn, plan, existing, change, now);
    if (outcome === ENDED) return ENDED;
    if (isError(outcome)) {
      failure = outcome;
      break;
    }
    result[outcome]++;
  }

  if (result.overwritten) {
    const queued = await queuePush(conn);
    if (queued) return queued;
  }
  // The token stays as it was: the next pull sees these changes again (what was applied is then unchanged).
  if (failure) return failure;
  const done = await mayGoOn(conn);
  if (isError(done)) return done;
  if (!done) return ENDED;
  const saved = await whileLive(conn, (tx) =>
    dbFails(() =>
      tx
        .update(connection)
        .set({ syncToken: listed.syncToken || null, lastPulledAt: now.toISOString(), updatedBy: SYSTEM })
        .where(eq(connection.id, conn.id)),
    ),
  );
  if (isError(saved) || saved === ENDED) return saved;
  // Its failure is logged and never fails the pull: the changes and the token are already kept.
  if (catchUpDue(conn, now)) {
    const failed = await catchUp(session, conn, state.timeZone, result, now);
    if (failed === ENDED) return ENDED;
    if (failed) {
      if ((await mayGoOn(conn)) === false) return ENDED;
      logError("calendars: Google catch-up failed", failed, { groupId: conn.groupId, recordId: conn.id });
    }
  }
  return result;
};

export type PullSweepSummary = {
  configured: boolean;
  /** Connections due and pulled. */
  pulled: number;
  /** Changes applied as members, overwritten, and ignored (echoes, unchanged). */
  applied: number;
  overwritten: number;
  ignored: number;
  /** Connections stopped (a refused token, a missing calendar). */
  stopped: number;
  /** Pulls that failed for now (they run again in 5 minutes). */
  failed: number;
};

/**
 * Claim the connections due a pull (live, syncing, not pulled for 5
 * minutes), marking them pulled now so a concurrent run takes others.
 */
const claimDue = (now: Date, limit: number) => {
  const db = getDb();
  const dueBefore = new Date(now.getTime() - PULL_EVERY_MINUTES * 60_000).toISOString();
  const candidates = db
    .select({ id: connection.id })
    .from(connection)
    .where(
      and(
        isNull(connection.disconnectedAt),
        isNull(connection.lastError),
        or(isNull(connection.lastPulledAt), lte(connection.lastPulledAt, dueBefore)),
      ),
    )
    .orderBy(sql`${connection.lastPulledAt} NULLS FIRST`)
    .limit(limit)
    .for("update", { skipLocked: true });
  return (
    db
      .update(connection)
      .set({ lastPulledAt: now.toISOString(), updatedBy: SYSTEM })
      // An array, not IN: a plan that reruns an IN subquery locks past the limit.
      .where(sql`${connection.id} = ANY(ARRAY(${candidates}))`)
      .returning()
  );
};

/**
 * The calendar cron's `googlePull` step: pull every connection due (at
 * most every 5 minutes each). Without a configured Google client it does
 * nothing. One connection's failure is logged and never stops the others.
 */
export const pullDue = async ({
  now = new Date(),
  client = getGoogleCalendarClient(),
  limit = PULL_BATCH_LIMIT,
}: { now?: Date; client?: GoogleCalendarClient | null; limit?: number } = {}): Promise<
  PullSweepSummary | AppError
> => {
  const summary: PullSweepSummary = {
    configured: !!client,
    pulled: 0,
    applied: 0,
    overwritten: 0,
    ignored: 0,
    stopped: 0,
    failed: 0,
  };
  if (!client) return summary;
  // The claim marks them pulled; each pull reads the row it claimed (sync token included).
  const claimed = await dbFails(() => claimDue(now, Math.min(limit, PULL_BATCH_LIMIT)));
  if (isError(claimed)) return claimed;
  for (const conn of claimed) {
    const result = await pullConnection(conn, { client, now });
    if (isError(result)) {
      logError("calendars: Google pull failed", result, { groupId: conn.groupId, recordId: conn.id });
      summary.failed++;
    } else if (result.status === "stopped") summary.stopped++;
    else if (result.status === "pulled") {
      summary.pulled++;
      summary.applied += result.applied;
      summary.overwritten += result.overwritten;
      summary.ignored += result.ignored;
    }
  }
  return summary;
};
