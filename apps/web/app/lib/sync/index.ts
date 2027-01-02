import type { SyncStatus } from "@powersync/web";
import type * as ClientModule from "./client";
import type { SyncDb } from "./client";
import type { Computed } from "./deviceRow";
import type { FirstSyncActions } from "./firstSyncRecovery";
import type * as SearchModuleNs from "../search/search.sync";

import sqliteWasm from "@journeyapps/wa-sqlite/dist/wa-sqlite-async.wasm?url";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { claimReload, reloadAllowedIn, type ReloadEnv } from "../app-shell/staleChunk";
import { CARE_PRIORITY, careSynced } from "./careSynced";
import { FIRST_SYNC_RELOAD_GUARD_MS, FIRST_SYNC_RELOAD_KEY, followReconnects } from "./firstSyncRecovery";
import { followPresses, isPressing } from "./pressHold";
import { clearRemembered } from "./remembered";
import { advanceStartup, resetStartup } from "./startup";
import { isTurnLost, syncStall } from "./syncStall";

export type { SyncDb };

type SearchModule = typeof SearchModuleNs;

// The one entry point to the local database for routes and components.
// PowerSync itself loads lazily (./client), so importing this on the server
// (route modules are imported during SSR) costs nothing.
//
// The /app layout's clientLoader opens it once the session is known; screens
// below it can then use `getSync()` synchronously.

let current: Promise<SyncDb> | null = null;
let ready: SyncDb | null = null;
let searchIndex: Promise<SearchModule> | null = null;
/** Stops the open database's resume check (`watchOpenDatabase`). */
let stopResumeCheck: (() => void) | null = null;
/** Stops the open database's turn at syncing (`watchOpenDatabase`). */
let stopTurn: (() => void) | null = null;
/** Set by `installTestDatabase` only: whether a test device counts as synced. */
let testFirstSyncDone: boolean | null = null;

/**
 * Start the download of SQLite's WASM build (~0.8 MB, the database's biggest
 * file) as the database starts opening (B-959). PowerSync's worker asks for it
 * only once its own script and then SQLite's glue code have arrived, two
 * round trips later; by then it is in the HTTP cache, or still coming and
 * joined (`/assets/` files are immutable). On a 1.6 Mbps link the database
 * opened ~0.4 s sooner. Earlier, at the sign-in click, it queued ahead of the
 * session check and pushed it past its timeout.
 */
const prefetchSqlite = () => {
  if (typeof fetch !== "function") return;
  void fetch(sqliteWasm, { priority: "high" })
    .then((response) => response.body?.pipeTo(new WritableStream()))
    .catch(() => undefined);
};

