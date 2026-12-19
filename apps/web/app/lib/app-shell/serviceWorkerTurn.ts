// When the service worker may install. Its install downloads the app's offline
// files, so on a first launch into the app it lets the first sync go first.
import type { UpdateClock } from "./serviceWorkerRegister";
import { isAppPath } from "./serviceWorkerRoutes";

/** How often a waiting install looks again. */
export const INSTALL_TURN_EVERY_MS = 1000;
/** The longest an install waits, so a first sync that never finishes still gets its offline files. */
export const INSTALL_TURN_LIMIT_MS = 5 * 60 * 1000;

const realClock: UpdateClock = {
  now: () => performance.now(),
  setInterval: (run, ms) => setInterval(run, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

type InstallTurn = {
  /** Whether a worker already controls the page: its updates never wait. */
  controlled: boolean;
  /** The page's path now; asked again at each look. */
  path: () => string;
  /** Whether the first sync is done; asked again at each look. A failure counts as not yet, and the wait's first is logged. */
  synced: () => boolean | Promise<boolean>;
  /** A parameter, so tests pass a fake. */
  clock?: UpdateClock;
};

/**
 * Resolves when the service worker may install: at once on a controlled page
 * or outside `/app`, else once the first sync is done, the page has left
 * `/app`, or `INSTALL_TURN_LIMIT_MS` has passed. Never rejects.
 */
export function installTurn({ controlled, path, synced, clock = realClock }: InstallTurn): Promise<void> {
  if (controlled || !isAppPath(path())) return Promise.resolve();
  return new Promise((resolve) => {
    const asked = clock.now();
    let asking = false;
    let warned = false;
    const go = () => {
      clock.clearInterval(timer);
      resolve();
    };
    const look = async () => {
      if (!isAppPath(path()) || clock.now() - asked >= INSTALL_TURN_LIMIT_MS) return go();
      // An answer still on its way isn't asked for twice; the limit above doesn't wait for it.
      if (asking) return;
      asking = true;
      try {
        if (await synced()) go();
      } catch (error) {
        // Not yet: the next look asks again. Said once, not at every look.
        if (!warned) console.warn("Couldn't ask whether the first sync is done", error);
        warned = true;
      } finally {
        asking = false;
      }
    };
    const timer = clock.setInterval(() => void look(), INSTALL_TURN_EVERY_MS);
  });
}
