import type { SyncDb } from "~/lib/sync";
import type { Fixture } from "./fixtures";

import { DrizzleAppSchema, wrapPowerSyncWithDrizzle } from "@powersync/drizzle-driver";
import { createConsoleLogger, PowerSyncDatabase, type PowerSyncLogger, WASQLiteVFS } from "@powersync/web";
import { probeResultFlushes } from "~/lib/sync";
import { drizzleSchema, powerSyncSchema } from "~/lib/sync/schema";
import { keepTemplate } from "./databaseTemplate";
import { clock, WAIT_TIMEOUT } from "./found";

// The test device's database: a real PowerSync database with the device
// schema, in this Chromium tab, that never connects (no connector, so
// nothing downloads and nothing uploads). Local writes still go through
// PowerSync's views and queue in `ps_crud`, as on a phone that's offline.

const AppSchema = new DrizzleAppSchema(powerSyncSchema);

/**
 * PowerSync's own console logger, less its two notices that multiple tabs
 * are off: the test device turns them off on purpose (below), and PowerSync
 * would print them on every database it opens. Every other message, warning
 * and error still prints.
 */
const MULTI_TABS_OFF = /^Multiple tab(s| support) (are|is) not enabled\b/;
const consoleLogger = createConsoleLogger();
const testLogger: PowerSyncLogger = {
  log: (record) => {
    if (!MULTI_TABS_OFF.test(record.message)) consoleLogger.log(record);
  },
};

/** Where this file's databases live: in memory unless `storedDatabases()` said IndexedDB. */
let vfs = WASQLiteVFS.InMemoryVfs;

/**
 * This file's test devices keep their databases in IndexedDB (PowerSync's
 * default VFS), as before the harness moved them into memory. Call it at the
 * top of a file whose screens depend on a read or write taking IndexedDB's
 * time; say why beside the call, and file the app's race it covers.
 */
export const storedDatabases = () => {
  vfs = WASQLiteVFS.IDBBatchAtomicVFS;
};

/** A new, empty PowerSync database with its watches tracked, opened and ready. */
const openPowerSync = async (): Promise<PowerSyncDatabase> => {
  const dbFilename = `test-device-${crypto.randomUUID()}.sqlite`;
  const powersync = new PowerSyncDatabase({
    schema: AppSchema,
    logger: testLogger,
    database: {
      // Its own database per test: nothing carries over between tests.
      dbFilename,
      // In the page itself: no shared worker to outlive the test, no tab locks.
      enableMultiTabs: false,
      useWebWorker: false,
      // In memory, not IndexedDB (PowerSync's default here): the device never
      // reopens a database, so nothing needs to persist, and each read and
      // write skips IndexedDB's round trips (a fifth to a third of a screen
      // file's time). Queries still run through the same SQLite, schema,
      // views, triggers and `ps_crud`. A file can ask for IndexedDB (`storedDatabases`).
      vfs,
    },
  });
  rememberTables(powersync);
  const watches = trackWatches(powersync);
  await powersync.init();
  keepTemplate(dbFilename);
  watches.listen();
  trackers.set(powersync, watches);
  return powersync;
};

/**
 * The next test's database, opened ahead (`openSpareDatabase`) while this test
 * runs: opening one (the device schema's tables, views and triggers) takes
 * some milliseconds, which every test would otherwise wait for. It is as new and
 * empty as one opened on the spot; `ready` once it has opened.
 */
type Spare = { opened: Promise<PowerSyncDatabase>; ready: boolean };
let spare: Spare | null = null;

/**
 * Start opening the next test's database in the background. The test device
 * calls it once its first screen has settled, when the test is mostly waiting
 * on the browser; a spare already waiting is kept.
 */
export const openSpareDatabase = () => {
  if (spare) return;
  const next: Spare = { opened: openPowerSync(), ready: false };
  void next.opened.then(
    () => (next.ready = true),
    () => {
      if (spare === next) spare = null;
    },
  );
  spare = next;
};

/** A fresh, empty local-only database for `userId`. Close it with `db.powersync.close()`. */
export const openTestDatabase = async (userId: string): Promise<SyncDb> => {
  const taken = spare;
  spare = null;
  let powersync: PowerSyncDatabase;
  if (taken?.ready) powersync = await taken.opened;
  else {
    // Still opening (a short test, or a fake clock holding it): open another
    // rather than wait on it, and close it once it's open.
    void taken?.opened.then((late) => late.close()).catch(() => undefined);
    powersync = await openPowerSync();
  }
  return { userId, powersync, drizzle: wrapPowerSyncWithDrizzle(powersync, { schema: drizzleSchema }) };
};