/** Open (or reuse) the local database for this user. */
export const openSync = async (userId: string): Promise<SyncDb> => {
  // The session is now someone else's (a sign-in on this tab, or in another
  // tab that left this one stale, B-296): hand over. This tab lets go of its
  // handle without clearing, and `open`'s owner rule decides whether the file
  // is wiped: a tab that already switched made the new user its owner, and
  // their copy, unsent changes included, stays.
  if (ready && ready.userId !== userId) {
    const db = await forgetOpen();
    await (await import("./client")).closeHandle(db);
  }
  if (!current) prefetchSqlite();
  // The loading screen's "Getting your notes ready…" (B-957).
  if (!ready) advanceStartup("device");
  current ??= import("./client")
    .then(async (client) => ({ client, db: await client.open(userId) }))
    .then(({ client, db }) => {
      // Dev and check builds only (`risa serve --built` sets
      // VITE_CHECK_BUILD): lets browser checks and the console query the local
      // copy, and load the device modules without Vite's source imports. A
      // production build drops this block.
      if (import.meta.env.DEV || import.meta.env.VITE_CHECK_BUILD === "1") {
        const w = window as { caretookSync?: SyncDb; caretookModules?: () => Promise<unknown> };
        w.caretookSync = db;
        w.caretookModules = async () => ({
          providers: await import("../providers/providers.sync"),
          liveEntry: await import("../live-notes/liveEntry.sync"),
          timeline: await import("../timeline/timeline.sync"),
          medications: await import("../medications/medications.sync"),
          appointments: await import("../appointments/appointments.sync"),
          search: await import("../search/search.sync"),
          carePeriods: await import("../care-periods/carePeriods.sync"),
          medicationPasses: await import("../medications/medicationPasses.sync"),
          dueDoses: await import("../medications/dueDoses.sync"),
          series: await import("../appointments/series.sync"),
          // The sync matrix's app writers (scripts/browser-checks/sync-writers.mjs).
          todos: await import("../todos/todos.sync"),
          allergies: await import("../medications/allergies.sync"),
          conditions: await import("../profiles/conditions.sync"),
          medicationConditions: await import("../profiles/medicationConditions.sync"),
          notes: await import("../live-notes/notes.sync"),
          entryTodos: await import("../todos/entryTodos.sync"),
          tags: await import("../tags/tags.sync"),
          entryMembers: await import("../timeline/entryMembers.sync"),
          entryNeeds: await import("../timeline/entryNeeds.sync"),
          groupRoles: await import("../timeline/groupRoles.sync"),
          seriesRoles: await import("../appointments/seriesRoles.sync"),
          entryEvents: await import("../timeline/entryEvents.sync"),
          entryMedications: await import("../timeline/entryMedications.sync"),
          printedSheets: await import("../booklet/printedSheets.sync"),
        });
      }
      // The search index follows the database (built in the background).
      searchIndex = import("../search/search.sync").then((m) => {
        void m.startSearchIndex(db);
        return m;
      });
      ready = db;
      watchOpenDatabase(db, client);
      return db;
    })
    .catch((e: unknown) => {
      current = null;
      throw e;
    });
  return current;
};

/**
 * Checks that `db` still answers each time the page is shown again
 * (`./resumeCheck`), and keeps its sync going while the page is in front (`./syncTurn`).
 */
const watchOpenDatabase = (db: SyncDb, client: typeof ClientModule) => {
  if (typeof document === "undefined") return;
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    // Blocked storage: no guard, so no reload on its own.
  }
  stopResumeCheck = client.watchResume({
    // The first download can hold the database for long, so it isn't asked until that's done.
    read: async () =>
      isFirstSyncDone(db) &&
      (await db.powersync.getOptional<Computed<{ id: number }>>("SELECT id FROM ps_crud LIMIT 1")),
    page: document,
    storage,
    build: import.meta.env.BUILD_TARGET,
    reload: () => window.location.reload(),
  });
  if (db.reconnect) stopTurn = client.watchTurn(db);
};

/**
 * Start fetching the database's code (PowerSync and its worker) before
 * `openSync` needs it: a sign-in calls this as it redirects, so the download
 * runs beside the session check instead of after it (B-764). It opens nothing.
 */
export const preloadSync = (): void => {
  void import("./client").catch(() => undefined);
};

/**
 * The test seam (component tests only: Vitest's mode is "test"): put a
 * database in place of `openSync`'s, so `getSync`, `useLiveQuery` and the
 * local writes use it. `apps/web/test/device.tsx` opens a local-only
 * database (no connector, no upload) and installs it here; `null` takes it
 * out again. `firstSyncDone` (default true) stands in for PowerSync's
 * `hasSynced`, which a database that never connects never sets. `search`
 * starts the search index on it, as `openSync` does.
 */
export const installTestDatabase = async (
  db: SyncDb | null,
  options: { firstSyncDone?: boolean; search?: boolean } = {},
) => {
  if (import.meta.env.MODE !== "test") throw new Error("installTestDatabase is for component tests only.");
  const search = searchIndex;
  searchIndex = null;
  await search?.then((m) => m.stopSearchIndex()).catch(() => undefined);
  // A new device remembers nothing (as after a sign-out), and starts over.
  clearRemembered();
  resetStartup();
  closeWatches();
  current = db ? Promise.resolve(db) : null;
  ready = db;
  testFirstSyncDone = db ? (options.firstSyncDone ?? true) : null;
  if (db && options.search) {
    searchIndex = import("../search/search.sync").then((m) => {
      void m.startSearchIndex(db);
      return m;
    });
    await searchIndex;
  }
};

