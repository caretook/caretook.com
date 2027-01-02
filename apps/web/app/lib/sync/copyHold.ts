import type { AbstractPowerSyncDatabase } from "@powersync/web";

import { frameUp, leaveFor } from "../auth/session";
import { sessionChanged } from "../auth/sessionEpoch";
import { OWNER_KEY } from "../auth/keptMark";
import { isOthersCopy, nextOwner, readOwner } from "./ownCopy";

// A tab's hold on the copy it opened. Every tab of a device shares one file
// and one sync worker, and PowerSync caches a token in each tab, answering
// with it without asking the connector. So once another tab made the file
// someone else's, this one takes no further part: it leaves the worker (its
// cached token goes with it) and writes nothing more. Once the file is wholly
// the other person's, a page that shows this one's frame leaves too, before
// live queries show their rows under it (not sooner: a load while the file is
// still being wiped could wipe it a second time, under them). A page with no
// frame keeps the handle, and joins again if the file becomes this person's;
// should its frame mount while the file is the other's, it leaves then.

/** Thrown for a write from a tab whose file is someone else's by now. */
export class OthersCopyError extends Error {
  constructor() {
    super("Sync: this device's copy belongs to someone else now");
    this.name = "OthersCopyError";
  }
}

/**
 * The parts of PowerSync's internals used here (web 2.7, shared-internals
 * 1.6): the connection of one `connect`. `syncManager` is the shared worker's
 * only; a tab that syncs by itself has none. Recheck on upgrade
 * (copyHold.browser.test.tsx).
 */
type Connection = {
  syncManager?: unknown;
  connect: (options: unknown) => Promise<void>;
  disconnect: () => Promise<void>;
};
type Internals = {
  connectionManager?: {
    registerListener: (listener: { syncStreamCreated: (connection: Connection) => void }) => () => void;
  };
};

type Hold = { unfollow: () => void; release: () => void };
const holds = new WeakMap<AbstractPowerSyncDatabase, Hold>();
/** The handles that are wiping their file, and whether it's someone else's by now. */
const wipes = new WeakMap<AbstractPowerSyncDatabase, () => boolean>();

/**
 * The handle is about to wipe its file: it follows no change of owner any more
 * (a page that left would close it a second time), and writes unless the file
 * is `taken`, but its disconnect stops nobody's sync until `releaseCopy`.
 */
export const startWipe = (powersync: AbstractPowerSyncDatabase, taken: () => boolean) => {
  wipes.set(powersync, taken);
  holds.get(powersync)?.unfollow();
};

/** Let go: the handle writes and disconnects as any other again (before it's cleared, or once it's closing). */
export const releaseCopy = (powersync: AbstractPowerSyncDatabase) => {
  const hold = holds.get(powersync);
  hold?.unfollow();
  hold?.release();
  holds.delete(powersync);
  wipes.delete(powersync);
};

/**
 * Hold `powersync` to `userId`'s copy, just opened for them, and `connect` it.
 * While the file is someone else's, writes through the handle are refused
 * (checked with the write lock held, so never between check and write) and
 * the tab stays out of the sync.
 */