// ---- Live queries in flight (for `settle`) -----------------------------------

/** One watched query (`useLiveQuery`, a live note's watches): is a result still owed? */
type Watch = {
  sql: string;
  params: unknown[] | undefined;
  /** The tables it reads (PowerSync's `resolveTables`); null until resolved. */
  tables: Set<string> | null;
  /** Bumped on every change to one of its tables. */
  changes: number;
  /** `changes` when its latest run started, or -1 before the first. */
  ranAt: number;
  /** `changes` its latest result answers, or -1 before the first. */
  answered: number;
};

type Tracker = {
  /** The watches still owed a result: not run since their tables last changed. */
  pending: () => Watch[];
  /** When a watch last changed state (a change, a run, a result), as `performance.now()`. */
  lastActivity: () => number;
  listen: () => void;
};

const trackers = new WeakMap<PowerSyncDatabase, Tracker>();

const TABLE_PREFIX = /^ps_data(_local)?__/;

/** The tables each query reads, by its SQL, for every database of this page: they all have the one schema. */
const tablesOf = new Map<string, readonly string[]>();

/**
 * Has `powersync` find the tables a query reads once a page, not once a watch. It asks SQLite to `EXPLAIN` the
 * query, for its own watch and again for the tracker's below, on every screen a test opens: that was over half
 * of all the time in SQL. The tables come from the query's text alone, whatever its parameters. The first ask is
 * PowerSync's own, and one that fails is not kept.
 */
const rememberTables = (powersync: PowerSyncDatabase) => {
  const resolveTables = powersync.resolveTables.bind(powersync);
  const asked = new Map<string, Promise<string[]>>();
  powersync.resolveTables = async (sql, params, options) => {
    if (options?.tables) return resolveTables(sql, params, options);
    const known = tablesOf.get(sql);
    if (known) return [...known];
    let answer = asked.get(sql);
    if (!answer) {
      answer = resolveTables(sql, params, options);
      asked.set(sql, answer);
      answer.then(
        (tables) => tablesOf.set(sql, tables),
        () => asked.delete(sql),
      );
    }
    return [...(await answer)];
  };
};

/**
 * Wraps one database's watches so `settle` can tell when every live query
 * has caught up: a watch is owed a result from the time one of its tables
 * changes until a run that started after that change reports. PowerSync runs
 * each watch's query through `executeReadOnly(sql, params)` with the watch's
 * own params array, which is how a run is matched to its watch.
 */
const trackWatches = (powersync: PowerSyncDatabase): Tracker => {
  const watches = new Set<Watch>();
  let activity = performance.now();
  const touch = () => (activity = performance.now());

  const watchWithCallback = powersync.watchWithCallback.bind(powersync);
  powersync.watchWithCallback = (sql, params, handler, options) => {
    if (!handler?.onResult || options?.signal?.aborted)
      return watchWithCallback(sql, params, handler, options);
    const watch: Watch = { sql, params, tables: null, changes: 0, ranAt: -1, answered: -1 };
    watches.add(watch);
    touch();
    options?.signal?.addEventListener("abort", () => watches.delete(watch));
    void powersync
      .resolveTables(sql, params, options)
      .then((tables) => (watch.tables = new Set(tables)))
      .catch(() => (watch.tables = new Set()));
    const settled = () => {
      watch.answered = watch.ranAt;
      touch();
    };
    return watchWithCallback(
      sql,
      params,
      {
        onResult: (result) => (settled(), handler.onResult(result)),
        onError: (error) => (settled(), handler.onError?.(error)),
      },
      options,
    );
  };

  // A private method of PowerSync's (shared-internals 1.6): if a later
  // version stops calling it, no watch is ever answered and every `settle`
  // times out naming its queries, rather than passing early.
  const internals = powersync as unknown as { executeReadOnly: (sql: string, params?: unknown[]) => unknown };
  const executeReadOnly = internals.executeReadOnly.bind(powersync);
  internals.executeReadOnly = (sql, params) => {
    for (const watch of watches)
      if (watch.params === params && watch.sql === sql) {
        watch.ranAt = watch.changes;
        touch();
      }
    return executeReadOnly(sql, params);
  };

  return {
    pending: () => [...watches].filter((w) => w.tables === null || w.answered < w.changes || w.answered < 0),
    lastActivity: () => activity,
    listen: () => {
      powersync.database.registerListener({
        tablesUpdated: (update) => {
          const changed = update.tables.map((t) => t.replace(TABLE_PREFIX, ""));
          for (const watch of watches)
            if (!watch.tables || changed.some((t) => watch.tables!.has(t))) {
              watch.changes += 1;
              touch();
            }
        },
      });
    },
  };
};