/** The open database. Only valid below the /app layout, after its loader ran. */
export const getSync = (): SyncDb => {
  if (!ready) throw new Error("The local database isn't open yet (it opens in the /app layout's loader).");
  return ready;
};

/** Whose database is open (null: none), for device state kept per user, such as the tile cache. */
export const syncUserId = (): string | null => ready?.userId ?? null;

/**
 * Sign-out: stop syncing and wipe the device's copy, and forget the tiles'
 * remembered answers (`remembered.ts`). Safe to call when nothing is open.
 * With `keep` (a session the server ended with changes waiting, B-290) the
 * database is closed but not cleared, kept for its owner's next sign-in;
 * `userId`, whose session it is, says with none open whether it's theirs.
 * Resolves whether it wiped: not a copy that's someone else's by then. `unloaded` (logged) when the database's code
 * can't be had (offline, or an old page after a deploy): the file is as it was.
 */
export const closeSync = async ({
  keep = false,
  userId,
}: { keep?: boolean; userId?: string | null } = {}): Promise<boolean | "unloaded"> => {
  const db = await forgetOpen();
  const m = await import("./client").catch((e: unknown) => {
    console.error("Couldn't load what closes the local database", e);
    return null;
  });
  if (!m) return "unloaded";
  if (!keep) return m.clear(db);
  await m.closeKept(db, userId);
  return false;
};

/**
 * Let go of the open database (resolved to it, or null) and forget what this
 * tab keeps in memory for it: watches, the startup screen, the tiles'
 * remembered answers and the search index. Leaves the file alone.
 */
const forgetOpen = async (): Promise<SyncDb | null> => {
  const db = ready ?? (current ? await current.catch(() => null) : null);
  // Before the database goes: a wipe holds it, and must never end in a reload.
  stopResumeCheck?.();
  stopResumeCheck = null;
  stopTurn?.();
  stopTurn = null;
  current = null;
  ready = null;
  closeWatches();
  owedFirst.clear();
  // A next sign-in starts over.
  resetStartup();
  // The tile cache goes with the local copy.
  clearRemembered();
  const search = searchIndex;
  searchIndex = null;
  await search?.then((m) => m.stopSearchIndex()).catch(() => undefined);
  return db;
};

/** How many changes wait to upload: on the open database, else on the device's file (opened to count). */
export const countWaiting = async (): Promise<number> => {
  const db = ready ?? (current ? await current.catch(() => null) : null);
  const m = await import("./client");
  return m.countWaiting(db);
};

/**
 * How long a screen's loader waits for a new device's first sync before it
 * renders anyway (with a syncing state, see `FirstSyncPending`). Locally the
 * first sync lands about 150 ms after the database opens, so a synced device
 * and a normal sign-in never see the syncing state.
 */
export const FIRST_SYNC_WAIT_MS = 1_000;

/**
 * "First sync is done": this device has finished its first full download of
 * what the screens need (the files' read text may still be coming), so a
 * missing row really is missing. True at once on later visits (and
 * offline), since PowerSync keeps it with the local copy.
 */
export const isFirstSyncDone = (db: SyncDb): boolean =>
  testFirstSyncDone ?? careSynced(db.powersync.currentStatus);

/**
 * Wait for the first full download on a new device, so screens don't flash
 * "nothing here yet". Gives up after `ms` (a slow first sync, or offline on
 * first launch), and returns at once on later visits. Resolves to
 * `isFirstSyncDone` afterwards.
 */
export const waitForFirstSync = async (db: SyncDb, ms = FIRST_SYNC_WAIT_MS): Promise<boolean> => {
  if (isFirstSyncDone(db)) {
    // A returning device passes over the sync step (B-957).
    advanceStartup("screen");
    return true;
  }
  trackFirstSync(db);
  const signal = AbortSignal.timeout(ms);
  await db.powersync.waitForFirstSync({ signal, priority: CARE_PRIORITY }).catch(() => undefined);
  return isFirstSyncDone(db);
};

