// A first sync that stops before it's done (B-2845). PowerSync puts no limit on
// a stream that has started: one that goes quiet before its last line (the
// checkpoint's end) leaves "Syncing your care groups… 100%" up for good. So once
// the download hasn't moved for a while, the sync is reconnected, and if that
// doesn't finish it, the page reloads, as closing and reopening the app would.
// It goes on trying for as long as the download stands still (B-3187).
// Neither clears anything: the rows and the unsent changes stay in the file.

/** How long the download may stand still before the sync is reconnected. */
export const FIRST_SYNC_RECONNECT_AFTER_MS = 10_000;
/** How long it may stand still before the page reloads; as long again before the next try, then twice as long each time. */
export const FIRST_SYNC_RELOAD_AFTER_MS = 30_000;
/** The least time between two automatic reloads of a tab, so it can't reload in a loop. */
export const FIRST_SYNC_RELOAD_GUARD_MS = 5 * 60_000;
/** The marker: when this tab last reloaded for a stuck first sync. */
export const FIRST_SYNC_RELOAD_KEY = "caretook:first-sync-reload";

/**
 * How long a reconnect may take before a reload is worth more than another: longer than a sync token may
 * (`TOKEN_ANSWER_MS`). It may be held up on the device, or only waiting for the service (PowerSync gives that 30 s)
 * or another page's lock: a new page starts afresh in each.
 */
export const RECONNECT_HUNG_AFTER_MS = 18_000;

/**
 * The reconnects under way. PowerSync says "not connected" as soon as one
 * begins, then waits for the old connection's work to end (a save, an upload,
 * a token) before it makes the new one, and every later reconnect waits behind
 * it. So one that never ends looks like having no connection, which only a new
 * page gets out of (B-3187). Each counts from its own start.
 */
export const followReconnects = (now = () => Date.now()) => {
  const starts = new Set<{ at: number }>();
  const since = () => (starts.size === 0 ? null : Math.min(...[...starts].map(({ at }) => at)));
  return {
    follow: (reconnect: Promise<unknown>) => {
      const start = { at: now() };
      starts.add(start);
      const ended = () => void starts.delete(start);
      reconnect.then(ended, ended);
    },
    /** When the one that has taken longest began (null: none is under way). */
    since,
    hung: () => {
      const at = since();
      return at !== null && now() - at >= RECONNECT_HUNG_AFTER_MS;
    },
  };
};

export type FirstSyncActions = {
  /** Whether PowerSync has its connection. Without one it retries by itself, and a reload could land on an error page. */
  connected: () => boolean;
  /** Whether a reconnect has taken too long (`followReconnects`): another could wait behind it, so the page reloads. */
  hung: () => boolean;
  /** PowerSync's count of what has come (null: it gives none). Unlike the screen's, it can go back. */
  downloaded: () => number | null;
  reconnect: () => void;
  /** Takes the one automatic reload the guard allows (on native too: Try again's reload is what clears it there, B-3186). */
  mayReload: () => boolean;
  /** After a refusal: how long until the guard allows a reload (null: it never will). */
  reloadIn: () => number | null;
  reload: () => void;
};

const reloadHelps = ({ connected, hung }: FirstSyncActions) => connected() || hung();

/** Start the steps, which go on until stopped; returns the stop. Started again each time the download moves. */
export const recoverFirstSync = (actions: FirstSyncActions) => {
  let timer: ReturnType<typeof setTimeout>;
  let before: number | null = null;
  let wait = FIRST_SYNC_RELOAD_AFTER_MS;
  const step = () => {
    const downloaded = actions.downloaded();
    // Downloading again what the screen already counted: a reconnect would only cut it short.
    const isMoving = before !== null && downloaded !== null && downloaded > before;
    before = downloaded;
    if (isMoving) wait = FIRST_SYNC_RELOAD_AFTER_MS;
    const helps = !isMoving && reloadHelps(actions);
    const reloads = helps && actions.mayReload();
    // A refused reload comes as soon as the guard allows it, not a longer wait later.
    const allowedIn = helps && !reloads ? actions.reloadIn() : null;
    // Refused with none of the guard left (storage that takes no writes): it never will be allowed.
    const isSoon = !!allowedIn && allowedIn < RECONNECT_HUNG_AFTER_MS;
    timer = setTimeout(step, allowedIn ? Math.min(wait, allowedIn) : wait);
    if (isMoving) return;
    // Twice as long each time: a reconnect drops a line half received, and on a very slow network
    // one may take longer than a wait, so ever the same wait would never let it finish.
    wait = Math.min(wait * 2, FIRST_SYNC_RELOAD_GUARD_MS);
    if (reloads) actions.reload();
    // Allowed before a reconnect may have ended: one under way would read as no connection, and put the reload off.
    else if (!isSoon) actions.reconnect();
  };
  timer = setTimeout(() => {
    timer = setTimeout(step, FIRST_SYNC_RELOAD_AFTER_MS - FIRST_SYNC_RECONNECT_AFTER_MS);
    actions.reconnect();
  }, FIRST_SYNC_RECONNECT_AFTER_MS);
  return () => clearTimeout(timer);
};

/** Try again: a reload, or with no connection only a reconnect. */
export const retryFirstSync = (actions: FirstSyncActions) =>
  reloadHelps(actions) ? actions.reload() : actions.reconnect();