/** React commits on a test device's screen, counted by its root `Profiler` (`noteCommit`). */
let commits = 0;

/**
 * Count a commit on the screen. `settle` waits one out as it does a DOM change:
 * a commit that changes no DOM (a hook's state the screen doesn't show) still
 * has effects to run, and they'd otherwise run at the test's next event, after
 * it moved the clock on, say.
 */
export const noteCommit = () => {
  commits += 1;
};

/**
 * Flushes of watch results to the screen (`lib/sync` hands a frame's results
 * over together), counted as commits are: results a flush hands over can
 * change no DOM yet still run a hook's effects. `resultsQueued` says whether
 * results still wait for their flush (a frame on, or held while a new
 * watch's first result is owed), which `settle` waits out.
 */
let flushes = 0;
const { queued: resultsQueued, held } = probeResultFlushes(() => (flushes += 1));

/** Whether watch results wait past their frame for the first result of the watch of `key` (`lib/sync`'s hold). */
export const resultsHeld = held;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * One task later: behind a React render the frame's callbacks scheduled (its
 * scheduler posts tasks through a MessageChannel too). Not `setTimeout`, which a
 * test's fake timers hold.
 */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => (channel.port1.close(), resolve());
    channel.port2.postMessage(null);
  });

/**
 * Wait until the screen has caught up with the database: every live query
 * whose tables changed has rerun and reported, its result has been handed to
 * the screen (none queued for the next flush), and the DOM then stays
 * unchanged for a whole frame. Use it after a stored write, `sync()` or
 * `unsync()`, before reading the screen. Throws after `timeout` ms, saying
 * what was still moving.
 */
export const settle = async (db: SyncDb, { timeout = WAIT_TIMEOUT }: { timeout?: number } = {}) => {
  const tracker = trackers.get(db.powersync);
  if (!tracker) throw new Error("settle: this database isn't a test device's (openTestDatabase).");
  const start = clock();
  // Behind any write still in flight, so its change notification is in.
  await db.powersync.getAll("SELECT 1");

  let mutated: boolean;
  const observer = new MutationObserver(() => (mutated = true));
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    // One quiet frame and the task after it: no pending query, no DOM change,
    // no React commit, no flush, no watch activity, no result queued. A
    // result's render commits in a task of its own, so a frame that saw it
    // isn't quiet; waiting for a second quiet frame cost a frame per settle
    // and caught nothing more.
    for (;;) {
      const before = tracker.lastActivity();
      const committed = commits;
      const flushed = flushes;
      mutated = false;
      await nextFrame();
      await nextTask();
      const still = tracker.pending();
      const queued = resultsQueued();
      const quiet =
        !mutated && commits === committed && flushes === flushed && tracker.lastActivity() === before;
      if (still.length === 0 && !queued && quiet) return;
      if (clock() - start > timeout) {
        const why = still.length
          ? `${still.length} live ${still.length === 1 ? "query" : "queries"} still owed a result (${still
              .map((w) => w.sql.replace(/\s+/g, " ").slice(0, 80))
              .join("; ")})`
          : queued
            ? "watch results still queued for the screen"
            : "the screen kept changing (the DOM changed in every frame)";
        throw new Error(`settle: the screen didn't settle within ${timeout} ms: ${why}.`);
      }
    }
  } finally {
    observer.disconnect();
  }
};

/**
 * Rows as if they had synced down: written straight into PowerSync's
 * storage tables (`ps_data__<table>`), the way a download lands, so they
 * queue no upload and fire the same change notifications. One transaction.
 */