const firstSyncReconnects = followReconnects();

/** When the first sync's reconnect under way began (null: none is): for `shell/FirstSyncNumbers`. */
export const firstSyncReconnectSince = firstSyncReconnects.since;

const reloadEnv = (): ReloadEnv => {
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    // Blocked storage: no guard, so no reload on its own.
  }
  return { build: import.meta.env.BUILD_TARGET, storage, now: Date.now() };
};

/** What a stuck first sync's recovery does to the open database and the page (`./firstSyncRecovery`). */
export const firstSyncActions: FirstSyncActions = {
  connected: () => !!ready?.powersync.currentStatus.connected,
  hung: firstSyncReconnects.hung,
  downloaded: () => ready?.powersync.currentStatus.downloadProgress?.downloadedOperations ?? null,
  reconnect: () => {
    const reconnect = ready?.reconnect?.();
    if (!reconnect) return;
    firstSyncReconnects.follow(reconnect);
    reconnect.catch((e: unknown) => console.error("Couldn't reconnect the sync", e));
  },
  mayReload: () => claimReload(reloadEnv(), FIRST_SYNC_RELOAD_KEY, FIRST_SYNC_RELOAD_GUARD_MS, true),
  reloadIn: () => reloadAllowedIn(reloadEnv(), FIRST_SYNC_RELOAD_KEY, FIRST_SYNC_RELOAD_GUARD_MS),
  reload: () => window.location.reload(),
};

/** Databases whose first sync the loading screen follows. */
const tracked = new WeakSet<SyncDb>();

/**
 * Follow a new device's first sync on the loading screen (`./startup`,
 * B-957): the sync step, with PowerSync's download fraction once it knows
 * one (a big download moves the bar), then the screen step once it's done.
 * Its listener goes once the first sync is done; a closed database sends
 * nothing more.
 */
const trackFirstSync = (db: SyncDb) => {
  if (tracked.has(db)) return;
  tracked.add(db);
  const update = (status: SyncStatus) => {
    if (ready && ready !== db) return dispose();
    if (testFirstSyncDone ?? status.hasSynced) {
      advanceStartup("screen");
      return dispose();
    }
    advanceStartup("sync", status.downloadProgress?.downloadedFraction ?? null);
  };
  const dispose = db.powersync.registerListener({ statusChanged: update });
  update(db.powersync.currentStatus);
};

/** `isFirstSyncDone` for components: flips to true when the first sync finishes. Below the /app layout only. */
export const useFirstSyncDone = (): boolean =>
  useSyncExternalStore(subscribeToStatus, firstSyncFinished, () => false);

const subscribeToStatus = (onChange: () => void) =>
  ready ? ready.powersync.registerListener({ statusChanged: onChange }) : () => undefined;

/** `isFirstSyncDone` for the open database, outside components; false with none open. */
export const firstSyncFinished = (): boolean => !!ready && isFirstSyncDone(ready);

// Watch results wait for the next frame and are handed over together, so React
// renders them once (B-633). Each watch's result arrives in a task of its own,
// and a screen's state update renders it at once: a screen mounting with a
// dozen watches (the timeline back from an entry's page, three pages of rows)
// rendered once per watch, and each later query waited behind the render
// before it (fourteen ~70 ms renders in a row on a laptop, past 5 s on a
// loaded CI runner). The timer is for a hidden page, which runs no frames.
//
// While a watch's first result is still owed (a screen mounting), the frame
// waits for it too, up to `FIRST_RESULTS_HOLD_MS` (B-870): the queries run one
// at a time, and a render landing between them holds up every query after it:
// Back to the timeline answered over three frames and rendered it three times
// first (0.75-0.95 s on a laptop, past 5 s at a 4x CPU throttle, as on a loaded
// CI runner; held, 0.5 s and 1.9 s). Loader data is on screen meanwhile.
//
// While a finger is down it waits too (`isPressing`), or rows that move under
// it lose the tap (B-3319).
let waiting: (() => void)[] | null = null;
let waitingSince = 0;
/** Watches whose first result hasn't come in yet, each by its `key` (cleared at sign-out). */
const owedFirst = new Set<{ key: string }>();
const FRAMELESS_FLUSH_MS = 100;
const FIRST_RESULTS_HOLD_MS = 500;
/** The latest frame-and-timer pair: the one that runs first wins, the other does nothing. */
let round = 0;
const scheduleFlush = () => {
  const mine = ++round;
  const run = () => {
    if (mine === round) flushResults();
  };
  requestAnimationFrame(run);
  setTimeout(run, FRAMELESS_FLUSH_MS);
};
const flushResults = () => {
  if (isPressing()) return scheduleFlush();
  if (owedFirst.size > 0 && performance.now() - waitingSince < FIRST_RESULTS_HOLD_MS) return scheduleFlush();
  round += 1;
  const due = waiting;
  waiting = null;
  for (const hand of due ?? []) hand();
  if (due) flushProbe?.();
};

