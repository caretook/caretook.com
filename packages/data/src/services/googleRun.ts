import type { GroupRoleName } from "../constants/roles";
import type { Tx } from "../db";
import type { GoogleCalendarConnection, GoogleConnectionError } from "../db/schema";
import type { AppError } from "../errors";

import { and, eq, isNull } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { dbMayFail, getDb, withTransaction } from "../db";
import {
  careGroupMemberSchema as membership,
  careGroupSchema,
  googleCalendarConnectionSchema as connection,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";

// What a Google push or pull under way shares, so it stops when the member
// disconnects (or leaves, is removed, or their account is disabled). A run
// holds the connection row it was selected with, while a disconnect can
// commit at any moment, so:
//
// - before each Google call it asks `runState`, which takes no lock (no lock
//   and no transaction is ever held across a Google call);
// - each of its writes is made with the connection row locked and still live
//   (`whileLive`, `lockLive`). A disconnect reads the row under the same lock
//   before it deletes the links and jobs, so it deletes what the run wrote,
//   or the run finds the row disconnected and writes nothing.
//
// The lock order: account, group, membership (`lockMember`), then whatever a
// service writes (todos, entries, the group's job), then the connection
// (`lockLive`), then its links and its own jobs. Account deletion locks the
// account, the groups and the memberships in that order, the group delete its
// group, a removal memberships, and each takes a connection (in `forget`) only
// after those; a connect takes the member, then the connection; disconnecting
// starts at the connection. A run locks at most one connection, and nothing
// above it once it holds that.
// The connection's lock is `NO KEY UPDATE`, so it doesn't conflict with the
// key lock an insert into its jobs takes from a service queueing a push.

const SYSTEM = SYSTEM_USER.id;
const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "calendarSyncService:db");

/** What a run's write gives when the connection is no longer live: nothing was written, and the run stops. */
export const ENDED = "ended";
export type Ended = typeof ENDED;

/**
 * Whether a run may go on to its next Google call: null when the connection
 * is disconnected (or gone) or its member's account disabled, else the
 * member's role in the group now (null when they aren't in it).
 */
export const runState = async (
  conn: GoogleCalendarConnection,
): Promise<{ role: GroupRoleName | null } | null | AppError> => {
  const rows = await dbFails(() =>
    getDb()
      .select({ role: membership.role })
      .from(connection)
      .innerJoin(userSchema, eq(userSchema.id, connection.userId))
      .leftJoin(
        membership,
        and(eq(membership.groupId, connection.groupId), eq(membership.userId, connection.userId)),
      )
      .where(
        and(eq(connection.id, conn.id), isNull(connection.disconnectedAt), isNull(userSchema.disabledAt)),
      ),
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/** The connection, locked until `tx` ends, or null when it's no longer live. Nothing above it in the lock order is taken after. */
export const lockLive = async (tx: Tx, connectionId: string) => {
  const rows = await dbFails(() =>
    tx
      .select()
      .from(connection)
      .where(and(eq(connection.id, connectionId), isNull(connection.disconnectedAt)))
      .for("no key update"),
  );
  return isError(rows) ? rows : (rows[0] ?? null);
};

/** Make a run's own write in one short transaction, the connection locked and live; else `ENDED`. */
export const whileLive = <T>(
  conn: GoogleCalendarConnection,
  write: (tx: Tx, live: GoogleCalendarConnection) => Promise<T | Ended | AppError>,
): Promise<T | Ended | AppError> =>
  withTransaction(async (tx) => {
    const live = await lockLive(tx, conn.id);
    if (isError(live)) return live;
    return live ? write(tx, live) : ENDED;
  });

/**
 * The connecting member's role, with their account, group and membership held
 * until `tx` ends: none of a disable, a role change, a removal or a delete
 * commits before what `tx` writes as them. Null when their account is
 * disabled or they aren't in the group.
 */
export const lockMember = async (
  tx: Tx,
  conn: Pick<GoogleCalendarConnection, "userId" | "groupId">,
): Promise<GroupRoleName | null | AppError> => {
  const rows = await dbFails(async () => {
    const [account] = await tx
      .select({ disabledAt: userSchema.disabledAt })
      .from(userSchema)
      .where(eq(userSchema.id, conn.userId))
      .for("share");
    if (!account || account.disabledAt) return [];
    await tx
      .select({ id: careGroupSchema.id })
      .from(careGroupSchema)
      .where(eq(careGroupSchema.id, conn.groupId))
      .for("key share");
    return tx
      .select({ role: membership.role })
      .from(membership)
      .where(and(eq(membership.groupId, conn.groupId), eq(membership.userId, conn.userId)))
      .for("share");
  });
  return isError(rows) ? rows : (rows[0]?.role ?? null);
};

/**
 * Record why a connection stopped syncing (the card says "Reconnect Google").
 * Not on one reconnected since: the run's token failed, not the one it has now.
 */
export const recordStop = (conn: GoogleCalendarConnection, error: GoogleConnectionError, now: Date) =>
  whileLive(conn, async (tx, live) => {
    if (live.refreshTokenSealed !== conn.refreshTokenSealed) return ENDED;
    const done = await dbFails(() =>
      tx
        .update(connection)
        .set({ lastError: error, lastErrorAt: now.toISOString(), updatedBy: SYSTEM })
        .where(eq(connection.id, conn.id)),
    );
    return isError(done) ? done : ({ status: "stopped", error } as const);
  });