export const holdCopy = (
  powersync: AbstractPowerSyncDatabase,
  userId: string,
  connect: () => Promise<void>,
) => {
  const refuseOthers = () => {
    const taken = wipes.get(powersync) ?? (() => isOthersCopy(userId));
    if (!taken()) return;
    sessionChanged();
    throw new OthersCopyError();
  };
  // PowerSync's own methods, put back by deleting these: writes that go around
  // both (the sync's, the wipe's) aren't this tab's to refuse.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called on `powersync` below
  const { writeLock, writeTransaction } = powersync;
  powersync.writeLock = (callback, ...rest) =>
    writeLock.call(
      powersync,
      async (tx) => {
        refuseOthers();
        return callback(tx);
      },
      ...rest,
    ) as never;
  powersync.writeTransaction = (callback, ...rest) =>
    writeTransaction.call(
      powersync,
      async (tx) => {
        refuseOthers();
        return callback(tx);
      },
      ...rest,
    ) as never;

  // The worker's `disconnect` stops the sync for every tab, the new owner's
  // too, and nothing would start theirs again. A stale tab only leaves it.
  const stopListening = (powersync as unknown as Internals).connectionManager?.registerListener({
    syncStreamCreated: (connection) => {
      if (!connection.syncManager) return;
      const connect = connection.connect.bind(connection);
      const disconnect = connection.disconnect.bind(connection);
      // The worker's `disconnect` would end a `connect` still under way. Left
      // without it, that one would never be answered, and PowerSync would wait
      // for it before this tab's next: it ends here instead.
      let left = () => undefined as void;
      const leaving = new Promise<void>((resolve) => (left = resolve));
      connection.connect = (options) => Promise.race([connect(options), leaving]);
      connection.disconnect = () => {
        const only = wipes.has(powersync) || (holds.has(powersync) && isOthersCopy(userId));
        if (!only) return disconnect();
        left();
        return Promise.resolve();
      };
    },
  });

  let joined = false;
  // Whether the file was ever theirs here: with an owner that couldn't be
  // stored it wasn't, and each page that left would open to leave again.
  let wasTheirs = false;
  const join = () => {
    joined = wasTheirs = true;
    connect().catch((e: unknown) => console.error("Couldn't connect the sync", e));
  };
  const leave = () => {
    joined = false;
    sessionChanged();
    powersync.disconnect().catch((e: unknown) => console.warn("Couldn't leave the sync", e));
  };
  const follow = () => {
    if (joined && isOthersCopy(userId)) leave();
    else if (!joined && readOwner() === userId) join();
    const next = nextOwner(userId);
    if (next !== null) leaveFor(next);
  };
  // Other tabs' changes only; a null key is a cleared storage.
  const onStorage = ({ key }: StorageEvent) => {
    if (key === OWNER_KEY || key === null) follow();
  };
  window.addEventListener?.("storage", onStorage);
  const onFrame = () => {
    if (wasTheirs) follow();
  };
  frameUp.check = onFrame;
  holds.set(powersync, {
    unfollow: () => {
      window.removeEventListener?.("storage", onStorage);
      if (frameUp.check === onFrame) frameUp.check = () => undefined;
    },
    release: () => {
      stopListening?.();
      const own = powersync as Partial<AbstractPowerSyncDatabase>;
      delete own.writeLock;
      delete own.writeTransaction;
    },
  });
  if (!isOthersCopy(userId)) join();
};

/** How long a wipe waits for the previous person's connection to stop. */
const STOP_SYNC_WAIT_MS = 1_000;

/**
 * Stop whatever sync the device has running: one a tab of the previous person
 * started goes on in the shared worker, with their token, and would write
 * their rows into the wiped file. A handle that never connected can't
 * disconnect it, so this one connects, as nobody, which ends any other
 * connection first, and then disconnects. Asked for a token, the others are
 * over; it gives none, and only once disconnecting (a refusal before that is
 * logged as a sync error).
 */
export const takeOverSync = async (powersync: AbstractPowerSyncDatabase) => {
  let answer: (none: null) => void = () => undefined;
  const none = new Promise<null>((resolve) => {
    answer = resolve;
  });
  await new Promise<void>((resolve) => {
    setTimeout(resolve, STOP_SYNC_WAIT_MS);
    powersync
      .connect({
        fetchCredentials: () => {
          resolve();
          return none;
        },
        uploadData: () => Promise.reject(new Error("Sync: the local copy is being wiped")),
      })
      .catch((e: unknown) => console.warn("Couldn't stop the running sync", e))
      .finally(resolve);
  });
  const disconnected = powersync.disconnect();
  // Past the turn that asks it to stop.
  setTimeout(() => answer(null), 0);
  await disconnected;
};