/** Told after each flush that handed results over; set by `probeResultFlushes` (component tests only). */
let flushProbe: (() => void) | null = null;

/**
 * The test seam for the test device's `settle` (component tests only): `onFlush`
 * is called after each flush hands queued watch results over (null stops it),
 * the returned `queued()` says whether results still wait for a flush, and
 * `held(key)` whether they're held past their frame because the watch of that
 * `key` (`watchLiveQuery`'s) still owes its first result. The app never sets
 * it, so a flush tells no one.
 */
export const probeResultFlushes = (
  onFlush: (() => void) | null,
): { queued: () => boolean; held: (key: string) => boolean } => {
  if (import.meta.env.MODE !== "test") throw new Error("probeResultFlushes is for component tests only.");
  flushProbe = onFlush;
  return {
    queued: () => waiting !== null,
    held: (key) => waiting !== null && [...owedFirst].some((owed) => owed.key === key),
  };
};
const nextFrameResult = (hand: () => void) => {
  if (waiting) return void waiting.push(hand);
  waiting = [hand];
  waitingSince = performance.now();
  scheduleFlush();
};

/**
 * One open watch, shared by every subscriber to the same query (B-910): a
 * screen often asks the same thing more than once (the timeline back from an
 * entry ran 38 watches, 11 of them repeats), and each repeat was a query of
 * its own on every change. Closed when its last subscriber leaves.
 */
type SharedWatch = {
  controller: AbortController;
  subscribers: Set<(rows: unknown[]) => void>;
  /** The latest result, handed at once to a subscriber that joins later. */
  rows: unknown[] | null;
};

/** The open watches, by `key` (closed and cleared at sign-out). */
const watches = new Map<string, SharedWatch>();

const closeWatches = () => {
  for (const shared of watches.values()) shared.controller.abort();
  watches.clear();
};

/**
 * Whether two answers hold the same rows: the same count, and each row the
 * same columns with the same values (SQLite's are plain values, so `Object.is`).
 */
export const sameRows = (a: readonly unknown[], b: readonly unknown[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as Record<string, unknown>;
    const y = b[i] as Record<string, unknown>;
    if (x === y) continue;
    const columns = Object.keys(x);
    if (columns.length !== Object.keys(y).length) return false;
    for (const column of columns) if (!(column in y) || !Object.is(x[column], y[column])) return false;
  }
  return true;
};

/**
 * Log a local query's failure, unless it was only cut off: its watch is
 * stopped (`signal`), or this tab has let go of its database (sign-out, an
 * ended session), which a reader still on screen can outlive. `ready` says so
 * before the database starts closing; PowerSync's own `closed` is set only
 * after its client has begun refusing queries.
 */
const logQueryFailure = (db: SyncDb, signal: AbortSignal, error: unknown) => {
  if (signal.aborted || ready !== db) return;
  console.error("Local query failed", error);
};

