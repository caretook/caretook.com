import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector } from "@powersync/web";
import type { Computed } from "./deviceRow";
import type { SyncMaker, SyncSteps } from "./syncTurn";

import { ORPCError } from "@orpc/client";
import { DrizzleAppSchema, wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import { PowerSyncDatabase } from "@powersync/web";
import { authClient } from "../auth/auth-client";
import { inTurn } from "../auth/deviceTurn";
import { forgetUserData } from "../auth/forgetUserData";
import { clearChangesKept } from "../auth/keptChanges";
import { leaving, OWNER_KEY, writeKept } from "../auth/keptMark";
import { localCopyFate } from "../auth/localCopyRules";
import { askAfterRefusal, wiping } from "../auth/session";
import { onPause, onResume } from "../native/platform";
import { sessionChanged } from "../auth/sessionEpoch";
import { holdCopy, releaseCopy, startWipe, takeOverSync } from "./copyHold";
import { isOthersCopy, isTaken, isTokenOf, nextOwner, readOwner, uploadFor } from "./ownCopy";
import { watchFileLocked } from "./fileLocked";
import { releaseSyncLocksWhenCached } from "./pageCache";
import { fetchSqlite } from "./sqliteFile";
import { setStartupLocked } from "./startup";
import { recordStream } from "./streamRecord";
import { guardSyncSteps, hasGivenUpTurn, keepOwnStatus, watchSyncLocks, watchTurnOf } from "./syncTurn";
import { dropSearchTables } from "../search/searchTables.sync";
import { drizzleSchema, powerSyncSchema } from "./schema";
import { uploadQueued } from "./uploader";
import { forgetUploadBookkeeping } from "./uploadTries";

export { watchResume } from "./resumeCheck";

/**
 * Keeps the page in front syncing (./syncTurn), for a database that syncs.
 * Returns the stop. The native app has one page and no locks to share:
 * it reconnects as it comes back (`watchApp`).
 */
export const watchTurn = (db: SyncDb) =>
  import.meta.env.BUILD_TARGET === "native"
    ? watchApp(db)
    : watchTurnOf({
        db: { powersync: db.powersync, reconnect: db.reconnect, waiting: () => countWaiting(db) },
        isTheirs: () => isOthersCopy(db.userId),
      });

/**
 * PowerSync's sync of a database (`BasePowerSyncDatabase.syncStreamImplementation`,
 * shared-internals 1.6), which the type `AbstractPowerSyncDatabase` leaves out;
 * none until it connects. Recheck on upgrade: were it gone, the pause would send nothing early.
 */
const uploaderOf = (powersync: object) =>
  (powersync as { syncStreamImplementation?: { triggerCrudUpload(): void } | null }).syncStreamImplementation;

/**
 * The native app's sync across the background: the connection made anew as the
 * app comes back (the phone may have dropped it while it slept), and what waits
 * to upload sent as it goes (it has a few seconds before it sleeps; no
 * background sync). Returns the stop.
 */
export const watchApp = (db: SyncDb) => {
  const stops = [
    onResume(
      () => void db.reconnect?.().catch((e: unknown) => console.warn("Couldn't reconnect the sync", e)),
    ),
    onPause(() => uploaderOf(db.powersync)?.triggerCrudUpload()),
  ];
  return () => stops.forEach((stop) => stop());
};

// The PowerSync database and its connection. Browser only: load it through
// `openSync()` in ./index.ts, never import it statically (it starts workers).

const AppSchema = new DrizzleAppSchema(powerSyncSchema);

// A page frozen in the back/forward cache must let go of the database, or the
// next page's never opens (see ./pageCache). Before PowerSync takes any lock.
// Not in the native app: one page, and PowerSync's native SDK takes no Web Locks.
if (navigator.locks && import.meta.env.BUILD_TARGET !== "native") {
  releaseSyncLocksWhenCached(navigator.locks, window);
  watchSyncLocks(navigator.locks);
}

const powersyncUrl = () => import.meta.env.VITE_POWERSYNC_URL as string | undefined;

/** How long a sync token may take. PowerSync limits its own requests (30 s), never this one. */
export const TOKEN_ANSWER_MS = 15_000;

/**
 * `ask` with a signal that ends it: after `TOKEN_ANSWER_MS`, or with PowerSync's
 * own, given up as it disconnects. PowerSync waits for a token on its way before
 * it lets go of a connection, so one that never came held up every reconnect
 * behind it, and a first sync for good (B-3187).
 */
const withinTokenLimit = async <T>(
  ask: (signal: AbortSignal) => Promise<T>,
  given?: AbortSignal,
): Promise<T> => {
  const limit = new AbortController();
  const end = () => limit.abort();
  if (given?.aborted) end();
  given?.addEventListener("abort", end, { once: true });
  const timer = setTimeout(end, TOKEN_ANSWER_MS);
  try {
    return await ask(limit.signal);
  } finally {
    clearTimeout(timer);
    given?.removeEventListener("abort", end);
  }
};

/** Not awaited: ending the session closes the database the refused call came from. */
const askIfTheirs = (userId: string) => {
  if (!isOthersCopy(userId)) void askAfterRefusal(userId);
};

/**
 * How PowerSync reaches our backend for `userId`, whose copy `open` opened
 * (both calls only ever for them, whoever the cookie's user is by then):
 * - fetchCredentials: a 15-minute Better Auth JWT (EdDSA, `aud` = POWERSYNC_URL).
 * - uploadData: the device's queued writes, through `sync.upload`, which runs
 *   them through the services (./uploader: refused ops are recorded as not
 *   saved, then acknowledged; the next sync restores the server's copy).
 * A 401 to either, while the file is theirs, asks about the session.
 */
const connectorFor = (userId: string): PowerSyncBackendConnector => ({
  async fetchCredentials(givenUp?: AbortSignal) {
    const endpoint = powersyncUrl();
    if (!endpoint) return null;
    // Someone else's file or token counts as no session, and the next check
    // asks the server. PowerSync asks again after its retry delay.
    const notTheirs = () => {
      sessionChanged();
      return null;
    };
    if (isOthersCopy(userId)) return notTheirs();
    const { data, error } = await withinTokenLimit(
      (signal) => authClient.$fetch<{ token: string }>("/token", { method: "GET", signal }),
      givenUp,
    );
    // No session: stay offline-only until the user signs in again.
    if (error?.status === 401) {
      askIfTheirs(userId);
      return null;
    }
    // Anything else (offline, server down) is retried by PowerSync.
    if (error || !data) throw new Error(`Couldn't get a sync token (${error?.status ?? "no response"})`);
    if (isOthersCopy(userId) || !isTokenOf(userId, data.token)) return notTheirs();
    return { endpoint, token: data.token };
  },

  uploadData: (database) =>
    uploadQueued(database, uploadFor(userId)).catch((e: unknown) => {
      if (e instanceof ORPCError && e.status === 401) askIfTheirs(userId);
      throw e;
    }),
});

const DB_FILENAME = "caretook.sqlite";

/**
 * The file's turn: the Web Lock `open` holds from its owner read until the
 * owner is written, and `clear` from its last check to its end, so neither
 * comes between the other's steps. A sign-out holds the device's turn around
 * it (auth/deviceTurn.ts), so nothing holding this one waits for that one, nor
 * for this one again.
 */
const FILE_TURN = "caretook:file";

type DatabaseOptions = { dbFilename: string; enableMultiTabs?: boolean; useWebWorker?: boolean };

/** Component tests only (`setTestDatabaseFile`): a file of their own, in the page, never connected. */
let testDatabase: DatabaseOptions | null = null;

/**
 * PowerSync's class for this build: on the web, the browser's SQLite (in
 * IndexedDB or OPFS); in the native app, the phone's (`@powersync/capacitor`,
 * loaded only in the native build, so the web's never carries it). Same schema,
 * same file name.
 */
let databaseClass: Promise<typeof PowerSyncDatabase> | undefined;
const loadDatabaseClass = () =>
  (databaseClass ??=
    import.meta.env.BUILD_TARGET === "native"
      ? // The native class extends the web one (same options and methods).
        import("@powersync/capacitor").then(({ PowerSyncDatabase: Native }) => Native)
      : Promise.resolve(PowerSyncDatabase));

const createDatabase = async () =>
  new (await loadDatabaseClass())({
    schema: AppSchema,
    // One file per device. Only one user's data is ever in it: see `open`.
    database: testDatabase ?? { dbFilename: DB_FILENAME },
  });

/** The file's turn (`FILE_TURN`), but in the native app: its one page needs none. */
const inFileTurn = <T>(run: () => Promise<T>) =>
  import.meta.env.BUILD_TARGET === "native" ? run() : inTurn(run, FILE_TURN);

/**
 * The test seam (component tests only): `open`, `closeKept` and `clear` use
 * this database file instead of the device's, and `open` never connects.
 * `null` puts the device's back.
 */
export const setTestDatabaseFile = (options: DatabaseOptions | null) => {
  if (import.meta.env.MODE !== "test") throw new Error("setTestDatabaseFile is for component tests only.");
  testDatabase = options;
};

/**
 * PowerSync's own storage, which its types keep to itself (shared-internals 1.6). Recheck on upgrade: were it
 * gone, the app would still open, unguarded (`open` warns), and the first-sync browser check would fail.
 */
const syncStepsOf = (powersync: object) =>
  (powersync as { bucketStorageAdapter?: SyncSteps }).bucketStorageAdapter;

export type SyncDb = {
  userId: string;
  powersync: AbstractPowerSyncDatabase;
  drizzle: ReturnType<typeof wrapPowerSyncWithDrizzle<typeof drizzleSchema>>;
  /**
   * Drop the sync's connection and make it again, clearing nothing (the rows
   * and the unsent changes stay). None on a copy that doesn't sync.
   */
  reconnect?: () => Promise<void>;
};

const writeOwner = (userId: string | null) => {
  try {
    if (userId !== null) localStorage.setItem(OWNER_KEY, userId);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // Without storage the owner is unknown, so the next open clears the data.
  }
};

/**
 * Clearing tables isn't enough: SQLite keeps freed pages, so deleted rows
 * could still be read off the disk. VACUUM rewrites the file without them
 * (IndexedDB's blocks past the new end are deleted). The file itself stays:
 * deleting the IndexedDB database is blocked while PowerSync's shared worker
 * still holds it, and a blocked delete stays queued, so the next sign-in's
 * open waited behind it for good. Resolves whether it did.
 */
const purgeFreedPages = (powersync: AbstractPowerSyncDatabase) =>
  powersync.execute("VACUUM").then(
    () => true,
    (e: unknown) => {
      console.warn("Couldn't vacuum the local database", e);
      return false;
    },
  );

const LOG_TRIES = 3;
const LOG_RETRY_MS = 200;

/**
 * The phone's database keeps a write-ahead log (the browser's has none), and
 * VACUUM writes the small new file there: the old pages stay readable in the
 * database's file until the log is copied over it. Closing doesn't do that
 * (PowerSync's read-only connection closes last), so it's done here, with both
 * connections held idle. One that can't be is only warned about, never a wipe
 * that failed: the sign-out would stay owed, and keep everyone from signing in.
 */
const emptyLog = async (powersync: AbstractPowerSyncDatabase) => {
  try {
    const emptied = await powersync.writeLock((write) =>
      powersync.readLock(async () => {
        for (let tries = 1; ; tries++) {
          // Kept from finishing, it says so in its row and throws nothing. `execute` gives no rows on Android.
          const row = await write.get<Computed<{ busy: number }>>("PRAGMA wal_checkpoint(TRUNCATE)");
          if (Number(row.busy) === 0) return true;
          if (tries === LOG_TRIES) return false;
          await new Promise((resolve) => setTimeout(resolve, LOG_RETRY_MS));
        }
      }),
    );
    if (!emptied) console.warn("The local database's log is in use: deleted rows may be left in its file");
  } catch (e) {
    console.warn("Couldn't empty the local database's log", e);
  }
};

/**
 * The one wipe of the previous person's rows, whenever the file changes hands
 * (sign-out's `clear`, another person's `open`): the tables, the upload's
 * bookkeeping of the queue that went with them, and the freed pages (whether those went).
 */
const wipeTables = async (powersync: AbstractPowerSyncDatabase) => {
  await powersync.disconnectAndClear();
  forgetUploadBookkeeping();
  const purged = await purgeFreedPages(powersync);
  if (import.meta.env.BUILD_TARGET === "native") await emptyLog(powersync);
  return purged;
};

/** Make the file `userId`'s, wiped first if it's someone else's. In the file's turn. */
const takeFile = async (powersync: AbstractPowerSyncDatabase, userId: string) => {
  const owner = readOwner();
  if (owner === leaving(userId)) writeOwner(userId);
  else if (owner !== userId && localCopyFate({ reason: "otherUser", waiting: 0 }) === "wipe") {
    writeOwner(owner?.startsWith(leaving("")) ? owner : leaving(owner ?? ""));
    if (!testDatabase && powersyncUrl()) await takeOverSync(powersync);
    // The previous user's settings, recent searches and lines go too (B-317).
    // Not the opener's own reminders on a phone: their sign-in has just brought them back.
    void forgetUserData({ keepPending: { of: userId }, push: { keepFor: userId } });
    // The search index holds the same text, outside PowerSync's tables.
    await dropSearchTables(powersync);
    await wipeTables(powersync);
    writeOwner(userId);
  }
  // Open for its owner again: no longer a kept copy.
  writeKept(null);
  // Their own settings changes are theirs again too.
  clearChangesKept();
};

/**
 * Open the local database for `userId` and start syncing. If the file holds
 * someone else's data (or we can't tell whose), it's wiped first, with the
 * previous user's localStorage keys (`forgetUserData`): a shared device never
 * shows one person another's care data. That includes a copy kept for its
 * owner after their session ended (`closeKept`); the owner's own sign-in
 * reopens it, and its waiting changes upload. The opener's own unsent settings
 * changes are spared: a session that ended with nothing waiting wiped the owner
 * but kept those for them (auth/keptChanges.ts).
 */
export const open = async (userId: string): Promise<SyncDb> => {
  const powersync = await createDatabase();
  // Web Locks on the file: the web's worker's, never the native SDK's.
  const stopWatching =
    import.meta.env.BUILD_TARGET === "native"
      ? () => undefined
      : watchFileLocked({ locks: navigator.locks, file: DB_FILENAME, tell: setStartupLocked });
  await powersync.init().finally(stopWatching);
  await inFileTurn(() => takeFile(powersync, userId));
  const syncs = !testDatabase && powersyncUrl();
  if (!testDatabase && !syncs) console.warn("VITE_POWERSYNC_URL is not set: the timeline won't sync.");
  // Before anything can connect. On native too, whose SDK reads the stream with the page's `fetch` as well.
  if (syncs) recordStream(window, syncs);
  // Each guards a page against another page's sync (./syncTurn): the web's only.
  if (syncs && import.meta.env.BUILD_TARGET !== "native") {
    const steps = syncStepsOf(powersync);
    if (steps) guardSyncSteps(steps);
    else console.warn("PowerSync's storage isn't where it was: a page that lost the sync may still save");
    // Its types keep the method to its subclasses.
    keepOwnStatus(powersync as unknown as SyncMaker);
  }
  const connect = () => powersync.connect(connectorFor(userId));
  holdCopy(powersync, userId, async () => {
    // A page that gave its turn up joins when it's in front again (./syncTurn).
    if (syncs && !hasGivenUpTurn()) await connect();
  });
  const db = syncDb(userId, powersync);
  // `connect` ends the connection there is first. Not for a tab whose file is someone else's by now,
  // nor for a hidden page that another one took the sync over from (./syncTurn).
  if (syncs) db.reconnect = async () => void (isOthersCopy(userId) || hasGivenUpTurn() || (await connect()));
  return db;
};

const syncDb = (userId: string, powersync: AbstractPowerSyncDatabase): SyncDb => ({
  userId,
  powersync,
  drizzle: wrapPowerSyncWithDrizzle(powersync, { schema: drizzleSchema }),
});

/** How many changes wait to upload (PowerSync's queue), on `db` or, with none open, the device's file. */
export const countWaiting = async (db: SyncDb | null): Promise<number> => {
  const powersync = db?.powersync ?? (await createDatabase());
  try {
    const row = await powersync.get<Computed<{ n: number }>>("SELECT count(*) AS n FROM ps_crud");
    return Number(row.n);
  } finally {
    if (!db) await powersync.close();
  }
};

/**
 * A session the server ended with changes still waiting: stop syncing and
 * close the database without clearing it, keeping its owner, and mark it
 * kept (`writeKept`) so it expires if nobody comes back for it. A stale tab
 * doesn't mark the next person's: they're using it, and it would be wiped at
 * the limit with their unsent changes. With nothing open the tab is `userId`'s,
 * whose session it is; with nobody known, whatever is there is marked.
 */
export const closeKept = async (db: SyncDb | null, userId?: string | null) => {
  await closeHandle(db);
  const whose = db?.userId ?? userId;
  if (!whose || nextOwner(whose) === null) writeKept(Date.now());
};

/**
 * Stop syncing and close this tab's handle, touching nothing stored: the
 * file, its owner and any kept mark stay (a stale tab handing over, B-296).
 */
export const closeHandle = async (db: SyncDb | null) => {
  if (db) await letGo(db.powersync);
};

const letGo = async (powersync: AbstractPowerSyncDatabase) => {
  await powersync.disconnect();
  await powersync.close();
  releaseCopy(powersync);
};

/** OPFS, when PowerSync picks that VFS: removing a file still in use fails, and never waits. */
const deleteOpfsFile = () =>
  navigator.storage
    ?.getDirectory?.()
    .then((dir) => dir.removeEntry(DB_FILENAME, { recursive: true }))
    .catch(() => undefined);

/** How long `clear` waits for SQLite: a sign-in may wait behind it, and a slow link needs some 20 s for it. */
const SQLITE_WAIT_MS = 30_000;

/**
 * Stop syncing and delete everything stored locally (sign-out), of `whose`
 * (`isTaken`; as `wiping` says, else the file's owner now). Once the file is
 * someone else's (they signed in on another tab, with no turn of the device
 * kept from them) it's only closed, and nothing stored is touched: false.
 * The last check and the clear are two steps, so an `open` waits for both
 * (`FILE_TURN`); without Web Locks, one between them still loses its rows.
 * Throws, all else done, when the search index or the freed pages are left: a
 * sign-out is then wiped again (`finishOwedWipe`).
 * On the web, with no database open, SQLite is fetched first: `unloaded`, nothing touched, when it can't be.
 * PowerSync's worker would fail as a broken file does, or, its own script missing too, never answer.
 */
export const clear = async (
  db: SyncDb | null,
  whose = wiping.whose ?? [readOwner()],
): Promise<boolean | "unloaded"> => {
  if (!db && import.meta.env.BUILD_TARGET !== "native") {
    try {
      await fetchSqlite(AbortSignal.timeout(SQLITE_WAIT_MS));
    } catch (e) {
      console.error("Couldn't load SQLite to clear the local database", e);
      return "unloaded";
    }
  }
  const powersync = db?.powersync ?? (await createDatabase());
  const taken = () => isTaken(whose);
  const spare = () => letGo(powersync).then(() => false);
  startWipe(powersync, taken);
  if (taken()) return spare();
  // Nobody's meanwhile, so another tab's open wipes it itself before it's theirs.
  const owner = readOwner();
  if (owner !== null && !owner.startsWith(leaving(""))) writeOwner(leaving(owner));
  await powersync.init();
  if (taken()) return spare();
  const dropped = await dropSearchTables(powersync).then(
    () => true,
    (e: unknown) => {
      console.warn("Couldn't drop the search index", e);
      return false;
    },
  );
  return inFileTurn(async () => {
    if (taken()) return spare();
    // From here the file goes, and with it every connection.
    releaseCopy(powersync);
    const purged = await wipeTables(powersync);
    await powersync.close();
    // Opened for someone else since: the owner and the file are theirs.
    if (taken()) return false;
    writeOwner(null);
    writeKept(null);
    await deleteOpfsFile();
    if (!dropped || !purged) throw new Error("Deleted rows are left in the local database's file");
    return true;
  });
};
