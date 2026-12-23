// Keeps the local database's worker awake in WebKit (B-3261).
//
// Safari has PowerSync's SQLite in a dedicated worker, and Playwright's WebKit can take up to 1,000 ms to
// notice a message to such a worker once it is idle, so any tap that read or wrote the local copy could stall
// a second: 32 of 80 Backs did, none of 80 with a timer running in the worker. More messages from the page
// don't wake it. The timer does nothing, stops with the page (a hidden page's are slowed, and phones suspend
// them), and runs in no other engine, nor in the iPhone app, whose SQLite is native.
//
// A plugin, as PowerSync's worker takes no code of ours, and a worker of our own would ship its code twice.

/** How often the worker wakes, ms: also about the longest a message then waits. */
export const AWAKE_EVERY_MS = 50;

export const POWERSYNC_WORKER = /[\\/]@powersync[\\/]web[\\/]lib[\\/]worker[\\/]worker\.js$/;

/** Every browser on an iPhone is WebKit; Chrome's own engine also says AppleWebKit. */
export const isWebKit = (userAgent) => /AppleWebKit\//.test(userAgent) && !/Chrom(e|ium)\//.test(userAgent);

/** Runs in the worker, so it uses only its arguments. A shared worker (`onconnect`) isn't one of these. */
export function keepAwake(scope, isWebKit, everyMs) {
  if (!("onconnect" in scope) && isWebKit(scope.navigator.userAgent)) scope.setInterval(() => {}, everyMs);
}

/** @returns {import("vite").Plugin} */
export const awakeWorker = () => ({
  name: "caretook:awake-worker",
  transform: {
    filter: { id: POWERSYNC_WORKER },
    handler: (code) => ({ code: `${code}\n;(${keepAwake})(self, ${isWebKit}, ${AWAKE_EVERY_MS});\n`, map: null }),
  },
});