const openWatch = (db: SyncDb, key: string): SharedWatch => {
  followPresses();
  const shared: SharedWatch = { controller: new AbortController(), subscribers: new Set(), rows: null };
  const { signal } = shared.controller;
  const [watchSql, watchParams] = JSON.parse(key) as [string, unknown[]];
  const first = { key };
  owedFirst.add(first);
  signal.addEventListener("abort", () => owedFirst.delete(first));
  db.powersync.watch(
    watchSql,
    watchParams,
    {
      onResult: (result) => {
        owedFirst.delete(first);
        const rows = result.rows?._array ?? [];
        // PowerSync reruns a watch on any change to its tables, so most answers
        // repeat the last one (a note preview's query on a keystroke off screen):
        // passing those on re-rendered the whole screen for nothing (B-956).
        if (shared.rows && sameRows(shared.rows, rows)) return;
        shared.rows = rows;
        // The subscribers this result is for: one joining before the frame got it at once.
        const handed = [...shared.subscribers];
        nextFrameResult(() => {
          for (const onRows of handed) if (!signal.aborted && shared.subscribers.has(onRows)) onRows(rows);
        });
      },
      onError: (error) => {
        owedFirst.delete(first);
        logQueryFailure(db, signal, error);
      },
    },
    { signal, throttleMs: 30 },
  );
  return shared;
};

/**
 * Watch a query (`key` is `JSON.stringify([sql, params])`) and pass each
 * result to `onRows`, at the next frame with every other watch's result that
 * came in meanwhile (above); returns the cleanup, after which nothing more is
 * passed. Subscribers to the same `key` share one watch (`SharedWatch`); one
 * joining a watch that has answered gets its latest rows at once. An answer
 * with the same rows as the last (`sameRows`) is passed to no one. With no
 * database open it watches nothing: a component can still mount while
 * sign-out is closing the database (a watch result arriving mid-sign-out
 * renders a new child), and there's nothing left to show it then.
 */
export const watchLiveQuery = <T>(key: string, onRows: (rows: T[]) => void): (() => void) => {
  if (!ready) return () => undefined;
  let shared = watches.get(key);
  if (!shared) {
    shared = openWatch(ready, key);
    watches.set(key, shared);
  }
  const mine = shared;
  // Its own function, so the same callback subscribed twice counts twice.
  const subscriber = (rows: unknown[]) => onRows(rows as T[]);
  mine.subscribers.add(subscriber);
  if (mine.rows) onRows(mine.rows as T[]);
  return () => {
    if (!mine.subscribers.delete(subscriber) || mine.subscribers.size > 0) return;
    mine.controller.abort();
    if (watches.get(key) === mine) watches.delete(key);
  };
};

/**
 * The latest rows of a query whose shared watch is open and has answered (for
 * another reader on the screen), else undefined. A component mounting beside
 * that reader passes them to `useLiveQuery` as its `initial`, so its first
 * render has them. Read it once per query (`useMemo`): a new answer is a new
 * array, and a new `initial` resets the hook. Nothing is kept past the watch,
 * which closes with its last reader and at sign-out.
 */
export const latestLiveRows = <T>(sql: string, params: unknown[]): T[] | undefined =>
  (watches.get(JSON.stringify([sql, params]))?.rows as T[] | null | undefined) ?? undefined;

/**
 * A watch's answer taken into a live query's state. Rows the same as those
 * shown (`sameRows`: a first answer repeating what the loader read, or a
 * restored window's kept rows) keep the shown array, so what's built from it
 * (by identity: memos, memoized rows) isn't built or rendered again; an
 * answer that changes nothing at all changes no state. An empty answer is
 * always taken: an empty `initial` may be a marker for "not answered yet"
 * (`useLoadedRecordTags`).
 */
export const keepSame = <S extends { rows: T[]; key: string | null }, T>(
  state: S,
  rows: T[],
  key: string,
): S => {
  if (state.rows.length === 0 || !sameRows(state.rows, rows)) return { ...state, rows, key };
  return state.key === key ? state : { ...state, key };
};

/**
 * Rows of a local query, kept up to date as the database changes (local
 * writes, or other members' changes arriving through sync). `initial` is
 * what the loader read, shown until the watch reports.
 */
