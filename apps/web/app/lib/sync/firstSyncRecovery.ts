// A first sync that stops before it's done (B-2845). PowerSync puts no limit on
// a stream that has started: one that goes quiet before its last line (the
// checkpoint's end) leaves "Syncing your care groups… 100%" up for good. So once
// the download hasn't moved for a while, the sync is reconnected, and if that
// doesn't finish it, the page reloads, as closing and reopening the app would.
// Neither clears anything: the rows and the unsent changes stay in the file.

/** How long the download may stand still before the sync is reconnected. */
export const FIRST_SYNC_RECONNECT_AFTER_MS = 10_000;
/** How long it may stand still before the page reloads. */
export const FIRST_SYNC_RELOAD_AFTER_MS = 30_000;
/** The least time between two automatic reloads of a tab, so it can't reload in a loop. */
export const FIRST_SYNC_RELOAD_GUARD_MS = 5 * 60_000;
/** The marker: when this tab last reloaded for a stuck first sync. */
export const FIRST_SYNC_RELOAD_KEY = "caretook:first-sync-reload";

export type FirstSyncActions = {
  /** Whether PowerSync has its connection. Without one it retries by itself, and a reload could land on an error page. */
  connected: () => boolean;
  reconnect: () => void;
  /** Takes the one automatic reload the guard allows (on native too: Try again's reload is what clears it there, B-3186). */
  mayReload: () => boolean;
  reload: () => void;
};

/** Start the two steps; returns the stop. Started again each time the download moves. */
export const recoverFirstSync = ({ connected, reconnect, mayReload, reload }: FirstSyncActions) => {
  const first = setTimeout(reconnect, FIRST_SYNC_RECONNECT_AFTER_MS);
  const second = setTimeout(() => {
    if (connected() && mayReload()) reload();
    else reconnect();
  }, FIRST_SYNC_RELOAD_AFTER_MS);
  return () => {
    clearTimeout(first);
    clearTimeout(second);
  };
};

/** Try again: a reload, or with no connection only a reconnect. */
export const retryFirstSync = ({ connected, reconnect, reload }: FirstSyncActions) =>
  connected() ? reload() : reconnect();