export const syncDown = async (db: SyncDb, fixtures: readonly Fixture[]) => {
  if (fixtures.length === 0) return;
  await db.powersync.writeTransaction(async (tx) => {
    for (const { table, row } of fixtures) {
      await tx.execute(`INSERT OR REPLACE INTO ps_data__${table} (id, data) VALUES (?, ?)`, [
        row.id,
        JSON.stringify(row),
      ]);
    }
  });
};

/** Rows removed as a download would remove them (the row left the user's buckets). */
export const syncRemove = async (db: SyncDb, fixtures: readonly Pick<Fixture, "table" | "id">[]) => {
  await db.powersync.writeTransaction(async (tx) => {
    for (const { table, id } of fixtures)
      await tx.execute(`DELETE FROM ps_data__${table} WHERE id = ?`, [id]);
  });
};

/** The writes this device has queued for upload, oldest first (what PowerSync would send). */
export const queuedWrites = async (db: SyncDb) => {
  const rows = await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id");
  return rows.map(
    (r) =>
      JSON.parse(r.data) as {
        op: "PUT" | "PATCH" | "DELETE";
        type: string;
        id: string;
        data?: Record<string, unknown>;
        /** The op's `_metadata`, on a table that tracks it. */
        metadata?: string;
      },
  );
};

// ---- Connection status -------------------------------------------------------

/** PowerSync's status snapshot, as far as `setConnected` touches it (shared-internals 1.6). */
type StatusSnapshot = { core: Record<string, unknown> | null; jsState: unknown; constructor: unknown };

/**
 * Stand in for PowerSync's connection: the device never connects, so
 * `currentStatus.connected` is false unless a test says otherwise. Sets a
 * new status snapshot (connected or not) and tells PowerSync's status
 * listeners, as a real connect or disconnect does, so `useSyncState()` (the
 * profile's online-only Edit, the header's Offline) follows.
 */
export const setConnected = (db: SyncDb, connected: boolean) => {
  const powersync = db.powersync as unknown as {
    currentStatus: StatusSnapshot;
    iterateListeners: (cb: (listener: { statusChanged?: (status: unknown) => void }) => void) => void;
  };
  const now = powersync.currentStatus;
  const Snapshot = now.constructor as new (core: unknown, jsState: unknown) => StatusSnapshot;
  const status = new Snapshot(
    { connecting: false, downloading: null, streams: [], priority_status: [], ...now.core, connected },
    now.jsState,
  );
  powersync.currentStatus = status;
  powersync.iterateListeners((listener) => listener.statusChanged?.(status));
};

// ---- Upload errors -----------------------------------------------------------

/**
 * Stand in for a failed upload (PowerSync's `uploadError`, which the header
 * shows as "Can't sync, retrying"): a new status snapshot with the error set,
 * or cleared, told to the status listeners as `setConnected` does.
 */
export const setUploadFailed = (db: SyncDb, failed: boolean) => {
  const powersync = db.powersync as unknown as {
    currentStatus: StatusSnapshot;
    iterateListeners: (cb: (listener: { statusChanged?: (status: unknown) => void }) => void) => void;
  };
  const now = powersync.currentStatus;
  const Snapshot = now.constructor as new (core: unknown, jsState: unknown) => StatusSnapshot;
  const jsState = {
    ...(now.jsState as Record<string, unknown>),
    uploadError: failed ? new Error("Sync: the server couldn't save a change; retrying") : undefined,
  };
  const status = new Snapshot(now.core, jsState);
  powersync.currentStatus = status;
  powersync.iterateListeners((listener) => listener.statusChanged?.(status));
};

/** Stand in for an upload under way (PowerSync's `uploading`, the header's "Syncing…"), as `setUploadFailed` does for a failed one. */
export const setUploading = (db: SyncDb, uploading: boolean) => {
  const powersync = db.powersync as unknown as {
    currentStatus: StatusSnapshot;
    iterateListeners: (cb: (listener: { statusChanged?: (status: unknown) => void }) => void) => void;
  };
  const now = powersync.currentStatus;
  const Snapshot = now.constructor as new (core: unknown, jsState: unknown) => StatusSnapshot;
  const status = new Snapshot(now.core, { ...(now.jsState as Record<string, unknown>), uploading });
  powersync.currentStatus = status;
  powersync.iterateListeners((listener) => listener.statusChanged?.(status));
};