export const useLiveQuery = <T>(sql: string, params: unknown[], initial: T[]): T[] => {
  const key = JSON.stringify([sql, params]);
  // New loader data (a navigation) replaces whatever the watch last said,
  // unless the watch already answered this same query: it stays live (its
  // effect doesn't rerun for the same key), so its rows are the current ones
  // and resetting to `initial` would leave them stale until the next change
  // (B-235: re-picking the filter that's on). When only the query changes
  // (a bigger limit), the old rows stay up until the new results arrive, so
  // the list doesn't jump.
  const [state, setState] = useState<{ initial: T[]; rows: T[]; key: string | null }>({
    initial,
    rows: initial,
    key: null,
  });
  let current = state;
  if (state.initial !== initial) {
    current = state.key === key ? { ...state, initial } : { initial, rows: initial, key: null };
    setState(current);
  }

  useEffect(() => watchLiveQuery<T>(key, (rows) => setState((s) => keepSame(s, rows, key))), [key]);

  return current.rows;
};

/**
 * The header's sync state: PowerSync's connection and data flow, whether its
 * last upload failed (`uploadFailed`), how many writes wait to upload
 * (`waiting`, the upload queue) and how many lines "Changes not saved" lists
 * (`notSaved`: the local-only `unsaved_change`, one per row). `stalled`: nothing
 * new comes in though the device is online (`./syncTurn`), whatever `connected` says.
 */
export type SyncState = {
  connected: boolean;
  uploading: boolean;
  downloading: boolean;
  hasSynced: boolean;
  stalled: boolean;
  uploadFailed: boolean;
  waiting: number;
  notSaved: number;
};

type Counts = Pick<SyncState, "waiting" | "notSaved">;

const toState = (s: SyncStatus, counts: Counts): SyncState => ({
  // A reconnect the app makes itself isn't "Offline".
  connected: s.connected || syncStall.get().reconnecting,
  stalled: syncStall.get().stalled,
  uploading: !!s.dataFlowStatus.uploading,
  downloading: !!s.dataFlowStatus.downloading,
  hasSynced: careSynced(s),
  uploadFailed: !!s.dataFlowStatus.uploadError && !isTurnLost(s.dataFlowStatus.uploadError),
  ...counts,
});

/** The queue's length and the not-saved lines, as one live query. */
const COUNTS_SQL = `SELECT (SELECT count(*) FROM ps_crud) AS waiting,
  (SELECT count(DISTINCT line_key) FROM unsaved_change) AS notSaved`;

/** One open database's sync state, shared by every reader (`useSyncState`). */
type SyncStore = {
  subscribe: (onChange: () => void) => () => void;
  /** The latest state (null until PowerSync's status is read); a new object only when a field changes. */
  snapshot: () => SyncState | null;
};

const sameState = (a: SyncState, b: SyncState) =>
  (Object.keys(a) as (keyof SyncState)[]).every((key) => Object.is(a[key], b[key]));

/**
 * The sync state of the database `source` opens: one status listener and one
 * counts watch, started with the first subscriber and stopped after the last
 * (the state is forgotten then, so a later first subscriber starts from null,
 * not from stale counts). The counts are watched, and read again on each
 * status change too (B-1900): a watch misses rows leaving `ps_crud` through a
 * DELETE that SQLite runs as a truncate (no WHERE), which reports no change,
 * while an upload's end always changes the status. Exported for its tests.
 */
