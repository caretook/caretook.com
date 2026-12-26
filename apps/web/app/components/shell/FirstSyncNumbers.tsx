import type { DatabaseAnswer } from "~/lib/sync/firstSyncNumbers";

import { useEffect, useState } from "react";
import { countWaiting, firstSyncReconnectSince, getSync, syncUserId } from "~/lib/sync";
import { firstSyncLine, NUMBERS_AFTER_MS } from "~/lib/sync/firstSyncNumbers";
import { streamFigures } from "~/lib/sync/streamRecord";

const REFRESH_MS = 1_000;

const isReload = () =>
  performance
    .getEntriesByType("navigation")
    .some((entry) => entry instanceof PerformanceNavigationTiming && entry.type === "reload");

/** Tell `show` the line each second, from its time on. Returns its stop. */
const watchNumbers = (show: (line: string) => void) => {
  let database: DatabaseAnswer = { state: "closed" };

  const askDatabase = async () => {
    const at = Date.now();
    database = { state: "asked", at };
    try {
      await countWaiting();
      database = { state: "answered", tookMs: Date.now() - at };
    } catch {
      database = { state: "failed" };
    }
  };

  const refresh = () => {
    const openMs = Date.now() - performance.timeOrigin;
    if (openMs < NUMBERS_AFTER_MS) return;
    const powersync = syncUserId() === null ? null : getSync().powersync;
    if (powersync && database.state === "closed") database = { state: "unasked" };
    const status = powersync?.currentStatus;
    const progress = status?.downloadProgress;
    show(
      firstSyncLine(Date.now(), {
        openMs,
        reload: isReload(),
        stream: streamFigures(window),
        connected: status ? status.connected : null,
        reconnectingSince: firstSyncReconnectSince(),
        operations: progress
          ? { downloaded: progress.downloadedOperations, total: progress.totalOperations }
          : null,
        database,
      }),
    );
    // For the next second's line. One read at a time: one that never answers is what the line is there to show.
    if (powersync && database.state !== "asked") void askDatabase();
  };
  refresh();
  const timer = setInterval(refresh, REFRESH_MS);
  return () => clearInterval(timer);
};

/**
 * A slow first sync's numbers at the bottom of the loading screen, in the
 * staging only (`showsFirstSyncNumbers`), for a screenshot that narrows
 * down why it stalls. Temporary: it goes with B-3187. Read by one person, so
 * its text is plain English and not in the catalogs, and it's hidden from
 * screen readers, which would read it out each second. `visible`: the frame is
 * hidden behind the first-sync screen until that's slow. Clear of the tab bar,
 * which shows from then on.
 */
export function FirstSyncNumbers() {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => watchNumbers(setLine), []);
  if (line === null) return null;
  return (
    <p
      aria-hidden="true"
      data-first-sync-numbers=""
      className="text-muted pointer-events-none visible fixed inset-x-0 bottom-(--tab-bar-height) z-50 px-4 text-center text-xs tabular-nums"
    >
      {line}
    </p>
  );
}
