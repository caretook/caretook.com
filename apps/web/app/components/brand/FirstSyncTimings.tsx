import { useEffect, useState } from "react";
import { countWaiting, getSync, isFirstSyncDone, syncUserId } from "~/lib/sync";
import { timingsLine, workerState, type DatabaseAnswer, type WorkerState } from "~/lib/sync/firstSyncTimings";
import { streamFigures } from "~/lib/sync/streamRecord";

/** How long after the page opened the line shows: a quick start never has it. */
const SHOWS_AFTER_MS = 10_000;
const REFRESH_MS = 1_000;

const isReload = () =>
  performance
    .getEntriesByType("navigation")
    .some((entry) => entry instanceof PerformanceNavigationTiming && entry.type === "reload");

/**
 * Tell `show` the line each second, and null before its time and once the
 * first sync is done. Returns its stop.
 */
const watchTimings = (show: (line: string | null) => void) => {
  let database: DatabaseAnswer = { state: "unasked" };
  let worker: WorkerState | null = null;

  const askDatabase = async () => {
    const at = performance.now();
    database = { state: "asked", at };
    try {
      const waiting = await countWaiting();
      database = { state: "answered", tookMs: performance.now() - at, waiting };
    } catch {
      database = { state: "failed" };
    }
  };
  const askWorker = async () => {
    if (!("serviceWorker" in navigator)) return void (worker = "none");
    try {
      worker = workerState(await navigator.serviceWorker.getRegistration());
    } catch {
      worker = "failed";
    }
  };

  const refresh = () => {
    const now = performance.now();
    if (now < SHOWS_AFTER_MS) return;
    // Nothing is asked before the database is open: `countWaiting` would open one itself.
    const db = syncUserId() === null ? null : getSync();
    if (db && isFirstSyncDone(db)) return show(null);
    show(
      timingsLine(now, {
        reload: isReload(),
        stream: streamFigures(window),
        connected: db && db.powersync.currentStatus.connected,
        database: db ? database : { state: "closed" },
        worker,
      }),
    );
    if (db && database.state !== "asked") void askDatabase();
    void askWorker();
  };
  refresh();
  const timer = setInterval(refresh, REFRESH_MS);
  return () => clearInterval(timer);
};

/**
 * A slow first sync's timings at the bottom of the loading screen, for a
 * screenshot that narrows down why it hangs (B-2849). Temporary: B-2955 takes
 * it out. Staging only (`StagingTimings`), read by one person, so its text is
 * plain English and not in the catalogs, and it's hidden from screen readers,
 * which would read it out each second. `visible`: the frame is hidden behind
 * the first-sync screen until that's slow. Clear of the tab bar, which shows
 * from then on.
 */
export function FirstSyncTimings() {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => watchTimings(setLine), []);
  if (line === null) return null;
  return (
    <p
      aria-hidden="true"
      data-first-sync-timings=""
      className="text-muted pointer-events-none visible fixed inset-x-0 bottom-(--tab-bar-height) z-50 px-4 text-center text-xs tabular-nums"
    >
      {line}
    </p>
  );
}