export const createSyncStore = (source: Promise<SyncDb>): SyncStore => {
  const listeners = new Set<() => void>();
  let state: SyncState | null = null;
  let status: SyncStatus | null = null;
  let counts: Counts = { waiting: 0, notSaved: 0 };
  let stop: (() => void) | null = null;
  const publish = () => {
    if (!status) return;
    const next = toState(status, counts);
    if (state && sameState(state, next)) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const start = () => {
    let dispose: (() => void) | undefined;
    const controller = new AbortController();
    const unsubscribe = syncStall.subscribe(publish);
    stop = () => {
      controller.abort();
      unsubscribe();
      dispose?.();
    };
    void source.then(
      (db) => {
        if (controller.signal.aborted) return;
        const onCounts = (rows: readonly Computed<Partial<Counts>>[] | undefined) => {
          if (controller.signal.aborted) return;
          const row = rows?.[0];
          counts = { waiting: Number(row?.waiting ?? 0), notSaved: Number(row?.notSaved ?? 0) };
          publish();
        };
        const onError = (error: unknown) => logQueryFailure(db, controller.signal, error);
        status = db.powersync.currentStatus;
        publish();
        dispose = db.powersync.registerListener({
          statusChanged: (next) => {
            if (controller.signal.aborted) return;
            status = next;
            publish();
            void db.powersync.getAll<Computed<Partial<Counts>>>(COUNTS_SQL).then(onCounts, onError);
          },
        });
        db.powersync.watch(
          COUNTS_SQL,
          [],
          {
            onResult: (result) => onCounts(result.rows?._array),
            onError,
          },
          { signal: controller.signal, throttleMs: 30 },
        );
      },
      (error: unknown) => console.error("Couldn't open the local database for the sync status", error),
    );
  };
  return {
    subscribe: (onChange) => {
      // Its own function, so the same callback subscribed twice counts twice.
      const listener = () => onChange();
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => {
        if (!listeners.delete(listener) || listeners.size > 0) return;
        stop?.();
        stop = null;
        state = null;
        status = null;
        counts = { waiting: 0, notSaved: 0 };
      };
    },
    snapshot: () => state,
  };
};

/** The stores, by the open database's promise (`current`): a new database gets a new store. */
const syncStores = new WeakMap<Promise<SyncDb>, SyncStore>();

const syncStoreOf = (source: Promise<SyncDb> | null): SyncStore | null => {
  if (!source) return null;
  let store = syncStores.get(source);
  if (!store) {
    store = createSyncStore(source);
    syncStores.set(source, store);
  }
  return store;
};

const subscribeToNothing = () => () => undefined;
const noSyncState = () => null;

/** Whether two selected values are the same: `Object.is`, or for plain objects, each field `Object.is`. */
const sameSelected = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) || Array.isArray(b))
    return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((key) => key in y && Object.is(x[key], y[key]));
};

/**
 * A reader's selection, kept between renders: the same state and selector
 * give the same value, and a selection `sameSelected` as the last gives the
 * last (so the reader doesn't re-render). A reader switching selectors (one
 * named function for another) gets the new one's at once, not after the next
 * state change.
 */
const selectionCache = <T>() => {
  let read = false;
  let lastState: SyncState | null = null;
  let lastSelect: ((s: SyncState) => T) | undefined;
  let value: T | null = null;
  return (s: SyncState | null, select: ((s: SyncState) => T) | undefined): T | null => {
    if (read && s === lastState && select === lastSelect) return value;
    const next = s === null ? null : select ? select(s) : (s as T);
    if (!read || !sameSelected(value, next)) value = next;
    read = true;
    lastState = s;
    lastSelect = select;
    return value;
  };
};

/**
 * PowerSync's connection state and the counts (`SyncState`), for the
 * header's indicator and the frame; null until known (and with no database
 * open, and on the server). Every reader of a database shares one store (one
 * status listener, one counts watch). With `select`, the reader gets (and
 * re-renders for) only what it picks: `useSyncState((s) => s.waiting)`.
 * A selection that is an object is compared field by field.
 */
export function useSyncState(): SyncState | null;
export function useSyncState<T>(select: (s: SyncState) => T): T | null;
export function useSyncState<T>(select?: (s: SyncState) => T): T | null {
  const store = syncStoreOf(current);
  const [selection] = useState(selectionCache<T>);
  return useSyncExternalStore(
    store ? store.subscribe : subscribeToNothing,
    () => selection(store ? store.snapshot() : null, select),
    noSyncState,
  );
}

/**
 * The sync state as it is when the returned function is called (a tap), for
 * a reader that needs it only then: it keeps the store running but never
 * re-renders its component.
 */
export const useSyncStateReader = (): (() => SyncState | null) => {
  const store = syncStoreOf(current);
  useEffect(() => store?.subscribe(() => undefined), [store]);
  return useCallback(() => store?.snapshot() ?? null, [store]);
};
